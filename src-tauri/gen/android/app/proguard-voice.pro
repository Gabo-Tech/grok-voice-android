# Loaded by name from Rust (register_android_plugin) and via JNI.
-keep class rocks.gabo.groki.VoicePlugin { *; }
-keep class rocks.gabo.groki.KeyDataArgs { *; }
-keep class rocks.gabo.groki.ServiceArgs { *; }
-keep class rocks.gabo.groki.AlarmArgs { *; }
-keep class rocks.gabo.groki.TimerArgs { *; }
-keep class rocks.gabo.groki.ScheduleArgs { *; }
-keep class rocks.gabo.groki.CancelArgs { *; }
-keep class rocks.gabo.groki.RangeArgs { *; }
-keep class rocks.gabo.groki.EventArgs { *; }
-keep class rocks.gabo.groki.EventUpdateArgs { *; }
-keep class rocks.gabo.groki.EventIdArgs { *; }
-keep class rocks.gabo.groki.PhoneActions { *; }
-keep class rocks.gabo.groki.ReminderReceiver { *; }
-keep class rocks.gabo.groki.SpokenNoticeService { *; }
-keep class rocks.gabo.groki.SpokenAlerts { *; }
-keep class rocks.gabo.groki.AlarmSounds { *; }
-keep class rocks.gabo.groki.AlarmSoundActivity { *; }
-keep class rocks.gabo.groki.AlarmSoundService { *; }
-keepclassmembers class rocks.gabo.groki.AlarmSoundActivity$YtBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class rocks.gabo.groki.BootReceiver { *; }
-keep class rocks.gabo.groki.RustBridge {
    native <methods>;
    *;
}
