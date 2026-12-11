# F-Droid build

This is the recipe for an F-Droid build of Grok Voice (`ai.grokvoice.app` in `src-tauri/tauri.conf.json`). It is a draft. It has not been run on the F-Droid build server.

The release flavor is unchanged. GitHub Actions still builds and signs the sideload APK with the existing key. This document does not change that key.

## Flavor flag

Set `GROK_VOICE_FDROID=1` for the whole build. `build.rs` then compiles sherpa-onnx and ONNX Runtime from source, and the Rust crate hides GitHub update checks. Vite reads the same variable and hides the Updates row and the update banner.

The cargo feature `fdroid` is the same switch for the Rust crate and for `build.rs`. Use it when you invoke cargo directly:

```bash
cargo test --manifest-path src-tauri/Cargo.toml --features fdroid --lib
```

`pnpm tauri android build` does not pass cargo features into the Gradle cargo step. The environment variable does, because Gradle inherits it.

## Reproducible commands

Host tools match `.github/workflows/release-apk.yml`: Node 26.0.0, pnpm 10.33.0, Rust 1.94.1, a JDK 17, Android SDK platform 37, build-tools 37.0.0, and NDK `27.1.12297006` (r27b). The phone build also needs `cmake`, `ninja`, `git`, `python3`, `curl`, and `bzip2`.

```bash
export ANDROID_HOME="$HOME/Android/Sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_NDK_HOME="$ANDROID_HOME/ndk/27.1.12297006"
export NDK_HOME="$ANDROID_NDK_HOME"
export GROK_VOICE_FDROID=1

pnpm install --frozen-lockfile
pnpm tauri android build --target aarch64 --apk
```

