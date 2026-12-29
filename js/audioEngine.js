import * as db from './db.js';
import { pronounce } from './cleaner.js';

export const presets = [
  ['librarian', 'Librarian F (Paper2Audio Style — Default)', 'af_heart', 0.97],
  ['warm', 'Librarian F — Warm (af_heart)', 'af_heart', 0.92],
  ['calm', 'Librarian F — British Calm (bf_emma)', 'bf_emma', 0.95],
  ['studio', 'Librarian F — Studio Clear (af_bella)', 'af_bella', 1.02],
  ['soft', 'Librarian F — Soft Academic (af_sarah)', 'af_sarah', 0.96],
];
const catalog =
  'af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis';
export const voices = [
  ...presets,
  ...catalog.split(' ').map((id) => {
    const name = id[3].toUpperCase() + id.slice(4);
    return [
      id,
      name +
        ' · ' +
        (id[0] === 'a' ? 'US' : 'UK') +
        ' ' +
        (id[1] === 'f' ? 'Female' : 'Male') +
        ' (' +
        id +
        ')',
      id,
      1,
    ];
  }),
];
export const voiceLabel = (id) =>
  id === 'librarian'
    ? 'Librarian F'
    : voices
        .find((v) => v[0] === id)?.[1]
        ?.split(/ · | — /)
        .at(id?.includes('_') ? 0 : -1)
        ?.split(' (')[0] || id || 'Librarian F';
export const estimate = (s) => Math.max(1.15, s.text.split(/\s+/).length / 2.55 + 0.28);
export const pauseAfter = (a, i, p) =>
  !a[i + 1] ? 0 : a[i].heading ? p.heading : a[i + 1].para !== a[i].para ? p.paragraph : 0;
const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
export const sentenceKey = (docId, voice, pace, text) => docId + '|' + voice + '|' + pace + '|' + text;
const abort = () => new DOMException('Cancelled', 'AbortError');
export const nativeTTS = () =>
  typeof window !== 'undefined' ? window.Capacitor?.Plugins?.TextToSpeech || null : null;

// Coordinate consumers through a single worker. Bounded export batches share
// cached or in-flight sentences with playback, without blocking a seek.
class Synthesis {
  constructor(report) {
    this.worker = new Worker(new URL('./tts.worker.js', import.meta.url), { type: 'module' });
    this.pending = new Map();
    this.memory = new Map();
    this.serial = 0;
    this.worker.onmessage = ({ data: m }) => {
      if (m.type === 'engine') return report(m);
      const job = this.pending.get(m.id);
      if (!job) return;
      this.pending.delete(m.id);
      if (m.error) job.reject(Error(m.error));
      else {
        if (job.key) {
          this.remember(job.key, m.blob);
          db.put('chunks', job.key, m.blob).catch(() => report({ state: 'quota' }));
        }
        job.resolve(m.blob);
      }
    };
    this.worker.onerror = () => {
      for (const j of this.pending.values()) j.reject(Error('Speech worker unavailable. Reload to retry.'));
      this.pending.clear();
      report({ state: 'error' });
    };
  }
  remember(k, blob) {
    this.memory.delete(k);
    this.memory.set(k, blob);
    if (this.memory.size > 64) this.memory.delete(this.memory.keys().next().value);
  }
  cancel(owner) {
    const ids = [];
    for (const [id, j] of this.pending) {
      j.owners.delete(owner);
      if (!j.owners.size) {
        ids.push(id);
        this.pending.delete(id);
        j.reject(abort());
      }
    }
    if (ids.length) this.worker.postMessage({ type: 'cancel', ids });
  }
  request(owner, key, message) {
    let resolve, reject;
    const promise = new Promise((r, e) => {
      resolve = r;
      reject = e;
    });
    const id = ++this.serial;
    this.pending.set(id, { key, owners: new Set([owner]), promise, resolve, reject });
    this.worker.postMessage({ ...message, id });
    return promise;
  }
  async sentence(docId, s, options, owner, priority, valid) {
    const [, , voice, pace] = voices.find((v) => v[0] === options.voice) || voices[0];
    const text = pronounce(s.text, options.rules);
    const key = sentenceKey(docId, voice, pace, text);
    const cached = this.memory.get(key) || (await db.get('chunks', key));
    if (!valid()) throw abort();
    if (cached) {
      this.remember(key, cached);
      return cached;
    }
    for (const [id, job] of this.pending)
      if (job.key === key) {
        job.owners.add(owner);
        if (priority < 5) this.worker.postMessage({ type: 'priority', priority, id });
        return job.promise;
      }
    return this.request(owner, key, { type: 'render', voice, pace, text, priority });
  }
}

