/**
 * Tests for think-language-temperature v3 (pure functions only; no OpenCode
 * runtime needed). Run: node test/test.mjs
 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  DEFAULT_TEMPERATURE,
  LANGUAGE_INSTRUCTION_PREFIX,
  PREF_MODES,
  TEMPERATURE_BY_MODE,
  buildLanguageInstruction,
  getTemperature,
  parseThinkMarker,
  sanitizeCustomValue,
} from "../lib/think-language-temperature-core.js";
import { parsePref, readPref } from "../lib/think-language-temperature-pref.js";
import {
  MAX_SESSION_MODES,
  SESSION_ID_PATTERN,
} from "../lib/think-language-temperature-core.js";
import {
  parseSessionEvent,
  parseSessionsFile,
  readSessionsFile,
  serializeSessionsFile,
  writeSessionsFile,
} from "../lib/think-language-temperature-sessions.js";

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log("ok - " + name);
}

// --- temperature policy ---
check("temperature map covers the GUI modes", () => {
  assert.equal(TEMPERATURE_BY_MODE.zh, 0.3);
  assert.equal(TEMPERATURE_BY_MODE.en, 0.7);
  assert.equal(TEMPERATURE_BY_MODE.auto, 0.5);
  assert.equal(getTemperature("zh"), 0.3);
  assert.equal(getTemperature("en"), 0.7);
  assert.equal(getTemperature("auto"), 0.5);
  assert.equal(getTemperature("unknown"), DEFAULT_TEMPERATURE);
});

// --- marker parsing ---
check("valid markers parse with the last one winning", () => {
  const parsed = parseThinkMarker("hello [think:zh] world [think:en]");
  assert.equal(parsed.mode, "en");
  assert.equal(parsed.validCount, 2);
  assert.equal(parsed.temperature, 0.7);
});

check("fullwidth colon markers parse", () => {
  const parsed = parseThinkMarker("［x］[think：zh]");
  assert.equal(parsed.mode, "zh");
});

check("invalid markers count but do not apply", () => {
  const parsed = parseThinkMarker("[think:fr] [think:]");
  assert.equal(parsed.validCount, 0);
  assert.equal(parsed.invalidCount, 2);
  assert.equal(parsed.mode, "default");
});

check("no marker", () => {
  const parsed = parseThinkMarker("just a plain message");
  assert.equal(parsed.validCount, 0);
  assert.equal(parsed.invalidCount, 0);
  assert.equal(parsed.temperature, DEFAULT_TEMPERATURE);
});

// --- instructions ---
check("zh instruction is Chinese and prefixed", () => {
  const text = buildLanguageInstruction("zh");
  assert.ok(text.startsWith(LANGUAGE_INSTRUCTION_PREFIX));
  assert.ok(text.includes("简体中文"));
});

check("en instruction is English and prefixed", () => {
  const text = buildLanguageInstruction("en");
  assert.ok(text.startsWith(LANGUAGE_INSTRUCTION_PREFIX));
  assert.ok(text.includes("MANDATORY REASONING LANGUAGE: English"));
});

check("auto mode injects nothing", () => {
  assert.equal(buildLanguageInstruction("auto"), null);
  assert.equal(buildLanguageInstruction("default"), null);
});

check("custom mode embeds the sanitized rule", () => {
  const text = buildLanguageInstruction("custom", "think in Japanese");
  assert.ok(text.includes("think in Japanese"));
  assert.equal(buildLanguageInstruction("custom", "   "), null);
});

// --- custom value sanitizing ---
check("sanitize strips markers, collapses whitespace, caps length", () => {
  assert.equal(sanitizeCustomValue("  [think:zh] think   in  Japanese "), "think in Japanese");
  assert.equal(sanitizeCustomValue("x".repeat(100)).length, 60);
  assert.equal(sanitizeCustomValue(null), null);
  assert.equal(sanitizeCustomValue("   "), null);
});

// --- preference parsing ---
check("parsePref accepts the GUI payload", () => {
  for (const mode of ["auto", "zh", "en"]) {
    const pref = parsePref(JSON.stringify({ version: 1, mode, updatedAt: "2026-12-06T00:00:00Z" }));
    assert.equal(pref.mode, mode);
    assert.equal(pref.customValue, null);
  }
});

check("parsePref strips a UTF-8 BOM", () => {
  const pref = parsePref("\uFEFF" + JSON.stringify({ version: 1, mode: "zh" }));
  assert.equal(pref.mode, "zh");
});

check("parsePref rejects junk", () => {
  assert.equal(parsePref(""), null);
  assert.equal(parsePref("not json"), null);
  assert.equal(parsePref(JSON.stringify({ mode: "fr" })), null);
  assert.equal(parsePref(JSON.stringify({ mode: "custom" })), null); // custom without a value
  assert.equal(parsePref(null), null);
  assert.equal(parsePref("{}"), null);
});

check("parsePref keeps a sanitized custom value", () => {
  const pref = parsePref(JSON.stringify({ version: 1, mode: "custom", customValue: "think in Japanese" }));
  assert.equal(pref.mode, "custom");
  assert.equal(pref.customValue, "think in Japanese");
});

check("readPref reads a real file; missing file is null", () => {
  const dir = mkdtempSync(join(tmpdir(), "tlt-test-"));
  try {
    const path = join(dir, "pref.json");
    writeFileSync(path, JSON.stringify({ version: 1, mode: "en" }), "utf8");
    assert.equal(readPref(path).mode, "en");
    assert.equal(readPref(join(dir, "missing.json")), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("PREF_MODES covers everything the system can express", () => {
  assert.deepEqual([...PREF_MODES], ["auto", "zh", "en", "custom"]);
});

// --- per-session events (GUI -> server bridge) ---
check("parseSessionEvent accepts the GUI payload", () => {
  const event = parseSessionEvent(JSON.stringify({
    version: 1,
    sessionId: "ses_abc123",
    mode: "zh",
    updatedAt: "2026-12-06T00:00:00Z",
  }));
  assert.equal(event.sessionId, "ses_abc123");
  assert.equal(event.mode, "zh");
});

check("parseSessionEvent strips a UTF-8 BOM", () => {
  const event = parseSessionEvent("\uFEFF" + JSON.stringify({ sessionId: "ses_a", mode: "en" }));
  assert.equal(event.mode, "en");
});

check("parseSessionEvent rejects junk and malformed ids", () => {
  assert.equal(parseSessionEvent(""), null);
  assert.equal(parseSessionEvent("not json"), null);
  assert.equal(parseSessionEvent(JSON.stringify({ sessionId: "ses_a", mode: "fr" })), null);
  assert.equal(parseSessionEvent(JSON.stringify({ sessionId: "", mode: "zh" })), null);
  assert.equal(parseSessionEvent(JSON.stringify({ sessionId: "bad id with spaces", mode: "zh" })), null);
  assert.equal(parseSessionEvent(JSON.stringify({ mode: "zh" })), null);
  assert.equal(parseSessionEvent(null), null);
});

check("SESSION_ID_PATTERN matches real session ids", () => {
  assert.ok(SESSION_ID_PATTERN.test("ses_e252f8b2bffeKfmYYhrsW8AwU2"));
  assert.ok(!SESSION_ID_PATTERN.test(""));
  assert.ok(!SESSION_ID_PATTERN.test("x".repeat(129)));
});

// --- persisted per-session map ---
check("sessions file round-trips", () => {
  const entries = [
    { sessionId: "ses_a", mode: "zh", updatedAt: "2026-12-06T00:00:01Z" },
    { sessionId: "ses_b", mode: "en", updatedAt: "2026-12-06T00:00:02Z" },
  ];
  const parsed = parseSessionsFile(serializeSessionsFile(entries));
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed.map((e) => e.sessionId), ["ses_b", "ses_a"]); // newest first
});

check("sessions file caps at MAX_SESSION_MODES, newest kept", () => {
  const entries = [];
  for (let i = 0; i < MAX_SESSION_MODES + 10; i++) {
    entries.push({
      sessionId: "ses_" + i,
      mode: "zh",
      updatedAt: "2026-12-06T00:" + String(i).padStart(2, "0") + ":00Z",
    });
  }
  const parsed = parseSessionsFile(serializeSessionsFile(entries));
  assert.equal(parsed.length, MAX_SESSION_MODES);
  assert.ok(!parsed.some((e) => e.sessionId === "ses_0")); // oldest evicted
  assert.ok(parsed.some((e) => e.sessionId === "ses_" + (MAX_SESSION_MODES + 9))); // newest kept
});

check("sessions file drops invalid entries but keeps valid ones", () => {
  const raw = JSON.stringify({
    version: 1,
    sessions: [
      { sessionId: "ses_ok", mode: "zh" },
      { sessionId: "bad id", mode: "zh" },
      { sessionId: "ses_badmode", mode: "fr" },
      "junk",
    ],
  });
  const parsed = parseSessionsFile(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].sessionId, "ses_ok");
});

check("parseSessionsFile rejects junk", () => {
  assert.equal(parseSessionsFile(""), null);
  assert.equal(parseSessionsFile("not json"), null);
  assert.equal(parseSessionsFile("{}"), null);
  assert.equal(parseSessionsFile(JSON.stringify({ sessions: "nope" })), null);
});

check("readSessionsFile reads a real file; missing file is null", () => {
  const dir = mkdtempSync(join(tmpdir(), "tlt-sessions-"));
  try {
    const path = join(dir, "sessions.json");
    writeSessionsFile(path, [{ sessionId: "ses_a", mode: "en", updatedAt: "2026-12-06T00:00:00Z" }]);
    assert.equal(readSessionsFile(path).length, 1);
    assert.equal(readSessionsFile(join(dir, "missing.json")), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log("\n" + passed + " checks passed");
