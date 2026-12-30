# Third-party notices

## TinyASR speech model

Main on-device speech to text. The weights are not in the APK. The app downloads them from Hugging Face and unpacks them on the phone.

- Model: [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR)
- Revision: `0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239`
- License: [Apache-2.0](licenses/tinyasr-apache-2.0.txt)
- Runtime: [tinyasr](https://github.com/dkaraush/tinyasr) Rust library, vendored at commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84`, Apache-2.0 (the crates.io 0.1.0 package still says GPL-3.0-or-later; the project changed to Apache-2.0 on 29 December 2026)

Two packs use it. `stt-tinyasr` downloads `models/en-es-it-pt.tzf.gz` for English and Spanish. `stt-tinyasr-de` downloads `models/fr-de.tzf.gz` for German. Both use `models/silero_vad.onnx.gz` for voice detection. Each download is checked against the pinned gzip sha256 and size, then unpacked and checked again. The download stores the upstream `LICENSE` next to the weights.

## VoxNexus English speech model

Optional on-device speech to text. The weights are not in the APK. A person downloads them from Hugging Face after accepting the gated license.

- Model: [voxnexusai/VoxNexus-ASR-en-24M-v1](https://huggingface.co/voxnexusai/VoxNexus-ASR-en-24M-v1)
- Revision: `4e25a9508c73841d9cf364dc3e807095a3cc2410`
- License: [voxnexus-asr-community-1.0](licenses/voxnexus-asr-community-1.0.txt)
- Publisher: CYBERNEXUS TECHNOLOGY PTE. LTD.

The license grants use of the model, including downloading it from VoxNexus or Hugging Face. Evaluation, research, and non-commercial use need no registration. Commercial use needs a free registration before the first commercial use, at <https://voxnexus.ai/community-license/register> or on the model page. A commercial product must show **Powered by VoxNexus**. End users of a product that does not hand them the weights as a standalone model do not register themselves. The download stores the upstream `LICENSE` and `NOTICE` next to the weights.

Powered by VoxNexus.
