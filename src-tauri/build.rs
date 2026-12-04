fn main() {
    println!("cargo::rustc-check-cfg=cfg(grok_voice_fdroid)");
    println!("cargo:rerun-if-env-changed=GROK_VOICE_FDROID");
    println!("cargo:rerun-if-env-changed=CARGO_FEATURE_FDROID");
    if fdroid_requested() {
        println!("cargo:rustc-cfg=grok_voice_fdroid");
    }
    let target = std::env::var("TARGET").unwrap_or_default();
    if target == "aarch64-linux-android" {
        build_android_local().unwrap_or_else(|err| panic!("on-device native build failed: {err}"));
    }
    tauri_build::build();
}

/// `GROK_VOICE_FDROID=1` or the `fdroid` cargo feature. The release path stays
/// the hash-pinned sherpa-onnx binary download below.
fn fdroid_requested() -> bool {
    if std::env::var_os("CARGO_FEATURE_FDROID").is_some() {
        return true;
    }
    matches!(
        std::env::var("GROK_VOICE_FDROID").ok().as_deref(),
        Some("1") | Some("true") | Some("TRUE") | Some("yes") | Some("YES")
    )
}

fn build_android_local() -> Result<(), String> {
    println!("cargo:rerun-if-changed=native/local_engine.cpp");
    println!("cargo:rerun-if-changed=native/local_engine.h");
    println!("cargo:rerun-if-env-changed=ANDROID_NDK_HOME");
    println!("cargo:rerun-if-env-changed=NDK_HOME");
    println!("cargo:rerun-if-env-changed=SHERPA_ONNX_SRC");
    println!("cargo:rerun-if-env-changed=ONNXRUNTIME_SRC");
    println!("cargo:rerun-if-env-changed=ONNXRUNTIME_GIT");

    let manifest =
        std::path::PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").map_err(|e| e.to_string())?);
    let cache = cache_dir(&manifest);
    std::fs::create_dir_all(&cache).map_err(|e| e.to_string())?;

    let ndk = find_ndk()?;
    let sherpa = if fdroid_requested() {
        prepare_sherpa_from_source(&cache, &ndk)?
    } else {
        prepare_sherpa(&cache)?
    };
    let llama = prepare_llama(&cache, &ndk)?;
    let jni = manifest.join("gen/android/app/src/main/jniLibs/arm64-v8a");
    std::fs::create_dir_all(&jni).map_err(|e| e.to_string())?;
    copy_file(
        &sherpa.join("libsherpa-onnx-c-api.so"),
        &jni.join("libsherpa-onnx-c-api.so"),
    )?;
    copy_file(
        &sherpa.join("libonnxruntime.so"),
        &jni.join("libonnxruntime.so"),
    )?;
    let phonon = prepare_phonon(&cache, &ndk)?;
    copy_file(&phonon, &jni.join("libptts_ffi.so"))?;

    let cxx = find_cxx_shared(&ndk)?;
    copy_file(&cxx, &jni.join("libc++_shared.so"))?;

    let clang = ndk_tool(&ndk, "aarch64-linux-android26-clang")?;
    let ar = ndk_tool(&ndk, "llvm-ar")?;
    let mut build = cc::Build::new();
    build
        .file(manifest.join("native/local_engine.cpp"))
        .include(manifest.join("native"))
        .include(sherpa.join("include"))
        .include(llama.join("include"))
        .include(llama.join("ggml/include"))
        .compiler(&clang)
        .archiver(&ar)
        .target("aarch64-linux-android")
        .cpp(true)
        .flag("-fexceptions")
        .flag("-frtti")
        .flag("-fPIC")
        .warnings(false)
        .compile("gv_local_engine");

    println!("cargo:rustc-link-search=native={}", jni.display());
    println!("cargo:rustc-link-arg=-Wl,--start-group");
    let mut libs = Vec::new();
    collect_static_libs(&llama.join("build"), &mut libs)?;
    if libs.is_empty() {
        return Err("llama.cpp produced no static libraries".into());
    }
    for lib in libs {
        println!("cargo:rustc-link-arg={}", lib.display());
    }
    println!("cargo:rustc-link-arg=-Wl,--end-group");
    println!("cargo:rustc-link-arg=-Wl,--no-as-needed");
    println!("cargo:rustc-link-lib=dylib=c++_shared");
    println!("cargo:rustc-link-arg=-Wl,--as-needed");
    println!("cargo:rustc-link-lib=dylib=sherpa-onnx-c-api");
    println!("cargo:rustc-link-lib=dylib=ptts_ffi");
    println!("cargo:rustc-link-lib=dylib=onnxruntime");
    println!("cargo:rustc-link-lib=dylib=log");
    println!("cargo:rustc-link-lib=dylib=android");
    println!("cargo:rustc-link-lib=dylib=m");
    println!("cargo:rustc-link-lib=dylib=dl");
    println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384");
    Ok(())
}

