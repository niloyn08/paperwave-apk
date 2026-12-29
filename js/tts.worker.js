import { bundled, library } from './resources.js';

const modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const hub = 'https://huggingface.co/' + modelId + '/resolve/main/';
const root = new URL('../vendor/kokoro/', import.meta.url).href;
const ort = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/';
const network = self.fetch.bind(self);
let tts,
  runtime,
  loading,
  device,
  progress = 0;
let queue = [],
  active = false,
  current;
const status = (state, extras = {}) => postMessage({ type: 'engine', state, device, progress, ...extras });

// Kokoro hardcodes Hub voice URLs. Map only this model's files inside this worker.
// Transformers' normal Cache API and kokoro-voices cache still wrap these requests.
self.fetch = async (input, init) => {
  const url = input.url ?? String(input);
  if (!url.startsWith(hub)) return network(input, init);
  const path = url.slice(hub.length);
  if (!/^(?:onnx\/model_quantized\.onnx|voices\/\w+\.bin|(?:tokenizer(?:_config)?|config)\.json)$/.test(path))
    return network(input, init);
  let result;
  if (bundled) {
    try {
      result = await network(root + path, init);
    } catch {}
  }
  if (!result?.ok) {
    try {
      result = await network(input, init);
    } catch {
      result = null;
    }
    if (!result?.ok) result = await network(url + '?download=true', init);
  }
  if (!result.ok) throw Error('Kokoro file unavailable. Check your connection or download the assets locally.');
  return result;
};

// Load the selected voice alongside the model so an
// Instant voice session also prepares the device for offline narration.
async function cacheVoice(voice) {
  if (!('caches' in self) || !/^[ab][fm]_[a-z]+$/.test(voice)) return;
  const url = hub + 'voices/' + voice + '.bin';
  const cache = await caches.open('kokoro-voices');
  if (await cache.match(url)) return;
  const response = await fetch(url);
  if (response.ok) await cache.put(url, response);
}

async function preferredDevice() {
  try {
    if (await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })) return 'webgpu';
  } catch {}
  return 'wasm';
}
const detected = preferredDevice();
detected.then((d) => {
  device = d;
  status('idle');
});

async function load(deviceName) {
  device = deviceName;
  progress = 1;
  status('loading');
  runtime ??= await library('kokoro.web.js', 'kokoro-js@1.2.1/dist/kokoro.web.js');
  runtime.env.wasmPaths = bundled ? root : ort;
  tts = await runtime.KokoroTTS.from_pretrained(modelId, {
    device,
    dtype: 'q8',
    progress_callback(p) {
      if (!p.file?.endsWith('.onnx')) return;
      const value = p.status === 'done' ? 96 : Math.floor((94 * (p.loaded || 0)) / (p.total || 92361116));
      if (value > progress) {
        progress = Math.min(96, value);
        status('loading');
      }
    },
  });
  progress = 100;
  status('ready', { voices: Object.keys(tts.voices) });
  return tts;
}
async function getModel() {
  if (tts) return tts;
  if (!loading)
    loading = (async () => {
      const d = await detected;
      try {
        return await load(d);
      } catch (e) {
        if (d === 'wasm') throw e;
        return load('wasm');
      }
    })().catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

const rate = 24000;
function header(n) {
  if (n > 0xffffffff - 36) throw Error('This book exceeds the 4 GB WAV limit. Use smaller chapters.');
  const data = new DataView(new ArrayBuffer(44));
  const str = (offset, s) => [...s].forEach((c, i) => data.setUint8(offset + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  data.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, rate, true);
  data.setUint32(28, rate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  str(36, 'data');
  data.setUint32(40, n, true);
  return data;
}
function encode(samples) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const envelope = Math.min(1, i / 80, (samples.length - 1 - i) / 80);
    pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767 * envelope;
  }
  return new Blob([header(pcm.byteLength), pcm], { type: 'audio/wav' });
}
function join(parts) {
  const pcm = [];
  let size = 0;
  for (const { blob, pause } of parts) {
    const data = blob.slice(44);
    const silence = new Int16Array(Math.round((rate * pause) / 1000));
    pcm.push(data, silence);
    size += data.size + silence.byteLength;
  }
  return new Blob([header(size), ...pcm], { type: 'audio/wav' });
}

async function pump() {
  if (active) return;
  active = true;
  while (queue.length) {
    queue.sort((a, b) => a.priority - b.priority);
    const job = (current = queue.shift());
    try {
      const model = await getModel();
      if (job.cancelled) continue;
      const opts = { voice: job.voice, speed: job.pace };
      let audio;
      try {
        audio = await model.generate(job.text, opts);
      } catch (err) {
        if (device !== 'webgpu') throw err;
        tts = null;
        loading = load('wasm').catch((e) => {
          loading = null;
          throw e;
        });
        audio = await (await loading).generate(job.text, opts);
      }
      if (!job.cancelled) postMessage({ type: 'audio', id: job.id, blob: encode(audio.audio) });
    } catch (err) {
      if (!tts) {
        status('error', { error: err.message });
        queue.splice(0).forEach((j) => postMessage({ type: 'error', id: j.id, error: err.message }));
      }
      if (!job.cancelled) postMessage({ type: 'error', id: job.id, error: err.message });
    }
    // ORT's WASM inference resolves through microtasks. Let queued worker
    // messages cancel stale work and promote live sentences before the next run.
    if (queue.length) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  active = false;
  current = null;
}
onmessage = ({ data: m }) => {
  switch (m.type) {
    case 'init':
      cacheVoice(m.voice).catch(() => {});
      getModel().catch((err) => status('error', { error: err.message }));
      break;
    case 'render':
      queue.push(m);
      pump();
      break;
    case 'priority': {
      const job = queue.find((j) => j.id === m.id);
      if (job) job.priority = m.priority;
      break;
    }
    case 'cancel':
      queue = queue.filter((j) => !m.ids.includes(j.id));
      if (current && m.ids.includes(current.id)) current.cancelled = true;
      break;
    case 'join':
      try {
        postMessage({ type: 'audio', id: m.id, blob: join(m.parts) });
      } catch (err) {
        postMessage({ type: 'error', id: m.id, error: err.message });
      }
  }
};
