# think-language-pill

**A reasoning-language pill for [OpenCode (Rune)](https://github.com/anomalyco/opencode-rune).**

A pair of plugins that put a **Think: <mode>** pill next to the composer. Click it to cycle the model's reasoning (thinking) language — **Auto → Chinese → English** — and every model request gets a matching reasoning-language instruction and a per-mode sampling temperature.

Continuation of [think-language-temperature](https://github.com/leotse28/think-language-temperature) v3 (same code, renamed for the pill).

## What it does

Two halves, sharing one preference file:

| Half | Where it runs | What it does |
|---|---|---|
| Server plugin (`src/`, `lib/`) | OpenCode server host (`~/.config/opencode/plugins/think-language-temperature/`) | On every model request (context / compaction / generate / title hooks) it resolves the mode and applies `options.temperature` (zh 0.3, en 0.7, auto 0.5) plus a reasoning-language instruction appended to the context |
| GUI plugin (`rune-plugin/`) | Rune desktop (`%APPDATA%\rune-opencode\plugins\think-lang\`) | The composer pill **Think: <mode>**; clicking it cycles the mode, a toast confirms each change. Also registers the `/think-lang` command |

**Mode resolution (strongest first):**

1. A `[think:zh]` / `[think:en]` / `[think:auto]` marker in the session's **first user message** — pins the mode for that session only.
2. The shared preference file's mode — global, set from the pill or the command.
3. `auto` — no instruction injected beyond the default, temperature 0.5.

There is no first-turn dialog and no menu shown to the model: the choice is entirely yours, made from the pill or the command.

## Usage

- **Pill**: click **Think: Auto** to cycle Auto → Chinese → English. The label always shows the current mode; a toast confirms each change. The choice survives restarts.
- **Command**: `/think-lang` cycles through the modes; `/think-lang auto|zh|en` selects directly.
- **Per-session override**: start a session whose first message contains `[think:zh]` (or `en` / `auto`) to pin that session regardless of the global mode.

**Files it uses** (under `~/.local/share/opencode/`):

- `think-language-pref.json` — the shared preference (GUI writes, server reads)
- `think-temperature.log` — per-request debug log (`mode`, `temperature`, `source`)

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

The pill is a Rune-desktop feature; on other platforms set the mode by editing `~/.local/share/opencode/think-language-pref.json` (`{"version":1,"mode":"zh"}`).

Existing installations are backed up to `~/.config/opencode/plugin-backups/` and `%APPDATA%\rune-opencode\plugin-backups\` — deliberately **outside** the plugins directories, because OpenCode loads every directory under `plugins/` as a plugin.

## Verify

```bash
node test/test.mjs   # 16 checks, all offline
```

After a real request, `~/.local/share/opencode/think-temperature.log` shows what was applied, e.g.:

```json
{"event":"context.params","mode":"en","temperature":0.7,"source":"pref", ...}
```

## Known limits

- The pill's click menu (`rows`) is not supported by the current Rune host build, so the pill cycles on click instead of opening a menu.
- Only the three built-in modes exist; a custom mode means hand-editing the preference file.

## License

MIT