fn cache_dir(manifest: &std::path::Path) -> std::path::PathBuf {
    if let Ok(dir) = std::env::var("CARGO_TARGET_DIR") {
        if !dir.is_empty() {
            return std::path::PathBuf::from(dir).join("native-cache");
        }
    }
    manifest.join("target").join("native-cache")
}

fn find_ndk() -> Result<std::path::PathBuf, String> {
    let mut candidates = Vec::new();
    for key in ["ANDROID_NDK_HOME", "NDK_HOME", "ANDROID_NDK_ROOT"] {
        if let Ok(value) = std::env::var(key) {
            candidates.push(std::path::PathBuf::from(value));
        }
    }
    let sdk = std::env::var("ANDROID_HOME")
        .or_else(|_| std::env::var("ANDROID_SDK_ROOT"))
        .unwrap_or_else(|_| {
            let home = std::env::var("HOME").unwrap_or_default();
            format!("{home}/Android/Sdk")
        });
    candidates.push(std::path::PathBuf::from(&sdk).join("ndk/27.1.12297006"));
    if let Ok(entries) = std::fs::read_dir(std::path::Path::new(&sdk).join("ndk")) {
        for entry in entries.flatten() {
            candidates.push(entry.path());
        }
    }
    for candidate in candidates {
        if candidate
            .join("build/cmake/android.toolchain.cmake")
            .is_file()
        {
            return Ok(candidate);
        }
    }
    Err("Android NDK not found. Set ANDROID_NDK_HOME to NDK 27.1.".into())
}

fn ndk_host() -> &'static str {
    if cfg!(target_os = "macos") {
        if cfg!(target_arch = "aarch64") {
            "darwin-arm64"
        } else {
            "darwin-x86_64"
        }
    } else {
        "linux-x86_64"
    }
}

fn ndk_tool(ndk: &std::path::Path, name: &str) -> Result<std::path::PathBuf, String> {
    let path = ndk
        .join("toolchains/llvm/prebuilt")
        .join(ndk_host())
        .join("bin")
        .join(name);
    if path.is_file() {
        Ok(path)
    } else {
        Err(format!("NDK tool missing: {}", path.display()))
    }
}

fn find_cxx_shared(ndk: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let candidates = [
        ndk.join("toolchains/llvm/prebuilt")
            .join(ndk_host())
            .join("sysroot/usr/lib/aarch64-linux-android/libc++_shared.so"),
        ndk.join("sources/cxx-stl/llvm-libc++/libs/arm64-v8a/libc++_shared.so"),
    ];
    candidates
        .into_iter()
        .find(|path| path.is_file())
        .ok_or_else(|| "libc++_shared.so was not in the NDK".into())
}

const SHERPA_TAG: &str = "v1.13.8";
const LLAMA_TAG: &str = "b12774";
const SHERPA_ARCHIVE_SHA256: &str =
    "2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44";
const SHERPA_HEADER_SHA256: &str =
    "2a1b95084be8fd1deb3228fcad2fd3f7f0258b64582f7402281ec174c7b7f4ce";
const LLAMA_ARCHIVE_SHA256: &str =
    "615a08fa4154fbc8febdb470b33d8aa48111bc8651aba95f457e7e6cc32f7aaf";
/// Commit that v0.7.1 of xn-ptts points at. The tag itself is not trusted.
const PHONON_COMMIT: &str = "5f9522b3e245846d312caaeb460d3dcae5d1a991";

