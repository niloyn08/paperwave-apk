import { voiceLabel, estimate, pauseAfter } from './audioEngine.js';
export const $ = (s) => document.querySelector(s);
export const $$ = (s) => [...document.querySelectorAll(s)];
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
export const icon = (name, size = 20) =>
  `<svg class="ico i-${name}" width="${size}" height="${size}" aria-hidden="true"><use href="assets/icons.svg#${name}"></use></svg>`;
export const button = (action, name, label, extra = '') =>
  `<button class="icon" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon(name)}</button>`;
export const menuItem = (action, name, label, extra = '') =>
  `<button class="item" data-action="${action}" ${extra}>${icon(name, 18)}${esc(label)}</button>`;
export const option = (value, label, current) =>
  `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`;
export const clock = (t) => {
  const seconds = Math.max(0, Math.floor(t || 0)),
    h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60);
  return (
    (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(seconds % 60).padStart(2, '0')
  );
};
export const lengthLabel = (t) =>
  t >= 3600
    ? Math.floor(t / 3600) + ' hr ' + Math.round((t % 3600) / 60) + ' min'
    : Math.max(1, Math.round(t / 60)) + ' min';
export const art = (n) =>
  `<span aria-hidden="true" class="art art-${n % 5}${n >= 5 ? ' classics' : ''}"><span></span></span>`;
export const modes = { full: 'Full text', quick: 'Quick summary', long: 'Long summary' };
export const progress = (ratio) =>
  `<span class="bar"><span style="width:${Math.round(100 * ratio)}%"></span></span>`;

export function describe(doc, pos, settings) {
  const chunks = doc.modes[pos?.mode || 'full'];
  let duration = 0,
    elapsed = 0;
  const index = pos?.index || 0;
  for (let i = 0; i < chunks.length; i++) {
    const t = estimate(chunks[i]),
      pause = pauseAfter(chunks, i, settings) / 1000;
    duration += t + pause;
    if (i < index) elapsed += t + pause;
    else if (i === index) elapsed += (pos?.fraction || 0) * t;
  }
  return { duration, ratio: elapsed / duration || 0 };
}

export function hero(doc, engine) {
  const section = engine.chapter;
  if (!doc) return '';
  const title = section?.title?.replace(/^chapter\s+[\w]+[ .:—–-]+/i, '');
  const subtitle =
    engine.mode === 'full' && engine.chapters.length > 1
      ? 'Chapter ' + (engine.chapters.findIndex((c) => c.i === section.i) + 1) + '<span>·</span>' + esc(title)
      : esc(engine.mode === 'full' ? doc.author || doc.format : modes[engine.mode]);
  return `<div class="hero">
    ${art(doc.cover)}
    <div class="hero-content">
      <div class="eyebrow">${icon('audio-lines', 18)}<span id="listen-label">Continue listening</span></div>
      <h2 title="${esc(doc.title)}">${esc(doc.title)}</h2>
      <div id="hero-sub" class="hero-sub">${subtitle}</div>
      <div class="hero-track">${progress(0)}<span id="hero-percent"></span><span class="hero-left"></span></div>
      <div class="hero-actions"><button data-action="play" id="resume" class="primary">${icon('play', 17)}Resume</button>
        <button data-action="reader" class="ghost">${icon('book-open', 18)}Open reader</button></div>
    </div></div>`;
}

export function card(doc, { duration, ratio }, list) {
  const percent = Math.round(ratio * 100);
  return `<article class="card ${list ? 'row' : ''}" data-doc="${doc.id}">
    <div class="thumbnail">${art(doc.cover)}
      <button class="card-play" data-action="play-doc" aria-label="Play ${esc(doc.title)}">${icon('play', 18)}</button>
      ${doc.fav ? `<span class="star">${icon('heart', 15)}</span>` : ''}
    </div>
    <div class="card-body">
      <div class="card-heading"><h3><button data-action="read-doc" title="${esc(doc.title)}">${esc(doc.title)}</button></h3>
      ${button('doc-menu', 'ellipsis', 'Document options')}</div>
      <p>${esc(doc.author || doc.format + ' · ' + (doc.folder || 'My Library'))}</p>
      <div class="card-meta">${icon('headphones', 15)}${lengthLabel(duration)}
        <span class="percent">${percent ? percent + '%' : ratio ? '&lt;1%' : 'Not started'}</span></div>
      ${progress(ratio)}
    </div></article>`;
}

export function toolbar(label, count, sort, list, showViews = true) {
  return `<h2>${esc(label)}</h2><span class="count">${count}</span><span class="spacer"></span>
    ${
      showViews
        ? `<label class="sort">${icon('arrow-up-down', 16)}
      <select id="sort" aria-label="Sort documents">${['Recently added', 'Last played', 'Title A–Z', 'Duration'].map((s) => option(s, s, sort)).join('')}</select>${icon('chevron-down', 14)}</label>
      <div class="segmented">${button('grid', 'layout-grid', 'Grid view', 'aria-pressed="' + !list + '"')}${button('list', 'list', 'List view', 'aria-pressed="' + list + '"')}</div>`
        : ''
    }`;
}

