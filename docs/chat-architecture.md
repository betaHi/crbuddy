# crbuddy · 聊天架构（基于 pi-agent-core）

> 状态：v0.1 设计 + 已验证可行 · 最后更新 2026-06-03
> 配套图：`docs/chat-architecture.html`（在浏览器打开）

---

## 0. 一句话

crbuddy 的聊天基于 **`pi-agent-core`**（pi 的真正 core 层）的 `Agent` 类，
而不是上层的 `pi-coding-agent`。这样我们拿到一个**干净的通用 agent**：
有多轮记忆、流式、steer/followUp、未来可挂工具，但**没有任何 coding 包袱**
（文件扫描 / keychain / bash·edit 工具 / coding 系统 prompt）。

v0.1 范围：**纯通用聊天**（问天气、闲聊、写代码都行），无工具，有会话记忆。
Chromium 能力（Explorer/Reviewer…）是**第二步**才挂上的工具，不污染这一层。

---

## 1. pi 的三层，我们站哪

```
pi-coding-agent   ← 应用层（给"写代码 CLI"用，带一堆包袱）  —— 不用
  createAgentSession()：文件扫描 / keychain / bash·edit 工具 / 模型注册表

pi-agent-core     ← 真 core ★ 我们站这里
  Agent 类：prompt / subscribe / steer / followUp
  + session repo（jsonl / memory）+ compaction + prompt-templates
  纯净，无文件系统

pi-ai             ← LLM 统一层
  streamSimple() / getModel() / 多 provider
```

**为什么选 core 而不是 coding-agent**

| 维度 | coding-agent（旧 Explorer 用的） | **agent-core（现在）** |
|---|---|---|
| 纯净度 | 带 coding 包袱 | 干净，正好"通用 Agent" |
| 自定义自由度 | 受 createAgentSession 约束 | 完全掌控 context / tool / memory |
| 扩展性 | 一般 | 强（直接控 Agent loop 的 hook） |
| 通用聊天 | 杀鸡用牛刀 | 天生契合 |
| 代价 | 0（封装好了） | 自己写 ~30 行装配层 |

那 30 行装配层（runtime.ts）一次写好就是我们干净的地基，值得。

---

## 2. 模块划分

```
src/server/chat/
  ├── runtime.ts    装配层：把 pi-ai 的 streamSimple + getModel + apiKey
  │                 接到 pi-agent-core 的 Agent。一处定义"我们的 agent 长啥样"。
  ├── session.ts    会话注册表：Map<conversationId, ChatSession>。
  │                 多轮记忆的关键——同一对话复用同一个 Agent。
  ├── prompt.ts     通用 system prompt（一个友好助手）。以后角色化只改这里。
  └── events.ts     Agent event → SSE 帧 的转换（agent/delta/tool/done/error）。

src/server/index.ts   /api/chat 调 chat/session，收 conversationId。
```

设计原则：**单一职责 + 易扩展**。
- 想换模型 / thinkingLevel → 只动 `runtime.ts`
- 想改助手性格 → 只动 `prompt.ts`
- 想加工具（Chromium 技能）→ 给 Agent 传 `tools`，新增 `chat/tools/`，其它不动
- 想加角色路由 → 在 `session.ts` 按 conversationId 选不同 prompt/tools

---

## 3. 装配层关键代码（已验证可跑）

```ts
import { Agent } from '@earendil-works/pi-agent-core';
import { streamSimple, getModel } from '@earendil-works/pi-ai';
import { convertToLlm } from '@earendil-works/pi-coding-agent'; // 仅借这一个纯函数

const base = getModel('anthropic', 'claude-opus-4-7');
// 同一份代码：bridge / 真 Anthropic 靠 baseUrl 切换
const model = process.env.ANTHROPIC_BASE_URL
  ? { ...base, baseUrl: process.env.ANTHROPIC_BASE_URL } : base;
const apiKey = process.env.ANTHROPIC_AUTH_TOKEN
  ?? process.env.ANTHROPIC_API_KEY ?? 'dummy';

const agent = new Agent({
  convertToLlm,                                       // AgentMessage → LLM Message
  streamFn: (m, ctx, opts) => streamSimple(model, ctx, { ...opts, apiKey }),
  getApiKey: () => apiKey,
  initialState: { systemPrompt: CRBUDDY_SYSTEM_PROMPT },
});

agent.subscribe((ev) => { /* → SSE */ });
await agent.prompt('My name is Sam.');   // turn 1
await agent.prompt('What is my name?');  // turn 2 → "Sam"（记忆 work）
```

> 验证记录（2026-06-03）：上面这段实跑通过，turn 2 正确回忆 "Sam"，
> 多轮记忆由 Agent 自带的 transcript 提供，我们零额外代码。

`convertToLlm` 是 coding-agent 导出的一个纯函数（AgentMessage→Message），
跟 coding 无关，借用它避免重造轮子；其它一律 core。

---

## 4. 请求的端到端链路

```
Browser composer
  │  POST /api/chat { prompt, conversationId }
  ▼
Express /api/chat
  │  chat/session.getOrCreate(conversationId)
  ▼
ChatSession (registry)
  │  已有 → 复用 Agent（带记忆）
  │  没有 → runtime 造一个新 Agent
  ▼
Agent.prompt(text)            ← pi-agent-core
  │  拼 context（systemPrompt + 历史 + 本轮）
  ▼
streamFn → streamSimple()     ← pi-ai
  ▼
fetch(model.baseUrl)          ← bridge / Anthropic
  │  token 流
  ▼
Agent emits message_update(text_delta)
  │  events.ts → SSE {kind:"delta", text}
  ▼
Browser：气泡里 token 逐字出现
```

会话结束 Agent **不销毁**，留在 registry 里，下一条消息接着用 → 真多轮。

---

## 5. SSE 事件协议（前后端契约，保持不变）

```
{ kind: "agent",  name }              一条 agent 消息开始
{ kind: "delta",  text }              token 增量
{ kind: "tool",   name, args }        工具开始（v0.1 无工具，先占位）
{ kind: "tool_end", name, ok }        工具结束
{ kind: "done" }                      本轮完成
{ kind: "error",  message }           出错
```

前端 `streamChat()` 已经按这套解析，后端换 core 不改协议，前端基本不动。

---

## 6. 扩展路线（这套架构怎么长大）

| 想加什么 | 改哪里 | 不碰什么 |
|---|---|---|
| 会话落盘 / 恢复（Sessions tab） | runtime 接 core 的 `jsonl-repo` | 前端、prompt |
| Chromium 工具（Explorer 技能） | 新增 `chat/tools/`，Agent 传 `tools` | 通用聊天体验 |
| 多角色（@reviewer 等） | `session.ts` 按需选 prompt/tools | runtime |
| 换模型 / thinking 深浅 | `runtime.ts` 一处 | 其它全部 |
| compaction（长对话不爆 context） | core 自带，开关在 runtime | 业务代码 |

**关键：通用聊天和未来能力解耦。** 工具是"挂上去"的，模型自己决定何时用；
不挂工具时就是个纯聊天助手，挂上后纯聊天体验不变。

---

## 7. 与旧 Explorer 实现的关系

`src/server/agents/explorer.ts`（基于 coding-agent + createAgentSession）
**保留不动**，作为"以后 Chromium 技能"的参考 / 复用材料。新的通用聊天走
`src/server/chat/`，两者独立。等做 Chromium 工具时，把 explorer 的工具逻辑
迁成 core 的 `tools/` 即可。
