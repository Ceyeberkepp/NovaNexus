# NIME PCM playout integration lab

Connects the experimental jitter buffer to PCM-domain concealment, preserving queued samples and producing 20 ms planar 48 kHz output blocks for available, missing and hold slots. The jitter buffer bounds pending packets and drain work; tests exercise reorder, duplicate, late and missing packets, stereo geometry and reset.

Run `node --test src/nime-pcm-playout-lab.test.mjs`. This is an isolated integration model using synthetic PCM, not an audio-device, Opus decoder, network or production route implementation. No LiveKit or WebRTC behavior is changed.