The unsigned APK is:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk
```

`versionName` is the `version` in `src-tauri/tauri.conf.json`. `versionCode` is `major * 1000000 + minor * 1000 + patch`, and the same integer is `bundle.android.versionCode`. Version 0.1.76 is versionCode 1076. Those two literals are also in `src-tauri/gen/android/app/build.gradle.kts`, which is the file F-Droid Tags mode reads:

```kotlin
versionCode = 1076
versionName = "0.1.76"
```

The Fastlane changelog for that code is `fastlane/metadata/android/en-US/changelogs/1076.txt`.

## What the flavor changes

The release flavor still downloads the hash-pinned sherpa-onnx Android archive (`v1.13.8`, sha256 `2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44`) and the pinned `c-api.h`. Those checks are not relaxed.

The F-Droid flavor does not download that archive. It builds:

- sherpa-onnx `v1.13.8`, commit `11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf`, with the C API and TTS, and without JNI. The `c-api.h` hash stays `2a1b95084be8fd1deb3228fcad2fd3f7f0258b64582f7402281ec174c7b7f4ce`.
- ONNX Runtime 1.28.2, commit `33ca9628233dc8f002435e868d4c2e9f82766ca1` (`ORT 1.28.2 Cherry Pick (#32363)`), as `libonnxruntime.so` for `arm64-v8a`, API 26. sherpa is pointed at that library with `SHERPA_ONNXRUNTIME_LIB_DIR` and `SHERPA_ONNXRUNTIME_INCLUDE_DIR`, so its CMake does not fetch the prebuilt Android zip. A zip named `onnxruntime-android-*` in the sherpa tree fails the build.

Optional source directories, checked against those commits when `.git` is present:

- `SHERPA_ONNX_SRC`
- `ONNXRUNTIME_SRC`
- `ONNXRUNTIME_GIT` (default `https://github.com/clibdev/onnxruntime.git`)

`microsoft/onnxruntime` returned HTTP 404 on 4 December 2026. The default remote is a public tree that contains the 1.28.2 release commit. Point `ONNXRUNTIME_GIT` at another remote of that same commit if you have one.

llama.cpp `b12774` and Phonon commit `5f9522b3e245846d312caaeb460d3dcae5d1a991` are already compiled from source in both flavors. The llama archive stays hash-pinned. Phonon stays a pinned git commit. Neither is a prebuilt `.so`. sherpa's CMake still fetches espeak-ng and piper-phonemize as source when TTS is on. Those are not the prebuilt sherpa or ONNX Runtime libraries.

The F-Droid flavor does not start the GitHub release check, does not post the update notification, and does not return an APK URL. The screen hides Updates. Nothing in the app installs an APK by itself. The release flavor still opens the GitHub APK in the browser when a newer tag exists. It does not install that file on its own.

## Models left out

No model weights are inside the APK, in either flavor. Optional packs are downloaded by the person after install. The F-Droid flavor does not list, download, or select these:

| Id | License | Why it is out |
| --- | --- | --- |
| `tts` (Piper `en_US-lessac-low`) | Blizzard 2013 Lessac research license | The voice is trained on recordings that are not under a free license. |
| `llm-gemma3-1b` | Gemma Terms of Use | Not a free license. |
| `llm-llama32-1b` | Llama 3.2 Community License | Not a free license. |
| `llm-lfm25-350m` | LFM Open License v1.0 | Commercial use is limited. |
| `phonon-40m-en`, `phonon-40m-es`, `phonon-40m-de`, `phonon-40m-pt`, `phonon-40m-fr`, `phonon-40m-multilingual` | CC BY-NC 4.0 | Non-commercial. |
| `stt-en-voxnexus` (VoxNexus English) | voxnexus-asr-community-1.0 | Custom license. Commercial use needs registration. Not a free license. |

Still offered, and still downloaded only when the person asks:

- Moonshine Base English, MIT.
- SmolLM2 135M Instruct, Qwen2.5 0.5B, Qwen3.5 0.8B, Qwen3.5 2B, Qwen3.5 4B, and Gemma 4 E2B, Apache-2.0.
- Phonon 31m English, Apache-2.0. Extra Phonon voices from `gradium/phonon-voices` are Apache-2.0 and are for that 31m model.
- Spanish and German NeMo speech packs, CC-BY-4.0.
- Piper `es_ES-davefx-medium` and `de_DE-thorsten-low`. The voice datasets are CC0.
- A `.gguf` the person already has. The catalog does not name a non-free file for that slot.

English offline talk uses Moonshine, SmolLM2, and Phonon 31m. Spanish and German can use the NeMo packs and Piper. Portuguese and Valencian use the Android voice. The 40m Phonon models are not offered. VoxNexus English is not offered.

## Anti-features

`NonFreeNet`. Offline talk works with no account. If the person pastes a key, Talk can send speech to xAI, OpenAI, or 1min.ai. Those are non-free network services. Optional web search reads DuckDuckGo, which is also a non-free service. Live exchange rates use Frankfurter, the ECB, and other rate hosts. The app has no analytics and no server of its own.

`NonFreeAssets` is not set. The excluded weights are not in the APK, and this flavor does not offer them.

`NonFreeDep` is not set. The app talks on the phone with no network.

## Draft fdroiddata metadata

Package id `ai.grokvoice.app`. Save as `metadata/ai.grokvoice.app.yml` in fdroiddata. Add the srclibs next to the other srclib files.

```yaml
Categories:
  - Phone & SMS
  - Multimedia
License: MIT
AuthorName: Gabriel Clemente
AuthorWebSite: https://x.com/GABRIELxCR
WebSite: https://gabo-tech.github.io/grok-voice-android
SourceCode: https://github.com/Gabo-Tech/grok-voice-android
IssueTracker: https://github.com/Gabo-Tech/grok-voice-android/issues
Changelog: https://gabo-tech.github.io/grok-voice-android/changelog.html

Name: Grok Voice
AutoName: Grok Voice
Summary: Hey Grok voice assistant for Android, offline or with your own key

RepoType: git
Repo: https://github.com/Gabo-Tech/grok-voice-android.git

Builds:
  - versionName: 0.1.76
    versionCode: 1076
    commit: v0.1.76
    timeout: 21600
    sudo:
      - apt-get update
      - apt-get install -y --no-install-recommends build-essential cmake ninja-build pkg-config git curl unzip bzip2 python3 ca-certificates
    output: src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk
    srclibs:
      - sherpa-onnx@v1.13.8
      - onnxruntime@33ca9628233dc8f002435e868d4c2e9f82766ca1
    scandelete:
      - src-tauri/target
    build:
      - export ANDROID_HOME=$$SDK$$
      - export ANDROID_SDK_ROOT=$$SDK$$
      - export ANDROID_NDK_HOME=$$NDK$$
      - export NDK_HOME=$$NDK$$
      - export GROK_VOICE_FDROID=1
      - export SHERPA_ONNX_SRC=$$sherpa-onnx$$
      - export ONNXRUNTIME_SRC=$$onnxruntime$$
      - curl -fsSL https://nodejs.org/dist/v26.0.0/node-v26.0.0-linux-x64.tar.xz | tar -xJ -C /opt
      - export PATH="/opt/node-v26.0.0-linux-x64/bin:$PATH"
      - corepack enable
      - corepack prepare pnpm@10.33.0 --activate
      - rustup toolchain install 1.94.1
      - rustup target add aarch64-linux-android
      - rustup run 1.94.1 cargo fetch --locked --manifest-path src-tauri/Cargo.toml
      - pnpm install --frozen-lockfile
      - pnpm tauri android build --target aarch64 --apk
    ndk: r27b

AutoUpdateMode: Version
UpdateCheckMode: Tags
UpdateCheckData: src-tauri/gen/android/app/build.gradle.kts|versionCode = (\d+)|.|versionName = "([0-9.]+)"
CurrentVersion: 0.1.76
CurrentVersionCode: 1076

AntiFeatures:
  NonFreeNet:
    en-US: Talk can send speech to xAI, OpenAI, or 1min.ai when you paste your own key. Offline talk does not use those services. Optional web search reads DuckDuckGo.
```

Suggested srclibs:

```yaml
# srclibs/sherpa-onnx.yml
RepoType: git
Repo: https://github.com/k2-fsa/sherpa-onnx.git

# srclibs/onnxruntime.yml
RepoType: git
Repo: https://github.com/clibdev/onnxruntime.git
Prepare:
  - git submodule update --init --recursive
```

`UpdateCheckMode: Tags` checks tags such as `v0.1.76`. `UpdateCheckData` reads the literal `versionCode = 1076` and `versionName = "0.1.76"` in `src-tauri/gen/android/app/build.gradle.kts`. `AutoUpdateMode: Version` keeps that pair. The tag `v0.1.76` is created when the release is published. This pull request does not push it.

## Open blockers

- The ONNX Runtime and sherpa source build is long and is not what the GitHub "Unit tests and APK" job runs. That job stays on the release flavor. The "F-Droid flavor" job compiles and tests `--features fdroid` on the host. It does not cross-compile ONNX Runtime.
- `microsoft/onnxruntime` was HTTP 404 on 4 December 2026. The pinned commit is taken from `clibdev/onnxruntime`. Confirm that remote before the fdroiddata merge request, or replace `ONNXRUNTIME_GIT`.
- F-Droid will sign with its own key. People who installed the GitHub APK cannot update to the F-Droid package in place. This change does not move the sideload key.
- The fdroiddata recipe has not been built on the F-Droid server. Node 26 is downloaded in the draft because Debian's Node is older than this app's CI.
- sherpa's CMake still fetches espeak-ng and piper-phonemize source, and `build.rs` still fetches the pinned llama.cpp tarball and the pinned Phonon commit, unless those trees are already present.
- IzzyOnDroid is a separate store. Its AI policy and APK size limit are not solved here.
