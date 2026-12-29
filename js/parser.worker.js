import { processText } from './cleaner.js';
import { library } from './resources.js';

const dom = () => library('worker.js', 'linkedom@0.18.15/worker.js');
const xml = async (source) => new (await dom()).DOMParser().parseFromString(source, 'text/xml');
const list = (parent, tag) => Array.from(parent.getElementsByTagName(tag));
const cleanLine = (s) => s.replace(/\s+/g, ' ').trim();

async function html(source, article = false) {
  const doc = new (await dom()).DOMParser().parseFromString(
    '<html><body>' + source + '</body></html>',
    'text/html'
  );
  const title = cleanLine(doc.querySelector('title')?.textContent || '');
  doc
    .querySelectorAll(
      'script,style,noscript,svg,nav,aside,head,footer,form,iframe,button,dialog,[hidden],[aria-hidden=true]'
    )
    .forEach((n) => n.remove());
  const root = (article && (doc.querySelector('article') || doc.querySelector('main'))) || doc;
  function walk(node) {
    if (node.nodeType === 3) return node.textContent.replace(/[\t\n\r ]+/g, ' ');
    const tag = node.localName;
    if (tag === 'br') return '\n';
    if (tag === 'img')
      return node.getAttribute('alt') ? ' Illustration: ' + node.getAttribute('alt') + '. ' : '';
    if (tag === 'pre') return '\n\x60\x60\x60\n' + node.textContent + '\n\x60\x60\x60\n';
    if (tag === 'table')
      return (
        '\n' +
        Array.from(node.querySelectorAll('tr'))
          .map(
            (tr) =>
              '| ' +
              Array.from(tr.querySelectorAll('th,td'), (td) => cleanLine(td.textContent)).join(' | ') +
              ' |'
          )
          .join('\n') +
        '\n'
      );
    if (/^h[1-6]$/.test(tag)) return '\n# ' + cleanLine(node.textContent) + '\n';
    const inner = Array.from(node.childNodes || [], walk).join('');
    return /^(p|li|div|section|header|blockquote|figcaption|dt|dd|article)$/.test(tag)
      ? '\n' + inner + '\n'
      : inner;
  }
  return {
    title,
    raw: walk(root)
      .replace(/\n\s*\n/g, '\n')
      .trim(),
  };
}
async function unzip(file) {
  await library('jszip.min.js', 'jszip@3.10.1/dist/jszip.min.js');
  const archive = await self.JSZip.loadAsync(await file.arrayBuffer());
  const size = Object.values(archive.files).reduce((n, f) => n + (f._data?.uncompressedSize || 0), 0);
  if (size > 600 * 1024 * 1024)
    throw Error('Archive exceeds 600 MB when expanded. Split it into smaller files.');
  return archive;
}
async function epub(file) {
  const zip = await unzip(file);
  const read = async (path) => {
    const f = zip.file(path);
    if (!f) throw Error('EPUB entry missing: ' + path);
    return f.async('text');
  };
  const container = await xml(await read('META-INF/container.xml'));
  const path = container.querySelector('rootfile')?.getAttribute('full-path');
  if (!path) throw Error('Invalid EPUB: missing rootfile.');
  const opf = await xml(await read(path));
  const title = list(opf, 'dc:title')[0]?.textContent;
  const items = new Map(list(opf, 'item').map((el) => [el.getAttribute('id'), el.getAttribute('href')]));
  const chapters = [];
  for (const ref of list(opf, 'itemref')) {
    const name = items.get(ref.getAttribute('idref'));
    if (!name) continue;
    const url = new URL(name, 'https://book.invalid/' + path);
    const page = await html(await read(decodeURIComponent(url.pathname.slice(1))));
    if (!page.raw) continue;
    const heading = page.raw.startsWith('# ')
      ? ''
      : '# ' + (page.title || 'Chapter ' + (chapters.length + 1)) + '\n';
    chapters.push(heading + page.raw);
  }
  return { title, raw: chapters.join('\n') };
}
async function pptx(file) {
  const zip = await unzip(file);
  const slides = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const chapters = [];
  for (const name of slides) {
    const slide = await xml(await zip.file(name).async('text'));
    const paras = list(slide, 'a:p')
      .map((p) =>
        list(p, 'a:t')
          .map((t) => t.textContent)
          .join('')
          .trim()
      )
      .filter(Boolean);
    if (paras.length) chapters.push('# Slide ' + (chapters.length + 1) + ' — ' + paras.join('\n'));
  }
  return { raw: chapters.join('\n') };
}
async function docx(file) {
  await library('mammoth.browser.min.js', 'mammoth@1.10.0/mammoth.browser.min.js');
  self.DOMParser ??= (await dom()).DOMParser;
  const converted = await self.mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      convertImage: self.mammoth.images.imgElement(async () => ({ src: '' })),
    }
  );
  return html(converted.value);
}