/// Official Phonon CPU library, built from a pinned commit of xn-ptts in its
/// own Cargo project. It is not a dependency of this crate: its `half` version
/// would clash with the one candle needs.
fn prepare_phonon(
    cache: &std::path::Path,
    ndk: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let repo = cache.join("xn-ptts");
    let marker = repo.join("target/aarch64-linux-android/release/libptts_ffi.so");
    if git_head(&repo).as_deref() != Some(PHONON_COMMIT) {
        if repo.exists() {
            std::fs::remove_dir_all(&repo).map_err(|err| err.to_string())?;
        }
        std::fs::create_dir_all(&repo).map_err(|err| err.to_string())?;
        let init = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo)
            .args(["init"])
            .status()
            .map_err(|err| format!("git init phonon: {err}"))?;
        if !init.success() {
            return Err("could not prepare the Phonon checkout".into());
        }
        let remote = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo)
            .args([
                "remote",
                "add",
                "origin",
                "https://github.com/gradium-ai/xn-ptts.git",
            ])
            .status()
            .map_err(|err| format!("git remote phonon: {err}"))?;
        if !remote.success() {
            return Err("could not set the Phonon remote".into());
        }
        let fetched = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo)
            .args(["fetch", "--depth", "1", "origin", PHONON_COMMIT])
            .status()
            .map_err(|err| format!("git fetch phonon: {err}"))?;
        if !fetched.success() {
            return Err("could not fetch the pinned Phonon commit".into());
        }
        let checkout = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo)
            .args(["checkout", "--detach", "FETCH_HEAD"])
            .status()
            .map_err(|err| format!("git checkout phonon: {err}"))?;
        if !checkout.success() || git_head(&repo).as_deref() != Some(PHONON_COMMIT) {
            return Err(format!("Phonon checkout is not {PHONON_COMMIT}"));
        }
    }
    if !marker.is_file() {
        let clang = ndk_tool(ndk, "aarch64-linux-android26-clang")?;
        let ar = ndk_tool(ndk, "llvm-ar")?;
        let status = std::process::Command::new("cargo")
            .current_dir(&repo)
            .env("CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER", &clang)
            .env("CC_aarch64_linux_android", &clang)
            .env("AR_aarch64_linux_android", &ar)
            .env(
                "CFLAGS_aarch64_linux_android",
                "--target=aarch64-linux-android26",
            )
            .args([
                "build",
                "-p",
                "ptts-ffi",
                "--release",
                "--target",
                "aarch64-linux-android",
            ])
            .status()
            .map_err(|err| format!("cargo build phonon: {err}"))?;
        if !status.success() {
            return Err("could not build the Phonon runtime for Android".into());
        }
    }
    if !marker.is_file() {
        return Err("Phonon build did not produce libptts_ffi.so".into());
    }
    println!("cargo:rerun-if-changed={}", marker.display());
    Ok(marker)
}

/// sherpa-onnx v1.13.8, the release commit. Header hash stays SHERPA_HEADER_SHA256.
const SHERPA_COMMIT: &str = "11afbd009a7f8c08f4bcf2fc1b265d0df4670fbf";
const SHERPA_GIT: &str = "https://github.com/k2-fsa/sherpa-onnx.git";
/// ONNX Runtime 1.28.2, the release sherpa-onnx 1.13.8 links. The commit message
/// is "ORT 1.28.2 Cherry Pick (#32363)". microsoft/onnxruntime did not resolve
/// on 4 Dec 2026, so the default remote is a public tree that has this commit.
/// ONNXRUNTIME_GIT can point at another remote of the same commit.
const ONNXRUNTIME_COMMIT: &str = "33ca9628233dc8f002435e868d4c2e9f82766ca1";
const ONNXRUNTIME_GIT_DEFAULT: &str = "https://github.com/clibdev/onnxruntime.git";

