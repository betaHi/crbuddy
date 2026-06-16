<div align="center">

# crbuddy

**你的个人 AI 工作台 —— 以聊天为核心，会编排、能成长。**

本地运行 · 单人使用 · 数据不出本机

中文 · [English](./README.en.md)

</div>

![crbuddy workspace](./docs/assets/workspace.png)

---

## 是什么

一个跑在浏览器里的个人 AI 工作台。核心是一个**带记忆的通用聊天助手**（基于
[`pi`](https://github.com/earendil-works/pi) 的 `createAgentSession`），并围绕它生长出
工具、多 agent 编排、自动化等能力——全部本地运行，数据留在你自己机器上。

界面是 **活动栏 + 上下文栏 + 主区** 的三栏工作台，左侧窄图标栏切换各个域。

## 能做什么

| 域 | 内容 |
|---|---|
| **Chat** | 通用助手，流式回复、多轮记忆；可切模型 + 推理强度。会话按 **Project** 分组，可搜索、可点击恢复 |
| **Sessions** | 单独一页列出所有对话（带时间），点击跳回聊天继续 |
| **Workflows** | 多 agent 编排的 DAG 看板：每个节点的状态 / 进度 / 实时日志 *（预览）* |
| **Library** | **Tools**（真实，模型自主调用）/ Agents / Skills *（规划中）* |
| **Automation** | 定时任务（cron + 开关）*（预览）* |
| **Settings** | 账号、模型 & bridge、隐私 |

还有 **⌘K** 全局搜索（会话 / 工具）。

> 聊天落盘可续，**重启不丢**。工具默认只挂安全只读的，模型自己决定何时调用。

## 跑起来

```bash
git clone https://github.com/betaHi/crbuddy.git
cd crbuddy && npm install

# 指向一个 Anthropic 兼容端点（本地 bridge 或真 api.anthropic.com）
export ANTHROPIC_BASE_URL=...        # 可选：本地代理 / bridge
export ANTHROPIC_AUTH_TOKEN=...      # 或真 Anthropic 用 ANTHROPIC_API_KEY
export ANTHROPIC_MODEL=...           # 默认模型 id

npm run dev                          # 打开 http://localhost:5173
```

`npm run dev` 同时起 GUI（Vite :5173）和 API（Express :5174），`/api/*` 由 Vite 代理。

要求：Node ≥ 18。

## 架构一眼

```
Browser (三栏工作台 UI)               src/gui/web
      │  /api/*（聊天走 SSE）
Express API                          src/server
      │
chat/ (pi createAgentSession)        clients/ (外部数据源)
      │
Anthropic 兼容模型                    via ANTHROPIC_BASE_URL
```

聊天跑在 pi 的 `createAgentSession`——把 skill、自定义工具、会话落盘做成一等公民。
默认关闭文件工具，只挂安全只读工具，保持 web 端安全。
详见 [docs/chat-architecture.md](./docs/chat-architecture.md)。

## 文档

| 文件 | 内容 |
|---|---|
| [CONTEXT.md](./CONTEXT.md) | 30 秒上手 |
| [STATE.md](./STATE.md) | 当前进度 / 下一步 |
| [docs/chat-architecture.md](./docs/chat-architecture.md) | 聊天架构 |

## 隐私

本地优先。邮箱 / token / 路径只存在环境变量和本机，不进源码。
会话内容落盘在本机（`.crbuddy/`，已 gitignore），不上传任何地方。

## License

MIT
