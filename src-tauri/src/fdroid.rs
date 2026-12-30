//! F-Droid flavor.
//!
//! Turn it on with `GROKI_FDROID=1` or with `--features fdroid`.
//! `build.rs` reads the same switch and compiles sherpa-onnx and ONNX Runtime
//! from source. The release flavor is unchanged.

/// Shown when Talk or Settings asks for a model this flavor does not offer.
pub const REFUSAL: &str = "This build does not offer that model.";

pub fn enabled() -> bool {
    cfg!(groki_fdroid) || cfg!(feature = "fdroid")
}

/// Catalog ids kept out of this flavor. Weights are not in the APK either way.
/// These are optional downloads the release app can offer and this flavor cannot.
pub fn asset_allowed(id: &str) -> bool {
    if !enabled() {
        return true;
    }
    !EXCLUDED.iter().any(|item| *item == id)
}

/// CC BY-NC and other non-commercial labels stay out even if an id is missed.
pub fn license_allowed(license: &str) -> bool {
    if !enabled() {
        return true;
    }
    let folded = license.trim().to_ascii_lowercase();
    !(folded.contains("non-commercial")
        || folded.contains("noncommercial")
        || folded
            .split(|ch: char| !ch.is_ascii_alphanumeric())
            .any(|part| part == "nc"))
}

const EXCLUDED: &[&str] = &[
    // Piper en_US lessac is trained on the Blizzard 2013 Lessac recordings.
    // That dataset is a research license, not a free license.
    "tts",
    // Gemma Terms of Use. Not a free license.
    "llm-gemma3-1b",
    // Llama 3.2 Community License. Not a free license.
    "llm-llama32-1b",
    // LFM Open License v1.0 limits commercial use.
    "llm-lfm25-350m",
    // VoxNexus ASR Community License 1.0. Custom terms, not a free license.
    "stt-en-voxnexus",
    // CC BY-NC 4.0.
    "phonon-40m-en",
    "phonon-40m-es",
    "phonon-40m-de",
    "phonon-40m-pt",
    "phonon-40m-fr",
    "phonon-40m-multilingual",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn release_flavor_keeps_every_catalog_id() {
        if enabled() {
            return;
        }
        for id in EXCLUDED {
            assert!(asset_allowed(id), "{id}");
        }
        assert!(license_allowed("CC-BY-NC-4.0"));
    }

    #[test]
    fn fdroid_flavor_drops_non_free_catalog_assets() {
        if !enabled() {
            return;
        }
        for id in EXCLUDED {
            assert!(!asset_allowed(id), "{id}");
        }
        for id in [
            "stt",
            "llm",
            "llm-custom",
            "tts-es",
            "tts-de",
            "stt-es",
            "stt-de",
            "stt-tinyasr",
            "stt-tinyasr-de",
            "llm-qwen25-05b",
            "llm-qwen35-08b",
            "llm-qwen35-2b",
            "llm-qwen35-4b",
            "llm-gemma4-e2b",
            "phonon-31m-en",
        ] {
            assert!(asset_allowed(id), "{id}");
        }
        assert!(!license_allowed("CC-BY-NC-4.0"));
        assert!(license_allowed("Apache-2.0"));
        assert!(license_allowed("MIT"));
        assert!(license_allowed("CC0-1.0"));
        assert!(license_allowed("CC-BY-4.0"));
        let root = std::env::temp_dir().join(format!("gv-fdroid-phonon-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let err = crate::local::phonon::download_model(&root, "phonon-40m-en", "hf_token", |_| {})
            .unwrap_err();
        assert!(err.contains("does not offer"), "{err}");
        let pack = crate::local::download_pack(&root, "llm-gemma3-1b", |_| {}).unwrap_err();
        assert!(pack.contains("does not offer"), "{pack}");
        let voice = crate::local::download_pack(&root, "tts", |_| {}).unwrap_err();
        assert!(voice.contains("does not offer"), "{voice}");
        let hearing = crate::local::download_pack(&root, "stt-en-voxnexus", |_| {}).unwrap_err();
        assert!(hearing.contains("does not offer"), "{hearing}");
        let _ = std::fs::remove_dir_all(&root);
    }
}
