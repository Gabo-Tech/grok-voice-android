# F-Droid build

This is the recipe for an F-Droid build of Groki (`rocks.gabo.groki` in `src-tauri/tauri.conf.json`, `src-tauri/gen/android/app/build.gradle.kts`, and `src-tauri/gen/android/app/src/main/java/rocks/gabo/groki/`). It is a draft. It has not been run on the F-Droid build server. The fdroiddata fork is ready at <https://gitlab.com/gaby19971029/fdroiddata>; the merge request is not open yet. Release 0.1.80 (tag `v0.1.80`) is the first with the new application ID. The current release is 0.1.81 (tag `v0.1.81`).

The application ID changed from `ai.grokvoice.app` to `rocks.gabo.groki`. The `namespace`, the Tauri `identifier`, the Kotlin package, the JNI symbol names, the plugin name in `register_android_plugin`, the ProGuard rules, the internal action strings, and the Tauri data folder name in Kotlin follow it. Android treats the new ID as a new app, so existing sideload installs cannot update in place; users install the new APK once. Release 0.1.80 was tagged from `main` with this code.

The release flavor is unchanged. GitHub Actions still builds and signs the sideload APK with the existing key. This document does not change that key.

## Flavor flag

Set `GROKI_FDROID=1` for the whole build. `build.rs` then compiles sherpa-onnx and ONNX Runtime from source, and the Rust crate hides GitHub update checks. Vite reads the same variable and hides the Updates row and the update banner.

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
export GROKI_FDROID=1

pnpm install --frozen-lockfile
pnpm tauri android build --target aarch64 --apk
```

The build writes `src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`. The checked-in `build.gradle.kts` gives the release build the debug signing config, so Gradle appends no `-unsigned` suffix. The GitHub `sign` job then re-signs that file with the sideload key. To get the unsigned APK that F-Droid expects, delete the signing line before the build (the fdroiddata recipe does this in `prebuild:`):

```bash
sed -i '/signingConfig = signingConfigs.getByName("debug")/d' src-tauri/gen/android/app/build.gradle.kts
```

With that line deleted, the APK is written to:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk
```

`versionName` is the `version` in `src-tauri/tauri.conf.json`. `versionCode` is `major * 1000000 + minor * 1000 + patch`, and the same integer is `bundle.android.versionCode`. Version 0.1.81 is versionCode 1081. Those two literals are also in `src-tauri/gen/android/app/build.gradle.kts`, which is the file F-Droid Tags mode reads:

```kotlin
versionCode = 1081
versionName = "0.1.81"
```

The Fastlane changelog for that code is `fastlane/metadata/android/en-US/changelogs/1081.txt`.

## What the flavor changes

The release flavor still downloads the hash-pinned sherpa-onnx Android archive (`v1.13.8`, sha256 `2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44`) and the pinned `c-api.h`. Those checks are not relaxed.

The F-Droid flavor does not download that archive. It builds:

- sherpa-onnx `v1.13.8`, commit `11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf`, with the C API and TTS, and without JNI. The `c-api.h` hash stays `2a1b95084be8fd1deb3228fcad2fd3f7f0258b64582f7402281ec174c7b7f4ce`.
- ONNX Runtime 1.28.2, commit `33ca9628233dc8f002435e868d4c2e9f82766ca1` (`ORT 1.28.2 Cherry Pick (#32363)`), as `libonnxruntime.so` for `arm64-v8a`, API 26. sherpa is pointed at that library with `SHERPA_ONNXRUNTIME_LIB_DIR` and `SHERPA_ONNXRUNTIME_INCLUDE_DIR`, so its CMake does not fetch the prebuilt Android zip. A zip named `onnxruntime-android-*` in the sherpa tree fails the build.

Optional source directories, checked against those commits when `.git` is present:

- `SHERPA_ONNX_SRC`
- `ONNXRUNTIME_SRC`
- `ONNXRUNTIME_GIT` (default `https://github.com/clibdev/onnxruntime.git`)

`microsoft/onnxruntime` returned HTTP 404 on 4 December 2026. On 28 December 2026 it answers again (HTTP 200) and holds commit `33ca962…`. The app default stays `clibdev/onnxruntime` as a fallback. fdroiddata's existing `srclibs/onnxruntime.yml` uses `microsoft/onnxruntime`; point `ONNXRUNTIME_GIT` at another remote of that same commit only if the repo disappears again.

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

