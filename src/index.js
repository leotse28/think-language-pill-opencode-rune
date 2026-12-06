/**
 * think-language-pill — OpenCode 2 plugin entrypoint (v1.1.0)
 *
 * The reasoning language is a user choice, not a conversation step: the Rune
 * desktop plugin "think-lang" renders a composer pill (自动 / 中文思考 /
 * English) and writes the choice to the shared preference file; this plugin
 * applies it to every model request. There is no first-turn dialog, no text
 * menu, and no tool gating anymore.
 *
 * Mode resolution, strongest first:
 * - a valid `[think:zh|en|auto]` marker in the session's first user message
 *   (per-session override, kept for backward compatibility);
 * - the session's own mode, set from the composer pill or the /think-lang
 *   command in that session (per-session, persisted in
 *   think-language-sessions.json; the GUI announces a choice through
 *   think-language-session-pref.json);
 * - the shared preference file's mode (a hand-edited global fallback; the
 *   GUI no longer writes it);
 * - "auto": no language directive, default temperature.
 *
 * Applied per model request (context / compaction / generate / title):
 * - `options.temperature` set to the mode's value (zh 0.3, en 0.7, auto 0.5);
 * - the language instruction injected as a hidden synthetic part on every
 *   user message of the outgoing transcript, with a system-prompt fallback.
 *
 * V1 → V2 hook mapping used here (unchanged from v2.0.0):
 * - V1 `experimental.chat.system.transform` (system fallback) and the
 *   message-part injection half of V1 `chat.message` →
 *   `ctx.session.hook("context" | "compaction" | "generate" | "title", ...)`
 *   editing `event.messages` / `event.system`. These request hooks affect
 *   only the outgoing model call.
 * - V1 `chat.params` (`output.temperature`) → the same request hooks setting
 *   `event.options.temperature`.
 *
 * IMPORTANT: OpenCode treats every exported function in a plugin file as a
 * plugin. Keep helper functions in `../lib/` and export only the plugin
 * entrypoint here.
 */

import { appendFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";

import {
  LANGUAGE_INSTRUCTION_PREFIX,
  LOG_PATH,
  PREF_PATH,
  buildLanguageInstruction,
  getTemperature,
  parseThinkMarker,
} from "../lib/think-language-temperature-core.js";
import { readPref } from "../lib/think-language-temperature-pref.js";
import {
  MAX_SESSION_MODES,
  SESSION_EVENT_PATH,
  SESSIONS_PATH,
} from "../lib/think-language-temperature-core.js";
import {
  parseSessionEvent,
  readSessionsFile,
  writeSessionsFile,
} from "../lib/think-language-temperature-sessions.js";

const PLUGIN_ID = "think-language-temperature";
const PLUGIN_VERSION = "1.1.0";

/**
 * OpenCode 2 provides the `@opencode/plugin` module to plugins at runtime.
 * Outside OpenCode (e.g. running the test suite with plain Node), fall back
 * to an equivalent local `define` — `Plugin.define` is an identity function,
 * so the definition object is identical either way.
 */
let Plugin;
try {
  Plugin = (await import("@opencode/plugin")).Plugin;
} catch {
  Plugin = { define: (definition) => definition };
}

/** First-message cache, keyed by sessionID. */
const firstMessageCache = new Map();
/**
 * Per-session marker override, keyed by sessionID. Set when the session's
 * first user message carries a valid [think:...] marker; the marker wins over
 * every other source for that session. Derived from the first message on
 * each run, so it needs no persistence.
 */
const sessionModes = new Map();
const MAX_MARKER_SESSIONS = 2000;

/**
 * Per-session pill choice, keyed by sessionID: `{mode, updatedAt}`. Set when
 * the GUI announces a choice for a session (single-event file), restored from
 * think-language-sessions.json on startup, and persisted back on every
 * change. Capped at MAX_SESSION_MODES (50), matching the host's own
 * per-session store limit; older entries fall back to the global preference.
 */
const pillModes = new Map();

function extractRequestMessageText(message) {
  if (!message || typeof message !== "object") return "";
  if (typeof message.text === "string") return message.text;
  const parts = Array.isArray(message.parts) ? message.parts : null;
  if (parts) {
    return parts
      .filter(
        (part) =>
          part &&
          part.type === "text" &&
          typeof part.text === "string" &&
          part.synthetic !== true,
      )
      .map((part) => part.text)
      .join("\n");
  }
  if (typeof message.content === "string") return message.content;
  if (Array.isArray(message.content)) {
    return message.content
      .filter(
        (part) =>
          part &&
          part.type === "text" &&
          typeof part.text === "string" &&
          part.synthetic !== true,
      )
      .map((part) => part.text)
      .join("\n");
  }
  return "";
}

function cacheFirstMessage(sessionID, messageID, text, origin) {
  if (!sessionID) return null;
  if (firstMessageCache.has(sessionID)) {
    return firstMessageCache.get(sessionID);
  }
  const result = {
    messageID: messageID ?? null,
    text,
    parsed: parseThinkMarker(text),
    origin,
  };
  firstMessageCache.set(sessionID, result);
  return result;
}

/**
 * Resolve the session's first user message. `history` is the transcript
 * already available in request-hook events; `currentText` is the prompt
 * being admitted (not yet in history there).
 */
async function resolveFirstMessage(ctx, sessionID, history, currentText, currentMessageID, preferredOrigin) {
  if (!sessionID) return null;
  if (firstMessageCache.has(sessionID)) {
    return firstMessageCache.get(sessionID);
  }

  let first = null;
  if (Array.isArray(history)) {
    first = history.find((m) => m?.role === "user" || m?.type === "user") ?? null;
    if (first) {
      return cacheFirstMessage(
        sessionID,
        first.id ?? currentMessageID ?? null,
        extractRequestMessageText(first),
        "history",
      );
    }
  }

  // No transcript available (prompt admission): consult stored session
  // history first. The current prompt is only the first message when the
  // session has no user message yet.
  try {
    const response = await ctx.session.context({ sessionID });
    const messages = response?.data ?? response;
    if (Array.isArray(messages)) {
      const stored = messages.find((msg) => msg?.type === "user");
      if (stored) {
        return cacheFirstMessage(
          sessionID,
          stored.id ?? null,
          typeof stored.text === "string" ? stored.text : "",
          "session.context",
        );
      }
    }
  } catch {
    // Fall back to the current message if session history is unavailable.
  }

  if (typeof currentText === "string" && currentText) {
    return cacheFirstMessage(sessionID, currentMessageID ?? null, currentText, preferredOrigin ?? "prompt");
  }

  return null;
}

function writeDebugLog(entry) {
  try {
    mkdirSync(dirname(LOG_PATH), { recursive: true });
    appendFileSync(LOG_PATH, `${JSON.stringify(entry)}\n`, "utf8");
  } catch {
    // Logging must never break a model request.
  }
}

function logToOpenCode(entry, message) {
  try {
    const line = `[${PLUGIN_ID}] ${message}`;
    if (entry.source === "error") console.warn(line);
    else console.log(line);
  } catch {
    // OpenCode console logging is best-effort.
  }
}

function hasInstructionPrefix(text) {
  return typeof text === "string" && text.includes(LANGUAGE_INSTRUCTION_PREFIX);
}

function messageHasInstruction(message) {
  if (!message || typeof message !== "object") return false;
  const parts = Array.isArray(message.parts) ? message.parts : null;
  if (parts) {
    return parts.some((part) => part?.type === "text" && hasInstructionPrefix(part?.text));
  }
  if (Array.isArray(message.content)) {
    return message.content.some((part) => part?.type === "text" && hasInstructionPrefix(part?.text));
  }
  return hasInstructionPrefix(message.content) || hasInstructionPrefix(message.text);
}

/**
 * Prepend the instruction as a hidden synthetic text part to a user message
 * in the outgoing request transcript. Handles both parts-array and
 * content-array messages.
 */
function prependSyntheticInstruction(message, instruction) {
  if (!message || typeof message !== "object" || messageHasInstruction(message)) return false;
  const part = { type: "text", text: instruction, synthetic: true };
  if (Array.isArray(message.parts)) {
    message.parts.unshift(part);
    return true;
  }
  if (Array.isArray(message.content)) {
    message.content.unshift(part);
    return true;
  }
  if (typeof message.content === "string") {
    message.content = [part, { type: "text", text: message.content }];
    return true;
  }
  if (message.content === undefined) {
    message.content = [part];
    return true;
  }
  return false;
}

/**
 * Persist pillModes to disk, newest first, capped at MAX_SESSION_MODES.
 * Failures are swallowed: persistence is an optimization, the in-memory map
 * still drives the current process.
 */
function persistSessions() {
  try {
    writeSessionsFile(
      SESSIONS_PATH,
      [...pillModes.entries()].map(([sessionId, value]) => ({
        sessionId,
        mode: value.mode,
        updatedAt: value.updatedAt,
      })),
    );
  } catch {
    // Persistence must never break a model request.
  }
}

/**
 * Merge one GUI event into pillModes and persist. Returns true when the
 * map changed.
 */
function mergeSessionEvent(event) {
  if (!event) return false;
  const existing = pillModes.get(event.sessionId);
  if (existing && existing.mode === event.mode) {
    // Same choice again (e.g. re-applied after a restart): refresh the
    // timestamp only when the event carries a newer one.
    if (event.updatedAt && event.updatedAt !== existing.updatedAt) {
      existing.updatedAt = event.updatedAt;
      persistSessions();
    }
    return false;
  }
  pillModes.set(event.sessionId, {
    mode: event.mode,
    updatedAt: event.updatedAt,
  });
  if (pillModes.size > MAX_SESSION_MODES) {
    // Evict the oldest by updatedAt.
    let oldestKey = null;
    let oldestTime = "";
    for (const [key, value] of pillModes) {
      const time = String(value.updatedAt ?? "");
      if (oldestKey === null || time < oldestTime) {
        oldestKey = key;
        oldestTime = time;
      }
    }
    if (oldestKey !== null) pillModes.delete(oldestKey);
  }
  persistSessions();
  return true;
}

// Session-event cache: the single-event file is re-read only when its mtime
// changes, so a pill click takes effect on the next model request without
// polling cost. A failed parse does not advance the cached mtime, so a
// partially written file is retried on the next request.
let sessionEventCache = { mtimeMs: null };

function checkSessionEvent() {
  let mtimeMs;
  try {
    mtimeMs = statSync(SESSION_EVENT_PATH).mtimeMs;
  } catch {
    return;
  }
  if (sessionEventCache.mtimeMs === mtimeMs) return;
  let event = null;
  try {
    event = parseSessionEvent(readFileSync(SESSION_EVENT_PATH, "utf8"));
  } catch {
    event = null;
  }
  if (event === null) return; // keep the old mtime; retry later
  sessionEventCache.mtimeMs = mtimeMs;
  mergeSessionEvent(event);
}

// Preference cache: the file is re-read only when its mtime changes, so a
// pill click takes effect on the next model request without polling cost.
let prefCache = { mtimeMs: null, pref: null };

function currentPref() {
  try {
    const mtimeMs = statSync(PREF_PATH).mtimeMs;
    if (prefCache.mtimeMs !== mtimeMs) {
      prefCache = { mtimeMs, pref: readPref(PREF_PATH) };
    }
  } catch {
    if (prefCache.mtimeMs !== null) {
      prefCache = { mtimeMs: null, pref: null };
    }
  }
  return prefCache.pref;
}

const server = Plugin.define({
  id: PLUGIN_ID,

  async setup(ctx) {
    /**
     * Request hooks. Registered for every request kind so temperature and the
     * directive apply to all session model calls.
     */
    const applyRequest = async (event, kind) => {
      try {
        const sessionID = event?.sessionID;
        const messages = Array.isArray(event?.messages) ? event.messages : [];

        const first = await resolveFirstMessage(ctx, sessionID, messages, null, null, kind);
        const marker = first?.parsed ?? {
          mode: "default",
          marker: null,
          temperature: 0.5,
          validCount: 0,
          invalidCount: 0,
        };

        // A valid marker in the first message pins the session's mode; it
        // wins over the global preference for that session.
        if (marker.validCount > 0 && sessionID) {
          if (sessionModes.get(sessionID) !== marker.mode) {
            sessionModes.set(sessionID, marker.mode);
            if (sessionModes.size > MAX_MARKER_SESSIONS) {
              const oldest = sessionModes.keys().next().value;
              if (oldest !== undefined) sessionModes.delete(oldest);
            }
          }
        }

        checkSessionEvent();
        const pref = currentPref();
        const markerMode = sessionID ? sessionModes.get(sessionID) : undefined;
        const pillMode = sessionID ? pillModes.get(sessionID)?.mode : undefined;
        const mode = markerMode ?? pillMode ?? pref?.mode ?? "auto";
        // Same constants the pill menu displays, so the shown value and the
        // applied value can never drift apart.
        const temperature = getTemperature(mode);
        const instruction = buildLanguageInstruction(mode, pref?.customValue ?? null);

        if (event && typeof event === "object") {
          // Only these fields are changed; all other request options untouched.
          event.options = event.options ?? {};
          event.options.temperature = temperature;
        }

        if (instruction) {
          // 1. Hidden synthetic part on every user message of the outgoing
          //    transcript.
          let injected = 0;
          for (const message of messages) {
            const role = message?.role ?? (message?.type === "user" ? "user" : null);
            if (role !== "user") continue;
            if (prependSyntheticInstruction(message, instruction)) {
              injected += 1;
            }
          }

          // 2. Fallback directive appended to the system prompt.
          if (Array.isArray(event?.system)) {
            const already = event.system.some(
              (part) =>
                typeof part?.text === "string" &&
                part.text.includes(LANGUAGE_INSTRUCTION_PREFIX),
            );
            if (!already) event.system.push({ type: "text", text: instruction });
          }

          if (injected > 0) {
            writeDebugLog({
              ts: new Date().toISOString(),
              event: kind,
              plugin: PLUGIN_ID,
              version: PLUGIN_VERSION,
              sessionID: sessionID ?? null,
              mode,
              action: "appended-language-instruction",
              injectedParts: injected,
              source: markerMode ? "marker" : pillMode ? "session" : pref ? "pref" : "default",
            });
          }
        }

        writeDebugLog({
          ts: new Date().toISOString(),
          event: `${kind}.params`,
          plugin: PLUGIN_ID,
          version: PLUGIN_VERSION,
          sessionID: sessionID ?? null,
          firstMessageID: first?.messageID ?? null,
          marker: marker.marker,
          mode,
          temperature,
          validCount: marker.validCount,
          markerFound: marker.validCount > 0,
          source: markerMode ? "marker" : pillMode ? "session" : pref ? "pref" : "default",
        });

        logToOpenCode(
          { source: "info" },
          `${kind} temperature=${temperature} mode=${mode} source=${markerMode ? "marker" : pillMode ? "session" : pref ? "pref" : "default"}`,
        );
      } catch {
        // Request transformation must never break a model call.
      }
    };

    // Restore per-session pill choices saved by a previous run.
    const restored = readSessionsFile(SESSIONS_PATH);
    if (restored) {
      for (const entry of restored) {
        pillModes.set(entry.sessionId, {
          mode: entry.mode,
          updatedAt: entry.updatedAt,
        });
      }
      if (pillModes.size > MAX_SESSION_MODES) {
        const sorted = [...pillModes.entries()]
          .sort((a, b) => String(b[1].updatedAt ?? "").localeCompare(String(a[1].updatedAt ?? "")))
          .slice(0, MAX_SESSION_MODES);
        pillModes.clear();
        for (const [key, value] of sorted) pillModes.set(key, value);
      }
    }

    await ctx.session.hook("context", (event) => applyRequest(event, "context"));
    await ctx.session.hook("compaction", (event) => applyRequest(event, "compaction"));
    await ctx.session.hook("generate", (event) => applyRequest(event, "generate"));
    await ctx.session.hook("title", (event) => applyRequest(event, "title"));

    return () => {
      firstMessageCache.clear();
      sessionModes.clear();
      pillModes.clear();
    };
  },
});

export default server;
