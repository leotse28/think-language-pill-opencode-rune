# Changelog

## 1.1.0 — 2026-12-06

**The reasoning language is now per-session.**

Version numbering restarts at 1.x for this repository; this release continues
the think-language-temperature lineage (v3.0.0 there).

- Fixed: every session shared one reasoning-language choice (the global
  preference file). The composer pill and /think-lang now set the mode for
  the session they act on; other sessions keep their own choice.
- The GUI pill reads and writes the host's per-session Store
  (Store.SessionValue, scope "session"): each session's choice survives
  restarts, capped at the host's limit of 50 sessions.
- GUI -> server bridge changed from one global preference file to a
  single-event file (~/.local/share/opencode/think-language-session-pref.json):
  the pill writes the session's latest choice; the server plugin merges it
  into its per-session map (mtime-cached read) and persists the map in
  ~/.local/share/opencode/think-language-sessions.json, capped at 50 entries
  (newest wins), so choices survive server restarts.
- Mode resolution, strongest first: [think:...] first-message marker >
  the session's own pill choice > a hand-edited global preference
  (think-language-pref.json) > "auto". The GUI no longer writes the global
  preference file; it remains available as a hand-edited global fallback.
- The /think-lang command callback carries no session id, so it acts on the
  session whose composer last rendered the pill; it now requires an open
  session (requiresSession).
- install.sh: copies the new sessions module, drops the dead state.js copy,
  and its closing message no longer describes the removed v2 dialog.
- Server plugin version 3.1.0; Rune plugin version 1.1.0 (store scope
  "session").

## 3.0.0 — 2026-12-06

**The reasoning language is now a button, not a conversation step.**

- Removed the entire first-turn selection flow: the question-tool dialog, the
  text menu, the choice parsing, the anti-skip tool gating, and the per-session
  state machine (awaiting / awaiting-custom). No turn is ever spent on setup,
  and the model is never asked to show a menu.
- Added the Rune desktop plugin think-lang (rune-plugin/, contract 1.15):
  one composer pill showing the current mode, with a click-open menu
  (Auto / Chinese / English), persisted in the plugin Store and written to the
  shared preference file ~/.local/share/opencode/think-language-pref.json
  through the host's Process service (the Workspace file APIs are
  workspace-confined). Also adds /think-lang [auto|zh|en].
- The server plugin now reads the preference file (mtime-cached) and applies
  the mode to every model request: temperature (zh 0.3 / en 0.7 / auto 0.5) and
  the reasoning-language directive (synthetic part + system fallback).
- Kept: the [think:zh|en|auto] first-message marker as a per-session override;
  the per-mode temperatures; the request-hook injection mechanism.
- Removed: the per-session persistent state file
  (think-language-state.json) — the choice is now global, so previous
  per-session choices do not carry over. The old file is left in place,
  unused.
- Removed: the legacy single-file entrypoint plugins/think-language-temperature.js
  (pre-2.0 flat layout).
- Custom mode is no longer reachable from the UI; it remains available by
  hand-editing the preference file (mode: custom + customValue).

## 2.0.0 — 2026-12-05

- OpenCode 2 port: Plugin.define({ id, setup(ctx) }) V2 contract; session
  hooks (prompt, context, compaction, generate, title) replace the V1
  chat.message / chat.params / experimental.chat.system.transform hooks;
  tool hooks (execute.before / execute.after) replace the V1 tool gating.

## 1.3.0

- Native question-tool dialog for the first-turn selection; text menu fallback.
