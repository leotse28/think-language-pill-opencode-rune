# think-language-pill

**A per-session reasoning-language pill for [OpenCode (Rune)](https://github.com/anomalyco/opencode-rune).**

A pair of plugins that put a **Think: <mode>** pill next to the composer. Click it to cycle the model's reasoning (thinking) language — **Auto → Chinese → English** — **for the session whose composer you clicked**: every model request of that session gets a matching reasoning-language instruction and a per-mode sampling temperature. Other sessions keep their own choice.

Continuation of [think-language-temperature](https://github.com/leotse28/think-language-temperature) v3 (same codebase, renamed for the pill).

## What it does

Two halves, sharing small JSON files under `~/.local/share/opencode/`:

| Half | Where it runs | What it does |
|---|---|---|
| Server plugin (`src/`, `lib/`) | OpenCode server host (`~/.config/opencode/plugins/think-language-temperature/`) | On every model request (context / compaction / generate / title hooks) it resolves the session's mode and applies `options.temperature` (zh 0.3, en 0.7, auto 0.5) plus a reasoning-language instruction appended to the context |
| GUI plugin (`rune-plugin/`) | Rune desktop (`%APPDATA%\rune-opencode\plugins\think-lang\`) | The composer pill **Think: <mode>**, one per session; clicking it cycles that session's mode, a toast confirms each change. Also registers the `/think-lang` command |

**Mode resolution, strongest first:**

1. A `[think:zh]` / `[think:en]` / `[think:auto]` marker in the session's **first user message** — pins the mode for that session only.
2. **The session's own choice** — set from the pill or the command in that session. Kept in the host's per-session store (survives restarts, last 50 sessions) and persisted by the server plugin in `think-language-sessions.json`.
3. A **hand-edited global preference** (`think-language-pref.json`) — a fallback for sessions without their own choice. The GUI no longer writes this file; edit it manually (`{"version":1,"mode":"zh"}`).
4. `auto` — no instruction injected, temperature 0.5.

There is no first-turn dialog and no menu shown to the model: the choice is entirely yours, made from the pill or the command.

## Usage

- **Pill**: click **Think: Auto** above a session's composer to cycle that session's mode Auto → Chinese → English. The label always shows that session's current mode; a toast confirms each change; the choice survives restarts.
- **Command**: `/think-lang` cycles the current session's mode; `/think-lang auto|zh|en` selects directly. (The command callback carries no session id, so it acts on the session whose composer last rendered the pill.)
- **Per-session override**: start a session whose first message contains `[think:zh]` (or `en` / `auto`) to pin that session regardless of anything else.
- **Sessions without their own choice** fall back to the hand-edited global preference, then `auto`.

**Files it uses** (under `~/.local/share/opencode/`):

- `think-language-session-pref.json` — single-event bridge: the pill writes the session's latest choice, the server plugin merges it
- `think-language-sessions.json` — the server plugin's persisted per-session map (last 50 sessions, newest wins)
- `think-language-pref.json` — optional hand-edited global fallback
- `think-temperature.log` — per-request debug log (`mode`, `temperature`, `source`: `marker` / `session` / `pref` / `default`)

## Install

**Windows (both halves):**

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

Then restart OpenCode (Rune). GUI plugins load at startup — there is no hot reload.

**Linux / macOS (server half only):**

```bash
bash install.sh
```

The pill is a Rune-desktop feature; on other platforms set a global fallback by editing `~/.local/share/opencode/think-language-pref.json`.

Existing installations are backed up to `~/.config/opencode/plugin-backups/` and `%APPDATA%\rune-opencode\plugin-backups\` — deliberately **outside** the plugins directories, because OpenCode loads every directory under `plugins/` as a plugin.

## Verify

```bash
node test/test.mjs   # 25 checks, all offline
```

After a real request, `~/.local/share/opencode/think-temperature.log` shows what was applied, e.g.:

```json
{"event":"context.params","sessionID":"ses_...","mode":"en","temperature":0.7,"source":"session", ...}
```

## Known limits

- The pill's click menu (`rows`) is not supported by the current Rune host build, so the pill cycles on click instead of opening a menu.
- Per-session choices are capped at 50 sessions (the host's per-session store limit; the server-side map uses the same cap). Older sessions fall back to the global preference or `auto`.
- Only the three built-in modes exist; a custom mode means hand-editing the preference file.

## License

MIT
