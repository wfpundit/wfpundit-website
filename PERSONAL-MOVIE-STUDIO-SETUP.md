# Personal AI Movie Studio — renderer connection

The private page at /ai-video-studio now accepts a free-form prompt, optional genre and visual direction, and a final runtime from 2 to 30 minutes. The prompt is no longer mapped to a women's-football template.

## What the website side does

- Accepts open-ended prompts up to 12,000 characters.
- Lets the user choose 2–30 minutes, aspect ratio and output resolution.
- Protects the movie API with the same administrator session as the private studio.
- Validates the request and forwards it to a separately hosted renderer.
- Polls for job status and displays the completed movie from a returned HTTPS video_url.
- Keeps the renderer URL and secret token on the server, not in browser JavaScript.

## What must still be connected

Cloudflare Pages serves the website and proxies short job requests. It does not have the GPU capacity to run text-to-video models. A separate renderer must run on a computer with a suitable GPU or on hosted GPU infrastructure. That renderer must do the screenplay and shot planning, character continuity, clip generation, dialogue/audio, stitching and video storage.

Set these in the Cloudflare Pages project environment:

- MOVIE_RENDERER_URL — the renderer's HTTPS base URL, such as an HTTPS endpoint exposed by a secured tunnel.
- MOVIE_RENDERER_TOKEN — a private bearer token accepted by the renderer. Store it as a secret; never paste it into the page or commit it to GitHub.

The site API reports the engine as disconnected until MOVIE_RENDERER_URL is configured.

## Renderer HTTP contract

POST /v1/movies

The site sends JSON with prompt, genre, visual_style, duration_seconds, aspect_ratio, resolution and include_dialogue. The renderer should return quickly with HTTP 202 or 200 and JSON containing a job_id and status.

GET /v1/movies/{job_id}

While running, return a JSON status such as queued, planning, rendering or assembling, an optional progress number from 0 to 100, and an optional message or stage. When finished, return status=completed and video_url containing a stable HTTPS link to the MP4. Failed jobs should return status=failed with a short error or message.

## How a 2–30 minute movie should be assembled

1. Interpret the complete prompt and expand it into a screenplay with acts, scenes and dialogue sized to the requested runtime.
2. Create a continuity bible for recurring characters, clothing, locations, props, lighting, voices and visual style.
3. Convert the screenplay into a shot list that the selected video model can generate.
4. Generate multiple short clips, using consistent reference images and continuity controls, and retry failed or inconsistent shots.
5. Generate or record dialogue, ambience, sound effects and music, aligned to the timeline.
6. Join the shots, audio and subtitles into one MP4, store it, and return its stable HTTPS URL.
7. Persist job state so the user can close the browser and resume polling later.

The selected runtime is the final assembled film, not the duration of one model inference. A 20-second clip model needs at least 90 clips for a 30-minute film; a 30-second clip model needs at least 60. Real productions may need more clips for transitions, alternate takes and retries.

## Model and cost reality

LTX-2.5's official documentation lists text-to-video durations up to 20 seconds and describes native multi-shot generation. It still generates short segments, not a complete 30-minute feature in one request: https://docs.ltx.io/models/ltx-2-5

Wan 3.0's API reference lists generation up to 30 seconds per request and describes asynchronous generation tasks: https://www.alibabacloud.com/help/en/model-studio/wan3-video-generation-api-reference/

The website code and secure proxy can operate within existing website plan limits, but unlimited realistic 30-minute AI movies are not free by default. Local open models still require suitable GPU hardware, electricity, storage and long processing time; hosted GPUs and model APIs charge for compute. No system can guarantee acceptance of absolutely every prompt: model safety rules, rights and technical limits still apply.

## Kaggle renderer bridge (test connection)

The repository now includes `kaggle_movie_renderer.py` and a final launch cell in `kaggle-cinematic-movie-studio.ipynb`. The launch cell installs the small API dependencies, downloads the renderer and Cloudflare Tunnel client, starts a single-job worker, and prints:

- `MOVIE_RENDERER_URL` — temporary HTTPS `trycloudflare.com` address.
- `MOVIE_RENDERER_TOKEN` — private bearer token.

In Cloudflare Pages → Settings → Variables and Secrets, add/update both values for the production environment. Store the token as a secret, not a plain variable. Redeploy Pages after saving them. The website API now reports the engine as connected only when both values exist.

### Test sequence

1. Open the updated Kaggle notebook, select GPU T4 x2, enable Internet, and start the session. Do **not** use Run All; the bridge cell runs the movie pipeline later in a separate kernel.
2. Run the final **Connect this Kaggle session** cell. Keep the session active. It prints the URL and token.
3. Add those two values to Cloudflare Pages and redeploy.
4. Open `/ai-video-studio` while signed in as the site administrator and submit a 2-minute test prompt.

The renderer executes a private copy of the notebook in a separate Jupyter kernel, one job at a time. It writes job progress and the MP4 under `/kaggle/working/movie_renderer_jobs`. The tunnel URL is temporary and changes when the Kaggle session restarts; update `MOVIE_RENDERER_URL` and redeploy after a restart.

### Limitations and safety

This is a temporary proof-of-connection, not an always-on production GPU service. Kaggle can stop sessions, disconnect the tunnel, or exhaust available GPU time. A full 2-minute render is computationally demanding on T4 hardware; 30-minute jobs are not guaranteed to finish within Kaggle's free session limits. Keep the first test at 2 minutes. The current notebook's final assembly still uses its existing landscape 720×480 output and always generates voice tracks; the website's aspect-ratio, resolution, and dialogue toggles are not yet fully applied by the notebook pipeline. Do not treat a successful API health check as proof that a full film render has succeeded.
