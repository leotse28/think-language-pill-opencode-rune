/**
 * Per-session reasoning-language storage for think-language-temperature.
 *
 * The Rune GUI pill writes a single-event file (the session's latest choice);
 * this module parses that event, merges it into the plugin's per-session map,
 * and persists the map so settings survive restarts. Pure functions live here
 * so the test suite can cover them without a running OpenCode.
 *
 * This file lives outside the plugin entrypoint on purpose: OpenCode
 * interprets every function exported by a plugin file as a plugin.
 */

import { readFileSync, writeFileSync } from "node:fs";

import {
  MAX_SESSION_MODES,
  PREF_MODES,
  SESSION_ID_PATTERN,
} from "./think-language-temperature-core.js";

/**
 * Parse one GUI event: `{version, sessionId, mode, updatedAt}`.
 * Returns `{sessionId, mode, updatedAt}`, or null when unusable (bad JSON,
 * unknown mode, malformed session id).
 */
export function parseSessionEvent(raw) {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (!parsed || typeof parsed !== "object") return null;
    const sessionId =
      typeof parsed.sessionId === "string" ? parsed.sessionId : "";
    if (!SESSION_ID_PATTERN.test(sessionId)) return null;
    const mode = typeof parsed.mode === "string" ? parsed.mode : "";
    if (!PREF_MODES.includes(mode)) return null;
    return {
      sessionId,
      mode,
      updatedAt:
        typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    return null;
  }
}

/**
 * Parse the persisted map file:
 * `{version, sessions: [{sessionId, mode, updatedAt}]}`.
 * Returns the entries array (invalid entries dropped), or null when the
 * content is not usable at all.
 */
export function parseSessionsFile(raw) {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (!parsed || typeof parsed !== "object") return null;
    if (!Array.isArray(parsed.sessions)) return null;
    const entries = [];
    for (const item of parsed.sessions) {
      if (!item || typeof item !== "object") continue;
      const sessionId =
        typeof item.sessionId === "string" ? item.sessionId : "";
      const mode = typeof item.mode === "string" ? item.mode : "";
      if (!SESSION_ID_PATTERN.test(sessionId)) continue;
      if (!PREF_MODES.includes(mode)) continue;
      entries.push({
        sessionId,
        mode,
        updatedAt:
          typeof item.updatedAt === "string" ? item.updatedAt : null,
      });
    }
    return entries;
  } catch {
    return null;
  }
}

/**
 * Serialize session entries, newest first, capped at `max` (default
 * MAX_SESSION_MODES, matching the host's per-session store limit).
 */
export function serializeSessionsFile(entries, max = MAX_SESSION_MODES) {
  const sorted = [...entries]
    .filter((entry) => entry && SESSION_ID_PATTERN.test(entry.sessionId ?? ""))
    .sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")))
    .slice(0, max);
  return (
    JSON.stringify({ version: 1, sessions: sorted }, null, 2) + "\n"
  );
}

/** Read and parse the persisted map; null when absent or unusable. */
export function readSessionsFile(path) {
  try {
    return parseSessionsFile(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Write the persisted map (newest first, capped). */
export function writeSessionsFile(path, entries) {
  writeFileSync(path, serializeSessionsFile(entries), "utf8");
}
