//! TinyASR, the main on-device speech to text model (Apache-2.0).
//!
//! Weights stay out of the APK. The person downloads them from a pinned
//! Hugging Face revision. The downloads are gzip files; they are unpacked to
//! plain model files that the `tinyasr` crate reads. Moonshine and the NeMo
//! packs stay as other choices until this pack is downloaded. Once it is on
//! the phone it is the main model: English and Spanish share one pack, and
//! German has its own pack.

use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};

use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};

use super::packs::{ModelPaths, PackInfo, PackProgress};

/// English and Spanish pack. The model file lists `en`, `es`, `it`, and `pt`.
pub const ID: &str = "stt-tinyasr";
/// German pack. The model file lists `fr` and `de`.
pub const ID_DE: &str = "stt-tinyasr-de";
pub const LABEL: &str = "TinyASR";
pub const LABEL_DE: &str = "TinyASR German";
pub const DETAIL: &str = "Streaming speech to text for English and Spanish.";
pub const DETAIL_DE: &str = "Streaming speech to text for German.";
pub const LICENSE: &str = "Apache-2.0";
pub const REPO: &str = "TelegramMessenger/TinyASR";
/// Commit on the model repo. File sizes and hashes below are from this tree.
pub const REVISION: &str = "0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239";
const MODEL_NAME: &str = "model.tzf";
const VAD_NAME: &str = "silero_vad.onnx";
const LICENSE_NAME: &str = "LICENSE";
const LICENSE_TEXT: &str = include_str!("../../../docs/licenses/tinyasr-apache-2.0.txt");
pub const LICENSE_SHA256: &str = "58d1e17ffe5109a7ae296caafcadfdbe6a7d176f0bc4ab01e12a689b0499d8bd";
const CHECKSUM: &str = "TinyASR download did not match the expected checksum";
const HOSTS: &[&str] = &["huggingface.co", "*.huggingface.co", "*.hf.co"];

struct FileSpec {
    /// Path inside the Hugging Face repo.
    repo_path: &'static str,
    /// Name of the gzip download while it is in the pack directory.
    gz_name: &'static str,
    /// Bytes of the gzip download.
    gz_bytes: u64,
    /// sha256 of the gzip download (the Hugging Face LFS object id).
    gz_sha256: &'static str,
    /// Name stored under the pack directory after unpacking.
    name: &'static str,
    /// Bytes after unpacking.
    bytes: u64,
    /// sha256 after unpacking.
    sha256: &'static str,
}

struct Spec {
    id: &'static str,
    label: &'static str,
    detail: &'static str,
    /// Languages the app uses this pack for. Other model languages are ignored.
    langs: &'static [&'static str],
    files: &'static [FileSpec],
}

const MODEL_EN: FileSpec = FileSpec {
    repo_path: "models/en-es-it-pt.tzf.gz",
    gz_name: "en-es-it-pt.tzf.gz",
    gz_bytes: 32_201_841,
    gz_sha256: "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20",
    name: MODEL_NAME,
    bytes: 36_923_569,
    sha256: "93d31b5893148bc52012611ad0075fd84d1b51eee5b32bac8fca39fa1c8afdf3",
};

const MODEL_DE: FileSpec = FileSpec {
    repo_path: "models/fr-de.tzf.gz",
    gz_name: "fr-de.tzf.gz",
    gz_bytes: 32_274_593,
    gz_sha256: "bad824503ae2250abab9004e36e863746e540209e01200a2294314e185a6b226",
    name: MODEL_NAME,
    bytes: 37_013_290,
    sha256: "18d414e8063fc51930fde88790432d1072043f8a23962c494371471d3cdbb4dc",
};

const VAD: FileSpec = FileSpec {
    repo_path: "models/silero_vad.onnx.gz",
    gz_name: "silero_vad.onnx.gz",
    gz_bytes: 1_936_861,
    gz_sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
    name: VAD_NAME,
    bytes: 2_204_103,
    sha256: "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31",
};

const SPECS: &[Spec] = &[
    Spec {
        id: ID,
        label: LABEL,
        detail: DETAIL,
        langs: &["en", "es"],
        files: &[MODEL_EN, VAD],
    },
    Spec {
        id: ID_DE,
        label: LABEL_DE,
        detail: DETAIL_DE,
        langs: &["de"],
        files: &[MODEL_DE, VAD],
    },
];

