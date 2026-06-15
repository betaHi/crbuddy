# crbuddy · 聊天架构（基于 pi 的 createAgentSession）

> 状态：v0.3 · 已迁移到 createAgentSession · 最后更新 2026-06-12

---

## 0. 一句话

crbuddy 的聊天基于 **`pi-coding-agent` 的 `createAgentSession()`**——pi 把
**skill、extension、自定义工具、会话持久化、模型切换**都做成一等公民的那一层。
我们在它之上做装配，把模型流量指向本地 bridge、默认关掉文件工具、按需挂自己的
只读工具（如 `gerrit_get_cl`）。

这是一次**有意的方向转变**：早期（v0.1）为了"纯净通用聊天"用过 `pi-agent-core`
的裸 `Agent`，自己拼 `streamFn`。但项目定位转向"**通用个人工作台**，要长出
skill / agent / memory / 自进化"后，那些设施 createAgentSession 现成提供，自己
重造不值得——于是迁了过来。

---

## 1. pi 的分层，我们站哪

```
pi-coding-agent   ← 应用层 ★ 我们现在站这里
  createAgentSession()：会话持久化(SessionManager) / 模型注册表(ModelRegistry)
  / 资源加载(skills·extensions·prompts) / 自定义工具(customTools) / 内置文件工具
  AgentSession：prompt / subscribe / setModel / setThinkingLevel / steer / followUp

pi-agent-core     ← Agent 大脑（createAgentSession 内部用它）
  Agent loop / tool 执行 / compaction / 消息树

pi-ai             ← LLM 统一层
  streamSimple() / 多 provider（openai/anthropic/google/...）
```

**为什么从 agent-core 迁到 coding-agent**

| 维度 | 裸 Agent（v0.1） | **createAgentSession（现在）** |
|---|---|---|
| skill 系统 | 自己造 | 现成（ResourceLoader） |
| 自定义工具 | 自己接 tool 执行循环 | `customTools` 直接传 |
| 会话持久化 | 内存 Map，重启丢 | SessionManager，落盘可续 |
| 模型切换保记忆 | 自己拼 mutable config | `setModel()` 内建，saves to session |
| 文件工具安全 | 本来就没有 | `noTools:'builtin'` 显式关掉 |
| 代价 | 看似轻，每样能力都要自己铺 | 装配层略厚，但地基一次到位 |

定位是"聊天玩具"时裸 Agent 够用；定位是"工作台"时 createAgentSession 才对。

---

## 2. 模块划分

```
src/server/chat/
  ├── runtime.ts    装配层：本地 bridge 当自定义 provider 注册进 ModelRegistry；
  │                 createChatSession() 造一个 AgentSession（指 bridge、关文件工具、
  │                 挂 customTools、落盘 SessionManager）；applySessionModelEffort()
  │                 原地切模型/effort（保记忆）；listModels / listPersistedSessions。
  ├── session.ts    会话注册表：Map<conversationId, Entry>。每个 conversation 一个
  │                 AgentSession（存创建 Promise 去重并发首请求，rejected 则清空防砖化）；
  │                 reserve() 同步原子占锁（并发 409，在任何 mutation 前）；
  │                 启动 hydrateFromDisk() 把盘上会话列为 lazy 条目，首次用时再 open。
  ├── prompt.ts     system prompt（友好助手 + 工具使用指引，如"见 CL 就调 gerrit_get_cl"）。
  ├── tools.ts      自定义工具（ToolDefinition）。第一个：gerrit_get_cl。
  ├── events.ts     AgentSession event → SSE 帧（agent/delta/tool/tool_end/done/error）。
  └── sse-fix.ts    包一层 globalThis.fetch，滤掉 bridge 的空 data: 心跳帧
                    （否则 gpt-5.5 流式会被 OpenAI SDK 的 SSE 解析器噎死）。

src/server/index.ts   /api/chat 调 chat/session，收 conversationId；启动 hydrateFromDisk。
```

设计原则：**单一职责 + 易扩展**。
- 换模型 / thinkingLevel → `runtime.ts`（或运行时 `setModel`）
- 改助手性格 / 工具指引 → `prompt.ts`
- 加工具（Chromium 能力）→ `tools.ts` 加一个 ToolDefinition，其它不动
- 加角色路由 → `session.ts` 按 conversationId 选不同 prompt/tools

---

## 3. 装配层关键代码（已验证可跑）

