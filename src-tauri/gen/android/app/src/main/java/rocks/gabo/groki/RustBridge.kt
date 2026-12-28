package rocks.gabo.groki

import android.util.Log

/** JNI entry points implemented in `src-tauri/src/lib.rs`. */
object RustBridge {
  private const val LIBRARY = "groki_lib"

  @JvmStatic
  external fun stopListening()

  @JvmStatic
  external fun engineAlive(): Boolean

  @JvmStatic
  external fun ensureUi()

  @JvmStatic
  external fun feedMic(samples: ShortArray, count: Int)

  @JvmStatic
  external fun pollPresentTalk(): Boolean

  @JvmStatic
  external fun pollReopenMic(): Boolean

  @JvmStatic
  external fun pollMicStalled(): Boolean

  @JvmStatic
  external fun note(msg: String): Boolean

  @JvmStatic
  external fun serviceFailed()

  fun stopListeningSafe() {
    try {
      stopListening()
    } catch (e: UnsatisfiedLinkError) {
      Log.w("Groki", "Rust core not loaded; nothing to stop", e)
    }
  }

  fun engineAliveSafe(): Boolean {
    return try {
      System.loadLibrary(LIBRARY)
      engineAlive()
    } catch (e: UnsatisfiedLinkError) {
      Log.w("Groki", "Rust core not loaded", e)
      false
    }
  }

  fun ensureUiSafe() {
    try {
      System.loadLibrary(LIBRARY)
      ensureUi()
    } catch (e: UnsatisfiedLinkError) {
      Log.w("Groki", "Rust core not loaded; window stays with the activity", e)
    }
  }

  fun noteSafe(msg: String): Boolean {
    return try {
      System.loadLibrary(LIBRARY)
      note(msg)
    } catch (e: UnsatisfiedLinkError) {
      false
    }
  }

  fun pollMicStalledSafe(): Boolean {
    return try {
      System.loadLibrary(LIBRARY)
      pollMicStalled()
    } catch (e: UnsatisfiedLinkError) {
      false
    }
  }

  fun serviceFailedSafe() {
    try {
      System.loadLibrary(LIBRARY)
      serviceFailed()
    } catch (e: UnsatisfiedLinkError) {
      Log.w("Groki", "Rust core not loaded; listener will retry after the window opens", e)
    }
  }

  @JvmStatic
  external fun planSpokenNotice(specJson: String, title: String, body: String): String?

  @JvmStatic
  external fun noticePiperPack(locale: String, phoneLang: String): String?

  external fun planOnDeviceVoice(
    root: String,
    locale: String,
    phoneLang: String,
    engines: String,
    models: String,
    voices: String,
  ): String?

  external fun synthesizePhonon(root: String, model: String, lang: String, voice: String, text: String): ShortArray?

  @JvmStatic
  external fun synthesizeNotice(model: String, tokens: String, dataDir: String, text: String): ShortArray?

  @JvmStatic
  external fun noticeSampleRate(): Int

  @JvmStatic
  external fun talkOutputBusy(): Boolean

  @JvmStatic
  external fun setNoticeSpeaking(on: Boolean)

  fun loadCore(): Boolean {
    return try {
      System.loadLibrary(LIBRARY)
      true
    } catch (e: UnsatisfiedLinkError) {
      Log.w("Groki", "Rust core not loaded", e)
      false
    }
  }
}