/// The pack that holds the hearing model for a speech language code.
pub fn pack_for(lang: &str) -> Option<&'static str> {
    match lang {
        "en" | "es" => Some(ID),
        "de" => Some(ID_DE),
        _ => None,
    }
}

pub fn is_pack(id: &str) -> bool {
    id == ID || id == ID_DE
}

pub fn label(id: &str) -> Option<&'static str> {
    spec_for(id).map(|spec| spec.label)
}

fn spec_for(id: &str) -> Option<&'static Spec> {
    SPECS.iter().find(|spec| spec.id == id)
}

/// Bytes needed for the gzip downloads of one pack.
pub fn download_bytes(id: &str) -> Option<u64> {
    spec_for(id).map(|spec| spec.files.iter().map(|file| file.gz_bytes).sum())
}

fn unpacked_bytes(id: &str) -> u64 {
    spec_for(id)
        .map(|spec| {
            spec.files.iter().map(|file| file.bytes).sum::<u64>() + LICENSE_TEXT.len() as u64
        })
        .unwrap_or(0)
}

pub fn file_url(repo_path: &str) -> String {
    format!("https://huggingface.co/{REPO}/resolve/{REVISION}/{repo_path}")
}

pub fn dir(root: &Path, id: &str) -> PathBuf {
    root.join(id)
}

/// Cheap check: the unpacked files have the pinned sizes and the license is
/// stored. The full sha256 is checked when a file is unpacked.
pub fn ready(root: &Path, id: &str) -> bool {
    let Some(spec) = spec_for(id) else {
        return false;
    };
    let folder = dir(root, id);
    spec.files
        .iter()
        .all(|file| size_matches(&folder.join(file.name), file.bytes))
        && license_matches(&folder.join(LICENSE_NAME))
}

pub fn pack_info(root: &Path, id: &str, selected: bool) -> PackInfo {
    let spec = spec_for(id).expect("tinyasr pack");
    let is_ready = ready(root, id);
    PackInfo {
        id: spec.id.into(),
        label: spec.label.into(),
        detail: spec.detail.into(),
        download_bytes: download_bytes(id).unwrap_or(0),
        installed_bytes: if is_ready {
            unpacked_bytes(id)
        } else {
            installed_bytes(root, id)
        },
        ready: is_ready,
        note: String::new(),
        kind: "speech".into(),
        selected,
        license: LICENSE.into(),
        min_ram_gb: 0,
        strength: 0,
        fit: String::new(),
        recommended: false,
        gate: "allow".into(),
    }
}

/// Point hearing at the TinyASR pack. TinyASR reads `encoder` as the `.tzf`
/// model and `preprocess` as the Silero voice detector. The caller only does
/// this when TinyASR is the model in use for this language.
pub fn apply_paths(paths: &mut ModelPaths, root: &Path, lang: &str) {
    let id = if lang == "de" { ID_DE } else { ID };
    let folder = dir(root, id);
    paths.asr = "tinyasr";
    paths.preprocess = folder.join(VAD_NAME);
    paths.encoder = folder.join(MODEL_NAME);
    paths.uncached = folder.join("unused");
    paths.cached = folder.join("unused");
    paths.joiner = folder.join("unused");
    paths.stt_tokens = folder.join("unused");
    paths.tiny_lang = match lang {
        "de" => "de",
        "es" => "es",
        _ => "en",
    };
}

pub fn download(
    root: &Path,
    id: &str,
    progress: &mut impl FnMut(PackProgress),
) -> Result<(), String> {
    if !crate::fdroid::asset_allowed(id) || !crate::fdroid::license_allowed(LICENSE) {
        return Err(crate::fdroid::REFUSAL.into());
    }
    let spec = spec_for(id).ok_or_else(|| format!("unknown pack {id}"))?;
    let folder = dir(root, id);
    fs::create_dir_all(&folder).map_err(|err| err.to_string())?;
    let total = download_bytes(id).unwrap_or(0);
    let mut received_before = 0u64;
    for file in spec.files {
        let dest = folder.join(file.name);
        if size_matches(&dest, file.bytes) {
            received_before += file.gz_bytes;
            progress(PackProgress {
                id: id.into(),
                received: received_before,
                total,
            });
            continue;
        }
        let url = file_url(file.repo_path);
        if !crate::http::https_url_allowed(&url, HOSTS) {
            return Err("download address was not https".into());
        }
        let gz = folder.join(format!("{}.partial", file.gz_name));
        let _ = fs::remove_file(&gz);
        download_gz(&gz, &url, file, id, received_before, total, progress)?;
        if let Err(err) = unpack_gz(&gz, &dest, file.bytes, file.sha256) {
            let _ = fs::remove_file(&gz);
            return Err(err);
        }
        let _ = fs::remove_file(&gz);
        received_before += file.gz_bytes;
    }
    if !license_matches(&folder.join(LICENSE_NAME)) {
        fs::write(folder.join(LICENSE_NAME), LICENSE_TEXT).map_err(|err| err.to_string())?;
    }
    if !ready(root, id) {
        return Err(format!(
            "{} downloaded, but a file was missing.",
            spec.label
        ));
    }
    Ok(())
}