- TinyASR English and Spanish (`stt-tinyasr`) and TinyASR German (`stt-tinyasr-de`), Apache-2.0. The runtime is the Apache-2.0 `tinyasr` crate, vendored in `src-tauri/vendor/tinyasr` at commit `c2e03f26`; the Hugging Face weights are Apache-2.0. The crates.io `tinyasr` 0.1.0 package is still GPL-3.0-or-later, so it is not used.
- Moonshine Base English, MIT.
- SmolLM2 135M Instruct, Qwen2.5 0.5B, Qwen3.5 0.8B, Qwen3.5 2B, Qwen3.5 4B, and Gemma 4 E2B, Apache-2.0.
- Phonon 31m English, Apache-2.0. Extra Phonon voices from `gradium/phonon-voices` are Apache-2.0 and are for that 31m model.
- Spanish and German NeMo speech packs, CC-BY-4.0.
- Piper `es_ES-davefx-medium` and `de_DE-thorsten-low`. The voice datasets are CC0.
- A `.gguf` the person already has. The catalog does not name a non-free file for that slot.

English offline talk uses TinyASR, SmolLM2, and Phonon 31m. Spanish uses the same TinyASR pack and Piper. German uses its own TinyASR pack and Piper. Moonshine and the NeMo packs stay as other choices. Portuguese and Valencian use the Android voice. The 40m Phonon models are not offered. VoxNexus English is not offered.

## Anti-features

`NonFreeNet`. Offline talk works with no account. If the person pastes a key, Talk can send speech to xAI, OpenAI, or 1min.ai. Those are non-free network services. Optional web search reads DuckDuckGo, which is also a non-free service. Live exchange rates use Frankfurter, the ECB, and other rate hosts. The app has no analytics and no server of its own.

`NonFreeAssets` is not set. The excluded weights are not in the APK, and this flavor does not offer them.

`NonFreeDep` is not set. The app talks on the phone with no network.

## Draft fdroiddata metadata

Package id `rocks.gabo.groki`. Save as `metadata/rocks.gabo.groki.yml` in fdroiddata. Add the srclib next to the other srclib files. The values below are for 0.1.81, the current release.

```yaml
AntiFeatures:
  NonFreeNet:
    en-US: Talk can send speech to xAI, OpenAI, or 1min.ai when you paste your own
      key. Offline talk does not use those services. Optional web search reads DuckDuckGo.
Categories:
  - AI Chat
  - Note
License: MIT
AuthorName: Gabriel Clemente
AuthorWebSite: https://x.com/GABRIELxCR
WebSite: https://groki.gabo.rocks
SourceCode: https://github.com/Gabo-Tech/grok-voice-android
IssueTracker: https://github.com/Gabo-Tech/grok-voice-android/issues
Changelog: https://groki.gabo.rocks/changelog.html

AutoName: Groki

RepoType: git
Repo: https://github.com/Gabo-Tech/grok-voice-android.git

Builds:
  - versionName: 0.1.81
    versionCode: 1081
    commit: d69912d83a8f0ff4a39336bd5a2416cc4d6486be
    timeout: 21600
    sudo:
      - apt-get update
      - apt-get install -y --no-install-recommends build-essential cmake ninja-build
        pkg-config git curl unzip bzip2 python3 ca-certificates rustup
      - curl -fsSL https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-x64.tar.xz
        -o /tmp/node.tar.xz
      - echo "382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae  /tmp/node.tar.xz"
        | sha256sum -c -
      - tar -xJf /tmp/node.tar.xz --strip-components=1 -C /usr/local/
      - npm install -g pnpm@10.33.0
    output: src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk
    srclibs:
      - sherpa-onnx@11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf
      - onnxruntime@33ca9628233dc8f002435e868d4c2e9f82766ca1
    prebuild: sed -i '/signingConfig = signingConfigs.getByName("debug")/d' src-tauri/gen/android/app/build.gradle.kts
    scandelete:
      - src-tauri/target
    build:
      - export ANDROID_HOME=$$SDK$$
      - export ANDROID_SDK_ROOT=$$SDK$$
      - export ANDROID_NDK_HOME=$$NDK$$
      - export NDK_HOME=$$NDK$$
      - export PATH="$HOME/.cargo/bin:$PATH"
      - export GROKI_FDROID=1
      - export SHERPA_ONNX_SRC=$$sherpa-onnx$$
      - export ONNXRUNTIME_SRC=$$onnxruntime$$
      - rustup default 1.94.1
      - rustup target add aarch64-linux-android
      - rustup run 1.94.1 cargo fetch --locked --manifest-path src-tauri/Cargo.toml
      - pnpm install --frozen-lockfile
      - pnpm tauri android build --target aarch64 --apk
    ndk: r27b

AutoUpdateMode: Version
UpdateCheckMode: Tags
UpdateCheckData: src-tauri/gen/android/app/build.gradle.kts|versionCode = (\d+)|.|versionName
  = "([0-9.]+)"
CurrentVersion: 0.1.81
CurrentVersionCode: 1081
```

