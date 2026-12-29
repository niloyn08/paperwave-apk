export const defaultCleaning = {
  pages: true,
  headers: true,
  citations: true,
  references: true,
  links: true,
  boilerplate: true,
  math: true,
  code: true,
  tables: true,
};
export const defaultDictionary = [
  ['GPU', 'G P U'],
  ['API', 'A P I'],
  ['SQL', 'sequel'],
  ['et al.', 'and others'],
  ['i.e.', 'that is'],
  ['e.g.', 'for example'],
  ['PDF', 'P D F'],
  ['AI', 'A I'],
];

const escapePattern = (s) => s.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&');
export function pronounce(text, rules) {
  for (const [find, say] of rules) {
    if (!find.trim()) continue;
    const re = new RegExp('(?<![\\p{L}\\p{N}])' + escapePattern(find.trim()) + '(?![\\p{L}\\p{N}])', 'giu');
    text = text.replace(re, () => say);
  }
  return text;
}
const operators = {
  '!=': 'not equal to',
  '≠': 'not equal to',
  '<=': 'less than or equal to',
  '>=': 'greater than or equal to',
  '≤': 'less than or equal to',
  '≥': 'greater than or equal to',
  '<': 'less than',
  '>': 'greater than',
  '=': 'equals',
  '±': 'plus or minus',
  '≈': 'approximately',
  '×': 'times',
  '÷': 'divided by',
  '∑': 'sum of',
  π: 'pi',
  α: 'alpha',
  β: 'beta',
  Δ: 'delta',
  '∞': 'infinity',
  '√': 'square root of',
  '→': 'leads to',
};
function speakMath(text) {
  return text
    .replace(/\\(?:\[|\]|\(|\))|\$\$?/g, (v, i) => (v === '$' && /\d/.test(text[i + 1]) ? '$' : ''))
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1 divided by $2')
    .replace(/\\sqrt\{([^{}]+)\}/g, 'square root of $1')
    .replace(
      /\\(neq|leq|geq|times|cdot|pm|approx|sum|infty)\b/g,
      (_, k) =>
        ({
          neq: '≠',
          leq: '≤',
          geq: '≥',
          times: '×',
          cdot: '×',
          pm: '±',
          approx: '≈',
          sum: '∑',
          infty: '∞',
        })[k]
    )
    .replace(/\\([a-zA-Z]+)/g, ' $1 ')
    .replace(/(?:\^\{?2\}?(?!\d)|²)/g, ' squared')
    .replace(/(?:\^\{?3\}?(?!\d)|³)/g, ' cubed')
    .replace(/\^/g, ' to the power of ')
    .replace(/[{}]/g, ' ')
    .replace(/!=|<=|>=|[≠≤≥<>=±≈×÷∑παβΔ∞√→]/g, (v) => ' ' + operators[v] + ' ');
}
const sentenceSplitter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', { granularity: 'sentence' }) : null;
function* split(text) {
  const seg = sentenceSplitter ? sentenceSplitter.segment(text) : text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
  let pending = '';
  for (const part of seg) {
    let rest = (pending + (part.segment ?? part)).trim();
    pending = '';
    if (rest.length < 150 && /\b(?:Mr|Ms|Dr|Prof|et al|e\.g|i\.e)\.$/i.test(rest)) {
      pending = rest + ' ';
      continue;
    }
    while (rest.length > 230) {
      let i = rest.slice(0, 225).search(/[,;:]\s+[^,;:]{0,56}$/);
      if (i !== -1) i++;
      else i = rest.lastIndexOf(' ', 220);
      if (i < 80) i = 220;
      yield rest.slice(0, i).trim();
      rest = rest.slice(i).trim();
    }
    if (rest) yield rest;
  }
  if (pending) yield pending.trim();
}

