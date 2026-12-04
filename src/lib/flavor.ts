declare const __GROK_VOICE_FDROID__: string | undefined;

/** True when the web build ran with GROK_VOICE_FDROID=1. */
export const fdroidBuild =
  typeof __GROK_VOICE_FDROID__ !== "undefined" && __GROK_VOICE_FDROID__ === "1";
