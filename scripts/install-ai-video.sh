#!/usr/bin/env bash
# Install optional, same-origin browser inference assets. No system services or
# LiveKit/ICE/network settings are modified. Run from the repository checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
for c in curl npm tar sha256sum; do command -v "$c" >/dev/null || { echo "Missing $c" >&2; exit 1; }; done
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/assets"
cd "$tmp"
npm pack --ignore-scripts onnxruntime-web@1.22.0 --silent >/dev/null
tar -xzf onnxruntime-web-1.22.0.tgz
cp package/dist/ort.webgpu.min.js assets/
cp package/dist/ort-wasm-simd-threaded*.mjs package/dist/ort-wasm-simd-threaded*.wasm assets/
cp package/LICENSE assets/ONNX-RUNTIME-LICENSE.txt
curl -fL --retry 3 'https://media.githubusercontent.com/media/onnx/models/main/validated/vision/super_resolution/sub_pixel_cnn_2016/model/super-resolution-10.onnx' -o assets/super-resolution-10.onnx
printf '%s  %s\n' '85f36ff88cc504a24af5e0602148bc56a8aa09a58eca8c0da2756f3e8186035e' assets/super-resolution-10.onnx | sha256sum -c -
curl -fL --retry 3 'https://raw.githubusercontent.com/onnx/models/main/LICENSE' -o assets/ONNX-MODEL-LICENSE.txt
printf '%s\n' 'ONNX Model Zoo: Sub-pixel CNN (super-resolution-10.onnx), Apache-2.0' 'https://github.com/onnx/models/tree/main/validated/vision/super_resolution/sub_pixel_cnn_2016' > assets/MODEL-NOTICE.txt
cd - >/dev/null
mkdir -p public/ai-video
cp "$tmp/assets/"* public/ai-video/
echo "Assets installed. Rebuild the app. See docs/ai-video.md for the optional WASM CSP requirement."