export function nowPlaying(doc, sub) {
  return doc
    ? `<button data-action="reader" class="current">${art(doc.cover)}<span><b>${esc(doc.title)}</b><small id="now-sub">${esc(sub)}</small></span></button>
    ${button('favorite', 'heart', doc.fav ? 'Remove from favorites' : 'Add to favorites', 'aria-pressed="' + !!doc.fav + '" data-id="' + doc.id + '"')}`
    : '';
}

export function readerHeader(doc, engine) {
  const n = engine.chunks.length;
  return `<div class="reader-title"><div class="eyebrow">${esc(doc.author || doc.format)}</div><h1>${esc(doc.title)}</h1>
    <p>${modes[engine.mode]} <span>·</span> ${lengthLabel(engine.duration)} <span>·</span> ${n} ${n === 1 ? 'passage' : 'passages'}</p></div>`;
}

// Annotations refer to source sentence and character offsets across all modes.
export function renderPassages(chunks, notes) {
  const bySource = new Map();
  for (const note of notes)
    for (const part of note.parts) {
      const spans = bySource.get(part.source) || [];
      spans.push({ ...part, color: note.color, note: note.note });
      bySource.set(part.source, spans);
    }
  let html = '',
    tag;
  chunks.forEach((s, i) => {
    if (s.para !== chunks[i - 1]?.para) {
      if (tag) html += '</' + tag + '>';
      tag = s.heading ? 'h2' : 'p';
      html += '<' + tag + '>';
    } else html += ' ';
    let text = '',
      at = 0;
    const spans = bySource.get(s.source) || [];
    for (const part of spans.sort((a, b) => a.start - b.start)) {
      if (part.end <= at) continue;
      text += esc(s.text.slice(at, Math.max(part.start, at)));
      text +=
        '<mark class="mark-' +
        part.color +
        '" title="' +
        esc(part.note) +
        '">' +
        esc(s.text.slice(Math.max(part.start, at), part.end)) +
        '</mark>';
      at = part.end;
    }
    html += '<span class="passage" data-index="' + i + '">' + text + esc(s.text.slice(at)) + '</span>';
  });
  return html + (tag ? '</' + tag + '>' : '');
}
let lastPassage = null;
export function syncText(i, fraction) {
  const passage = $('#article [data-index="' + i + '"]');
  if (!passage) return;
  if (lastPassage !== passage) {
    lastPassage?.classList.remove('active');
    lastPassage?.querySelectorAll('b').forEach((b) => b.replaceWith(b.textContent));
    lastPassage?.normalize();
    lastPassage = passage;
    passage.classList.add('active');
    const walker = document.createTreeWalker(passage, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const t of nodes) {
      const words = t.textContent.split(/(\s+)/g);
      t.replaceWith(
        ...words.map((w) => {
          if (!w.trim()) return w;
          const b = document.createElement('b');
          b.textContent = w;
          return b;
        })
      );
    }
  }
  const words = passage.querySelectorAll('b');
  const idx = Math.min(words.length - 1, Math.floor(fraction * words.length));
  words.forEach((w, j) => w.classList.toggle('word', j === idx));
}
export function notesList(list, docs) {
  return list
    .map(
      (n) => `<article data-id="${n.id}" class="entry note mark-${n.color}">
    <div><small>${esc(docs.find((d) => d.id === n.docId)?.title)}</small>
    <button class="quote" data-action="open-note">${esc(n.quote)}</button><p>${esc(n.note)}</p></div>
    ${button('edit-note', 'pencil', 'Edit note')}${button('delete-note', 'trash-2', 'Remove highlight')}</article>`
    )
    .join('');
}
export function downloadsList(list) {
  return list
    .map(
      (f) => `<article class="entry" data-id="${f.id}">${icon('audio-lines', 24)}
    <div><button data-action="open-export"><strong>${esc(f.title)}</strong></button>
    <p>${modes[f.mode]} · ${esc(voiceLabel(f.voice))} · ${clock((f.blob.size - 44) / 48000)} · ${(f.blob.size / 1048576).toFixed(1)} MB</p>
    <audio controls preload="none" src="${URL.createObjectURL(f.blob)}"></audio></div>
    ${button('save-file', 'download', 'Download WAV')}${button('delete-file', 'trash-2', 'Delete audio')}</article>`
    )
    .join('');
}
export function empty(name, title, text, act, label) {
  return `<div class="empty">${icon(name, 35)}<h2>${esc(title)}</h2><p>${esc(text)}</p>${act ? `<button data-action="${act}" class="secondary">${esc(label)}</button>` : ''}</div>`;
}
export function slider(id, label, value, min, max, step, unit = '') {
  return `<label class="slider"><span>${esc(label)}<output id="${id}-out">${value}${unit}</output></span>
    <input data-unit="${unit}" type="range" value="${value}" id="${id}" min="${min}" max="${max}" step="${step}"></label>`;
}
export function toggle(key, label, value, hint = '') {
  return `<label class="toggle"><span>${esc(label)}${hint ? '<small>' + esc(hint) + '</small>' : ''}</span><input type="checkbox" id="${key}" ${value ? 'checked' : ''}></label>`;
}
