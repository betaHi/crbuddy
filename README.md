<div align="center">

# crbuddy

**你的个人 AI 工作台 —— 以聊天为核心，接入你的开发世界。**

本地运行 · 单人使用 · 数据不出本机

</div>

---

## 是什么

一个跑在浏览器里的个人工作台。核心是一个**带记忆的通用聊天助手**（基于
[`pi`](https://github.com/earendil-works/pi) 的 `createAgentSession`），围绕它接入你的开发上下文——
目前能直接拉取并 review Chromium 的 CL，未来可由你自定义 agent 和 skill。

## 能做什么

| | |
|---|---|
| **Chat** | 通用助手，流式回复、多轮记忆；可切换模型 + 推理强度 |
| **Review CL** | 贴一个 CL 号或链接，crbuddy 调工具拉取改动、commit message、未解决评论，给出 review |
| **My work** | 你的 Gerrit CL，按状态分组，内联展开未解决评论 |
| **Bugs** | 你 CL 引用的 bug，用浏览器登录态从 Issue Tracker 拉详情 |
| **Sessions** | 每段对话落盘可续，**重启不丢**，可点击恢复并完整回放 |
| **Agents / Skills** | 自定义 agent / skill 的入口（地基已就位，规划中） |

## 跑起来

```bash
git clone https://github.com/betaHi/crbuddy.git
cd crbuddy && npm install

# 指向一个 Anthropic 兼容端点（本地 bridge 或真 api.anthropic.com）
export ANTHROPIC_BASE_URL=...        # 可选：本地代理 / bridge
export ANTHROPIC_AUTH_TOKEN=...      # 或真 Anthropic 用 ANTHROPIC_API_KEY
export ANTHROPIC_MODEL=claude-opus-4-7

export CRBUDDY_EMAIL=you@example.org # 可选：加载 My work / Bugs

npm run dev                          # 打开 http://localhost:5173
```

`npm run dev` 同时起 GUI（Vite :5173）和 API（Express :5174），`/api/*` 由 Vite 代理。

要求：Node ≥ 18。

## 架构一眼

```
Browser (聊天 + 工作台 UI)            src/gui/web
      │  /api/*（聊天走 SSE）
Express API                          src/server
      │
chat/ (pi createAgentSession)  ·  clients/ (Gerrit, Issue Tracker)
      │
Anthropic 兼容模型                    via ANTHROPIC_BASE_URL
```

聊天跑在 pi 的 `createAgentSession`——把 skill、自定义工具、会话落盘做成一等公民。
默认关闭文件工具，只挂安全只读工具（如拉 CL 的 `gerrit_get_cl`），保持 web 端安全。
公开 Chromium 数据（Gerrit CL、评论）无需鉴权；Issue Tracker 复用浏览器本地
cookie，不走 OAuth。详见 [docs/chat-architecture.md](./docs/chat-architecture.md)。

## 文档

| 文件 | 内容 |
|---|---|
| [CONTEXT.md](./CONTEXT.md) | 30 秒上手 |
| [STATE.md](./STATE.md) | 当前进度 / 下一步 |
| [docs/chat-architecture.md](./docs/chat-architecture.md) | 聊天架构（pi createAgentSession） |

## 隐私

本地优先。邮箱 / token / 路径只存在环境变量和本机，不进源码；浏览器
cookie 用于鉴权时也不离开你的电脑。

## License

MIT