pub fn delete(root: &Path, id: &str) -> Result<(), String> {
    let folder = dir(root, id);
    if folder.exists() {
        fs::remove_dir_all(&folder).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn download_gz(
    partial: &Path,
    url: &str,
    file: &FileSpec,
    id: &str,
    received_before: u64,
    total: u64,
    progress: &mut impl FnMut(PackProgress),
) -> Result<(), String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(900))
        .connect_timeout(std::time::Duration::from_secs(20))
        .redirect(crate::http::pack_redirect())
        .build()
        .map_err(|err| err.to_string())?;
    let mut response = client
        .get(url)
        .header("user-agent", "Groki/0.1.81")
        .send()
        .map_err(|err| format!("download failed: {err}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("download failed ({status})"));
    }
    if let Some(parent) = partial.parent() {
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    let mut out = File::create(partial).map_err(|err| err.to_string())?;
    let mut hasher = Sha256::new();
    let mut received = 0u64;
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = response
            .read(&mut buf)
            .map_err(|err| format!("download failed: {err}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|err| err.to_string())?;
        received += n as u64;
        progress(PackProgress {
            id: id.into(),
            received: received_before + received,
            total,
        });
    }
    out.flush().map_err(|err| err.to_string())?;
    drop(out);
    if received != file.gz_bytes || hex_encode(&hasher.finalize()) != file.gz_sha256 {
        let _ = fs::remove_file(partial);
        return Err(CHECKSUM.into());
    }
    Ok(())
}

/// Unpack one gzip download, then check the size and sha256 of the output.
fn unpack_gz(src: &Path, dst: &Path, bytes: u64, sha256: &str) -> Result<(), String> {
    let tmp = dst.with_extension("unpacking");
    let result = unpack_into(src, &tmp, bytes, sha256);
    if let Err(err) = result {
        let _ = fs::remove_file(&tmp);
        return Err(err);
    }
    fs::rename(&tmp, dst).map_err(|err| err.to_string())
}

fn unpack_into(src: &Path, tmp: &Path, bytes: u64, sha256: &str) -> Result<(), String> {
    let file = File::open(src).map_err(|err| err.to_string())?;
    let mut decoder = GzDecoder::new(file);
    let mut out = File::create(tmp).map_err(|err| err.to_string())?;
    let mut hasher = Sha256::new();
    let mut written = 0u64;
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = decoder
            .read(&mut buf)
            .map_err(|err| format!("could not unpack the download: {err}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|err| err.to_string())?;
        written += n as u64;
    }
    out.flush().map_err(|err| err.to_string())?;
    drop(out);
    if written != bytes || hex_encode(&hasher.finalize()) != sha256 {
        return Err(CHECKSUM.into());
    }
    Ok(())
}

fn size_matches(path: &Path, bytes: u64) -> bool {
    fs::metadata(path)
        .map(|meta| meta.is_file() && meta.len() == bytes)
        .unwrap_or(false)
}

#[cfg(test)]
fn dest_size(path: &Path) -> u64 {
    fs::metadata(path).map(|meta| meta.len()).unwrap_or(0)
}

fn license_matches(path: &Path) -> bool {
    fs::read(path)
        .map(|bytes| bytes == LICENSE_TEXT.as_bytes())
        .unwrap_or(false)
}

fn installed_bytes(root: &Path, id: &str) -> u64 {
    let folder = dir(root, id);
    let Ok(entries) = fs::read_dir(&folder) else {
        return 0;
    };
    entries
        .flatten()
        .filter_map(|entry| entry.metadata().ok())
        .filter(|meta| meta.is_file())
        .map(|meta| meta.len())
        .sum()
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0xf) as usize] as char);
    }
    out
}