Notes on the fields:

- Checked on 28 December 2026 with fdroidserver 2.4.6 against a copy of the fork, with the new application ID and `AutoName: Groki`: `fdroid lint` prints no warning for this metadata, yamllint passes, and `fdroid rewritemeta` leaves the file as it is written here. Run them again on the 0.1.81 metadata and run `fdroid checkupdates rocks.gabo.groki`; it must leave `AutoName: Groki` and the new `CurrentVersion` unchanged.
- `AutoName` must be the launcher label of the built APK. The fdroiddata `checkupdates` CI job runs `fdroid checkupdates --auto` and then `git diff --exit-code`, so a label that differs from `AutoName` fails the pipeline. `strings.xml` and `fastlane/metadata/android/en-US/title.txt` say `Groki`, so `AutoName: Groki` matches the renamed build. Tag `v0.1.81` says `Groki` and has the new application ID.
- fdroiddata reads the app name, summary, full description, icon, feature graphic, screenshots, and changelogs from the upstream `fastlane/metadata/android/en-US/` folder (fdroidserver 2.4.6 `update.py`, `insert_localized_app_metadata`). Run fdroiddata's `tools/check-fastlane.py rocks.gabo.groki` on the new tag before you open the merge request. The metadata file leaves out `Name`, `Summary`, and `Description`. Keep the Fastlane files in the app repo current instead.
- `Categories`: the first draft had `Phone & SMS` and `Multimedia`. `AI Chat` and `Note` describe the app more exactly.
- `commit` is the full hash, not the tag: the fdroiddata merge request checklist asks for a full hash. `d69912d83a8f0ff4a39336bd5a2416cc4d6486be` is the `main` commit tagged `v0.1.81`, built for the 0.1.81 APK. It contains `rocks.gabo.groki` and TinyASR. Tag `v0.1.80` points to `13b56d1c5097668c9b9cf2e5c5473c0812b6cc83`, the first 0.1.80 build, before TinyASR.
- `prebuild` deletes the debug signing line from `build.gradle.kts`, so Gradle writes the unsigned `app-universal-release-unsigned.apk` named by `output:`. Without it, `fdroid build` stops with "Unsigned APK is not at expected location", and the debug key would sign the APK. The GitHub release workflow does not change: it still re-signs the debug-signed APK with the sideload key.
- `sudo` installs Node 26.15.1 LTS ("Lithium") into `/usr/local` after a sha256 check, then installs pnpm 10.33.0 with npm. Node 26 no longer ships corepack, so the recipe does not call `corepack`. The F-Droid policy accepts current Node.js binaries. `rustup` comes from Debian; `rustup default 1.94.1` sets the toolchain that `pnpm tauri android build` uses, and `$HOME/.cargo/bin` goes first on `PATH`.
- `sherpa-onnx@11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf` is tag `v1.13.8` written as a hash. `onnxruntime@33ca9628233dc8f002435e868d4c2e9f82766ca1` uses the `srclibs/onnxruntime.yml` that fdroiddata already has: repo `https://github.com/microsoft/onnxruntime.git`, `Prepare: git submodule update --init --recursive --depth 1`. No new onnxruntime srclib is needed; the app's `ONNXRUNTIME_GIT` still accepts another remote. The merge request adds one new srclib file:

```yaml
# srclibs/sherpa-onnx.yml
RepoType: git
Repo: https://github.com/k2-fsa/sherpa-onnx.git
```

- `UpdateCheckMode: Tags` checks tags such as `v0.1.81`. `UpdateCheckData` reads the literal `versionCode = 1081` and `versionName = "0.1.81"` in `src-tauri/gen/android/app/build.gradle.kts`. `AutoUpdateMode: Version` keeps that pair.

## Filing the merge request

