declare const __GROKI_FDROID__: string | undefined;

/** True when the web build ran with GROKI_FDROID=1. */
export const fdroidBuild =
  typeof __GROKI_FDROID__ !== "undefined" && __GROKI_FDROID__ === "1";
