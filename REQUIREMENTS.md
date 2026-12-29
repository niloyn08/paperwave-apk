# Role & Objective
Act as a Principal Frontend Systems Engineer and Web Audio Specialist. Build a complete, 100% free, zero-API-key, client-side **Paper2Audio-inspired Document-to-Audio Web App (PWA)** using modern **HTML5, CSS3, and Vanilla JavaScript (ES Modules)**.

The app must replicate the core workflow and features of Paper2Audio—supporting documents, smart clutter removal, synced reader view, high-speed streaming AI text-to-speech, and offline saving—while running completely free in the browser using **Kokoro-82M (`kokoro-js` via WebGPU/WASM)** with a featured **"Librarian F"** narrator preset and ultra-fast streaming playback.

---

# Technical Architecture & Hard Constraints
- **Stack:** Pure HTML5, CSS3, and modular ES6+ JavaScript (no paid APIs, no required backend server, no subscription keys). Load open-source libraries via reliable ES module CDNs (`esm.sh` / `jsdelivr`) with graceful fallbacks.
- **Zero UI Freezing:** All TTS inference and heavy document parsing MUST run inside dedicated **Web Workers** (`tts.worker.js`, `parser.worker.js`).
- **Storage & Offline Persistence:** Use **IndexedDB** (`idb` or native wrapper) to persist the user's document library, cleaned transcripts, reading progress, highlights/notes, pronunciation rules, and cached audio blobs.
- **Serving Note:** Structure the project so it runs immediately via any static server (`npx serve .` or `python -m http.server 8000`) and include a clean `README.md` with one-command launch instructions.

---

# Core Feature Specification (Full Paper2Audio Free Parity)

## 1. Multi-Format Document Ingestion
Support drag-and-drop, file picker, URL import (via CORS-safe reader mode or clean paste fallback), and direct copy-paste text input for:
- **PDF** (`pdfjs-dist` with multi-column reading order detection)
- **EPUB** (`jszip` + OPF/XHTML chapter parser)
- **DOCX** (`mammoth.browser.min.js`)
- **PPTX** (`jszip` + slide XML text extractor)
- **Markdown (`.md`), HTML (`.html`), and Plain Text (`.txt`)**
- **Batch Upload Queue:** Allow uploading multiple files/chapters at once into a folder/book series.

## 2. Smart Text Cleaning & Speech Normalization Engine (`cleaner.js`)
Replicate Paper2Audio's "reads what matters, skips page junk" pipeline before TTS runs:
- **Clutter Removal Toggles:** Strip page numbers, running headers/footers, inline numeric citations (`[1]`, `(Smith et al., 2024)`), reference/bibliography sections, URLs, and raw boilerplate.
- **Visual, Math, Code & Table Simplifier:** Detect raw LaTeX/math symbols, code blocks, and markdown/PDF tables; convert them into clean, speakable plain-English summaries or spoken equivalents (e.g., `!=` to "not equal to", `p < 0.001` to "p less than 0.001", long tables to a brief spoken note with toggleable full reading).
- **Custom Pronunciation Dictionary:** Built-in editable find-and-replace / phonetic fix table (pre-seeded with common tech/academic acronyms like `GPU`, `API`, `SQL`, `et al.`, `i.e.`, `e.g.`, plus user-editable entries for custom names/terms) that runs automatically before TTS synthesis.

## 3. Listening Modes
- **Full Text Mode:** Complete cleaned transcript with auto-detected headings and chapter markers.
- **Quick Summary & Long Summary Modes:** Client-side extractive summarizer (TF-IDF / TextRank sentence scoring, 100% free & offline) producing a concise overview (Short Summary ~10%) or detailed digest (Long Summary ~30%) without needing any paid LLM key.
- **Optional Local/BYOK AI Hook (Disabled by Default):** Clean settings slot where a user can optionally connect a free local Ollama endpoint or personal API key for "Chat with Document" and "Additional Context / Term Definitions", while keeping the entire app 100% functional offline without it.

## 4. Ultra-Fast TTS Engine & "Librarian F" Voice (`tts.worker.js`)
This is the highest-priority requirement for quality and speed:
- **Primary AI Voice Engine:** Integrate **`kokoro-js`** (`onnx-community/Kokoro-82M-v1.0-ONNX`, quantized `q8` for best speed-to-quality ratio). Cache the model automatically in the browser's Cache API so it downloads only once with a clear progress bar.
- **Automatic Hardware Acceleration:**
  1. Auto-detect **WebGPU** (`navigator.gpu`) and prefer `device: "webgpu"` for ultra-fast generation (much faster than real-time).
  2. Automatically fall back to **WASM** (`device: "wasm"`, `dtype: "q8"`) if WebGPU is unavailable, displaying an active badge (`Engine: WebGPU Fast` or `Engine: WASM CPU`) in the UI.
