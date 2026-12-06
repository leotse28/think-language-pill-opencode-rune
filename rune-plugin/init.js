// Think Language for OpenCode Rune.
// One composer pill per session: shows THAT session's reasoning-language
// mode; clicking it cycles Auto -> Chinese -> English for that session only.
// The choice is kept in the plugin's per-session Store (host-persisted,
// survives restarts, last 50 sessions) and announced to the
// think-language-temperature server plugin through a single-event file:
//   ~/.local/share/opencode/think-language-session-pref.json
// The server plugin merges the event into its per-session map (persisted in
// think-language-sessions.json) and applies the mode's temperature and
// reasoning-language directive to that session's model requests. Sessions
// without their own choice fall back to a hand-edited global preference
// (think-language-pref.json) or "auto". No first-turn dialog is involved.
//
// Bridge note: the host's file APIs (Workspace.*) are confined to the active
// workspace, so the event write goes through the host-supervised Process
// service; -EncodedCommand avoids every quoting issue between the two sides.

const plugin = require("@opencode/plugin");

// Cycle order for the no-argument /think-lang command.
const MODES = ["auto", "zh", "en"];

module.exports = plugin.defineWindow((ctx) => {
    const Toast = ctx.GetService("Toast");
    const I18n = ctx.GetService("I18n");
    const Store = ctx.GetService("Store");
    const Process = ctx.GetService("Process");
    const Console = ctx.GetService("Console");

    // Per-session mode: the host saves one value per session (last 50
    // sessions kept) and restores it on restart.
    const sessionMode = Store.SessionValue("mode", "auto");
    // The session whose composer last rendered the pill; the /think-lang
    // command has no session in its callback, so it acts on this one.
    let lastSessionId = null;

    function modeLabel(value) {
        return I18n.T("mode." + value);
    }

    // -EncodedCommand wants base64 of the command's UTF-16LE bytes.
    function psEncodedCommand(command) {
        const units = new Uint16Array(command.length);
        for (let i = 0; i < command.length; i++) {
            units[i] = command.charCodeAt(i);
        }
        const bytes = new Uint8Array(units.buffer);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    // Announces one session's choice to the server plugin. The JSON payload
    // contains double quotes only, so a single-quoted PowerShell literal is
    // safe; and [IO.File]::WriteAllText writes UTF-8 without a BOM, which the
    // server side parses directly.
    function announceSessionMode(sessionId, value, announceFailure) {
        const json = JSON.stringify({
            version: 1,
            sessionId: sessionId,
            mode: value,
            updatedAt: new Date().toISOString(),
        });
        const ps =
            "$dir = Join-Path $env:USERPROFILE '.local\\share\\opencode'; " +
            "New-Item -ItemType Directory -Force -Path $dir | Out-Null; " +
            "[IO.File]::WriteAllText((Join-Path $dir 'think-language-session-pref.json'), '" + json + "')";
        task.spawn(async () => {
            let res = null;
            try {
                res = await Process.RunAsync({
                    program: "powershell",
                    args: ["-NoProfile", "-NonInteractive", "-EncodedCommand", psEncodedCommand(ps)],
                    timeout: 15,
                });
            } catch (err) {
                res = { ok: false, error: String(err) };
            }
            if (res == null || res.ok) {
                return;
            }
            const detail = ((res.stderr || "") + " " + (res.error || "")).trim() ||
                "exit " + String(res.code);
            if (announceFailure) {
                Toast.Error(I18n.T("pref.failed"), detail);
            } else {
                Console.Warn(I18n.T("pref.failed") + " " + detail);
            }
        });
    }

    // Sets one session's mode: Store first (pill label), then the event file
    // (server plugin), then the confirmation toast.
    function setSessionMode(sessionId, next) {
        if (!sessionId || !MODES.includes(next)) {
            return;
        }
        if (next !== sessionMode.Get(sessionId)) {
            sessionMode.Set(sessionId, next);
        }
        announceSessionMode(sessionId, next, true);
        Toast.Success(I18n.T("switch.done", { mode: modeLabel(next) }));
    }

    // The pill: label names THIS session's mode; click cycles auto -> zh -> en
    // for this session only. (The host's pill rows menu did not open on this
    // build, so the menu was dropped for a cycler; /think-lang <mode> selects
    // directly.)
    ctx.AddComposerPill({
        id: "think-lang",
        show: (props) => {
            lastSessionId = props.sessionId;
            return {
                label: I18n.T("pill.label", {
                    mode: modeLabel(sessionMode.Get(props.sessionId)),
                }),
            };
        },
        run: (props) => {
            const current = sessionMode.Get(props.sessionId);
            const next = MODES[(MODES.indexOf(current) + 1) % MODES.length];
            setSessionMode(props.sessionId, next);
        },
    });

    // /think-lang [auto|zh|en] - set the current session's mode directly; no
    // argument cycles. The command callback carries no session id, so it
    // acts on the session whose composer last rendered the pill.
    ctx.AddCommand({
        id: "think-lang",
        title: I18n.T("command.title"),
        description: I18n.T("command.description"),
        section: "prompt",
        requiresSession: true,
        slash: { name: "think-lang", arguments: true },
        run: (input) => {
            if (!lastSessionId) {
                Toast.Error(I18n.T("command.noSession"));
                return;
            }
            const value = (input != null ? input : "").trim().toLowerCase();
            if (value === "") {
                const current = sessionMode.Get(lastSessionId);
                const next = MODES[(MODES.indexOf(current) + 1) % MODES.length];
                setSessionMode(lastSessionId, next);
                return;
            }
            if (!MODES.includes(value)) {
                Toast.Error(I18n.T("command.usage", {
                    current: modeLabel(sessionMode.Get(lastSessionId)),
                }));
                return;
            }
            setSessionMode(lastSessionId, value);
        },
    });
});
