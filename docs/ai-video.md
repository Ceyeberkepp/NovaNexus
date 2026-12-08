# Experimental local neural video enhancement

This is a received-video-only, opt-in model. It runs **one** camera at a time
in the browser using the ONNX Model Zoo's pretrained 3× sub-pixel CNN
(luminance channel with chroma from the original frame). It does not transmit
upscaled video or change bandwidth, camera encoding, audio, or LiveKit network
configuration. It cannot recover detail that was never captured. There is no
temporal restoration or denoising model in this first implementation.

## Install
From the NovaNexus checkout:
```bash
bash scripts/install-ai-video.sh
docker compose -f docker-compose.yml -f docker-compose.media-host.yml build app
docker compose -f docker-compose.yml -f docker-compose.media-host.yml up -d --no-deps app
```

The script downloads pinned ONNX Runtime Web 1.22.0 and verifies the ONNX
model's SHA-256 against the upstream Git LFS pointer. Assets are same-origin
and included by Vite in the app build. No third-party inference calls.

The current strict Caddy CSP may prevent ONNX Runtime Web from compiling
WebAssembly. To enable it, the administrator must explicitly amend the
existing script-src directive from `script-src 'self'` to
`script-src 'self' 'wasm-unsafe-eval'`, validate the Caddy configuration,
and reload it. Do not add unrestricted unsafe-eval, external script domains,
or change the existing LiveKit proxy/ports. If this policy is not enabled,
the feature may report unavailable; normal meetings still work.

## Use
Meeting options → Video & audio settings → Video → AI video enhancement.
This is off by default; only low-resolution incoming cameras (up to 360p)
are eligible, and HD video is never downscaled for enhancement. If inference
cannot run fast enough (three frames over 65ms), if WebGPU is unavailable,
if the model shape is
unsupported, or if assets are missing, it returns to the original video.
The live video always continues underneath. No deliberate CPU inference fallback is used. Browser GPU support, model
shape support, performance and visual quality require real-device testing.

## Upstream
- https://github.com/onnx/models/tree/main/validated/vision/super_resolution/sub_pixel_cnn_2016
- https://onnxruntime.ai/docs/tutorials/web/
