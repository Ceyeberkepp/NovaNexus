# NIME encoder laboratory

The opt-in WebCodecs benchmark processes 30 synthetic 640×360 frames at a nominal 30 FPS, without opening a camera or microphone or sending network traffic. It measures encoded chunks, output bytes and wall-clock throughput with a five-second deadline. Hardware acceleration is a preference, not proof of the actual implementation. Results cannot establish live WebRTC codec compatibility or real-world call quality.

For isolated browser developer testing (Vite development environment, outside a meeting):

```js
const {runEncoderLab}=await import('/src/nime-encoder-lab.mjs');
await runEncoderLab({codec:'h264', acceleration:'prefer-hardware'});
```

Repeat with prefer-software only after the first run completes. Browsers without WebCodecs return unavailable. Unsupported configurations return unsupported. Do not run benchmarks during active calls. No production codec selection or media configuration is modified. Device benchmarks and a dedicated settings interface remain separate work.
