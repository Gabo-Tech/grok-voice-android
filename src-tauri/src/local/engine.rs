//! Android links Moonshine, Piper, and llama.cpp, and runs TinyASR in Rust.
//! Host builds keep the same call shape so routing tests run without a device.

use super::packs::ModelPaths;

/// Context stays 2048 so a turn that still carries pinned facts fits.
/// The reply cap is short on purpose: a spoken sentence is a few dozen tokens.
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub const LLM_N_CTX: i32 = 2048;
#[cfg_attr(not(target_os = "android"), allow(dead_code))]
pub const LLM_MAX_TOKENS: i32 = 160;

pub struct Engines {
    #[cfg(target_os = "android")]
    inner: Native,
}

#[cfg(target_os = "android")]
struct Native {
    /// Null when `tiny` hears instead of sherpa-onnx.
    asr: *mut (),
    tiny: Option<super::tinyasr::Recognizer>,
    tts: *mut (),
    llm: *mut (),
}

#[cfg(target_os = "android")]
unsafe impl Send for Engines {}

impl Engines {
    pub fn load(paths: &ModelPaths, threads: i32) -> Result<Self, String> {
        Self::load_parts(paths, threads, true)
    }

    /// Speech and voice only. 1min.ai writes the reply, so llama.cpp stays unloaded.
    pub fn load_speech(paths: &ModelPaths, threads: i32) -> Result<Self, String> {
        Self::load_parts(paths, threads, false)
    }

    fn load_parts(paths: &ModelPaths, threads: i32, with_llm: bool) -> Result<Self, String> {
        #[cfg(target_os = "android")]
        {
            Ok(Self {
                inner: Native::load(paths, threads, with_llm)?,
            })
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = (paths, threads, with_llm);
            Err("On-device speech runs in the Android app.".into())
        }
    }

    pub fn transcribe(&mut self, samples: &[f32]) -> Result<String, String> {
        #[cfg(target_os = "android")]
        {
            self.inner.transcribe(samples)
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = samples;
            Err("On-device speech runs in the Android app.".into())
        }
    }

    pub fn complete(&mut self, prompt: &str, grammar: &str) -> Result<String, String> {
        #[cfg(target_os = "android")]
        {
            self.inner.complete(prompt, grammar)
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = (prompt, grammar);
            Err("On-device speech runs in the Android app.".into())
        }
    }

    pub fn synthesize(&mut self, text: &str) -> Result<(Vec<f32>, u32), String> {
        #[cfg(target_os = "android")]
        {
            self.inner.synthesize(text)
        }
        #[cfg(not(target_os = "android"))]
        {
            let _ = text;
            Err("On-device speech runs in the Android app.".into())
        }
    }
}

#[cfg(target_os = "android")]
mod ffi {
    use std::os::raw::{c_char, c_int};