- **Featured "Librarian F" Voice Preset (Default Selected):**
  - Place **"Librarian F (Paper2Audio Style — Default)"** at the very top of the voice selector, mapped to Kokoro-82M's flagship warm narrator voice **`af_heart`** with tuned pacing and crisp paragraph pauses.
  - Include selectable **Librarian F Variants** directly beneath it:
    - `Librarian F — Warm (af_heart)`
    - `Librarian F — British Calm (bf_emma)`
    - `Librarian F — Studio Clear (af_bella)`
    - `Librarian F — Soft Academic (af_sarah)`
  - Also expose the rest of the Kokoro-82M voice catalog (male & female) AND an **Instant Fallback Engine (Web Speech API)** toggle so users can listen with 0ms wait time while the Kokoro model downloads on first launch.
- **Low-Latency Streaming & Lookahead Pipeline (Fast Speech Processing):**
  - Split cleaned text into natural sentences using `Intl.Segmenter` (with smart max-length splitting around ~180–240 characters so individual chunks synthesize in a fraction of a second).
  - **Priority Queue:** Immediately synthesize the active sentence (`index i`) and begin audio playback as soon as chunk `i` is ready—never block playback waiting for the full document.
  - **Rolling Lookahead Buffer:** While chunk `i` plays via Web Audio API / HTMLAudio, silently pre-synthesize chunks `i+1` through `i+4` in the background Web Worker and store them in an in-memory LRU cache + IndexedDB cache for gapless, zero-lag transitions.
  - **Instant Voice Switching:** Changing the voice mid-playback must immediately cancel queued old-voice jobs, clear pending buffer items, and synthesize the current sentence in the new voice without re-uploading or losing the reading position.

## 5. Synced Reader View, Controls & Audio Export
- **Reader View:**
  - Clean, distraction-free reading layout with **sentence-level active highlighting** (and estimated word-level progress highlight) synchronized to audio playback, plus auto-scroll that yields when the user manually scrolls.
  - **Tap-to-Play:** Clicking any sentence immediately jumps playback to that sentence, plus a **"Go Back"** button to return to the previous listening position.
  - **Typography & Accessibility:** Dark (default), Light, and Sepia themes; adjustable font size, line height, and a **Dyslexia-Friendly font toggle** (e.g., Atkinson Hyperlegible / OpenDyslexic fallback).
- **Navigation, Highlights & Notes:**
  - Auto-generated **Table of Contents (TOC)** sidebar from detected headings/chapters.
  - Select text to **Highlight** (color-coded), attach **Personal Notes**, or **Look Up Word** (free client-side dictionary API call with graceful offline fallback).
- **Audiobook Player Bar (Persistent Bottom Dock):**
  - Play/Pause, Skip Back 15s / Forward 30s, Previous/Next Sentence, Previous/Next Chapter.
  - **Playback Speed:** `0.50x` to `4.00x` in `0.05x` increments with pitch preservation (`preservesPitch = true`).
  - **Custom Pause Controls:** Sliders for extra pause duration after headings (e.g., `300ms–1500ms`) and paragraphs (e.g., `200ms–1000ms`).
  - **Sleep Timer:** Off, 5m, 15m, 30m, 60m, or End of Chapter.
  - **Keyboard Shortcuts:** Space (Play/Pause), Left/Right arrows (Skip), Up/Down (Speed).
- **Offline Full Audio Generation & Export:**
  - Dedicated **"Generate Offline Audio / Download"** action that synthesizes all remaining chunks in parallel/batched worker execution with a live progress bar, stitches the PCM audio cleanly into a downloadable **WAV** (or client-side **MP3** via `lamejs`), and saves it offline inside IndexedDB.

---

# Project File Structure
Create a clean, maintainable modular layout:
```text
paper2audio-free/
├── index.html              # Semantic app shell, library view, reader view, player dock, modals
├── manifest.json           # PWA manifest for installable desktop/mobile experience
├── sw.js                   # Service worker for offline app shell caching
├── styles/
│   └── main.css            # Modern dark-first Paper2Audio-inspired UI, responsive mobile/desktop layout
├── js/
│   ├── app.js              # App bootstrap, state management, event wiring
│   ├── db.js               # IndexedDB storage (library, progress, notes, pronunciation rules, audio cache)
│   ├── cleaner.js          # Clutter stripper, math/table normalizer, pronunciation fixer, summarizer
│   ├── parser.worker.js    # Background parsers for PDF, EPUB, DOCX, PPTX, MD, HTML, TXT
│   ├── tts.worker.js       # Kokoro-82M (kokoro-js) WebGPU/WASM engine, Librarian F presets, priority queue
│   ├── audioEngine.js      # Streaming lookahead scheduler, gapless playback, speed/pause control, WAV/MP3 exporter
│   └── ui.js               # Library cards, synced reader renderer, TOC, highlights/notes, settings drawer
└── README.md               # Clear setup, local run command, and browser WebGPU tips
```
