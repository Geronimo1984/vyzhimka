// Распознавание речи Whisper прямо в браузере (Transformers.js).
// Модель скачивается один раз при первом использовании и дальше берётся из кэша браузера.

import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;
env.useBrowserCache = true;

const MODELS = {
  tiny: 'onnx-community/whisper-tiny',
  base: 'onnx-community/whisper-base',
  small: 'onnx-community/whisper-small',
};

let current = { size: null, pipe: null };

// WebGPU с поддержкой половинной точности (fp16): тогда модель не тяжелее обычной.
async function hasWebGpu() {
  try {
    const adapter = self.navigator.gpu && await self.navigator.gpu.requestAdapter();
    return !!adapter && adapter.features.has('shader-f16');
  } catch { return false; }
}

async function getPipeline(size) {
  if (current.size === size && current.pipe) return current.pipe;
  const files = {};
  const progress_callback = p => {
    if (p.status !== 'progress' || !p.total) return;
    files[p.file] = { loaded: p.loaded, total: p.total };
    const all = Object.values(files);
    const loaded = all.reduce((s, f) => s + f.loaded, 0);
    const total = all.reduce((s, f) => s + f.total, 0);
    self.postMessage({ type: 'download', loaded, total });
  };
  const model = MODELS[size] || MODELS.base;
  // Видеокарта (WebGPU) считает в разы быстрее и меньше греет телефон; если её нет — обычный процессор.
  let pipe = null;
  if (await hasWebGpu()) {
    try {
      pipe = await pipeline('automatic-speech-recognition', model, {
        device: 'webgpu',
        dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4f16' },
        progress_callback,
      });
    } catch { pipe = null; }
  }
  if (!pipe) {
    pipe = await pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8', progress_callback });
  }
  current = { size, pipe };
  return pipe;
}

self.onmessage = async ({ data }) => {
  if (data.type !== 'transcribe') return;
  try {
    const pipe = await getPipeline(data.size);
    self.postMessage({ type: 'status', status: 'transcribing' });
    const options = { task: 'transcribe', chunk_length_s: 30, stride_length_s: 5, return_timestamps: true };
    if (data.language && data.language !== 'auto') options.language = data.language;
    const out = await pipe(data.audio, options);
    self.postMessage({ type: 'result', text: out.text || '', chunks: out.chunks || [] });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