export class AudioEngine {
  constructor(options, changed, report, notice) {
    this.options = options;
    this.changed = changed;
    this.notice = notice;
    this.info = { state: 'idle' };
    this.synth = new Synthesis((m) => {
      if (m.state !== 'quota') this.info = m;
      report(m);
    });
    this.epoch = 0;
    this.buffers = new Map();
    this.chunks = [];
    this.index = 0;
    this.fraction = 0;
    this.playing = false;
    this.duration = 0;
    this.sleep = 'off';
    this.history = null;
    this.players = [new Audio(), new Audio()];
    this.players.forEach((a) => {
      a.preload = 'auto';
      a.preservesPitch = true;
    });
    this.player = 0;
  }
  warm() {
    const voice = (voices.find((v) => v[0] === this.options.voice) || voices[0])[2];
    this.synth.worker.postMessage({ type: 'init', voice });
  }
  prefetch(count = 2) {
    if (!this.doc || !this.chunks.length || this.options.instant || this.info.state !== 'ready') return;
    const epoch = this.epoch;
    for (let i = this.index; i < this.index + count && i < this.chunks.length; i++) {
      if (this.buffers.has(i)) continue;
      this.synth
        .sentence(this.doc.id, this.chunks[i], this.options, 'prefetch', 8 + (i - this.index), () => epoch === this.epoch)
        .catch(() => {});
    }
  }
  load(doc, pos = {}) {
    this.stop();
    this.doc = doc;
    this.mode = pos.mode || 'full';
    this.chunks = doc?.modes[this.mode] || [];
    this.index = clamp(pos.index || 0, 0, Math.max(0, this.chunks.length - 1));
    this.fraction = pos.fraction || 0;
    this.history = null;
    this.times = this.chunks.map(estimate);
    this.retime();
  }
  retime() {
    let time = 0;
    this.starts = this.times.map((t, i) => {
      const start = time;
      time += t + pauseAfter(this.chunks, i, this.options) / 1000;
      return start;
    });
    this.duration = time;
  }
  get elapsed() {
    return (this.starts?.[this.index] || 0) + (this.times?.[this.index] || 0) * this.fraction;
  }
  get chapters() {
    const sections = [];
    this.chunks.forEach((c, i) => {
      if (c.heading) sections.push({ i, title: c.text });
    });
    if (this.chunks.length && sections[0]?.i !== 0)
      sections.unshift({ i: 0, title: this.mode === 'full' ? 'Introduction' : 'Summary' });
    return sections;
  }
  get chapter() {
    return this.chapters.filter((c) => c.i <= this.index).at(-1);
  }
  get position() {
    return { index: this.index, fraction: this.fraction, mode: this.mode };
  }
  seek(second) {
    if (!this.chunks.length) return;
    const t = clamp(second, 0, this.duration);
    const i = Math.max(
      0,
      this.starts.findLastIndex((x) => x <= t)
    );
    this.jump(i, this.playing, clamp((t - this.starts[i]) / (this.times[i] || 1), 0, 0.999));
  }
  byChapter(dir) {
    const chapters = this.chapters;
    const n = chapters.findIndex((c) => c.i === this.chapter?.i);
    const target = chapters[n + dir];
    if (!target && dir > 0) return this.notice('You’re in the last chapter.');
    this.jump(target?.i || 0);
  }
  jump(index, play = this.playing, fraction = 0, remember = true) {
    if (!this.doc || !this.chunks.length) return;
    if (remember) this.history = this.position;
    this.stop();
    this.index = clamp(index, 0, this.chunks.length - 1);
    this.fraction = fraction;
    if (play) this.play();
    else this.changed('position');
  }
  back() {
    const prev = this.history;
    if (prev) this.jump(prev.index, this.playing, prev.fraction);
  }
  setSpeed(rate) {
    this.options.rate = clamp(Math.round(rate * 20) / 20, 0.5, 4);
    this.players.forEach((a) => (a.playbackRate = this.options.rate));
    if (this.speaking) this.jump(this.index, true, this.fraction, false);
    this.changed('speed');
  }
  setVolume(value) {
    this.options.volume = value;
    this.players.forEach((a) => (a.volume = value));
    if (this.speaking) this.jump(this.index, true, this.fraction, false);
  }
  setSleep(value) {
    clearTimeout(this.alarm);
    this.sleep = value;
    this.deadline = 0;
    if (+value > 0) {
      this.deadline = Date.now() + value * 60000;
      this.alarm = setTimeout(() => this.sleepNow(), value * 60000);
    }
    this.changed('timer');
  }
  sleepNow() {
    this.setSleep('off');
    this.pause();
    this.notice('Sleep timer ended.');
  }
  stop() {
    this.epoch++;
    this.playing = false;
    this.waiting = false;
    clearTimeout(this.delay);
    clearInterval(this.speechClock);
    if (this.speaking) {
      nativeTTS()?.stop().catch(() => {});
      window.speechSynthesis?.cancel();
    }
    this.speaking = false;
    for (const a of this.players) {
      a.onended = a.ontimeupdate = a.onerror = null;
      a.pause();
      if (a.src) {
        URL.revokeObjectURL(a.src);
        a.removeAttribute('src');
        a.load();
      }
    }
    this.buffers.clear();
    this.synth.cancel('live');
  }
  pause() {
    this.stop();
    this.changed('position');
  }
  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }
  play() {
    if (!this.chunks.length || this.playing) return;
    if (this.index === this.chunks.length - 1 && this.fraction >= 1) {
      this.index = 0;
      this.fraction = 0;
    }
    this.playing = true;
    if (this.info.state === 'idle') this.warm();
    this.changed('position');
    this.run(this.epoch);
  }
  fill(epoch) {
    for (let i = this.index; i <= this.index + 6 && i < this.chunks.length; i++) {
      if (this.buffers.has(i)) continue;
      const promise = this.synth
        .sentence(
          this.doc.id,
          this.chunks[i],
          this.options,
          'live',
          i - this.index,
          () => epoch === this.epoch
        )
        .then((blob) => {
          if (epoch !== this.epoch || i < this.index) return;
          this.times[i] = Math.max(0.05, (blob.size - 44) / 48000);
          if (i === this.index + 1) this.prepare(this.players[1 - this.player], blob, i);
          return { blob };
        })
        .catch((error) => ({ error }));
      this.buffers.set(i, promise);
    }
  }
  prepare(a, blob, i) {
    if (a.src && a.dataset.chunk === String(i)) return;
    if (a.src) URL.revokeObjectURL(a.src);
    a.src = URL.createObjectURL(blob);
    a.dataset.chunk = i;
    a.load();
  }
  async run(epoch) {
    const i = this.index;
    if (epoch !== this.epoch || !this.playing) return;
    const hasFastSpeech = Boolean(nativeTTS() || (typeof window !== 'undefined' && 'speechSynthesis' in window));
    if (this.options.instant && hasFastSpeech) {
      return this.fastSpeech(epoch);
    }
    if (!this.options.instant && this.info.state !== 'ready' && hasFastSpeech) {
      if (this.info.state === 'idle') this.warm();
      this.fill(epoch);
      if (!this.bridgeNoticed) {
        this.bridgeNoticed = true;
        this.notice('Playing instantly while Kokoro AI loads in the background…');
      }
      return this.fastSpeech(epoch);
    }
    this.fill(epoch);
    this.waiting = true;
    this.changed('buffer');
    const result = await this.buffers.get(i);
    if (epoch !== this.epoch || i !== this.index) return;
    this.waiting = false;
    if (result?.error || !result?.blob) {
      this.stop();
      this.changed('position');
      this.notice('Kokoro unavailable. Try Instant voice or reload the model.');
      console.warn(result?.error);
      return;
    }
    this.retime();
    const a = this.players[this.player];
    this.prepare(a, result.blob, i);
    const next = this.buffers.get(i + 1);
    next?.then((r) => {
      if (epoch === this.epoch && i === this.index && r?.blob)
        this.prepare(this.players[1 - this.player], r.blob, i + 1);
    });
    a.playbackRate = this.options.rate;
    a.volume = this.options.volume;
    a.preservesPitch = true;
    if (this.fraction > 0) a.currentTime = this.fraction * this.times[i];
    a.ontimeupdate = () => {
      if (epoch === this.epoch && i === this.index && a.duration) {
        this.fraction = clamp(a.currentTime / a.duration, 0, 1);
        this.changed('tick');
      }
    };
    a.onended = () => this.advance(epoch);
    try {
      await a.play();
      if (epoch === this.epoch) this.changed('playing');
    } catch (e) {
      if (epoch !== this.epoch) return;
      this.pause();
      this.notice('Playback interrupted. Press Play to resume.');
    }
  }
  fastSpeech(epoch) {
    if (nativeTTS()) return this.nativeSpeech(epoch);
    return this.browserSpeech(epoch);
  }
  async nativeSpeech(epoch) {
    const i = this.index;
    const tts = nativeTTS();
    const phrase = pronounce(this.chunks[i].text, this.options.rules);
    const offset = Math.floor(this.fraction * phrase.length);
    const wordStart = phrase.lastIndexOf(' ', Math.max(0, offset - 1)) + 1;
    const text = phrase.slice(wordStart).trim() || phrase;
    this.speaking = true;
    const start = this.fraction;
    const rate = clamp(this.options.rate, 0.5, 4);
    const now = performance.now();
    this.speechClock = setInterval(() => {
      this.fraction = Math.min(0.99, start + ((performance.now() - now) * rate) / 1000 / (this.times[i] || 1));
      this.changed('tick');
    }, 140);
    this.changed('playing');
    try {
      await tts.speak({
        text,
        lang: 'en-US',
        rate,
        pitch: 1.0,
        volume: clamp(this.options.volume, 0, 1),
        category: 'ambient',
      });
      if (epoch === this.epoch) this.advance(epoch);
    } catch (e) {
      if (epoch !== this.epoch) return;
      clearInterval(this.speechClock);
      this.speaking = false;
      this.options.instant = false;
      this.notice('Native speech unavailable. Switching to Kokoro.');
      this.jump(i, true, this.fraction, false);
    }
  }
  browserSpeech(epoch) {
    const i = this.index;
    const phrase = pronounce(this.chunks[i].text, this.options.rules);
    const offset = Math.floor(this.fraction * phrase.length);
    const wordStart = phrase.lastIndexOf(' ', Math.max(0, offset - 1)) + 1;
    const text = phrase.slice(wordStart).trim() || phrase;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = this.options.rate;
    u.volume = this.options.volume;
    u.lang = 'en-US';
    const local = speechSynthesis.getVoices().find((v) => v.localService && /^en/.test(v.lang));
    if (local) u.voice = local;
    this.speaking = true;
    const start = this.fraction;
    u.onstart = () => {
      const now = performance.now();
      if (this.epoch !== epoch) return;
      this.speechClock = setInterval(() => {
        this.fraction = Math.min(0.99, start + ((performance.now() - now) * u.rate) / 1000 / this.times[i]);
        this.changed('tick');
      }, 140);
    };
    u.onend = () => {
      if (epoch === this.epoch) this.advance(epoch);
    };
    u.onerror = () => {
      if (epoch !== this.epoch) return;
      this.options.instant = false;
      this.notice('No system voice found. Switching to Kokoro.');
      this.jump(i, true, this.fraction, false);
    };
    this.utterance = u;
    speechSynthesis.speak(u);
  }
  advance(epoch) {
    if (this.epoch !== epoch) return;
    clearInterval(this.speechClock);
    this.speaking = false;
    const old = this.index;
    this.fraction = 1;
    if (old + 1 >= this.chunks.length) {
      if (this.sleep === 'chapter') this.setSleep('off');
      this.pause();
      return;
    }
    const after = pauseAfter(this.chunks, old, this.options);
    const next = () => {
      if (this.epoch !== epoch) return;
      this.buffers.delete(old);
      this.player = 1 - this.player;
      this.index++;
      this.fraction = 0;
      if (this.sleep === 'chapter' && this.chunks[this.index].heading) return this.sleepNow();
      this.changed('position');
      this.run(epoch);
    };
    if (after) this.delay = setTimeout(next, after);
    else next();
  }
  cancelExport() {
    this.exporting = null;
    this.synth.cancel('export');
  }
  async exportWav(update) {
    if (this.exporting) throw Error('An export is already running.');
    const token = (this.exporting = Symbol());
    const ok = () => this.exporting === token;
    const opts = structuredClone(this.options),
      doc = this.doc,
      chunks = this.chunks,
      mode = this.mode;
    const parts = [];
    try {
      for (let i = 0; i < chunks.length; i += 4) {
        if (!ok()) throw abort();
        const group = await Promise.all(
          chunks.slice(i, i + 4).map((s, n) => this.synth.sentence(doc.id, s, opts, 'export', 10 + n, ok))
        );
        group.forEach((blob, n) => parts.push({ blob, pause: pauseAfter(chunks, i + n, opts) }));
        update(parts.length, chunks.length);
      }
      if (!ok()) throw abort();
      const blob = await this.synth.request('export', null, { type: 'join', parts });
      if (!ok()) throw abort();
      const id = doc.id + '|' + mode + '|' + opts.voice;
      const file = {
        id,
        docId: doc.id,
        title: doc.title,
        mode,
        voice: opts.voice,
        created: Date.now(),
        blob,
      };
      await db.put('exports', id, file);
      return file;
    } finally {
      if (ok()) this.cancelExport();
    }
  }
}
