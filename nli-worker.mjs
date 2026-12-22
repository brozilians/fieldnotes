import * as ort from './vendor/ort.wasm.bundle.min.mjs';
import { Tokenizer } from './vendor/tokenizers.min.mjs';
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/', self.location.href).href;
const base =
  'https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli/resolve/8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c/';
async function asset(path, expected, file) {
  const url = base + path;
  const cache = await caches.open('fieldnotes-nli-v1').catch(() => null);
  const cached = await cache?.match(url);
  const response =
    cached ||
    (file ? new Response(file) : await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }));
  if (!response.ok) throw Error('Download failed for ' + path);
  const data = await response.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== expected) {
    await cache?.delete(url);
    throw Error('File verification failed for ' + path);
  }
  if (!cached && cache)
    await cache
      .put(url, new Response(data))
      .catch(() => postMessage({ status: 'Storage full. This download will be temporary.' }));
  return path.endsWith('json') ? JSON.parse(new TextDecoder().decode(data)) : new Uint8Array(data);
}
let session, tokenizer;
async function load(file) {
  postMessage({ status: 'Opening multilingual vocabulary…' });
  tokenizer = new Tokenizer(
    await asset('tokenizer.json', '3aca3ce69a0a35aeb144a52c4f1d41c4246b8785f8f398315cc8fb6b24057810'),
    await asset('tokenizer_config.json', 'df9fd3a4482cc4a866788244824573fab8e74dadd1609d4f0e5997f9e96921dc'),
  );
  postMessage({ status: 'Loading and verifying mDeBERTa · 339 MB…' });
  const bytes = await asset(
    'onnx/model_quantized.onnx',
    '27c39e884c14b03cf46cfc5485971b6db70ff330220d93dfe729c63fde43af0e',
    file,
  );
  session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
}
async function infer(text, claim) {
  const { ids } = tokenizer.encode(text, { text_pair: claim });
  if (ids.length > 512) return null;
  const inputs = {};
  for (const name of session.inputNames) {
    const a = name === 'input_ids' ? ids : ids.map(() => Number(name === 'attention_mask'));
    inputs[name] = new ort.Tensor('int64', BigInt64Array.from(a, BigInt), [1, a.length]);
  }
  const out = await session.run(inputs);
  const logits = Array.from(out[session.outputNames[0]].data);
  if (logits.length !== 3 || !logits.every(Number.isFinite)) throw Error('Invalid inference output');
  const e = logits.map((x) => Math.exp(x - Math.max(...logits)));
  return e.map((x) => x / e.reduce((a, b) => a + b));
}
self.onmessage = async ({ data }) => {
  try {
    if (!session) await load(data.file);
    const scores = [];
    for (const claim of data.claims) {
      const p = await infer(data.text, claim);
      if (!p) return postMessage({ scores: null });
      scores.push(...p);
    }
    postMessage({ scores });
  } catch (e) {
    postMessage({ error: String(e.message || e) });
  }
};
