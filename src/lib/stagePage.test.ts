/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const css = `${readFileSync(new URL("../index.css", import.meta.url), "utf8")}\n${readFileSync(new URL("../finance.css", import.meta.url), "utf8")}`;

assert.match(app, /function StagePane/);
assert.match(app, /hidden=\{!active\}/);
assert.match(app, /aria-hidden=\{active \? undefined : true\}/);
assert.match(app, /inert=\{active \? undefined : true\}/);
assert.match(app, /className=\{active \? "stage-page is-active/);

const hidden = css.match(/\.app-stage > \.stage-page:not\(\.is-active\) \{[^}]+\}/);
assert.ok(hidden, "inactive stage panes need an explicit hide rule");
assert.match(hidden[0], /display:\s*none\s*!important/);
assert.match(hidden[0], /pointer-events:\s*none/);

assert.doesNotMatch(
  css,
  /\.app-stage > div:has\(> \.finance\) \{[^}]*display\s*:/,
  "the finance layout rule must not set display, or a hidden Finance pane stays on screen",
);

const financePane = css.match(/\.app-stage > \.stage-page\.is-active:has\(> \.finance\) \{[^}]+\}/);
assert.ok(financePane, "the active finance pane still needs its column scroll lock");
assert.doesNotMatch(financePane[0], /display\s*:/);

const active = css.match(/\.app-stage > \.stage-page\.is-active \{[^}]+\}/);
assert.ok(active, "the active pane needs an explicit animation lock");
assert.match(active[0], /animation:\s*none/);
assert.doesNotMatch(active[0], /page-in/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.app-stage > \.stage-page\.is-active \{[\s\S]*animation:\s*none\s*!important/);
assert.match(css, /html\[data-animator="off"\] \.app-stage > \.stage-page\.is-active \{\s*animation:\s*none\s*!important/);

// A voice action that changes data or a chart style must not switch the screen. Only an explicit open does.
assert.match(app, /if \(!detail\.navigate\) \{/);
assert.match(app, /if \(detail\.style\) \{/);
assert.match(app, /financeVoiceQueue\.current\.push\(detail\)/);
assert.match(app, /window\.dispatchEvent\(new CustomEvent\("grok-finance-voice", \{ detail \}\)\)/);
const financeRust = readFileSync(new URL("../../src-tauri/src/finance.rs", import.meta.url), "utf8");
assert.match(financeRust, /"navigate": navigate/);
assert.match(financeRust, /"style": style/);
assert.doesNotMatch(financeRust, /touch_view/);
assert.equal(
  (financeRust.match(/touch_chart\([^;]*,\s*true,\s*false\);/g) || []).length,
  1,
  "only an explicit open may change the screen",
);
assert.match(financeRust, /fn touch\(app: &AppHandle\) \{\s*touch_chart\(app,[^;]*false, false, false\);/);
assert.match(financeRust, /touch_chart\(app, view,[^;]*false, true, false\);/, "a plain view request opens Finance and keeps its view");
assert.match(financeRust, /touch_chart\(app, "",[^;]*false, false, style\);/, "a style event keeps the screen and asks Finance to apply it");
assert.match(financeRust, /fn is_dashboard_section/);
const financePage = readFileSync(new URL("../components/FinancePage.tsx", import.meta.url), "utf8");
assert.match(financePage, /if \(detail\.navigate === false \|\| !detail\.view\) return;/, "a style event must not change the Finance tab");
const chartKit = readFileSync(new URL("../components/ChartKit.tsx", import.meta.url), "utf8");
assert.match(chartKit, /\["hide", "show", "only", "reset", "all", "show all"\]\.includes\(verb\)/, "only visibility actions change chart items");
const flowChart = readFileSync(new URL("../components/MoneyFlowChart.tsx", import.meta.url), "utf8");
assert.match(flowChart, /if \(flowLayout !== "vertical" && flowLayout !== "horizontal"\) return;/);
assert.doesNotMatch(flowChart, /if \(localStorage\.getItem\(OPTION_KEY\)\) return;/, "a saved flow layout applies without opening chart options");
assert.doesNotMatch(flowChart, /paintColor\(name, detail\.color/, "saved colors come from the Finance data, not a second chart write");

// The Talk input clears on send. A sheet must not steal or restore focus in a field.
const assistant = readFileSync(new URL("../components/AssistantView.tsx", import.meta.url), "utf8");
assert.match(assistant, /setDraft\(""\);\s*void voice\.sendText\(text\)/);
const sheet = readFileSync(new URL("../components/Sheet.tsx", import.meta.url), "utf8");
assert.match(sheet, /panel\.contains\(document\.activeElement\)/);
assert.match(sheet, /!isField\(previous\)\)\s*previous\.focus\(\{ preventScroll: true \}\)/);
const keyboard = readFileSync(new URL("./keyboard.ts", import.meta.url), "utf8");
assert.match(keyboard, /export function isTextEntry/);
assert.match(keyboard, /else if \(keyboardOpen\) \{\s*blurTextEntry\(keyboardField\);/);
assert.match(keyboard, /document\.visibilityState !== "hidden"\) return;\s*blurTextEntry\(document\.activeElement\);/);
const activity = readFileSync(
  new URL("../../src-tauri/gen/android/app/src/main/java/rocks/gabo/groki/MainActivity.kt", import.meta.url),
  "utf8",
);
assert.doesNotMatch(activity, /override fun onWindowFocusChanged/);
assert.match(activity, /private fun resumeWebViews/);
const commands = readFileSync(new URL("../../src-tauri/src/commands.rs", import.meta.url), "utf8");
assert.match(commands, /pub struct TextReply/);
assert.match(commands, /accepted: true, answer: String::new\(\), error: Some\(error\.to_string\(\)\)/);

console.log("stagePage.test.ts ok");