/// Build sherpa-onnx and ONNX Runtime from the pinned source commits.
/// Does not download the prebuilt Android zip. A prebuilt zip left in the
/// sherpa tree fails the build.
fn prepare_sherpa_from_source(
    cache: &std::path::Path,
    ndk: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let dest = cache.join(format!("sherpa-onnx-{SHERPA_TAG}-source"));
    let marker = dest.join("libsherpa-onnx-c-api.so");
    let runtime = dest.join("libonnxruntime.so");
    let header = dest.join("include/c-api.h");
    if marker.is_file()
        && runtime.is_file()
        && header.is_file()
        && sha256_file(&header)? == SHERPA_HEADER_SHA256
    {
        return Ok(dest);
    }
    let ort_src = source_tree(
        "ONNXRUNTIME_SRC",
        &cache.join(format!("onnxruntime-{ONNXRUNTIME_COMMIT}")),
        &std::env::var("ONNXRUNTIME_GIT").unwrap_or_else(|_| ONNXRUNTIME_GIT_DEFAULT.into()),
        ONNXRUNTIME_COMMIT,
        true,
        |path| {
            std::fs::read_to_string(path.join("VERSION_NUMBER"))
                .map(|text| text.trim() == "1.28.2")
                .unwrap_or(false)
        },
    )?;
    let (ort_lib, ort_headers) = build_onnxruntime(&ort_src, ndk)?;
    let sherpa_src = source_tree(
        "SHERPA_ONNX_SRC",
        &cache.join(format!("sherpa-onnx-{SHERPA_COMMIT}")),
        SHERPA_GIT,
        SHERPA_COMMIT,
        false,
        |path| {
            std::fs::read_to_string(path.join("CMakeLists.txt"))
                .map(|text| text.contains("set(SHERPA_ONNX_VERSION \"1.13.8\")"))
                .unwrap_or(false)
                && sha256_file(&path.join("sherpa-onnx/c-api/c-api.h"))
                    .ok()
                    .as_deref()
                    == Some(SHERPA_HEADER_SHA256)
        },
    )?;
    let built = build_sherpa(&sherpa_src, ndk, &ort_lib, &ort_headers)?;
    refuse_prebuilt_ort(&sherpa_src)?;
    std::fs::create_dir_all(dest.join("include")).map_err(|err| err.to_string())?;
    copy_file(&built, &marker)?;
    copy_file(&ort_lib, &runtime)?;
    let header_src = sherpa_src.join("sherpa-onnx/c-api/c-api.h");
    copy_file(&header_src, &header)?;
    if sha256_file(&header)? != SHERPA_HEADER_SHA256 {
        return Err("sherpa-onnx c-api.h does not match the pinned hash".into());
    }
    Ok(dest)
}

fn source_tree(
    env_key: &str,
    cache_dir: &std::path::Path,
    url: &str,
    commit: &str,
    submodules: bool,
    sentinel: impl Fn(&std::path::Path) -> bool,
) -> Result<std::path::PathBuf, String> {
    if let Ok(dir) = std::env::var(env_key) {
        if !dir.is_empty() {
            let path = std::path::PathBuf::from(&dir);
            accept_tree(&path, commit, &sentinel)?;
            if submodules {
                ensure_submodules(&path)?;
            }
            return Ok(path);
        }
    }
    ensure_commit(cache_dir, url, commit, submodules)?;
    accept_tree(cache_dir, commit, &sentinel)?;
    Ok(cache_dir.to_path_buf())
}

fn accept_tree(
    path: &std::path::Path,
    commit: &str,
    sentinel: &impl Fn(&std::path::Path) -> bool,
) -> Result<(), String> {
    match git_head(path) {
        Some(head) if head == commit => Ok(()),
        Some(head) => Err(format!("{} is {head}, expected {commit}", path.display())),
        None if sentinel(path) => Ok(()),
        None => Err(format!(
            "{} is not commit {commit} and has no .git to check",
            path.display()
        )),
    }
}

fn ensure_commit(
    dir: &std::path::Path,
    url: &str,
    commit: &str,
    submodules: bool,
) -> Result<(), String> {
    if git_head(dir).as_deref() == Some(commit) {
        if submodules {
            ensure_submodules(dir)?;
        }
        return Ok(());
    }
    if dir.exists() {
        std::fs::remove_dir_all(dir).map_err(|err| err.to_string())?;
    }
    std::fs::create_dir_all(dir).map_err(|err| err.to_string())?;
    run_cmd(
        std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["init"]),
        "git init",
    )?;
    run_cmd(
        std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["remote", "add", "origin", url]),
        "git remote",
    )?;
    run_cmd(
        std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["fetch", "--depth", "1", "origin", commit]),
        "git fetch",
    )?;
    run_cmd(
        std::process::Command::new("git").arg("-C").arg(dir).args([
            "checkout",
            "--detach",
            "FETCH_HEAD",
        ]),
        "git checkout",
    )?;
    if git_head(dir).as_deref() != Some(commit) {
        return Err(format!("{url} checkout is not {commit}"));
    }
    if submodules {
        ensure_submodules(dir)?;
    }
    Ok(())
}