function normalizePages(text, c) {
  const pages = text
    .replace(/\r/g, '')
    .split('\f')
    .map((p) => p.trim().split('\n'));
  const key = (s) => s.toLowerCase().replace(/\d+/g, '#').trim();
  const counts = new Map();
  if (c.headers && pages.length > 1) {
    for (const lines of pages) {
      const edges = new Set([...lines.slice(0, 2), ...lines.slice(-2)].map(key));
      for (const k of edges)
        if (k && k.length < 120 && !/[.!?]$/.test(k)) counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return pages
    .flatMap((lines) =>
      lines.filter((line, i) => {
        if (/^\s*[-–—]?\s*(?:page\s+)?\d+(?:\s*(?:of|\/)\s*\d+)?\s*[-–—]?\s*$/i.test(line)) return !c.pages;
        return (
          (i >= 2 && i < lines.length - 2) || !(counts.get(key(line)) >= Math.max(2, pages.length * 0.45))
        );
      })
    )
    .join('\n');
}
function simplifyBlocks(text, c) {
  return text
    .replace(/(?:\x60{3}|~~~)[^\n]*\n([\s\S]*?)(?:\x60{3}|~~~|$)/g, (_, body) =>
      c.code
        ? '\nCode example with ' +
          body.trim().split('\n').length +
          (body.trim().includes('\n') ? ' lines.\n' : ' line.\n')
        : '\n' + body + '\n'
    )
    .replace(/(?:^.*(?:\|.*\||\t.*\t).*(?:\n|$)){2,}/gm, (block) => {
      const rows = block
        .trim()
        .split('\n')
        .filter((s) => !/^[\s|:-]+$/.test(s));
      if (!rows.length) return '\n';
      const cells = rows.map((row) =>
        row
          .split(/[|\t]/)
          .map((s) => s.trim())
          .filter(Boolean)
      );
      if (c.tables)
        return '\nTable with ' + rows.length + ' rows covering ' + cells[0].slice(0, 5).join(', ') + '.\n';
      return '\n' + cells.map((r) => r.join(', ') + '.').join('\n') + '\n';
    });
}

export function clean(raw, flags = defaultCleaning) {
  const c = { ...defaultCleaning, ...flags };
  const text = simplifyBlocks(normalizePages(raw, c), c);
  const out = [];
  let para = 0;
  for (let line of text.split('\n')) {
    line = line.trim();
    if (!line) continue;
    if (
      c.references &&
      /^(?:#{1,6}\s*)?(?:\d+\.?\s*)?(?:references|works cited|bibliography|literature cited|reference list)[:.]?$/i.test(
        line
      )
    )
      break;
    if (
      c.boilerplate &&
      /^(?:accept (?:all )?cookies|cookie (?:notice|policy)|skip to (?:main )?content|all rights reserved|copyright ©|© \d|subscribe (?:now|to)|privacy policy|advertisement|sign up for|share this article)\b/i.test(
        line
      )
    )
      continue;
    if (c.citations)
      line = line
        .replace(/\[\d+(?:\s*[,;–-]\s*\d+)*\]/g, '')
        .replace(
          /\((?:[A-Z][\p{L}'-]+(?:\s+(?:et al\.?|& [\p{L}'-]+|and [\p{L}'-]+))?,?\s*(?:19|20)\d{2}[a-z]?(?:;\s*)?)+\)/gu,
          ''
        );
    if (c.links) line = line.replace(/(?:https?:\/\/|www\.)[^\s]+/gi, '');
    const heading =
      /^#{1,6}\s+/.test(line) ||
      (line.length < 96 &&
        (/^(?:chapter|part|section|book|slide)\s+[\wIVX]+(?:[.: —–-]|$)/i.test(line) ||
          /^(abstract|introduction|background|methods|results|discussion|conclusion|summary|preface|contents|epilogue|prologue|acknowledgments)$/i.test(
            line
          ) ||
          /^[A-Z][ A-Z,\d'-]{4,}$/.test(line) ||
          /^(?:[A-Z][a-z]+(?:[ -](?:and|of|a|for|the|to|in|with))?[ -]){1,7}[A-Z][a-z]+$/.test(line) ||
          /^\d+(?:\.\d+)*\.?\s+[A-Z][^.!?]+$/.test(line)));
    line = line.replace(/^#{1,6}\s+/, '').replace(/^\s*[-•*]\s+/, '');
    if (c.math) line = speakMath(line);
    line = line
      .replace(/\s+([.,!?])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    if (!/[\p{L}\p{N}]/u.test(line)) continue;
    for (const content of split(line)) {
      out.push({ text: content, heading: heading && out.at(-1)?.para !== para, para, source: out.length });
    }
    para++;
  }
  if (!out.length)
    throw Error(
      'No readable text found. Try pasting the text or changing the cleaning options. Scans require OCR first.'
    );
  return out;
}

// Sparse TF-IDF centroid scoring with a length correction. Restore source order.
const stop = new Set(
  'a about above after all an and are as at be been but by can do for from had has have he her his how i if in into is it its may more most no not of on one or our out she so than that the their them then there these they this to up us was we were what when which while will with would you your'.split(
    ' '
  )
);
export function summarize(chunks, ratio) {
  const rows = chunks.filter((s) => !s.heading);
  if (rows.length < 2) return chunks;
  const df = new Map(),
    total = new Map();
  const vectors = rows.map((s) => {
    const v = new Map();
    for (const word of s.text.toLowerCase().match(/[\p{L}\d]{2,}/gu) || []) {
      if (stop.has(word)) continue;
      v.set(word, (v.get(word) || 0) + 1);
      total.set(word, (total.get(word) || 0) + 1);
    }
    for (const term of v.keys()) df.set(term, (df.get(term) || 0) + 1);
    return v;
  });
  const ranked = rows.map((sentence, i) => {
    let sum = 0,
      len = 0;
    for (const [term, n] of vectors[i]) {
      const idf = 1 + Math.log((rows.length + 1) / (1 + df.get(term)));
      const tf = (1 + Math.log(n)) * idf;
      sum += tf * (total.get(term) - n + 0.25) * idf;
      len += tf * tf;
    }
    return { sentence, score: sum / Math.sqrt(len || 1) + (i === 0 ? 1 : 0) };
  });
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.round(rows.length * ratio)))
    .map((r) => r.sentence)
    .sort((a, b) => a.source - b.source);
}

export function processText(raw, flags) {
  const full = clean(raw, flags);
  return { full, quick: summarize(full, 0.1), long: summarize(full, 0.3) };
}
