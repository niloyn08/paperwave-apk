"""Optional local dependency download. Python 3.9+. Run before serving the app."""
import hashlib
import shutil
import tempfile
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {
  "worker.js": [
    "https://cdn.jsdelivr.net/npm/linkedom@0.18.15/worker.js",
    "0f4d0c736eac11c98c1d7b7a041a0c36c8d5aa706dfeae64d84747d8b333f3d3"
  ],
  "jszip.min.js": [
    "https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js",
    "7f839b2d4688b845c105ebf5d2f9803075f91ea0fe72bdaac176c3a04dd3d2c1"
  ],
  "mammoth.browser.min.js": [
    "https://cdn.jsdelivr.net/npm/mammoth@1.10.0/mammoth.browser.min.js",
    "6a6bc85249d793255ecc2ada25bd7bf3aca093284a3b7e56e2fc03c45f0b0386"
  ],
  "pdf.min.mjs": [
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs",
    "27fc2a057a00f92a4334ad06e17dbd7259912954e9fb7f76400bcca5fd190a9c"
  ],
  "pdf.worker.min.mjs": [
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs",
    "1baa1844c89c80a5b2797c916e75ab29254be46d8e9cb53cb6364d7aad84be36"
  ],
  "marked.esm.js": [
    "https://cdn.jsdelivr.net/npm/marked@15.0.12/lib/marked.esm.js",
    "29e25cdf1a06075c90e9885af06ddd23fb22a5424ed23a61dda986c73a8af641"
  ],
  "kokoro.web.js": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js",
    "6067712fe4c43cdb36c762f860a5ab8d96ea1d9c8882466438eb9f3d0d20be8f"
  ],
  "kokoro/config.json": [
    "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/config.json",
    "df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f"
  ],
  "kokoro/onnx/model_quantized.onnx": [
    "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/onnx/model_quantized.onnx",
    "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"
  ],
  "kokoro/ort-wasm-simd-threaded.jsep.mjs": [
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.mjs",
    "08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9"
  ],
  "kokoro/ort-wasm-simd-threaded.jsep.wasm": [
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.wasm",
    "c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39"
  ],
  "kokoro/tokenizer.json": [
    "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/tokenizer.json",
    "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34"
  ],
  "kokoro/tokenizer_config.json": [
    "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/tokenizer_config.json",
    "be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20"
  ],
  "kokoro/voices/af_alloy.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_alloy.bin",
    "c4a6b876047fd7fb472edf4ebd63cfac7c3b958a7cae7c106e8f038ca6308c45"
  ],
  "kokoro/voices/af_aoede.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_aoede.bin",
    "4a004c33430762e2461eedb2013fad808ef4ab3121f5300f554476caf58d8361"
  ],
  "kokoro/voices/af_bella.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_bella.bin",
    "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b"
  ],
  "kokoro/voices/af_heart.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_heart.bin",
    "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b"
  ],
  "kokoro/voices/af_jessica.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_jessica.bin",
    "a240a5e3c15b43563d6e923bdca8ef5613a23471d9b77653694012435df23bd8"
  ],
  "kokoro/voices/af_kore.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_kore.bin",
    "9be5221b6a941c04b561959b8ff0b06e809444dcc4ab7e75a7b23606f691819e"
  ],
  "kokoro/voices/af_nicole.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_nicole.bin",
    "cd2191ab31b914ed7b318416b0e4440fdf392ddad9106a060819aa600a64f59a"
  ],
  "kokoro/voices/af_nova.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_nova.bin",
    "18778272caa0d0eebaea251c35fd635f038434f9eee5e691d02a174bd328414f"
  ],
  "kokoro/voices/af_river.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_river.bin",
    "00a2bcf82b1d86e8f19902ede58c65ccf6c0e43b44b7d74fad54e5d8933c9c30"
  ],
  "kokoro/voices/af_sarah.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_sarah.bin",
    "4409fbc125afabacc615d94db5398d847006a737b0247d6892b7a9a0007a2f0a"
  ],
  "kokoro/voices/af_sky.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/af_sky.bin",
    "4435255c9744f3f31659e0d714ab7689bf65d9e77ec1cce060f083912614f0b9"
  ],
  "kokoro/voices/am_adam.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_adam.bin",
    "162b035ed91cfc48b6046982184c645f72edcdd1b82843347f605d7bf7b15716"
  ],
  "kokoro/voices/am_echo.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_echo.bin",
    "3968b92c3c4cd1c4416dbded36c13eaa388a90d5788d02a13e4d781f5f8cf3c3"
  ],
  "kokoro/voices/am_eric.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_eric.bin",
    "e8b5be17edd1e3636901ce7598baafe2dc8dd8ff707a0c23bf9e461add7e2832"
  ],
  "kokoro/voices/am_fenrir.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_fenrir.bin",
    "c27989f741f7ee34d273a39d8a595cc0837d35f5ced9a29b7cc162614616df43"
  ],
  "kokoro/voices/am_liam.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_liam.bin",
    "52403be32fd047c6a44517cb0bcd6b134f2a18baa73e70ef41651e0eab921ade"
  ],
  "kokoro/voices/am_michael.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_michael.bin",
    "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1"
  ],
  "kokoro/voices/am_onyx.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_onyx.bin",
    "da5d135b424164916d75a68ffb4c2abce3d7d5ccc82dd1ee6cf447ce286145e6"
  ],
  "kokoro/voices/am_puck.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_puck.bin",
    "fcf73c989033e9233e0b98713eca600c8c74dcc1614b37009d5450ff4a2274a0"
  ],
  "kokoro/voices/am_santa.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/am_santa.bin",
    "61150cf726ab6c5ed7a99f90a304f91f5a72c00c592e89ec94e5df11c319227a"
  ],
  "kokoro/voices/bf_alice.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bf_alice.bin",
    "08afa6ba24da61ea5e8efa139e5aadc938d83f0a6da5a900adaf763ac1da5573"
  ],
  "kokoro/voices/bf_emma.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bf_emma.bin",
    "669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73"
  ],
  "kokoro/voices/bf_isabella.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bf_isabella.bin",
    "3754352c4aaa46d17f27654ab7518d65b62ad6163a0f55a5f4330c2da2c4e94f"
  ],
  "kokoro/voices/bf_lily.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bf_lily.bin",
    "5e0ee32ebe64a467124976b14e69590746f1c4ce41a12b587a50c862edfea335"
  ],
  "kokoro/voices/bm_daniel.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bm_daniel.bin",
    "6b3194bbceffb746733cbc22c8f593dd44e401a71d53895a2dca891bc595a1e8"
  ],
  "kokoro/voices/bm_fable.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bm_fable.bin",
    "f889083196807b4adb15e9204252165f503b8d33d3982e681c52443c49d798f1"
  ],
  "kokoro/voices/bm_george.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bm_george.bin",
    "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc"
  ],
  "kokoro/voices/bm_lewis.bin": [
    "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/bm_lewis.bin",
    "b8f671cef828c30e66fdf0b0756a76bba58f6bb3398cbbf27058642acbcedb97"
  ]
}

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()

def main():
    for i, (name, (url, expected)) in enumerate(ASSETS.items(), 1):
        target = ROOT / 'vendor' / name
        if target.is_file() and digest(target) == expected:
            continue
        print(f'{i}/{len(ASSETS)}  {name}', flush=True)
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=target.parent) as folder:
            tmp = Path(folder) / 'asset'
            with urlopen(url, timeout=120) as response, tmp.open('wb') as f:
                shutil.copyfileobj(response, f)
            if digest(tmp) != expected:
                raise ValueError(f'Unexpected content for {name}. Check the package version and source.')
            tmp.replace(target)
    module = ROOT / 'js' / 'resources.js'
    code = module.read_text(encoding='utf-8')
    module.write_text(code.replace('const bundled = false;', 'const bundled = true;'), encoding='utf-8')
    print("Local assets verified. Start the static server on a fresh port.")

if __name__ == '__main__':
    main()
