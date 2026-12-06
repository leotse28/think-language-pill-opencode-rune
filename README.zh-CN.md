# think-language-pill

**OpenCode (Rune) 的每会话思考语言切换 pill 插件。**

一对插件，在每个会话的输入框旁放一个 **Think: <mode>** pill。点击它在模型的思考（推理）语言之间循环切换——**自动 → 中文 → English**——**只对你点击的这个会话生效**：该会话的每次模型请求都会带上匹配的思考语言指令和对应模式的采样温度。其他会话保持各自的选择。

是 [think-language-temperature](https://github.com/leotse28/think-language-temperature) v3 的延续（同一份代码，按 pill 改名）。

## 它做什么

两半插件，通过 `~/.local/share/opencode/` 下的几个小 JSON 文件协作：

| 半边 | 运行位置 | 职责 |
|---|---|---|
| 服务端插件（`src/`、`lib/`） | OpenCode 服务端宿主（`~/.config/opencode/plugins/think-language-temperature/`） | 在每次模型请求上（context / compaction / generate / title 钩子）解析该会话的模式，应用 `options.temperature`（中文 0.3、English 0.7、auto 0.5），并把思考语言指令追加进上下文 |
| GUI 插件（`rune-plugin/`） | Rune 桌面端（`%APPDATA%\rune-opencode\plugins\think-lang\`） | 每个会话一个 **Think: <mode>** pill；点击循环切换该会话的模式，每次切换弹 toast 确认。同时注册 `/think-lang` 命令 |

**模式解析（优先级从高到低）：**

1. 会话**首条用户消息**里的 `[think:zh]` / `[think:en]` / `[think:auto]` 标记——只对该会话生效。
2. **该会话自己的选择**——在该会话里通过 pill 或命令设置。保存在宿主的每会话存储里（重启后恢复，最近 50 个会话），并由服务端插件持久化到 `think-language-sessions.json`。
3. **手动编辑的全局偏好**（`think-language-pref.json`）——没有自己选择的会话的回退值。GUI 不再写这个文件；需要时手动编辑（`{"version":1,"mode":"zh"}`）。
4. `auto`——不注入指令，温度 0.5。

没有首回合弹窗，也不会向模型展示任何菜单：选择完全由你通过 pill 或命令做出。

## 用法

- **Pill**：点击某个会话输入框上方的 **Think: Auto**，循环切换该会话的模式 自动 → 中文 → English。标签始终显示该会话的当前模式，每次切换弹 toast 确认，选择在重启后保留。
- **命令**：`/think-lang` 循环切换当前会话的模式；`/think-lang auto|zh|en` 直接选择。（命令回调拿不到会话 ID，所以作用于最近渲染过 pill 的会话。）
- **单会话覆盖**：让会话首条消息包含 `[think:zh]`（或 `en` / `auto`），该会话即固定此模式，优先级最高。
- **没有自己选择的会话**回退到手动编辑的全局偏好，再回退到 `auto`。

**使用的文件**（位于 `~/.local/share/opencode/`）：

- `think-language-session-pref.json` —— 单事件桥接文件：pill 写入该会话的最新选择，服务端插件读取合并
- `think-language-sessions.json` —— 服务端插件持久化的每会话映射（最近 50 个会话，新的优先）
- `think-language-pref.json` —— 可选的手动编辑全局回退
- `think-temperature.log` —— 每请求调试日志（`mode`、`temperature`、`source`：`marker` / `session` / `pref` / `default`）

## 安装

**Windows（两半都装）：**

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

然后重启 OpenCode (Rune)。GUI 插件在启动时加载——没有热重载。

**Linux / macOS（只装服务端）：**

```bash
bash install.sh
```

pill 是 Rune 桌面端功能；其他平台上编辑 `~/.local/share/opencode/think-language-pref.json` 设置全局回退值。

已有安装会先备份到 `~/.config/opencode/plugin-backups/` 和 `%APPDATA%\rune-opencode\plugin-backups\`——特意放在 plugins 目录**之外**，因为 OpenCode 会把 `plugins/` 下的每个目录都当作插件加载。

## 验证

```bash
node test/test.mjs   # 25 项检查，全部离线
```

真实请求后，`~/.local/share/opencode/think-temperature.log` 会显示实际应用的内容，例如：

```json
{"event":"context.params","sessionID":"ses_...","mode":"en","temperature":0.7,"source":"session", ...}
```

## 已知限制

- 当前 Rune 宿主构建不支持 pill 的点击菜单（`rows`），所以 pill 采用点击循环切换而不是弹出菜单。
- 每会话选择最多保留 50 个会话（宿主每会话存储的硬限制；服务端映射用同样的上限）。更早的会话回退到全局偏好或 `auto`。
- 只有三个内置模式；自定义模式需要手动编辑偏好文件。

## 许可

MIT