// Group fragments into visual lines, locate a persistent central gutter, and
// flush each pair of columns before any full-width title or footer.
function pageText(items, width) {
  const rows = [];
  const fragments = items
    .filter((it) => it.str?.trim())
    .map((it) => ({
      x: it.transform[4],
      y: it.transform[5],
      right: it.transform[4] + it.width,
      h: Math.abs(it.height) || Math.abs(it.transform[3]) || 10,
      str: it.str,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  if (!fragments.length) return '';
  const height = fragments.map((i) => i.h).sort((a, b) => a - b)[Math.floor(fragments.length / 2)];
  for (const f of fragments) {
    let row = rows.at(-1);
    if (!row || Math.abs(row.y - f.y) > height * 0.38) {
      row = { y: f.y, parts: [] };
      rows.push(row);
    }
    row.parts.push(f);
  }
  for (const row of rows) row.parts.sort((a, b) => a.x - b.x);
  let gutter = width / 2,
    best = -Infinity;
  for (let x = width * 0.39; x <= width * 0.61; x += width * 0.01) {
    let score = 0;
    for (const { parts } of rows) {
      if (parts.some((f) => f.x < x + 3 && f.right > x - 3)) score -= 2;
      else if (parts[0].x < x && parts.at(-1).right > x) score += 1;
      else if (Math.abs(parts[0].x - x) < width * 0.06) score += 0.45;
    }
    score -= Math.abs(x / width - 0.5);
    if (score > best) {
      best = score;
      gutter = x;
    }
  }
  const tabular = rows.filter(
    ({ parts }) => parts.filter((part, i) => i && part.x - parts[i - 1].right > height * 1.8).length >= 2
  ).length;
  const column =
    tabular < Math.max(2, rows.length * 0.3) &&
    best >= Math.max(1, rows.length * 0.08) &&
    rows.filter((r) => r.parts.some((p) => p.x < gutter)).length >= 2;
  let left = [],
    right = [],
    out = [];
  function line(parts, y) {
    let text = '',
      cells = 1;
    parts.forEach((p, i) => {
      const gap = i ? p.x - parts[i - 1].right : 0;
      if (gap > height * 1.8) {
        text += '\t';
        cells++;
      } else if (gap > height * 0.13) text += ' ';
      text += p.str;
    });
    const heading = parts[0].h > height * 1.18 && text.length < 120;
    return { y, text: (heading ? '# ' : '') + text, heading, cells, x: parts[0].x };
  }
  function flush() {
    out.push(...left, ...right);
    left = [];
    right = [];
  }
  for (const { parts, y } of rows) {
    if (!column || parts.some((f) => f.x < gutter && f.right > gutter)) {
      flush();
      out.push(line(parts, y));
      continue;
    }
    const a = parts.filter((p) => p.x < gutter),
      b = parts.filter((p) => p.x >= gutter);
    if (a.length) left.push(line(a, y));
    if (b.length) right.push(line(b, y));
  }
  flush();
  let text = '';
  out.forEach((r, i) => {
    const prev = out[i - 1];
    const merge =
      prev &&
      !r.heading &&
      !prev.heading &&
      prev.cells === 1 &&
      r.cells === 1 &&
      prev.y > r.y &&
      prev.y - r.y < height * 1.65 &&
      Math.abs(r.x - prev.x) < height * 1.4 &&
      !/[.!?:]$/.test(prev.text) &&
      prev.text.length > 25;
    if (merge && text.endsWith('-')) text = text.slice(0, -1);
    else text += merge ? ' ' : '\n';
    text += r.text;
  });
  return text.trim();
}
async function pdf(file) {
  const pdfjs = await library('pdf.min.mjs', 'pdfjs-dist@4.10.38/build/pdf.min.mjs');
  self.pdfjsWorker = await library('pdf.worker.min.mjs', 'pdfjs-dist@4.10.38/build/pdf.worker.min.mjs');
  const source = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    disableFontFace: true,
    isEvalSupported: false,
    useSystemFonts: true,
    verbosity: 0,
  }).promise;
  try {
    const pages = [];
    for (let i = 1; i <= source.numPages; i++) {
      const page = await source.getPage(i);
      const { items } = await page.getTextContent();
      pages.push(pageText(items, page.getViewport({ scale: 1 }).width));
      page.cleanup();
    }
    return { raw: pages.join('\f') };
  } finally {
    await source.destroy();
  }
}
async function parse(file, ext) {
  switch (ext) {
    case 'pdf':
      return pdf(file);
    case 'epub':
      return epub(file);
    case 'docx':
      return docx(file);
    case 'pptx':
      return pptx(file);
    case 'htm':
    case 'html':
      return html(await file.text(), true);
    case 'md':
    case 'markdown': {
      const { marked } = await library('marked.esm.js', 'marked@15.0.12/lib/marked.esm.js');
      return html(marked.parse(await file.text()));
    }
    case 'txt':
      return { raw: await file.text() };
    default:
      throw Error('Unsupported file. Choose PDF, EPUB, DOCX, PPTX, Markdown, HTML or text.');
  }
}
async function ingest({ file, url, raw, title, format }) {
  if (url) {
    try {
      const address = new URL(url);
      if (!/^https?:$/.test(address.protocol)) throw Error();
      const res = await fetch(address, { credentials: 'omit', signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw Error();
      const type = res.headers.get('content-type') || '';
      const name = address.pathname.split('/').pop();
      format = /pdf/.test(type) ? 'pdf' : /html/.test(type) ? 'html' : name?.split('.').pop()?.toLowerCase();
      if (!['pdf', 'epub', 'docx', 'pptx', 'md', 'html', 'txt'].includes(format)) format = 'txt';
      file = new File([await res.blob()], name || address.hostname);
    } catch {
      throw Error('This URL could not be read directly. Open the page and paste its text instead.');
    }
  }
  if (file) {
    const ext = format || file.name.split('.').pop().toLowerCase();
    const parsed = await parse(file, ext);
    return {
      raw: parsed.raw,
      format: url && ext === 'html' ? 'WEB' : ext.toUpperCase(),
      title: title || parsed.title || file.name.replace(/\.[^.]+$/, '') || 'Untitled',
    };
  }
  return {
    raw,
    format: format || 'TXT',
    title: title || raw.trim().split('\n')[0].slice(0, 60) || 'Untitled',
  };
}
self.onmessage = async ({ data }) => {
  try {
    const doc = await ingest(data);
    postMessage({ id: data.id, doc: { ...doc, modes: processText(doc.raw, data.cleaning) } });
  } catch (e) {
    postMessage({ id: data.id, error: e.message || String(e) });
  }
};
