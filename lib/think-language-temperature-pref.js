/**
 * The global reasoning-language preference shared with the Rune desktop plugin
 * (think-lang): the GUI pill writes the file through the host's Process
 * service, this plugin reads it on every model request.
 *
 * This file lives outside the plugin entrypoint on purpose: OpenCode
 * interprets every function exported by a plugin file as a plugin.
 */

import { readFileSync } from "node:fs";

import {
  PREF_MODES,
  sanitizeCustomValue,
} from "./think-language-temperature-core.js";

/**
 * Parse raw file content into a validated preference. Returns
 * `{ mode, customValue, updatedAt }`, or null when the content is not usable
 * (missing file, UTF-8 BOM, partial write, bad JSON, unknown mode).
 */
export function parsePref(raw) {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (!parsed || typeof parsed !== "object") return null;
    const mode = typeof parsed.mode === "string" ? parsed.mode : "";
    if (!PREF_MODES.includes(mode)) return null;
    const customValue =
      mode === "custom" ? sanitizeCustomValue(parsed.customValue) : null;
    if (mode === "custom" && !customValue) return null;
    return {
      mode,
      customValue,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    return null;
  }
}

/** Read and parse the preference file; null when absent or unusable. */
export function readPref(path) {
  try {
    return parsePref(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}
