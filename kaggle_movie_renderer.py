#!/usr/bin/env python3
"""Authenticated Kaggle-backed movie renderer for WF Pundit.

Run inside the active Kaggle notebook session. Each accepted job executes a
private copy of the cinematic notebook in an isolated Jupyter kernel.
"""
import os, re, json, uuid, time, shutil, threading, subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

import nbformat
from nbclient import NotebookClient
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
import uvicorn

ROOT = Path("/kaggle/working")
NOTEBOOK = ROOT / "kaggle-cinematic-movie-studio.ipynb"
JOBS = ROOT / "movie_renderer_jobs"
JOBS.mkdir(parents=True, exist_ok=True)
TOKEN = os.environ.get("MOVIE_RENDERER_TOKEN", "").strip()
PUBLIC_BASE_URL = os.environ.get("MOVIE_RENDERER_PUBLIC_URL", "").strip().rstrip("/")
if not TOKEN:
    raise RuntimeError("Set MOVIE_RENDERER_TOKEN before starting the renderer.")
if not NOTEBOOK.exists():
    raise RuntimeError(f"Notebook not found: {NOTEBOOK}")

app = FastAPI(title="Private Movie Renderer", docs_url=None, redoc_url=None)
pool = ThreadPoolExecutor(max_workers=1)
jobs = {}
lock = threading.Lock()

class MovieRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=12000)
    genre: str = Field(default="", max_length=80)
    visual_style: str = Field(default="", max_length=600)
    duration_seconds: int = Field(ge=120, le=1800)
    aspect_ratio: str = Field(default="16:9")
    resolution: str = Field(default="720p")
    include_dialogue: bool = True

def auth(value: Optional[str]):
    if not value or value != "Bearer " + TOKEN:
        raise HTTPException(401, "Invalid renderer token.")

def update(job_id, **values):
    with lock:
        jobs[job_id].update(values)
        (JOBS / job_id / "status.json").write_text(json.dumps(jobs[job_id], indent=2))

def prepare_notebook(job_id, request):
    job_dir = JOBS / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    nb = nbformat.read(str(NOTEBOOK), as_version=4)
    cell = nb.cells[3]
    source = cell.source
    def replace_line(pattern, replacement):
        nonlocal source
        source, count = re.subn(pattern, lambda _match: replacement, source, count=1, flags=re.M)
        if count != 1:
            raise RuntimeError("Could not safely configure the movie notebook: " + pattern)
    replace_line(r'^STORY_PROMPT = .*$', "STORY_PROMPT = " + repr(request.prompt))
    replace_line(r'^TARGET_MINUTES = .*$', "TARGET_MINUTES = " + str(request.duration_seconds // 60))
    style = request.visual_style.strip()
    if request.genre.strip():
        style = (request.genre.strip() + ", " + style).strip(", ")
    if style:
        replace_line(r'^VISUAL_STYLE = .*$', "VISUAL_STYLE = " + repr(style))
    replace_line(r'^PROJECT = Path\("/kaggle/working/movie_project"\)$',
                 "PROJECT = Path(" + repr(str(job_dir / "project")) + ")")
    if request.resolution == "480p":
        replace_line(r'^SCENE_FRAMES = 49$', "SCENE_FRAMES = 49")
    cell.source = source
    # The renderer cell is not part of this notebook; only the generation pipeline runs.
    run_nb = nbformat.v4.new_notebook(metadata=nb.metadata, cells=nb.cells[:12])
    run_nb.cells[3].source = source
    path = job_dir / "render.ipynb"
    nbformat.write(run_nb, str(path))
    return path

def run_job(job_id, request):
    try:
        update(job_id, status="planning", progress=2, stage="Preparing screenplay and render workspace",
               message="Preparing the screenplay and cinematic production.")
        notebook_path = prepare_notebook(job_id, request)
        executed = nbformat.read(str(notebook_path), as_version=4)
        total = len(executed.cells)
        class ProgressClient(NotebookClient):
            def execute_cell(self, cell, cell_index, execution_count=None, store_history=True):
                update(job_id, status="rendering", progress=min(94, max(5, int((cell_index + 1) / total * 90))),
                       stage=("Generating scenes" if cell_index in (7, 9) else "Building screenplay, voices and final film"),
                       message=f"Movie production step {cell_index + 1} of {total}.")
                return super().execute_cell(cell, cell_index, execution_count, store_history)
        client = ProgressClient(executed, timeout=None, kernel_name="python3", resources={"metadata": {"path": str(ROOT)}})
        result = client.execute()
        final_movie = JOBS / job_id / "project" / "movie_final.mp4"
        if not final_movie.exists() or final_movie.stat().st_size < 100_000:
            raise RuntimeError("The notebook finished without producing a valid movie_final.mp4.")
        update(job_id, status="completed", progress=100, stage="Movie ready",
               message="Your movie is ready.", video_url=PUBLIC_BASE_URL + "/v1/movies/" + job_id + "/video",
               file_size=final_movie.stat().st_size)
    except Exception as exc:
        detail = str(exc)[-1800:]
        update(job_id, status="failed", progress=0, stage="Render failed",
               message="The movie could not be completed.", error=detail)

@app.get("/health")
def health():
    return {"ok": True, "renderer": "kaggle-notebook-worker"}

@app.post("/v1/movies")
def create_movie(body: MovieRequest, authorization: Optional[str] = Header(default=None)):
    auth(authorization)
    if body.aspect_ratio not in ("16:9", "9:16", "1:1"):
        raise HTTPException(400, "Unsupported aspect ratio.")
    if body.resolution not in ("480p", "720p", "1080p"):
        raise HTTPException(400, "Unsupported resolution.")
    with lock:
        if any(j.get("status") in ("queued", "planning", "rendering", "assembling") for j in jobs.values()):
            raise HTTPException(429, "A movie is already rendering. Wait for it to finish.")
        job_id = uuid.uuid4().hex
        jobs[job_id] = {"job_id": job_id, "status": "queued", "progress": 0,
                        "message": "Movie job accepted and queued.", "created_at": time.time()}
    (JOBS / job_id).mkdir(parents=True, exist_ok=True)
    update(job_id)
    pool.submit(run_job, job_id, body)
    return {"job_id": job_id, "status": "queued", "message": "Your movie has entered the renderer queue."}

@app.get("/v1/movies/{job_id}")
def get_movie(job_id: str, authorization: Optional[str] = Header(default=None)):
    auth(authorization)
    with lock:
        item = jobs.get(job_id)
    if not item:
        status_file = JOBS / job_id / "status.json"
        if status_file.exists():
            item = json.loads(status_file.read_text())
        else:
            raise HTTPException(404, "Movie job not found.")
    return item

@app.get("/v1/movies/{job_id}/video")
def movie_video(job_id: str):
    # Video URLs are unguessable UUIDs and are returned only to the authenticated job owner.
    path = JOBS / job_id / "project" / "movie_final.mp4"
    if not re.fullmatch(r"[a-f0-9]{32}", job_id) or not path.exists():
        raise HTTPException(404, "Movie file not found.")
    return FileResponse(path, media_type="video/mp4", filename="movie.mp4")

def main():
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8000")), log_level="info")

if __name__ == "__main__":
    main()
