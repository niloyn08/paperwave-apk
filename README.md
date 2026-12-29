# Paperwave

A local document reader and audiobook player built with HTML, CSS, ES modules, IndexedDB and dedicated browser workers. No build, account, backend application, API key or subscription is required.

## Launch

In the directory containing `index.html`, run one command.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). On systems where Python is named `python3`, use that name. With Node installed, `npx serve .` is another option.

Use a modern Chrome or Edge release first. A static HTTPS host also works. Preserve the directory layout, serve `.mjs` as JavaScript and `.wasm` as `application/wasm`. ES module workers need HTTP or HTTPS. Double-clicking the HTML file skips the required server origin.

## Text handoff edition

Extract all the source files before serving. Internet access is needed for fonts, parsers and AI narration on first use. JS modules and fonts load from jsDelivr. The Kokoro q8 model (about 92 MB) and voice files come from Hugging Face. The WASM engine is about 22 MB. Pasted text and TXT work offline after the shell is cached.

This edition substitutes SVG art and a scalable app icon, shortens seven samples and omits pre-recorded audio. It includes no model weights or other vendor binaries. Optionally run "python tools/fetch_assets.py" before first launch to download the libraries, runtime, model and 28 voices into vendor/ and prefer local copies. Allow about 145 MB disk space. Use a fresh port after changing editions to avoid stale caches. See NOTICE.md for sources and supply dependency licenses before redistributing downloaded assets.

## First listen

1. Choose **Resume** for an original short essay narrated by Librarian F. Allow time for the first model download. The sample favorites and positions are illustrative. Remove all eight samples under **Settings → Storage & samples**.
2. Use **Add document**, drag files onto the page, paste text or import a public URL. Select a folder for a batch. When a website blocks cross-origin access, use the paste tab. There is no scraping proxy.
3. Open a document. Pick **Full text**, **Quick summary** or **Long summary**. The extractive summaries keep about 10% or 30% of non-heading sentences, ranked by TF-IDF and returned in source order. Very short documents can produce identical summaries.
4. Click a sentence to play it. **Go back** returns to the prior jump position. Scroll manually to suspend automatic following, then use **Follow playback** to rejoin. Select text for a colored highlight, note, word lookup or optional contextual explanation.
5. Choose the voice button in the dock or **Settings → Voice & engine**. Narrow screens group controls under the three-dot menus. **Instant voice** uses Web Speech while Kokoro loads. Switch it off to return to the selected AI voice. Web Speech availability, latency, pitch and speed limits depend on the OS.
6. The reader’s download button generates the entire selected listening mode. A WAV download starts at completion and a second copy is saved in **Downloads**. If the browser blocks automatic file downloads, save it again from there. Leave the tab open until generation finishes. Avoid changing voices or pronunciation rules during generation, which cancels the current export.

| Shortcut | Action |
| --- | --- |
| Space | Play or pause |
| Left / right | Back 15 seconds / forward 30 seconds |
| Up / down | Change playback rate by 0.05× |
| / | Search the library |
| Escape | Close a dialog or return to the library |

## Speech and timing

