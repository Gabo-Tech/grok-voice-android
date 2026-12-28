/// <reference types="node" />
import assert from "node:assert/strict";
import { safeUpdateUrl } from "./links.ts";

const releases = "https://github.com/Gabo-Tech/grok-voice-android/releases";

assert.equal(safeUpdateUrl(`${releases}/download/v0.1.79/Groki-0.1.79.apk`), true);
assert.equal(safeUpdateUrl(`${releases}/download/0.1.79/Groki-0.1.79.apk`), true);
assert.equal(safeUpdateUrl(`${releases}/download/v0.1.78/GrokVoice-0.1.78.apk`), true);
assert.equal(safeUpdateUrl(`${releases}/download/v0.1.79/Groki-0.1.78.apk`), false);
assert.equal(safeUpdateUrl(`${releases}/download/v0.1.79/Other-0.1.79.apk`), false);
assert.equal(safeUpdateUrl(`${releases}/tag/v0.1.79`), true);
assert.equal(safeUpdateUrl("https://gabo-tech.github.io/grok-voice-android/"), true);
assert.equal(safeUpdateUrl("https://example.com/Groki-0.1.79.apk"), false);

console.log("links.test.ts ok");