```ts
import { AuthStorage, ModelRegistry, SessionManager,
         DefaultResourceLoader, createAgentSession } from '@earendil-works/pi-coding-agent';

// 本地 bridge 当一个自定义 provider 注册。model.provider 必须 === 这个名字，
// 否则 hasConfiguredAuth() 失败、createAgentSession 抛 "no auth configured"。
const authStorage = AuthStorage.inMemory();
const modelRegistry = ModelRegistry.inMemory(authStorage);
modelRegistry.registerProvider('crbuddy-bridge', {
  api: 'openai-completions', baseUrl: BRIDGE_BASE + '/v1', apiKey: API_KEY,
});

const { session } = await createAgentSession({
  authStorage, modelRegistry,
  model: buildSessionModel(modelId),            // provider:'crbuddy-bridge'
  thinkingLevel: effortToThinking(effort),
  noTools: 'builtin',                           // 关掉 read/bash/edit/write（web 端无 fs 访问）
  customTools: CRBUDDY_TOOLS,                   // 只挂安全只读工具（gerrit_get_cl）
  sessionManager,                               // 落盘：SessionManager.create/open，重启可续
  resourceLoader,                               // systemPrompt 注入 + noSkills/noExtensions
});

session.subscribe((ev) => { /* → SSE */ });
await session.prompt('My name is Sam.');        // turn 1
await session.prompt('What is my name?');       // turn 2 → "Sam"（记忆 work）
```

> 验证记录（2026-06-12）：四阶段全部实跑通过——流式、多轮记忆、切模型保记忆、
> 重启后会话恢复（答出 "teal"）、模型主动调 gerrit_get_cl 工具。

**持久化关键**：用 conversationId（sanitize 后）当 pi 的 session id。重启后
`SessionManager.list` 找到同名 JSONL → `open` → createAgentSession 自动恢复历史
（`buildSessionContext()` 读到非空 messages 就填回 agent.state）。我们零手动 rehydrate。

---

## 4. 请求的端到端链路

```
Browser composer
  │  POST /api/chat { prompt, conversationId, model?, effort? }
  ▼
Express /api/chat
  │  reserve(conversationId)             ← 同步原子占锁：并发 → 409（在任何 mutation 前）
  │  getReservedSession(conversationId)  ← 已有复用 / 没有则 createChatSession（恢复磁盘历史）
  ▼
AgentSession.prompt(text)                ← pi-coding-agent
  │  拼 context（systemPrompt + 历史 + 本轮）；若模型识别到工具需求 →
  │  调 customTool（如 gerrit_get_cl）→ 结果塞回 → 继续
  ▼
内部 streamSimple()                       ← pi-ai → fetch(bridge /v1) → token 流
  ▼
session emits message_update(text_delta) / tool_execution_start·end
  │  events.ts → SSE {kind:"delta"|"tool"|...}
  ▼
Browser：气泡里 token 逐字出现，工具调用显示为 chip
```

会话结束 session **不销毁**（留 registry，下条消息接着用）；落盘后即便进程重启
也能 lazy 重开。idle 6h / 超 200 个 → 从内存淘汰但**保留磁盘 JSONL**。

---

## 5. SSE 事件协议（前后端契约，迁移前后不变）

```
{ kind: "agent",  name }              一条 agent 消息开始
{ kind: "delta",  text }              token 增量
{ kind: "tool",   name, args }        工具开始（gerrit_get_cl 等）
{ kind: "tool_end", name, ok }        工具结束
{ kind: "done" }                      本轮完成
{ kind: "error",  message }           出错（含 "conversation busy" 409 等）
```

迁移到 AgentSession 后这套协议保持不变——`events.ts` 仍订阅
`message_update`/`tool_execution_*`（AgentSessionEvent extends 核心 AgentEvent）。
唯一后端修正：one-shot fallback 加 `role==='assistant'` 守卫，避免把 user turn 的
`message_end` 回显成输出（裸 Agent 不发 user message_end，AgentSession 发）。

---

## 6. 扩展路线（这套架构怎么长大）

| 想加什么 | 改哪里 | 不碰什么 |
|---|---|---|
| 更多 Chromium 工具（查 bug、跑 try job…） | `tools.ts` 加 ToolDefinition | 通用聊天体验 |
| skill（SKILL.md 发现） | runtime 把 `noSkills:false` + 指技能目录 | 工具、prompt |
| 多角色（@reviewer 等） | `session.ts` 按 conversationId 选 prompt/tools | runtime |
| 换模型 / thinking 深浅 | `runtime.ts` 或运行时 `setModel` | 其它全部 |
| compaction（长对话不爆 context） | createAgentSession 内建 | 业务代码 |
| 自进化 / memory | 在落盘 session 之上做（已有地基） | SSE 契约 |

**关键：通用聊天和工具能力解耦。** 工具是"挂上去"的，模型自己决定何时用；
默认只挂安全只读工具，内置文件工具关闭，保持 web 工作台的安全姿态。

---

## 7. 安全姿态

- **文件工具默认关**（`noTools:'builtin'`）——web 端不给模型 read/bash/edit/write。
- **只挂白名单工具**（`customTools`）——目前仅 `gerrit_get_cl`（只读公开数据）。
- **bridge 用 dummy key**——真实凭证不进代码。
- **会话 JSONL 不进 git**（`.gitignore` 忽略 `.crbuddy/`）——对话内容含隐私。
- **隐私铁律**：用户邮箱、绝对路径绝不入代码/git；每次提交前 grep 扫描。