fn ensure_submodules(dir: &std::path::Path) -> Result<(), String> {
    let shallow = std::process::Command::new("git")
        .arg("-C")
        .arg(dir)
        .args([
            "submodule",
            "update",
            "--init",
            "--recursive",
            "--depth",
            "1",
        ])
        .status()
        .map_err(|err| format!("git submodule: {err}"))?;
    if shallow.success() {
        return Ok(());
    }
    run_cmd(
        std::process::Command::new("git").arg("-C").arg(dir).args([
            "submodule",
            "update",
            "--init",
            "--recursive",
        ]),
        "git submodule",
    )
}

fn build_onnxruntime(
    src: &std::path::Path,
    ndk: &std::path::Path,
) -> Result<(std::path::PathBuf, std::path::PathBuf), String> {
    let headers = src.join("include/onnxruntime/core/session");
    if !headers.join("onnxruntime_cxx_api.h").is_file() {
        return Err("onnxruntime public headers are missing".into());
    }
    if let Some(lib) = onnxruntime_library(src) {
        return Ok((lib, headers));
    }
    let sdk = android_sdk_dir();
    let jobs = std::thread::available_parallelism()
        .map(|count| count.get().to_string())
        .unwrap_or_else(|_| "4".into());
    run_cmd(
        std::process::Command::new("bash")
            .current_dir(src)
            .arg(src.join("build.sh"))
            .arg("--android")
            .arg("--android_sdk_path")
            .arg(&sdk)
            .arg("--android_ndk_path")
            .arg(ndk)
            .arg("--android_abi")
            .arg("arm64-v8a")
            .arg("--android_api")
            .arg("26")
            .arg("--build_shared_lib")
            .arg("--config")
            .arg("Release")
            .arg("--parallel")
            .arg(&jobs)
            .arg("--skip_tests")
            .arg("--cmake_generator")
            .arg("Ninja")
            .arg("--allow_running_as_root"),
        "onnxruntime from source",
    )?;
    let lib = onnxruntime_library(src)
        .ok_or_else(|| "onnxruntime source build did not produce libonnxruntime.so".to_string())?;
    let bytes = std::fs::metadata(&lib)
        .map_err(|err| err.to_string())?
        .len();
    if bytes < 1_000_000 {
        return Err(format!("{} is only {bytes} bytes", lib.display()));
    }
    Ok((lib, headers))
}

fn build_sherpa(
    src: &std::path::Path,
    ndk: &std::path::Path,
    ort_lib: &std::path::Path,
    ort_headers: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    if let Some(lib) = find_shared_lib(
        &src.join("build-android-arm64-v8a-fdroid"),
        "libsherpa-onnx-c-api.so",
    ) {
        return Ok(lib);
    }
    let build_dir = src.join("build-android-arm64-v8a-fdroid");
    let toolchain = ndk.join("build/cmake/android.toolchain.cmake");
    let jobs = std::thread::available_parallelism()
        .map(|count| count.get().to_string())
        .unwrap_or_else(|_| "4".into());
    let lib_dir = ort_lib
        .parent()
        .ok_or_else(|| "onnxruntime library has no directory".to_string())?;
    run_cmd(
        std::process::Command::new("cmake")
            .env("SHERPA_ONNXRUNTIME_LIB_DIR", lib_dir)
            .env("SHERPA_ONNXRUNTIME_INCLUDE_DIR", ort_headers)
            .env("ANDROID_NDK", ndk)
            .arg("-S")
            .arg(src)
            .arg("-B")
            .arg(&build_dir)
            .arg("-G")
            .arg("Ninja")
            .arg(format!("-DCMAKE_TOOLCHAIN_FILE={}", toolchain.display()))
            .arg("-DANDROID_ABI=arm64-v8a")
            .arg("-DANDROID_PLATFORM=android-26")
            .arg("-DANDROID_STL=c++_shared")
            .arg("-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON")
            .arg("-DCMAKE_BUILD_TYPE=Release")
            .arg("-DBUILD_SHARED_LIBS=ON")
            .arg("-DSHERPA_ONNX_ENABLE_C_API=ON")
            .arg("-DSHERPA_ONNX_ENABLE_JNI=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_BINARY=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_PYTHON=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_TESTS=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_CHECK=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_PORTAUDIO=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_WEBSOCKET=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_TTS=ON")
            .arg("-DSHERPA_ONNX_ENABLE_SPEAKER_DIARIZATION=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_RKNN=OFF")
            .arg("-DSHERPA_ONNX_ENABLE_QNN=OFF")
            .arg("-DSHERPA_ONNX_USE_PRE_INSTALLED_ONNXRUNTIME_IF_AVAILABLE=ON")
            .arg("-DSHERPA_ONNX_LINK_LIBSTDCPP_STATICALLY=OFF")
            .arg("-DBUILD_PIPER_PHONMIZE_EXE=OFF")
            .arg("-DBUILD_PIPER_PHONMIZE_TESTS=OFF")
            .arg("-DBUILD_ESPEAK_NG_EXE=OFF")
            .arg("-DBUILD_ESPEAK_NG_TESTS=OFF"),
        "cmake sherpa-onnx from source",
    )?;
    refuse_prebuilt_ort(&build_dir)?;
    run_cmd(
        std::process::Command::new("cmake")
            .arg("--build")
            .arg(&build_dir)
            .arg("--target")
            .arg("sherpa-onnx-c-api")
            .arg("--parallel")
            .arg(&jobs),
        "build sherpa-onnx from source",
    )?;
    refuse_prebuilt_ort(src)?;
    find_shared_lib(
        &src.join("build-android-arm64-v8a-fdroid"),
        "libsherpa-onnx-c-api.so",
    )
    .ok_or_else(|| "sherpa-onnx source build did not produce libsherpa-onnx-c-api.so".into())
}