1. Fork is done: <https://gitlab.com/gaby19971029/fdroiddata> (public, created 28 December 2026). Sync `master` with `fdroid/fdroiddata` before you start.
2. Release 0.1.81 is out: APK from `main` commit `d69912d83a8f0ff4a39336bd5a2416cc4d6486be`, tag `v0.1.81`, versionCode 1081. Sync the fork, create branch `rocks.gabo.groki`, add `metadata/rocks.gabo.groki.yml` and `srclibs/sherpa-onnx.yml` from the draft above, and commit. `AutoName: Groki` and `UpdateCheckData` stay as written, as long as the `versionCode = …` and `versionName = "…"` lines keep that shape.
3. Open the merge request against `fdroid/fdroiddata` `master`. Title: `New app: Groki`. Fill in the default template (`.gitlab/merge_request_templates/Default.md`), tick the policy and metadata boxes, and add `/label ~"New App"`. Check [fdroid/rfp](https://gitlab.com/fdroid/rfp/-/issues) for an existing request or open one, and cite it in the merge request.
4. In the description, state: reproducible builds are not enabled yet (the GitHub APK comes from a different toolchain; the native sherpa-onnx and ONNX Runtime build is long). Also state how long the app has been public and any user numbers.
5. F-Droid CI runs `fdroid lint`, `yamllint`, and the build on the merge request. Their runners run the jobs; if GitLab asks your account for a phone number or a card, do not submit it. Leave a note in the MR instead.

To start over locally with the same tooling: `pip install fdroidserver` and run `fdroid lint <appid>` inside a clone of the fork.

## Open blockers

Check these against the [F-Droid inclusion policy](https://f-droid.org/en/docs/Inclusion_Policy/) (read 28 December 2026):

- **Application ID (changed; 0.1.80 has the new ID).** The policy says: "Any application with a duplicate android application ID matching another domain name will receive automatic rejection." The old ID `ai.grokvoice.app` matched `grokvoice.app`, another company's "Grok Voice 3.0" speech service (checked 28 December 2026). The code now uses `rocks.gabo.groki`, under the author's domain `gabo.rocks`. Release 0.1.80 (tag `v0.1.80`) is the first build with `rocks.gabo.groki`; `v0.1.79` was built before the ID change. The fdroiddata file name, the branch name, and the package ID in the APK must all agree.
- **Name (partly open).** The policy also says: "Applications must not infringe third party rights, including third party intellectual property rights such as copyright and trade marks." The rename to Groki is on `main`: launcher label, title, full description, docs, and the release APK name. The wake word and several Android strings still say "Hey Grok", the Fastlane short description still reads `Hey Grok voice assistant for Android, offline or with your own key`, and phone screenshot 2 still reads "or ask Grok to remember something". The short description shows in the F-Droid listing. Decide whether "Hey Grok" in the listing and the wake word is acceptable for this rule, and update the screenshot before filing.
- **Time in public (risk, not a hard rule).** The quality rules ask for at least 6 months of public development, unless the app has proven users, the author maintains other F-Droid apps, or it was built for an event. The repository became public on 3 November 2026. Reviewers may ask to wait until about 3 May 2027, or ask for evidence of users.
- **Reproducible builds.** Not enabled. The F-Droid build is long (sherpa-onnx and ONNX Runtime from source) and the GitHub Actions APK is not yet proven to match it. F-Droid then signs the APK with its own key, so people who installed the GitHub APK cannot update to the F-Droid package in place. Reproducible builds are hard to enable after signing starts.
- The ONNX Runtime and sherpa source build is long and is not what the GitHub "Unit tests and APK" job runs. That job stays on the release flavor. The "F-Droid flavor" job compiles and tests `--features fdroid` on the host. It does not cross-compile ONNX Runtime.
- The recipe has not been built on the F-Droid server. Expect changes after the first CI build: platform 37 in the build image, the long ONNX Runtime and sherpa source build, and the NDK version. Node 26.15.1 is fetched inside `sudo:` with a sha256 check; Debian's Node is older than this app's CI.
- The build uses compileSdk 37, build-tools 37.0.0, and NDK r27b. If the F-Droid build image lacks SDK platform 37, add it in `sudo:` or set the platform the image has.
- sherpa's CMake still fetches espeak-ng and piper-phonemize source, and `build.rs` still fetches the pinned llama.cpp tarball and the pinned Phonon commit, unless those trees are already present.
- IzzyOnDroid is a separate store. Its AI policy and APK size limit are not solved here.
- See [DISTRIBUTION.md](DISTRIBUTION.md) for the other free stores, the ones that need money or accounts, and the trademark risk.
