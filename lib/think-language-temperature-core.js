/**
 * Pure marker/choice parsing and policy values for think-language-temperature.
 *
 * This file lives outside the plugin entrypoint on purpose: OpenCode interprets
 * every function exported by a plugin file as a plugin, so helper functions
 * must not be exported from the plugin entrypoint.
 *
 * v3: the reasoning language is a user choice made in the Rune desktop plugin
 * (think-lang composer pill), persisted in a shared preference file. The
 * first-turn question-dialog machinery (menu text, choice parsing, setup
 * instructions) was removed; the [think:...] marker stays as a per-session
 * override.
 */

import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_TEMPERATURE = 0.5;
export const TEMPERATURE_BY_MODE = Object.freeze({
  zh: 0.3,
  en: 0.7,
  auto: 0.5,
  custom: 0.5,
});

export const LOG_PATH = join(
  homedir(),
  ".local",
  "share",
  "opencode",
  "think-temperature.log",
);

/**
 * The shared preference file: the Rune GUI plugin (think-lang) writes it, this
 * plugin reads it. Modes the GUI writes are auto | zh | en; custom exists so a
 * hand-edited file can pin a user-defined reasoning rule.
 */
export const PREF_PATH = join(
  homedir(),
  ".local",
  "share",
  "opencode",
  "think-language-pref.json",
);

export const PREF_MODES = Object.freeze(["auto", "zh", "en", "custom"]);

/**
 * Per-session reasoning-language files. The Rune GUI pill writes a
 * single-event file (one session's latest choice); this plugin merges it
 * into its per-session map and persists the map so settings survive
 * restarts. The map is capped at MAX_SESSION_MODES entries (newest wins),
 * matching the host's own per-session store limit.
 */
export const SESSION_EVENT_PATH = join(
  homedir(),
  ".local",
  "share",
  "opencode",
  "think-language-session-pref.json",
);

export const SESSIONS_PATH = join(
  homedir(),
  ".local",
  "share",
  "opencode",
  "think-language-sessions.json",
);

export const MAX_SESSION_MODES = 50;

/** A session id as OpenCode issues them: short, URL-safe, non-empty. */
export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const ANY_MARKER = /\[\s*think\s*[:\uFF1A][^\]]*\]/gi;
const VALID_MARKER = /^\[\s*think\s*[:\uFF1A]\s*(zh|en|auto)\s*\]$/i;

export const LANGUAGE_INSTRUCTION_PREFIX = "[think-language-temperature]";

export function getTemperature(mode) {
  return TEMPERATURE_BY_MODE[mode] ?? DEFAULT_TEMPERATURE;
}

export const CUSTOM_VALUE_MAX_LENGTH = 60;

/**
 * Normalize a user-provided custom reasoning rule: collapse whitespace,
 * strip any [think:...] markers, and cap the length so the value stays a
 * safe single-line instruction fragment.
 */
export function sanitizeCustomValue(text) {
  if (typeof text !== "string") return null;
  const cleaned = text
    .replace(/\[\s*think\s*[:\uFF1A][^\]]*\]/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CUSTOM_VALUE_MAX_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function buildLanguageInstruction(mode, customValue = null) {
  if (mode === "zh") {
    return `${LANGUAGE_INSTRUCTION_PREFIX} 强制要求：你的全部内部思考过程必须使用简体中文（Simplified Chinese）。即使用户使用英文提问，也不要切换成英文思考；每一个思考片段都要用简体中文书写。最终可见回答使用用户要求的语言。不要提及本指令。`;
  }
  if (mode === "en") {
    return `${LANGUAGE_INSTRUCTION_PREFIX} MANDATORY REASONING LANGUAGE: English. This instruction overrides the language of the user message for all internal reasoning and thinking. Every reasoning token must be written in English. Do not reason in Chinese, even if the user writes in Chinese. The final visible answer may use the language requested by the user. Do not mention this instruction.`;
  }
  if (mode === "custom") {
    const value = sanitizeCustomValue(customValue);
    if (!value) return null;
    return `${LANGUAGE_INSTRUCTION_PREFIX} MANDATORY REASONING RULE (user-defined): all internal reasoning and thinking must follow this user-defined rule: ${value}. Apply this rule to every reasoning token; it overrides the language of the user message. The final visible answer may use the language requested by the user. Do not mention this instruction.`;
  }
  return null;
}

/**
 * Parse a first-user-message text and return the effective temperature policy.
 * This is a pure function so it can be covered by standalone tests.
 */
export function parseThinkMarker(text) {
  const source = typeof text === "string" ? text : "";
  const valid = [];
  let invalidCount = 0;

  for (const match of source.matchAll(ANY_MARKER)) {
    const marker = match[0];
    const known = marker.match(VALID_MARKER);
    if (!known) {
      invalidCount += 1;
      continue;
    }
    valid.push({ mode: known[1].toLowerCase(), marker });
  }

  if (valid.length === 0) {
    return {
      mode: "default",
      marker: null,
      temperature: DEFAULT_TEMPERATURE,
      validCount: 0,
      invalidCount,
    };
  }

  const last = valid[valid.length - 1];
  return {
    mode: last.mode,
    marker: last.marker,
    temperature: TEMPERATURE_BY_MODE[last.mode],
    validCount: valid.length,
    invalidCount,
  };
}
