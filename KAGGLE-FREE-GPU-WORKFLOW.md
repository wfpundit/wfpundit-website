# Free Kaggle GPU workflow for the Personal Movie Studio

## What has been added

- `kaggle-free-gpu-preflight.ipynb` checks the actual Kaggle GPU model, VRAM, compute capability, CUDA/PyTorch status, and free disk space.
- Run this check before attempting to download a video model. Free notebook hardware can vary by account, availability, and session.

## Free quota

Kaggle's documentation currently describes roughly 30 GPU-hours per week, subject to quota, availability, and account limits. Its published guidance also describes per-session limits. Check the live quota shown in your Kaggle account rather than treating 30 hours as guaranteed. See:
https://www.kaggle.com/docs/efficient-gpu-usage

## Model candidate and compatibility warning

HunyuanVideo-1.5 is the first candidate to evaluate because its official repository lists a 14 GB minimum GPU memory requirement when offloading is enabled. This is not a guarantee that a Kaggle GPU can run it: GPU architecture, CUDA/PyTorch compatibility, CPU RAM, disk capacity, and the model's separate text/vision encoder files all matter.

Official sources:
- https://github.com/Tencent-Hunyuan/HunyuanVideo-1.5
- https://github.com/Tencent-Hunyuan/HunyuanVideo-1.5/blob/main/checkpoints-download.md

Read the model's current license and territory/use restrictions before using it. Do not assume that code being publicly available means every model weight is unrestricted.

## Important website limitation

Kaggle notebooks are temporary interactive compute sessions, not a permanent hosting service. This free workflow therefore **does not turn Kaggle into a live GPU backend for the website**. Do not set `MOVIE_RENDERER_URL` to a Kaggle notebook URL or expose notebook credentials.

The current website API still requires a separate, stable HTTPS renderer to generate movies directly from the private studio. Until such a renderer exists, the safe first step is to run the preflight notebook, inspect its report, and then decide whether a compatible short-clip workflow can run within the free quota.

## Expected workflow

1. Open the notebook in Kaggle and enable a GPU accelerator if one is available.
2. Run all preflight cells and save the output.
3. Check the current weekly quota and remaining session time in Kaggle.
4. Confirm model hardware compatibility and available disk before downloading weights.
5. Test one short clip first. Do not assume a 30-minute finished movie can be generated within 30 minutes of GPU time.
6. Export the resulting video from the notebook. A direct, always-on website integration requires a separately hosted renderer and is not provided by Kaggle's free notebook session.
