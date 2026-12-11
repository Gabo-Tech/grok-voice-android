//! Optional English streaming Zipformer2 transducer.
//!
//! Weights stay out of the APK. The person downloads them from the pinned
//! Hugging Face revision after accepting the gated license. Moonshine stays
//! the default until this pack is installed and chosen.

use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};

use sha2::{Digest, Sha256};

use super::packs::{ModelPaths, PackInfo, PackProgress};

pub const ID: &str = "stt-en-voxnexus";
pub const LABEL: &str = "VoxNexus English";
pub const DETAIL: &str = "Streaming Zipformer2, int8. English only. Powered by VoxNexus.";
pub const LICENSE: &str = "voxnexus-asr-community-1.0";
pub const REPO: &str = "voxnexusai/VoxNexus-ASR-en-24M-v1";
/// Commit on the model repo. File sizes below are from this tree.
pub const REVISION: &str = "4e25a9508c73841d9cf364dc3e807095a3cc2410";
pub const TOKEN_NEEDED: &str = "This model needs a Hugging Face token. Accept its license on the model page, then save the token in Settings.";
const REFUSED: &str =
    "Hugging Face refused this model. Accept the license on its page and check the token.";
const CHECKSUM: &str = "VoxNexus English download did not match the expected checksum";

/// Public license text. The weight files are gated, so their sha256 is not in
/// the anonymous tree. Those files are pinned by exact byte size instead.
pub const LICENSE_SHA256: &str = "bfb82ba15498d92223ee4503e5a1d3538a6eda7fb5725fa9ea79b38c5c92c9ef";

struct FileSpec {
    /// Path inside the Hugging Face repo.
    repo_path: &'static str,
    /// Name stored under the pack directory.
    name: &'static str,
    bytes: u64,
    sha256: &'static str,
}

const FILES: &[FileSpec] = &[
    FileSpec {
        repo_path: "int8/encoder.onnx",
        name: "encoder.onnx",
        bytes: 26_217_513,
        sha256: "",
    },
    FileSpec {
        repo_path: "int8/decoder.onnx",
        name: "decoder.onnx",
        bytes: 671_761,
        sha256: "",
    },
    FileSpec {
        repo_path: "int8/joiner.onnx",
        name: "joiner.onnx",
        bytes: 391_513,
        sha256: "",
    },
    FileSpec {
        repo_path: "int8/tokens.txt",
        name: "tokens.txt",
        bytes: 7_874,
        sha256: "",
    },
    FileSpec {
        repo_path: "LICENSE",
        name: "LICENSE",
        bytes: 16_095,
        sha256: LICENSE_SHA256,
    },
    FileSpec {
        repo_path: "NOTICE",
        name: "NOTICE",
        bytes: 1_017,
        sha256: "",
    },
];

pub fn download_bytes() -> u64 {
    FILES.iter().map(|file| file.bytes).sum()
}

pub fn file_url(repo_path: &str) -> String {
    format!("https://huggingface.co/{REPO}/resolve/{REVISION}/{repo_path}")
}

pub fn dir(root: &Path) -> PathBuf {
    root.join(ID)
}

pub fn ready(root: &Path) -> bool {
    FILES
        .iter()
        .all(|file| file_matches(&dir(root).join(file.name), file))
}