    unsafe extern "C" {
        pub fn gv_asr_load_online(
            encoder: *const c_char,
            decoder: *const c_char,
            joiner: *const c_char,
            tokens: *const c_char,
            threads: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> *mut ();
        pub fn gv_asr_load_transducer(
            encoder: *const c_char,
            decoder: *const c_char,
            joiner: *const c_char,
            tokens: *const c_char,
            threads: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> *mut ();
        pub fn gv_asr_load(
            preprocess: *const c_char,
            encoder: *const c_char,
            uncached: *const c_char,
            cached: *const c_char,
            tokens: *const c_char,
            threads: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> *mut ();
        pub fn gv_asr_free(asr: *mut ());
        pub fn gv_asr_transcribe(
            asr: *mut (),
            samples: *const f32,
            n: c_int,
            sample_rate: c_int,
            out: *mut c_char,
            out_len: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> c_int;
        pub fn gv_tts_load(
            model: *const c_char,
            tokens: *const c_char,
            data_dir: *const c_char,
            threads: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> *mut ();
        pub fn gv_tts_free(tts: *mut ());
        pub fn gv_tts_synth(
            tts: *mut (),
            text: *const c_char,
            samples: *mut *mut f32,
            n: *mut c_int,
            sample_rate: *mut c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> c_int;
        pub fn gv_llm_load(
            model: *const c_char,
            n_ctx: c_int,
            threads: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> *mut ();
        pub fn gv_llm_free(llm: *mut ());
        pub fn gv_llm_complete(
            llm: *mut (),
            prompt: *const c_char,
            grammar: *const c_char,
            max_tokens: c_int,
            out: *mut c_char,
            out_len: c_int,
            err: *mut c_char,
            err_len: c_int,
        ) -> c_int;
        pub fn gv_free(ptr: *mut ());
    }
}

#[cfg(target_os = "android")]
impl Native {
    fn load(paths: &ModelPaths, threads: i32, with_llm: bool) -> Result<Self, String> {
        use ffi::*;
        use std::os::raw::c_int;

        let encoder = c_path(&paths.encoder)?;
        let tokens = c_path(&paths.stt_tokens)?;
        let mut err = err_buf();
        let mut tiny = None;
        let asr = if paths.asr == "tinyasr" {
            tiny = Some(super::tinyasr::Recognizer::load(
                &paths.encoder,
                &paths.preprocess,
                paths.tiny_lang,
                threads,
            )?);
            std::ptr::null_mut()
        } else if paths.asr == "online" {
            let decoder = c_path(&paths.uncached)?;
            let joiner = c_path(&paths.joiner)?;
            unsafe {
                gv_asr_load_online(
                    encoder.as_ptr(),
                    decoder.as_ptr(),
                    joiner.as_ptr(),
                    tokens.as_ptr(),
                    threads,
                    err.as_mut_ptr(),
                    err.len() as c_int,
                )
            }
        } else if paths.asr == "transducer" {
            let decoder = c_path(&paths.uncached)?;
            let joiner = c_path(&paths.joiner)?;
            unsafe {
                gv_asr_load_transducer(
                    encoder.as_ptr(),
                    decoder.as_ptr(),
                    joiner.as_ptr(),
                    tokens.as_ptr(),
                    threads,
                    err.as_mut_ptr(),
                    err.len() as c_int,
                )
            }
        } else {
            let preprocess = c_path(&paths.preprocess)?;
            let uncached = c_path(&paths.uncached)?;
            let cached = c_path(&paths.cached)?;
            unsafe {
                gv_asr_load(
                    preprocess.as_ptr(),
                    encoder.as_ptr(),
                    uncached.as_ptr(),
                    cached.as_ptr(),
                    tokens.as_ptr(),
                    threads,
                    err.as_mut_ptr(),
                    err.len() as c_int,
                )
            }
        };
        if asr.is_null() && tiny.is_none() {
            return Err(
                read_buf(&err).unwrap_or_else(|| "could not load speech recognition".into())
            );
        }
        let tts =
            if paths.tts_model.is_file() && paths.tts_tokens.is_file() && paths.tts_data.is_dir() {
                let model = c_path(&paths.tts_model)?;
                let tts_tokens = c_path(&paths.tts_tokens)?;
                let data = c_path(&paths.tts_data)?;
                let loaded = unsafe {
                    gv_tts_load(
                        model.as_ptr(),
                        tts_tokens.as_ptr(),
                        data.as_ptr(),
                        threads,
                        err.as_mut_ptr(),
                        err.len() as c_int,
                    )
                };
                if loaded.is_null() {
                    log::warn!(
                        "piper voice did not load ({})",
                        read_buf(&err).unwrap_or_else(|| "could not load the voice".into())
                    );
                }
                loaded
            } else {
                std::ptr::null_mut()
            };
        let llm = if with_llm {
            let llm_path = c_path(&paths.llm)?;
            unsafe {
                gv_llm_load(
                    llm_path.as_ptr(),
                    LLM_N_CTX,
                    threads,
                    err.as_mut_ptr(),
                    err.len() as c_int,
                )
            }
        } else {
            std::ptr::null_mut()
        };
        if with_llm && llm.is_null() {
            unsafe {
                gv_tts_free(tts);
                gv_asr_free(asr);
            }
            return Err(
                read_buf(&err).unwrap_or_else(|| "could not load the language model".into())
            );
        }
        Ok(Self {
            asr,
            tiny,
            tts,
            llm,
        })
    }

    fn transcribe(&self, samples: &[f32]) -> Result<String, String> {
        use ffi::*;
        use std::os::raw::c_int;
        if let Some(tiny) = &self.tiny {
            return tiny.transcribe(samples);
        }
        let mut out = text_buf(4096);
        let mut err = err_buf();
        let rc = unsafe {
            gv_asr_transcribe(
                self.asr,
                samples.as_ptr(),
                samples.len() as c_int,
                16_000,
                out.as_mut_ptr(),
                out.len() as c_int,
                err.as_mut_ptr(),
                err.len() as c_int,
            )
        };
        if rc != 0 {
            return Err(read_buf(&err).unwrap_or_else(|| "speech recognition failed".into()));
        }
        Ok(read_buf(&out).unwrap_or_default())
    }

    fn complete(&self, prompt: &str, grammar: &str) -> Result<String, String> {
        use ffi::*;
        use std::ffi::CString;
        use std::os::raw::c_int;
        if self.llm.is_null() {
            return Err("language model is not loaded".into());
        }
        let prompt = CString::new(prompt).map_err(|_| "prompt contained a null".to_string())?;
        let grammar = CString::new(grammar).map_err(|_| "grammar contained a null".to_string())?;
        let mut out = text_buf(8192);
        let mut err = err_buf();
        let rc = unsafe {
            gv_llm_complete(
                self.llm,
                prompt.as_ptr(),
                grammar.as_ptr(),
                LLM_MAX_TOKENS,
                out.as_mut_ptr(),
                out.len() as c_int,
                err.as_mut_ptr(),
                err.len() as c_int,
            )
        };
        if rc != 0 {
            return Err(read_buf(&err).unwrap_or_else(|| "the language model failed".into()));
        }
        Ok(read_buf(&out).unwrap_or_default())
    }

    fn synthesize(&self, text: &str) -> Result<(Vec<f32>, u32), String> {
        use ffi::*;
        use std::ffi::CString;
        use std::os::raw::c_int;
        if self.tts.is_null() {
            return Err("the Piper voice is not on this phone".into());
        }
        let text = CString::new(text).map_err(|_| "text contained a null".to_string())?;
        let mut samples = std::ptr::null_mut();
        let mut n: c_int = 0;
        let mut rate: c_int = 0;
        let mut err = err_buf();
        let rc = unsafe {
            gv_tts_synth(
                self.tts,
                text.as_ptr(),
                &mut samples,
                &mut n,
                &mut rate,
                err.as_mut_ptr(),
                err.len() as c_int,
            )
        };
        if rc != 0 || samples.is_null() || n <= 0 {
            return Err(read_buf(&err).unwrap_or_else(|| "speech synthesis failed".into()));
        }
        let pcm = unsafe { std::slice::from_raw_parts(samples, n as usize) }.to_vec();
        unsafe { gv_free(samples.cast()) };
        Ok((pcm, rate.max(0) as u32))
    }
}

#[cfg(target_os = "android")]
impl Drop for Native {
    fn drop(&mut self) {
        use ffi::*;
        unsafe {
            if !self.llm.is_null() {
                gv_llm_free(self.llm);
            }
            if !self.tts.is_null() {
                gv_tts_free(self.tts);
            }
            if !self.asr.is_null() {
                gv_asr_free(self.asr);
            }
        }
    }
}

#[cfg(target_os = "android")]
fn err_buf() -> Vec<std::os::raw::c_char> {
    vec![0; 512]
}

#[cfg(target_os = "android")]
fn text_buf(n: usize) -> Vec<std::os::raw::c_char> {
    vec![0; n]
}

#[cfg(target_os = "android")]
fn c_path(path: &std::path::Path) -> Result<std::ffi::CString, String> {
    std::ffi::CString::new(path.to_string_lossy().as_bytes())
        .map_err(|_| "model path contained a null".into())
}

/// Piper only. This does not load the language model or start a Talk session.
#[cfg(target_os = "android")]
struct HeldVoice {
    key: String,
    tts: *mut (),
}

#[cfg(target_os = "android")]
unsafe impl Send for HeldVoice {}

#[cfg(target_os = "android")]
static PIPER: std::sync::Mutex<Option<HeldVoice>> = std::sync::Mutex::new(None);

#[cfg(target_os = "android")]
static NOTICE_RATE: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(22_050);

#[cfg(target_os = "android")]
pub fn notice_sample_rate() -> i32 {
    NOTICE_RATE.load(std::sync::atomic::Ordering::Relaxed) as i32
}

#[cfg(target_os = "android")]
pub fn set_notice_rate(rate: u32) {
    if rate > 0 {
        NOTICE_RATE.store(rate, std::sync::atomic::Ordering::Relaxed);
    }
}

pub fn preview_piper(
    model: &str,
    tokens: &str,
    data: &str,
    text: &str,
) -> Result<(Vec<f32>, u32), String> {
    #[cfg(target_os = "android")]
    {
        let pcm = synthesize_notice(model, tokens, data, text)?;
        let rate = notice_sample_rate().max(1) as u32;
        let floats = pcm
            .into_iter()
            .map(|sample| sample as f32 / 32768.0)
            .collect();
        return Ok((floats, rate));
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (model, tokens, data, text);
        Err("Voice preview runs in the Android app.".into())
    }
}

#[cfg(target_os = "android")]
pub fn synthesize_notice(
    model: &str,
    tokens: &str,
    data: &str,
    text: &str,
) -> Result<Vec<i16>, String> {
    use ffi::*;
    use std::os::raw::c_int;
    let text = text.trim().chars().take(240).collect::<String>();
    if text.is_empty() {
        return Err("nothing to say".into());
    }
    let key = format!("{model}\n{tokens}\n{data}");
    let mut guard = PIPER.lock().unwrap_or_else(|err| err.into_inner());
    if guard.as_ref().map(|held| held.key.as_str()) != Some(key.as_str()) {
        if let Some(old) = guard.take() {
            unsafe { gv_tts_free(old.tts) };
        }
        let model_c =
            std::ffi::CString::new(model).map_err(|_| "model path contained a null".to_string())?;
        let tokens_c = std::ffi::CString::new(tokens)
            .map_err(|_| "tokens path contained a null".to_string())?;
        let data_c = std::ffi::CString::new(data)
            .map_err(|_| "voice data path contained a null".to_string())?;
        let mut err = err_buf();
        let tts = unsafe {
            gv_tts_load(
                model_c.as_ptr(),
                tokens_c.as_ptr(),
                data_c.as_ptr(),
                2,
                err.as_mut_ptr(),
                err.len() as c_int,
            )
        };
        if tts.is_null() {
            return Err(read_buf(&err).unwrap_or_else(|| "could not load the voice".into()));
        }
        *guard = Some(HeldVoice { key, tts });
    }
    let tts = guard
        .as_ref()
        .map(|held| held.tts)
        .ok_or_else(|| "could not load the voice".to_string())?;
    let spoken = std::ffi::CString::new(text).map_err(|_| "text contained a null".to_string())?;
    let mut samples = std::ptr::null_mut();
    let mut n: c_int = 0;
    let mut rate: c_int = 0;
    let mut err = err_buf();
    let rc = unsafe {
        gv_tts_synth(
            tts,
            spoken.as_ptr(),
            &mut samples,
            &mut n,
            &mut rate,
            err.as_mut_ptr(),
            err.len() as c_int,
        )
    };
    if rc != 0 || samples.is_null() || n <= 0 {
        return Err(read_buf(&err).unwrap_or_else(|| "speech synthesis failed".into()));
    }
    let cap = (rate.max(16_000) as usize).saturating_mul(30);
    let count = (n as usize).min(cap);
    // Piper peaks far below full scale (often around 0.2), so the alarm stream
    // sounds quiet even when the user has not turned it down. Lift the peak to
    // just under clipping. The phone then plays that at the alarm volume they set.
    let mut pcm = unsafe { std::slice::from_raw_parts(samples, count) }.to_vec();
    crate::notices::amplify_notice_pcm(&mut pcm);
    let out: Vec<i16> = pcm
        .iter()
        .copied()
        .map(crate::audio::resample::f32_to_i16)
        .collect();
    unsafe { gv_free(samples.cast()) };
    if rate > 0 {
        NOTICE_RATE.store(rate as u32, std::sync::atomic::Ordering::Relaxed);
    }
    if out.is_empty() {
        return Err("speech synthesis failed".into());
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    #[test]
    fn grammar_exceptions_are_caught_before_they_leave_the_native_call() {
        let src = include_str!("../../native/local_engine.cpp");
        let body_at = src.find("gv_llm_complete_body").expect("sample body");
        let sample_at = src.find("llama_sampler_sample").expect("sampler");
        let accept_at = src.find("llama_sampler_accept").expect("accept");
        let decode_at = src.find("llama_decode").expect("decode");
        let complete_at = src.find("\nint gv_llm_complete(").expect("public entry");
        let guarded = &src[complete_at..];
        assert!(body_at < sample_at && sample_at < accept_at);
        assert!(decode_at < complete_at);
        assert!(guarded.contains("gv_llm_complete_body"));
        assert!(guarded.contains("catch (const std::exception"));
        assert!(guarded.contains("catch (...)"));
        let typed = guarded.find("catch (const std::exception").unwrap();
        let unknown = guarded.find("catch (...)").unwrap();
        assert!(typed < unknown);
        assert!(src.contains("grammar failed:"));
        assert!(src.contains("gv_reply_ready"));
        assert!(src.contains("gv_is_stop_text"));
        assert!(src.contains("<|im_end|>"));
        assert!(src.contains("<end_of_turn>"));
        assert!(src.contains("<|eot_id|>"));
        assert!(src.contains("llama_vocab_get_text"));
        assert!(src.contains("llama_n_ctx"));
        assert!(src.contains("modified_beam_search"));
        assert!(src.contains("max_active_paths = 4"));
        assert!(src.contains("blank_penalty = 0.0f"));
        assert!(src.contains("model_type = \"zipformer2\""));
        assert!(src.contains("SherpaOnnxCreateOnlineRecognizer"));
        assert!(src.contains("cp.n_batch = 256"));
        assert!(src.contains("greedy_search"));
        let build = include_str!("../../build.rs");
        assert!(build.contains("local_engine.cpp"));
        assert!(build.contains("-fexceptions"));
        assert!(super::LLM_MAX_TOKENS <= 160);
        assert!(super::LLM_N_CTX >= super::LLM_MAX_TOKENS + 256);
    }
}

#[cfg(target_os = "android")]
fn read_buf(buf: &[std::os::raw::c_char]) -> Option<String> {
    let text = unsafe { std::ffi::CStr::from_ptr(buf.as_ptr()) }
        .to_string_lossy()
        .trim_matches('\0')
        .trim()
        .to_string();
    if text.is_empty() { None } else { Some(text) }
}
