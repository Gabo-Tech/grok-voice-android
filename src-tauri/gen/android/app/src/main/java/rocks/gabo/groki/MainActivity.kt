package rocks.gabo.groki

import android.animation.ValueAnimator
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import org.json.JSONObject
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  companion object {
    const val EXTRA_HEADLESS = "headless"
    const val EXTRA_WIDGET = "widget"
  }

  private val audioPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
    LocalMusic.onPermissionResult(granted)
  }

  fun askAudioPermission(permission: String) {
    audioPermission.launch(permission)
  }

  private val backCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      dispatchBack()
    }
  }

  fun syncBackCallback(canGoBack: Boolean) {
    val listening = VoiceListenerService.isActive() || VoiceListenerService.isArmed(this)
    backCallback.isEnabled = canGoBack || listening
    // Above the WebView's own callback while a screen is open, so the gesture
    // hits our history. At the root it is removed and predictive back can leave.
    if (Build.VERSION.SDK_INT >= 33) BackOverlay.sync(this, canGoBack)
  }

  fun dispatchBack() {
    val web = findWebView(window?.decorView)
    if (web == null) {
      leaveRoot()
      return
    }
    web.evaluateJavascript(
      "(function(){try{return window.__grokBack?!!window.__grokBack():false}catch(e){return false}})()"
    ) { raw ->
      if (raw == "true") return@evaluateJavascript
      runOnUiThread { leaveRoot() }
    }
  }

  private fun leaveRoot() {
    if (VoiceListenerService.isActive() || VoiceListenerService.isArmed(this)) {
      moveTaskToBack(true)
      return
    }
    if (!backCallback.isEnabled) return
    backCallback.isEnabled = false
    onBackPressedDispatcher.onBackPressed()
    backCallback.isEnabled = true
  }

  private fun findWebView(view: View?): WebView? {
    if (view == null) return null
    if (view is WebView) return view
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) {
        val found = findWebView(view.getChildAt(i))
        if (found != null) return found
      }
    }
    return null
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    VoiceListenerService.setUiCreated(true)
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
      val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      // Shrink the WebView to the top of the keyboard once. The page hides the
      // bottom bar and does not add this height again.
      v.setPadding(0, 0, 0, ime)
      publishIme(ime)
      insets
    }
    // In-app history is handled in the WebView. At the root, back leaves the task
    // only when Listen is off. Predictive back (Android 13+) uses this callback.
    onBackPressedDispatcher.addCallback(this, backCallback)
    paintCanvas(String.format("#%06X", WidgetTheme.canvas(this) and 0xFFFFFF))
    applyWidget(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    applyWidget(intent)
  }

  private fun applyWidget(intent: Intent?) {
    val claimed = intent?.getStringExtra(EXTRA_WIDGET)
    val headless = intent?.getBooleanExtra(EXTRA_HEADLESS, false) == true
    val expected = when {
      !claimed.isNullOrBlank() -> claimed
      headless -> "headless"
      else -> null
    }
    val action = if (expected == null) null else WidgetGate.consume(this, expected)
    val granted = action ?: run {
      if (Build.VERSION.SDK_INT >= 27) {
        setShowWhenLocked(false)
        setTurnScreenOn(false)
      }
      return
    }
    val overLock = granted == "lock"
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(overLock)
      setTurnScreenOn(overLock)
    }
    when (granted) {
      "arm" -> {
        val start = Intent(this, VoiceListenerService::class.java).setAction(VoiceListenerService.ACTION_START)
        androidx.core.content.ContextCompat.startForegroundService(this, start)
        window?.decorView?.postDelayed({ moveTaskToBack(true) }, 700)
      }
      "disarm" -> {
        val stop = Intent(this, VoiceListenerService::class.java)
          .setAction(VoiceListenerService.ACTION_STOP)
          .putExtra(VoiceListenerService.EXTRA_REASON, VoiceListenerService.REASON_USER)
        try {
          startService(stop)
        } catch (_: Exception) {
          VoiceListenerService.setArmed(this, false)
          stopService(Intent(this, VoiceListenerService::class.java))
        }
        window?.decorView?.post { moveTaskToBack(true) }
      }
      "headless" -> window?.decorView?.post { moveTaskToBack(true) }
      "lock" -> {
        deliverWidget("talk")
        return
      }
    }
    if (granted != "headless") deliverWidget(granted)
  }

  private fun deliverWidget(action: String) {
    val js = "window.dispatchEvent(new CustomEvent('grok-widget',{detail:${JSONObject.quote(action)}}))"
    val root = window?.decorView ?: return
    val attempts = intArrayOf(0)
    val tick = object : Runnable {
      override fun run() {
        val hit = dispatchJs(root, js)
        attempts[0]++
        if (!hit && attempts[0] < 24) root.postDelayed(this, 400)
      }
    }
    root.postDelayed(tick, 250)
  }

  private fun dispatchJs(view: View, js: String): Boolean {
    var hit = false
    if (view is WebView) {
      view.evaluateJavascript(js, null)
      hit = true
    }
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) {
        if (dispatchJs(view.getChildAt(i), js)) hit = true
      }
    }
    return hit
  }

  fun paintCanvas(hex: String) {
    if (!hex.matches(Regex("^#[0-9A-Fa-f]{6}$"))) return
    val color = Color.parseColor(hex)
    runOnUiThread {
      val window = window ?: return@runOnUiThread
      window.statusBarColor = color
      window.navigationBarColor = color
      window.decorView.setBackgroundColor(color)
      findWebView(window.decorView)?.setBackgroundColor(color)
      val light = WidgetTheme.lightBars(color)
      val bars = WindowInsetsControllerCompat(window, window.decorView)
      bars.isAppearanceLightStatusBars = light
      bars.isAppearanceLightNavigationBars = light
    }
  }

  private fun publishIme(px: Int) {
    val root = window?.decorView ?: return
    dispatchJs(root, "window.__grokIme&&window.__grokIme($px)")
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.setBackgroundColor(WidgetTheme.canvas(this))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
    }
    val settings = webView.settings
    settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
    settings.allowFileAccess = false
    settings.allowContentAccess = false
    applyTextZoom(webView)
    @Suppress("DEPRECATION")
    settings.allowFileAccessFromFileURLs = false
    @Suppress("DEPRECATION")
    settings.allowUniversalAccessFromFileURLs = false
    if (!BuildConfig.DEBUG) {
      WebView.setWebContentsDebuggingEnabled(false)
    }
    // A forced hardware layer blanks this page when audio starts. A forced
    // software layer smears icons and flattens text. Leave the default.
    webView.setLayerType(View.LAYER_TYPE_NONE, null)
    webView.addJavascriptInterface(BackBridge(this), "GrokNav")
    webView.addJavascriptInterface(ThemeBridge(this), "GrokTheme")
    webView.addJavascriptInterface(MotionBridge(), "GrokMotion")
    publishMotion()
  }

  private fun publishMotion() {
    val on = if (ValueAnimator.areAnimatorsEnabled()) "on" else "off"
    val root = window?.decorView ?: return
    dispatchJs(root, "document.documentElement.dataset.animator='$on'")
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    findWebView(window?.decorView)?.let { applyTextZoom(it) }
  }

  private fun applyTextZoom(webView: WebView) {
    webView.settings.textZoom = (resources.configuration.fontScale * 100).toInt().coerceAtLeast(50)
  }

  override fun onPause() {
    VoiceListenerService.setUiResumed(false)
    super.onPause()
    // Don't resume the WebView while the screen is off or another app is in front.
    // Capture itself lives in the microphone service; resuming the page here used
    // to fight that and drop wake-word audio.
    if (!isFinishing && screenInteractive() && hasWindowFocus()) resumeWebViews()
  }

  override fun onStart() {
    super.onStart()
    if (screenInteractive()) resumeWebViews()
  }

  override fun onResume() {
    super.onResume()
    VoiceListenerService.setUiResumed(true)
    VoiceListenerService.setUiCreated(true)
    VoiceListenerService.rememberReopen(this)
    VoiceListenerService.onAppForeground(this)
    VoiceListenerService.cancelAlert(this)
    resumeWebViews()
    publishMotion()
    // A living process can outlast the activity. If the window was destroyed
    // with the task, open it again without restarting wake enrollment.
    if (RustBridge.engineAliveSafe()) {
      window?.decorView?.post { RustBridge.ensureUiSafe() }
    }
  }

  private fun screenInteractive(): Boolean {
    val pm = getSystemService(POWER_SERVICE) as PowerManager
    return pm.isInteractive
  }

  private fun resumeWebViews() {
    // Use this on start and resume only, not in onWindowFocusChanged. Hiding the WebView
    // below drops its keyboard connection when a dialog or the notification shade closes,
    // while the page still has the input focused.
    val root = window?.decorView ?: return
    root.post { walk(root) }
    root.postDelayed({ walk(root) }, 120)
  }

  private fun walk(view: View) {
    if (view is WebView) {
      view.onResume()
      view.resumeTimers()
      // After another app covers this activity the WebView surface comes back
      // black until something forces a new frame.
      view.visibility = View.INVISIBLE
      view.visibility = View.VISIBLE
      view.requestLayout()
      view.invalidate()
    }
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) walk(view.getChildAt(i))
    }
  }

  override fun onDestroy() {
    LocalMusic.onPermissionResult(false)
    syncBackCallback(false)
    VoiceListenerService.setUiResumed(false)
    if (!isChangingConfigurations) {
      VoiceListenerService.setUiCreated(false)
      if (VoiceListenerService.isArmed(this)) {
        ListenTrace.event(this, "activity destroyed, listening continues")
      }
    }
    super.onDestroy()
  }
}

private class BackBridge(private val activity: MainActivity) {
  @JavascriptInterface
  fun setCanGoBack(can: Boolean) {
    activity.runOnUiThread { activity.syncBackCallback(can) }
  }
}

private class ThemeBridge(private val activity: MainActivity) {
  @JavascriptInterface
  fun setCanvas(hex: String) {
    activity.paintCanvas(hex)
  }
}

private class MotionBridge {
  @JavascriptInterface
  fun animationsEnabled(): Boolean = ValueAnimator.areAnimatorsEnabled()
}