fn onnxruntime_library(src: &std::path::Path) -> Option<std::path::PathBuf> {
    let known = [
        src.join("build/Android/Release/libonnxruntime.so"),
        src.join("build/Android/MinSizeRel/libonnxruntime.so"),
        src.join("build/Android/RelWithDebInfo/libonnxruntime.so"),
    ];
    known
        .into_iter()
        .find(|path| path.is_file())
        .or_else(|| find_shared_lib(&src.join("build/Android"), "libonnxruntime.so"))
}

fn android_sdk_dir() -> String {
    std::env::var("ANDROID_HOME")
        .or_else(|_| std::env::var("ANDROID_SDK_ROOT"))
        .unwrap_or_else(|_| {
            let home = std::env::var("HOME").unwrap_or_default();
            format!("{home}/Android/Sdk")
        })
}

fn find_shared_lib(root: &std::path::Path, name: &str) -> Option<std::path::PathBuf> {
    let mut found = Vec::new();
    collect_named(root, name, &mut found).ok()?;
    found
        .into_iter()
        .max_by_key(|path| std::fs::metadata(path).map(|meta| meta.len()).unwrap_or(0))
}

fn collect_named(
    dir: &std::path::Path,
    name: &str,
    out: &mut Vec<std::path::PathBuf>,
) -> Result<(), String> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in std::fs::read_dir(dir).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let path = entry.path();
        if path.file_name().and_then(|item| item.to_str()) == Some(".git") {
            continue;
        }
        if path.is_dir() {
            collect_named(&path, name, out)?;
        } else if path.file_name().and_then(|item| item.to_str()) == Some(name) {
            out.push(path);
        }
    }
    Ok(())
}

fn refuse_prebuilt_ort(dir: &std::path::Path) -> Result<(), String> {
    let mut found = Vec::new();
    collect_archives(dir, &mut found)?;
    if let Some(path) = found.first() {
        return Err(format!(
            "F-Droid build found a prebuilt onnxruntime archive at {}",
            path.display()
        ));
    }
    Ok(())
}

fn collect_archives(
    dir: &std::path::Path,
    out: &mut Vec<std::path::PathBuf>,
) -> Result<(), String> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in std::fs::read_dir(dir).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let path = entry.path();
        if path.file_name().and_then(|item| item.to_str()) == Some(".git") {
            continue;
        }
        if path.is_dir() {
            collect_archives(&path, out)?;
        } else if let Some(name) = path.file_name().and_then(|item| item.to_str()) {
            if name.starts_with("onnxruntime-android-")
                && (name.ends_with(".zip") || name.ends_with(".tgz") || name.ends_with(".tar.bz2"))
            {
                out.push(path);
            }
        }
    }
    Ok(())
}

