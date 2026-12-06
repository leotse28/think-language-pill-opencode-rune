# think-language-pill

**OpenCode (Rune) 的思考语言切换 pill 插件。**

一对插件，在输入框旁放一个 **Think: <mode>** pill。点击它在模型的思考（推理）语言之间循环切换——**自动 → 中文 → English**——并且每次模型请求都会带上匹配的思考语言指令和对应模式的采样温度。

是 [think-language-temperature](https://github.com/leotse28/think-language-temperature) v3 的延续（同一份代码，按 pill 改名）。

## 它做什么

两半插件，共享一个偏好文件：

| 半边 | 运行位置 | 职责 |
|---|---|---|
| 服务端插件（`src/`、`lib/`） | OpenCode 服务端宿主（`~/.config/opencode/plugins/think-language-temperature/`） | 在每次模型请求上（context / compaction / generate / title 钩子）解析当前模式，应用 `options.temperature`（中文 0.3、English 0.7、auto 0.5），并把思考语言指令追加进上下文 |
| GUI 插件（`rune-plugin/`） | Rune 桌面端（`%APPDATA%\rune-opencode\plugins\think-lang\`） | 输入框旁的 **Think: <mode>** pill；点击循环切换模式，每次切换弹 toast 确认。同时注册 `/think-lang` 命令 |

**模式解析（优先级从高到低）：**

1. 会话**首条用户消息**里的 `[think:zh]` / `[think:en]` / `[think:auto]` 标记——只对该会话生效。
2. 共享偏好文件里的模式——全局生效，由 pill 或命令设置。
3. `auto`——不注入额外指令，温度 0.5。

没有首回合弹窗，也不会向模型展示任何菜单：选择完全由你通过 pill 或命令做出。

## 用法

- **Pill**：点击 **Think: Auto** 循环切换 自动 → 中文 → English。标签始终显示当前模式，每次切换弹 toast 确认，选择在重启后保留。
- **命令**：`/think-lang` 循环切换；`/think-lang auto|zh|en` 直接选择。
- **单会话覆盖**：让会话首条消息包含 `[think:zh]`（或 `en` / `auto`），该会话即固定此模式，不受全局模式影响。

**使用的文件**（位于 `~/.local/share/opencode/`）：

- `think-language-pref.json` —— 共享偏好（GUI 写入，服务端读取）
- `think-temperature.log` —— 每请求调试日志（`mode`、`temperature`、`source`）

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

pill 是 Rune 桌面端功能；其他平台上直接编辑 `~/.local/share/opencode/think-language-pref.json`（`{"version":1,"mode":"zh"}`）设置模式。

已有安装会先备份到 `~/.config/opencode/plugin-backups/` 和 `%APPDATA%\rune-opencode\plugin-backups\`——特意放在 plugins 目录**之外**，因为 OpenCode 会把 `plugins/` 下的每个目录都当作插件加载。

## 验证

```bash
node test/test.mjs   # 16 项检查，全部离线
```

真实请求后，`~/.local/share/opencode/think-temperature.log` 会显示实际应用的内容，例如：

```json
{"event":"context.params","mode":"en","temperature":0.7,"source":"pref", ...}
```

## 已知限制

- 当前 Rune 宿主构建不支持 pill 的点击菜单（`rows`），所以 pill 采用点击循环切换而不是弹出菜单。
- 只有三个内置模式；自定义模式需要手动编辑偏好文件。

## 许可

MIT
