// Turns speech into text on the visitor's own device. The speech model is
// downloaded once and kept by the browser; the recording never leaves the page.
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useWasmCache = false; // it would run code from a blob, which the site's security rules forbid
env.backends.onnx.wasm.wasmPaths = { mjs: new URL('/voice/ort.mjs', self.location.origin).href, wasm: new URL('/voice/ort.wasm', self.location.origin).href };
let listener;
self.onmessage = async ({ data: { sound } }) => {
  try {
    const sizes = new Map();
    listener ??= pipeline('automatic-speech-recognition', 'onnx-community/whisper-base.en', { device: 'wasm', dtype: 'q8', progress_callback: (p) => {
      if (p.status !== 'progress' || !p.total) return;
      sizes.set(p.file, [p.loaded, p.total]);
      const [have, need] = [...sizes.values()].reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);
      if (need > 2e7) self.postMessage({ part: have / need });
    } });
    let hear;
    try { hear = await listener; } catch (e) { listener = undefined; throw e; }
    self.postMessage({ part: 1 });
    const r = await hear(sound, { chunk_length_s: 30, stride_length_s: 5 });
    self.postMessage({ text: r.text.trim() });
  } catch (e) { self.postMessage({ error: e.message }); }
};
