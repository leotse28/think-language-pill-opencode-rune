// Think Language for OpenCode Rune.
// One composer pill: shows the current reasoning-language mode; clicking it
// opens a small menu (Auto / Chinese / English). The choice is kept in the
// plugin Store (survives restarts) and written to the shared preference file
// that the think-language-temperature server plugin reads:
//   ~/.local/share/opencode/think-language-pref.json
// The server plugin then applies the mode's temperature and reasoning-language
// directive to every model request. No first-turn dialog is involved.
//
// Bridge note: the host's file APIs (Workspace.*) are confined to the active
// workspace, so the preference write goes through the host-supervised Process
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

    const mode = Store.Value("mode", "auto");
    const changed = ctx.CreateSignal();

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

    // Writes the shared preference file. The JSON payload contains double
    // quotes only, so a single-quoted PowerShell literal is safe; and
    // [IO.File]::WriteAllText writes UTF-8 without a BOM, which the server
    // side parses directly.
    function writePref(value, announceFailure) {
        const json = JSON.stringify({
            version: 1,
            mode: value,
            updatedAt: new Date().toISOString(),
        });
        const ps =
            "$dir = Join-Path $env:USERPROFILE '.local\\share\\opencode'; " +
            "New-Item -ItemType Directory -Force -Path $dir | Out-Null; " +
            "[IO.File]::WriteAllText((Join-Path $dir 'think-language-pref.json'), '" + json + "')";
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

    function setMode(next) {
        if (!MODES.includes(next)) {
            return;
        }
        if (next !== mode.Get()) {
            mode.Set(next);
            changed.Fire();
        }
        writePref(next, true);
        Toast.Success(I18n.T("switch.done", { mode: modeLabel(next) }));
    }

    // Startup sync: make sure the preference file exists and matches the
    // Store, so a fresh install already drives the server plugin. Silent on
    // failure (the Console gets it) - an unpersisted default is just "auto".
    writePref(mode.Get(), false);

    // The pill: label names the current mode; click cycles auto -> zh -> en.
    // (The host's pill rows menu did not open on this build, so the menu was
    // dropped for a cycler; /think-lang <mode> selects directly.)
    ctx.AddComposerPill({
        id: "think-lang",
        show: () => {
            changed.Version();
            return {
                label: I18n.T("pill.label", { mode: modeLabel(mode.Get()) }),
            };
        },
        run: () => {
            const next = MODES[(MODES.indexOf(mode.Get()) + 1) % MODES.length];
            setMode(next);
        },
    });

    // /think-lang [auto|zh|en] - set directly; no argument cycles.
    ctx.AddCommand({
        id: "think-lang",
        title: I18n.T("command.title"),
        description: I18n.T("command.description"),
        section: "prompt",
        slash: { name: "think-lang", arguments: true },
        run: (input) => {
            const value = (input != null ? input : "").trim().toLowerCase();
            if (value === "") {
                const next = MODES[(MODES.indexOf(mode.Get()) + 1) % MODES.length];
                setMode(next);
                return;
            }
            if (!MODES.includes(value)) {
                Toast.Error(I18n.T("command.usage", { current: modeLabel(mode.Get()) }));
                return;
            }
            setMode(value);
        },
    });
});