- The TTS worker uses [kokoro-js 1.2.1](https://www.npmjs.com/package/kokoro-js/v/1.2.1) and [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) with `dtype: "q8"`. Librarian F is a local preset for `af_heart` at 0.97 synthesis speed. Warm, British Calm, Studio Clear and Soft Academic follow, then all 28 voices supported by the English JS engine.
- WebGPU needs a secure context, recent drivers, browser graphics acceleration and an available adapter in a dedicated worker. Check `chrome://gpu` or `edge://gpu`. Unsupported initialization or inference falls back to WASM. The engine indicator reflects the selected path.
- The worker prioritizes the active passage. The player requests up to four following passages, uses a 32-entry memory cache plus IndexedDB, and preloads the next HTML audio element. Voice changes invalidate pending playback immediately. An already-running ONNX operation may finish before the new voice starts. Generation speed varies by hardware. Uncached speech can pause between passages on CPU or at high playback rates.
- Playback rate is 0.50× to 4.00× with pitch preservation on supported HTML audio players. Word cues, total duration and seeking through unsynthesized text use estimates. The player refines duration as it receives actual audio. Paragraph and heading pauses are configurable.
- WAV export reuses cached passages and renders missing ones in batches of four using the same prioritized worker. PCM is mono, 24 kHz and 16-bit, with configured pauses and the narrator’s natural pace. Dock rate and volume affect live playback. Expect about 173 MB per hour before cached sentences. Available memory, site quota and the 4 GB WAV format limit constrain long exports. Split large books into smaller files if necessary.

## Import and cleanup

The parser worker handles text-layer PDF, unencrypted EPUB, DOCX, PPTX, Markdown, HTML and TXT. It uses PDF.js visual rows and gutter detection, EPUB spine order, Mammoth, slide XML, Marked and a worker-safe DOM parser. It never inserts imported markup into the visible document. PDF columns, headings, repeated edges, table boundaries and math conversion use heuristics. Scans require OCR elsewhere. Password-protected documents, DRM, JS-rendered pages and some complex layouts may need text pasted directly.

**Settings → Text cleaning** controls page numbers, recurring headers, citations, bibliography tails, links, boilerplate, mathematical notation, tables and code. Disabling table or code summaries reads their contents. Changes reprocess the active transcript and set defaults for future imports. Check existing highlights after major changes to sentence boundaries. The pronunciation dictionary modifies speech only. For pasted text, start a heading with `# ` to explicitly mark a chapter.

## Offline use and privacy

- On localhost or HTTPS, wait for the initial app load and play a sentence with each voice you plan to use. The service worker stores the shell and artwork, then caches loaded CDN files on subsequent visits. Transformers.js and Kokoro use the Cache API for weights and voice data. In a supported browser, use **Install app** or the browser’s install menu. On iOS, use **Share → Add to Home Screen**.
- Use the same browser profile, scheme, hostname and port. Libraries do not move between origins. A hosted preview may require a connection for authentication. For disconnected use, a local static server with the optional downloads is the most reliable choice.
- IndexedDB holds extracted text, summaries, progress, notes, rules, settings and audio. Site storage may be evicted, especially in private browsing. Clearing site data erases the library. Download important audio to a normal file. **Clear cached sentences** keeps transcripts and completed exports.
- Ordinary Kokoro synthesis and summarization process text on the device. Importing a URL contacts that site. **Look up word** sends the selected word to [Free Dictionary API](https://dictionaryapi.dev/) and caches successful results. Offline lookup shows a cached definition, pronunciation if available and the source sentence. Web Speech can use a remote system voice.
- Optional chat is off by default. Under **Settings → Optional AI connection**, supply an OpenAI-compatible base URL and model. For Ollama, run a local model and use `http://localhost:11434/v1` with its installed model tag. Allow only the app’s origin in the endpoint’s CORS policy. The app appends `/chat/completions`. Remote endpoints require HTTPS. A personal key, if entered, stays in the current tab’s memory. Each explicit question sends the question and up to 12,000 characters of selected transcript excerpts to the configured endpoint. Check the endpoint’s privacy and pricing before enabling it.

## Source and checks

| File | Responsibility |
| --- | --- |
| `index.html`, `styles/main.css`, `js/ui.js` | Responsive shell, library, reader, typography, controls and selection UI |
| `js/app.js`, `js/db.js` | Events, imports, optional connections and IndexedDB |
| `js/parser.worker.js`, `js/cleaner.js` | Format parsing, cleanup, sentence splitting, summarization and pronunciation rules |
| `js/tts.worker.js`, `js/audioEngine.js` | Backend selection, synthesis queue, caching, playback and WAV assembly |
| `js/resources.js` | Bundled or CDN-first module resolution |
| `manifest.json`, `sw.js` | Installation and offline caching |
| `assets/`, `vendor/` | SVG assets, samples, license and optional downloads |

Run `node --test tests/cleaner.test.mjs` with Node 22.12 or newer for the dependency-free regression checks. For deployment updates, bump the shell version in `sw.js`. See [NOTICE.md](NOTICE.md) for credits and dependency sources.
