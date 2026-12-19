---
name: air-dive
description: Air-dive 桌面 computer-use 技能：先看屏（airdive_observe），再用确定性的鼠标/键盘命令（airdive_act）操作本机桌面；可接本地语音/文字收件箱（airdive_voice）和共享 STOP（stop/resume）。当用户说“看屏”“帮我点”“操作电脑”“语音控制”“air-dive / airdive / freefall”时使用。
---

# Air dive — 会看屏、能动手、可打断的 computer use

本机已安装 **air-dive**：MCP 服务器 `airdive_observe / airdive_act / airdive_voice`，命令行 `air-dive`，可选本地看屏 + 语音面板。

## 何时用

- 用户要你“看一下屏幕/现在是什么窗口”、要点击某个可见的按钮、输入文字、按快捷键、滚动页面。
- 用户说 “air-dive / airdive / freefall / 语音控制电脑 / 实时打断”。
- 浏览器/文档类任务优先用 WorkBuddy 原有 computer-use 工具；air-dive 是跨 App、整屏、可打断的补充。

## 三个 MCP 工具

1. **`airdive_observe`** — 截当前主屏，返回图片 + `width/height/scale/origin`。“截图坐标”= 这张图自己的像素坐标。
   - 参数：`monitor: "primary"(默认) | "all"`，`max_width`（默认 1600）。
2. **`airdive_act`** — 一条确定性命令（不需要模型）：
   ```
   click X Y [left|right|middle]      double_click X Y      move X Y
   drag X1 Y1 X2 Y2 [button]           scroll up|down [N]    wait MS
   type 文本（保留大小写/中文，行内其余都是文本）
   key ctrl+s / key enter / key alt+tab / key ctrl+shift+esc
   focus 窗口标题的一部分              windows
   status | stop | resume | again | observe | help
   ```
   **坐标就是上一次 airdive_observe 返回截图里的像素**，不是屏幕物理像素；内部会自动换算缩放与屏幕原点。
3. **`airdive_voice`** — 读本地看屏面板里用户说/输入的、**不属于命令语法**的自然语言指令（收件箱）。`clear:true` 确认已读；`wait_ms` 可等最多 60 秒。

## 标准操作循环

1. `airdive_observe` → 看 JSON 的 `width/height` 和图片，确认目标。
2. `airdive_act {command:"click 640 360"}` → 再一次 `airdive_observe` 验证结果（截图变了没有、文字对不对）。
3. 输入文字：先 click 文本框 → `type 文本`。全选可用 `key ctrl+home` 再 `key ctrl+shift+end`（Windows 记事本类控件未必支持 Ctrl+A；优先这两个）。
4. 用户说“停！”/有危险：立即 `airdive_act {command:"stop"}`。**stop 会设置共享暂停位，所有输入被拒，直到 `resume`。** 确认后 `resume`。
5. 不确定时不要猜坐标：重新 observe。不要点系统设置、密码框、支付、删除确认；需要用户确认。
6. 其他 MCP 客户端可以用同样三个工具；CLI 是 `air-dive do "<命令>"`、`air-dive observe` 等。

## 看屏 + 语音面板（实时、可打断）

在自己电脑终端/后台运行：

```bash
air-dive dashboard            # http://127.0.0.1:47321/  （只绑 127.0.0.1，请勿暴露公网）
```

- 页面每 ~1.2 秒刷新整屏截图；**Hold to talk** 用浏览器 SpeechRecognition（Chrome/Edge，需麦克风）；文本输入框立即执行命令语法，非语法文本进入收件箱（airdive_voice 读取）。
- 大红色 **STOP** = 共享暂停位（与 `airdive_act stop` 相同），**Resume input** 恢复。
- 用户说话 → 如果像 "scroll down / click 300 400 / type hello" 这种 → 本地直接执行（毫秒级，无模型）。其他话进收件箱，由你（agent）用 `airdive_voice` 取走并规划。
- 不是全双工语音模型；语音识别是浏览器能力，受网络/麦克风影响。识别/执行期间的“打断”由共享 stop 位 + 每次 act 前检查实现。

## macOS 注意（MacBook）

- Mac 的 SSE/SSH 会话 TCC 常拒绝 osascript/screencapture。**MacBook 推荐 MacBuddyLive 后端**（127.0.0.1:8765，已有看屏/打断/任务）：
  ```bash
  AIR_DIVE_BACKEND=mbl air-dive observe        # 走 GET /snapshot.jpg
  AIR_DIVE_BACKEND=mbl air-dive do "stop"       # 本地 stop 位 + POST /interrupt
  AIR_DIVE_BACKEND=mbl air-dive do "delegate 打开便笺输入 hello"   # POST /task
  ```
  该后端只支持 observe / delegate GOAL / stop；点击键盘请用 WorkBuddy CUA，或设 AIR_DIVE_BACKEND=auto（原生 macOS 后端，需给 WorkBuddy/终端 屏幕录制+辅助功能 权限）。
- 若装了 Freefall，其 `freefall mcp` 也是独立 MCP 工具，可另加到 WorkBuddy 的 mcp.json（不与 air-dive 冲突）。

## 限制

- 还没接真实语音大模型/全双工音频（那是 AnyDive 的形态）；本插件提供的是看屏、确定性动作、语音↔收件箱桥和共享 stop。
- 不支持 iOS 直控。未经用户确认不要对生产 OCS / 电视 / 手机 / 生产服务做操作。
- 配置：`AIR_DIVE_HOME`（默认 ~/.airdive），`AIR_DIVE_BACKEND=auto|mbl`，`AIR_DIVE_MBL_URL`，`AIR_DIVE_MBL_TOKEN`。