/// Runs TinyASR on 16 kHz mono samples. The model is read-only, so one
/// instance can serve each transcription in turn.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub struct Recognizer {
    models: tinyasr::Models,
    lang: &'static str,
}

#[cfg_attr(not(target_os = "android"), allow(dead_code))]
impl Recognizer {
    pub fn load(model: &Path, vad: &Path, lang: &str, threads: i32) -> Result<Self, String> {
        let mut models = tinyasr::Models::load_file(model, vad)
            .map_err(|err| format!("could not load the TinyASR model: {err}"))?;
        let lang = match lang {
            "de" => "de",
            "es" => "es",
            _ => "en",
        };
        models.set_threads(threads.max(1) as usize);
        Ok(Self { models, lang })
    }

    pub fn transcribe(&self, samples: &[f32]) -> Result<String, String> {
        let mut transcription =
            tinyasr::Transcription::new(&self.models, self.lang, tinyasr::DEFAULT_BEAM)
                .map_err(|err| format!("could not start TinyASR: {err}"))?;
        transcription.push(samples);
        transcription.finish();
        let mut text = String::new();
        for piece in transcription {
            append_words(&mut text, &piece);
        }
        Ok(text.trim().to_string())
    }
}

/// Words join with a space unless the model says a word attaches to the one
/// before it (it does that for scripts that do not use spaces).
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
fn append_words(text: &mut String, words: &[tinyasr::Word]) {
    for word in words {
        if !text.is_empty() && !word.join {
            text.push(' ');
        }
        text.push_str(&word.text);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("gv-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    fn install_placeholder(root: &Path, id: &str) {
        let folder = dir(root, id);
        fs::create_dir_all(&folder).unwrap();
        for file in spec_for(id).unwrap().files {
            File::create(folder.join(file.name))
                .unwrap()
                .set_len(file.bytes)
                .unwrap();
        }
        fs::write(folder.join(LICENSE_NAME), LICENSE_TEXT).unwrap();
    }

    #[test]
    fn pinned_files_are_sized_and_hashed() {
        assert_eq!(download_bytes(ID), Some(34_138_702));
        assert_eq!(download_bytes(ID_DE), Some(34_211_454));
        assert_eq!(download_bytes("stt"), None);
        assert!(is_pack(ID) && is_pack(ID_DE) && !is_pack("stt"));
        assert_eq!(pack_for("en"), Some(ID));
        assert_eq!(pack_for("es"), Some(ID));
        assert_eq!(pack_for("de"), Some(ID_DE));
        assert_eq!(pack_for("pt"), None);
        assert_eq!(pack_for("ca"), None);
        assert_eq!(label(ID), Some("TinyASR"));
        assert_eq!(label(ID_DE), Some("TinyASR German"));
        assert!(file_url("models/fr-de.tzf.gz").contains(REVISION));
        assert!(file_url("models/fr-de.tzf.gz").ends_with("/models/fr-de.tzf.gz"));
        for spec in SPECS {
            assert!(
                spec.langs
                    .iter()
                    .all(|lang| matches!(*lang, "en" | "es" | "de"))
            );
            assert_eq!(spec.files.len(), 2);
            for file in spec.files {
                assert_eq!(file.gz_sha256.len(), 64);
                assert_eq!(file.sha256.len(), 64);
                assert!(file.gz_sha256.chars().all(|c| c.is_ascii_hexdigit()));
                assert!(file.sha256.chars().all(|c| c.is_ascii_hexdigit()));
                assert!(file.gz_bytes > file.bytes / 2);
                assert!(crate::http::https_url_allowed(
                    &file_url(file.repo_path),
                    HOSTS
                ));
            }
        }
        assert_eq!(
            MODEL_EN.sha256,
            "93d31b5893148bc52012611ad0075fd84d1b51eee5b32bac8fca39fa1c8afdf3"
        );
        assert_eq!(
            MODEL_DE.sha256,
            "18d414e8063fc51930fde88790432d1072043f8a23962c494371471d3cdbb4dc"
        );
        assert_eq!(
            VAD.sha256,
            "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31"
        );
        assert_eq!(LICENSE, "Apache-2.0");
        assert!(crate::fdroid::license_allowed(LICENSE));
        assert_eq!(LICENSE_TEXT.len() as u64, 11_357);
        assert_eq!(
            hex_encode(&Sha256::digest(LICENSE_TEXT.as_bytes())),
            LICENSE_SHA256
        );
        assert!(LICENSE_TEXT.contains("Apache License"));
        // The runtime is vendored from a pinned Apache-2.0 commit, not the
        // crates.io 0.1.0 package that still says GPL-3.0-or-later.
        let vendor_license = include_str!("../../vendor/tinyasr/LICENSE");
        assert!(vendor_license.contains("Apache License"));
        assert!(!vendor_license.contains("GNU GENERAL PUBLIC LICENSE"));
        assert!(
            include_str!("../../vendor/tinyasr/Cargo.toml").contains("license = \"Apache-2.0\"")
        );
    }

    #[test]
    fn placeholder_files_make_a_pack_ready() {
        let root = temp_root("tinyasr-ready");
        assert!(!ready(&root, ID));
        install_placeholder(&root, ID);
        assert!(ready(&root, ID));
        assert!(!ready(&root, ID_DE));
        assert!(!ready(&root, "stt"));
        let listed = pack_info(&root, ID, true);
        assert!(listed.ready && listed.selected);
        assert_eq!(listed.license, "Apache-2.0");
        assert_eq!(listed.download_bytes, 34_138_702);
        assert_eq!(listed.installed_bytes, 36_923_569 + 2_204_103 + 11_357);
        assert_eq!(listed.detail, DETAIL);
        delete(&root, ID).unwrap();
        assert!(!ready(&root, ID));
        assert_eq!(pack_info(&root, ID, false).installed_bytes, 0);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn apply_paths_points_at_the_unpacked_files() {
        let root = temp_root("tinyasr-paths");
        let mut paths = super::super::packs::model_paths(&root);
        apply_paths(&mut paths, &root, "en");
        assert_eq!(paths.asr, "tinyasr");
        assert_eq!(paths.tiny_lang, "en");
        assert!(paths.encoder.ends_with("stt-tinyasr/model.tzf"));
        assert!(paths.preprocess.ends_with("stt-tinyasr/silero_vad.onnx"));
        apply_paths(&mut paths, &root, "es");
        assert_eq!(paths.tiny_lang, "es");
        assert!(paths.encoder.ends_with("stt-tinyasr/model.tzf"));
        apply_paths(&mut paths, &root, "de");
        assert_eq!(paths.tiny_lang, "de");
        assert!(paths.encoder.ends_with("stt-tinyasr-de/model.tzf"));
        assert!(paths.preprocess.ends_with("stt-tinyasr-de/silero_vad.onnx"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn unpack_gz_checks_size_and_hash() {
        let root = temp_root("tinyasr-gz");
        let data = b"TinyASR test model bytes".repeat(4000);
        let sha = hex_encode(&Sha256::digest(&data));
        let gz = root.join("model.tzf.gz");
        {
            let mut encoder = flate2::write::GzEncoder::new(
                File::create(&gz).unwrap(),
                flate2::Compression::fast(),
            );
            encoder.write_all(&data).unwrap();
            encoder.finish().unwrap();
        }
        let out = root.join("model.tzf");
        unpack_gz(&gz, &out, data.len() as u64, &sha).unwrap();
        assert_eq!(fs::read(&out).unwrap(), data);
        assert_eq!(dest_size(&out), data.len() as u64);

        let bad = root.join("bad.tzf");
        assert!(unpack_gz(&gz, &bad, data.len() as u64, &"0".repeat(64)).is_err());
        assert!(!bad.exists());
        assert!(!root.join("bad.unpacking").exists());
        assert!(unpack_gz(&gz, &bad, data.len() as u64 + 1, &sha).is_err());
        assert!(!bad.exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn words_join_with_spaces_between_them() {
        let word = |text: &str, join: bool| tinyasr::Word {
            text: text.into(),
            start: 0.0,
            end: 0.0,
            join,
        };
        let mut text = String::new();
        append_words(&mut text, &[word("And", false), word("so", false)]);
        append_words(&mut text, &[word("Americans.", false), word("Ask", false)]);
        assert_eq!(text, "And so Americans. Ask");
        let mut glued = String::new();
        append_words(
            &mut glued,
            &[word("こん", false), word("にちは", true), word("。", true)],
        );
        assert_eq!(glued, "こんにちは。");
    }
}