fn run_cmd(cmd: &mut std::process::Command, what: &str) -> Result<(), String> {
    let status = cmd.status().map_err(|err| format!("{what}: {err}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("{what} failed"))
    }
}

fn prepare_sherpa(cache: &std::path::Path) -> Result<std::path::PathBuf, String> {
    let dest = cache.join(format!("sherpa-onnx-{SHERPA_TAG}"));
    let marker = dest.join("libsherpa-onnx-c-api.so");
    let header = dest.join("include/c-api.h");
    let archive = cache.join(format!("sherpa-onnx-{SHERPA_TAG}-android.tar.bz2"));
    let archive_url = format!(
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/{SHERPA_TAG}/sherpa-onnx-{SHERPA_TAG}-android.tar.bz2"
    );
    ensure_pinned(&archive_url, &archive, SHERPA_ARCHIVE_SHA256)?;
    if marker.is_file() && header.is_file() {
        let header_url = format!(
            "https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/{SHERPA_TAG}/sherpa-onnx/c-api/c-api.h"
        );
        ensure_pinned(&header_url, &header, SHERPA_HEADER_SHA256)?;
        return Ok(dest);
    }
    std::fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
    let status = std::process::Command::new("tar")
        .args([
            "-xjf",
            archive.to_str().unwrap_or(""),
            "-C",
            dest.to_str().unwrap_or(""),
            "./jniLibs/arm64-v8a",
        ])
        .status()
        .map_err(|e| format!("tar sherpa: {e}"))?;
    if !status.success() {
        return Err("could not unpack sherpa-onnx android libraries".into());
    }
    let extracted = dest.join("jniLibs/arm64-v8a");
    copy_file(&extracted.join("libsherpa-onnx-c-api.so"), &marker)?;
    copy_file(
        &extracted.join("libonnxruntime.so"),
        &dest.join("libonnxruntime.so"),
    )?;
    std::fs::create_dir_all(dest.join("include")).map_err(|e| e.to_string())?;
    let header_url = format!(
        "https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/{SHERPA_TAG}/sherpa-onnx/c-api/c-api.h"
    );
    ensure_pinned(&header_url, &header, SHERPA_HEADER_SHA256)?;
    Ok(dest)
}

fn prepare_llama(
    cache: &std::path::Path,
    ndk: &std::path::Path,
) -> Result<std::path::PathBuf, String> {
    let dest = cache.join(format!("llama.cpp-{LLAMA_TAG}"));
    let stamp = dest.join("build/built.stamp");
    let archive = cache.join(format!("llama.cpp-{LLAMA_TAG}.tar.gz"));
    let url = format!("https://github.com/ggml-org/llama.cpp/archive/refs/tags/{LLAMA_TAG}.tar.gz");
    ensure_pinned(&url, &archive, LLAMA_ARCHIVE_SHA256)?;
    if stamp.is_file() && dest.join("CMakeLists.txt").is_file() {
        return Ok(dest);
    }
    if !dest.join("CMakeLists.txt").is_file() {
        std::fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        let status = std::process::Command::new("tar")
            .args([
                "-xzf",
                archive.to_str().unwrap_or(""),
                "-C",
                dest.to_str().unwrap_or(""),
                "--strip-components=1",
            ])
            .status()
            .map_err(|e| format!("tar llama: {e}"))?;
        if !status.success() {
            return Err("could not unpack llama.cpp".into());
        }
    }
    let toolchain = ndk.join("build/cmake/android.toolchain.cmake");
    let build_dir = dest.join("build");
    let jobs = std::thread::available_parallelism()
        .map(|n| n.get().to_string())
        .unwrap_or_else(|_| "4".into());
    let configure = std::process::Command::new("cmake")
        .arg("-S")
        .arg(&dest)
        .arg("-B")
        .arg(&build_dir)
        .arg("-G")
        .arg("Ninja")
        .arg(format!("-DCMAKE_TOOLCHAIN_FILE={}", toolchain.display()))
        .arg("-DANDROID_ABI=arm64-v8a")
        .arg("-DANDROID_PLATFORM=android-26")
        .arg("-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON")
        .arg("-DCMAKE_BUILD_TYPE=Release")
        .arg("-DCMAKE_POSITION_INDEPENDENT_CODE=ON")
        .arg("-DBUILD_SHARED_LIBS=OFF")
        .arg("-DGGML_NATIVE=OFF")
        .arg("-DGGML_OPENMP=OFF")
        .arg("-DGGML_LLAMAFILE=OFF")
        .arg("-DLLAMA_CURL=OFF")
        .arg("-DLLAMA_BUILD_TESTS=OFF")
        .arg("-DLLAMA_BUILD_EXAMPLES=OFF")
        .arg("-DLLAMA_BUILD_SERVER=OFF")
        .arg("-DLLAMA_BUILD_TOOLS=OFF")
        .arg("-DLLAMA_BUILD_APP=OFF")
        .arg("-DLLAMA_BUILD_COMMON=OFF")
        .status()
        .map_err(|e| format!("cmake llama: {e}"))?;
    if !configure.success() {
        return Err("cmake failed while configuring llama.cpp for arm64".into());
    }
    let built = std::process::Command::new("cmake")
        .arg("--build")
        .arg(&build_dir)
        .arg("--target")
        .arg("llama")
        .arg("--parallel")
        .arg(&jobs)
        .status()
        .map_err(|e| format!("cmake build llama: {e}"))?;
    if !built.success() {
        return Err("llama.cpp failed to build for arm64".into());
    }
    std::fs::write(&stamp, LLAMA_TAG).map_err(|e| e.to_string())?;
    Ok(dest)
}

fn collect_static_libs(
    dir: &std::path::Path,
    out: &mut Vec<std::path::PathBuf>,
) -> Result<(), String> {
    if !dir.exists() {
        return Ok(());
    }
    for entry in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.is_dir() {
            collect_static_libs(&path, out)?;
        } else if path.extension().and_then(|ext| ext.to_str()) == Some("a") {
            out.push(path);
        }
    }
    Ok(())
}