pub fn pack_info(root: &Path, selected: bool) -> PackInfo {
    PackInfo {
        id: ID.into(),
        label: LABEL.into(),
        detail: DETAIL.into(),
        download_bytes: download_bytes(),
        installed_bytes: dir_bytes(&dir(root)),
        ready: ready(root),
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

/// Point English hearing at the streaming transducer. German and Spanish
/// keep their own packs. The caller only does this when the pack is selected.
pub fn apply_paths(paths: &mut ModelPaths, root: &Path) {
    let stt = dir(root);
    paths.asr = "online";
    paths.preprocess = stt.join("unused");
    paths.encoder = stt.join("encoder.onnx");
    paths.uncached = stt.join("decoder.onnx");
    paths.cached = stt.join("unused");
    paths.joiner = stt.join("joiner.onnx");
    paths.stt_tokens = stt.join("tokens.txt");
}

pub fn download(
    root: &Path,
    token: &str,
    progress: &mut impl FnMut(PackProgress),
) -> Result<(), String> {
    if !crate::fdroid::asset_allowed(ID) {
        return Err(crate::fdroid::REFUSAL.into());
    }
    let token = token.trim();
    if token.is_empty() {
        return Err(TOKEN_NEEDED.into());
    }
    let folder = dir(root);
    fs::create_dir_all(&folder).map_err(|err| err.to_string())?;
    let total = download_bytes();
    let mut received_before = 0u64;
    for file in FILES {
        let dest = folder.join(file.name);
        if file_matches(&dest, file) {
            received_before += file.bytes;
            progress(PackProgress {
                id: ID.into(),
                received: received_before,
                total,
            });
            continue;
        }
        let url = file_url(file.repo_path);
        if !crate::http::https_url_allowed(&url, &["huggingface.co", "*.huggingface.co", "*.hf.co"])
        {
            return Err("download address was not https".into());
        }
        download_one(&dest, &url, file, token, received_before, total, progress)?;
        received_before += file.bytes;
    }
    if !ready(root) {
        return Err("VoxNexus English downloaded, but a file was missing.".into());
    }
    Ok(())
}

pub fn delete(root: &Path) -> Result<(), String> {
    let folder = dir(root);
    if folder.exists() {
        fs::remove_dir_all(&folder).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn download_one(
    dest: &Path,
    url: &str,
    file: &FileSpec,
    token: &str,
    received_before: u64,
    total: u64,
    progress: &mut impl FnMut(PackProgress),
) -> Result<(), String> {
    let partial = dest.with_extension(format!(
        "{}.partial",
        dest.extension()
            .and_then(|ext| ext.to_str())
            .unwrap_or("bin")
    ));
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(900))
        .connect_timeout(std::time::Duration::from_secs(20))
        .redirect(crate::http::pack_redirect())
        .build()
        .map_err(|err| err.to_string())?;
    let mut response = client
        .get(url)
        .header("user-agent", "GrokVoice/0.1.76")
        .header("authorization", format!("Bearer {token}"))
        .send()
        .map_err(|err| format!("download failed: {err}"))?;
    let status = response.status();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(REFUSED.into());
    }
    if !status.is_success() {
        return Err(format!("download failed ({status})"));
    }
    if let Some(parent) = partial.parent() {
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    let mut out = File::create(&partial).map_err(|err| err.to_string())?;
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
            id: ID.into(),
            received: received_before + received,
            total,
        });
    }
    out.flush().map_err(|err| err.to_string())?;
    drop(out);
    if received != file.bytes {
        let _ = fs::remove_file(&partial);
        return Err(CHECKSUM.into());
    }
    if !file.sha256.is_empty() && hex_encode(&hasher.finalize()) != file.sha256 {
        let _ = fs::remove_file(&partial);
        return Err(CHECKSUM.into());
    }
    fs::rename(&partial, dest).map_err(|err| err.to_string())?;
    if !file_matches(dest, file) {
        let _ = fs::remove_file(dest);
        return Err(CHECKSUM.into());
    }
    Ok(())
}

fn file_matches(path: &Path, file: &FileSpec) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() != file.bytes {
        return false;
    }
    if file.sha256.is_empty() {
        return true;
    }
    let Ok(bytes) = fs::read(path) else {
        return false;
    };
    hex_encode(&Sha256::digest(bytes)) == file.sha256
}

fn dir_bytes(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_file() {
            total += meta.len();
        } else if meta.is_dir() {
            total += dir_bytes(&entry.path());
        }
    }
    total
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pinned_revision_and_sizes() {
        assert_eq!(download_bytes(), 27_305_773);
        assert!(file_url("int8/encoder.onnx").contains(REVISION));
        assert!(file_url("int8/encoder.onnx").ends_with("/int8/encoder.onnx"));
        assert!(file_url("LICENSE").ends_with("/LICENSE"));
        let names: Vec<&str> = FILES.iter().map(|file| file.name).collect();
        assert_eq!(
            names,
            vec![
                "encoder.onnx",
                "decoder.onnx",
                "joiner.onnx",
                "tokens.txt",
                "LICENSE",
                "NOTICE",
            ]
        );
        let license = include_str!("../../../docs/licenses/voxnexus-asr-community-1.0.txt");
        assert_eq!(
            hex_encode(&Sha256::digest(license.as_bytes())),
            LICENSE_SHA256
        );
        assert!(license.contains("Powered by VoxNexus"));
        assert!(license.contains("No fee"));
        assert!(license.contains("End Users"));
    }
}