fn git_head(repo: &std::path::Path) -> Option<String> {
    let output = std::process::Command::new("git")
        .arg("-C")
        .arg(repo)
        .args(["rev-parse", "HEAD"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

fn sha256_file(path: &std::path::Path) -> Result<String, String> {
    let output = std::process::Command::new("sha256sum")
        .arg(path)
        .output()
        .map_err(|err| format!("sha256sum {}: {err}", path.display()))?;
    if !output.status.success() {
        return Err(format!("sha256sum failed for {}", path.display()));
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.split_whitespace()
        .next()
        .map(str::to_string)
        .filter(|hash| hash.len() == 64)
        .ok_or_else(|| format!("sha256sum returned nothing for {}", path.display()))
}

fn ensure_pinned(url: &str, dest: &std::path::Path, expected: &str) -> Result<(), String> {
    if dest.is_file() && sha256_file(dest)? == expected {
        return Ok(());
    }
    if dest.exists() {
        std::fs::remove_file(dest).map_err(|err| err.to_string())?;
    }
    download(url, dest)?;
    let got = sha256_file(dest)?;
    if got != expected {
        let _ = std::fs::remove_file(dest);
        return Err(format!("{url} sha256 was {got}, expected {expected}"));
    }
    Ok(())
}

fn download(url: &str, dest: &std::path::Path) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = dest.with_extension("partial");
    let status = std::process::Command::new("curl")
        .args(["-fL", "--retry", "3", "--retry-delay", "2", "-o"])
        .arg(&tmp)
        .arg(url)
        .status()
        .map_err(|e| format!("curl {url}: {e}"))?;
    if !status.success() {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("download failed: {url}"));
    }
    std::fs::rename(&tmp, dest).map_err(|e| e.to_string())?;
    Ok(())
}

fn copy_file(from: &std::path::Path, to: &std::path::Path) -> Result<(), String> {
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if to.symlink_metadata().is_ok() {
        std::fs::remove_file(to).map_err(|e| e.to_string())?;
    }
    let bytes = std::fs::read(from).map_err(|e| format!("read {}: {e}", from.display()))?;
    if bytes.len() < 100_000
        && from.file_name().and_then(|name| name.to_str()) == Some("libc++_shared.so")
    {
        return Err(format!("{} is only {} bytes", from.display(), bytes.len()));
    }
    std::fs::write(to, &bytes).map_err(|e| format!("write {}: {e}", to.display()))?;
    Ok(())
}
