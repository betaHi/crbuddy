# pi 在 crbuddy 里是什么

> 给团队成员（包括未来的自己）一份 5 分钟能读完的"pi 到底干嘛"说明。
> 更完整、英文、含选型对比和能力映射表的版本在 `docs/pi-integration.md`。

---

## 一句话

> **pi = 一个现成的 "agent 引擎"。** 我们给它配方（prompt + 工具），
> 它负责让 LLM 真的会用工具、能流式说话、能记住上下文、能被打断。

---

## 没有 pi，我们要自己写什么

如果不用 pi，每个 agent 走通一圈，我们都得自己实现：

```
用户问问题
   │
   ▼
1. 把问题包成 Anthropic API 调用       ← 我们写
2. Claude 说"我要调用工具 X"            ← Claude
3. 解析 Claude 的 tool_use 响应         ← 我们写
4. 找到工具 X，执行它                  ← 我们写
5. 把结果塞回 Claude 的下一轮          ← 我们写
6. Claude 继续说话 / 再调工具          ← Claude
7. 流式把每个 token 推给前端            ← 我们写
8. 用户中途想打断 / 补充？              ← 我们写
9. 保存这次对话，下次能恢复             ← 我们写
10. 这条对话用了哪些工具，记日志        ← 我们写
```

**第 1、3、4、5、7、8、9、10 步全是我们写。**
大概 1.5 周的活，而且容易出 bug（流式中断、工具循环、token 累积、错误恢复 …）。

---

## 用了 pi 之后

```
用户问问题
   │
   ▼
session.prompt(text)                    ← 1 行代码
   │
   ▼
   pi 内部做完上面所有 10 步
   │
   ▼
session.subscribe(ev => ...)            ← 1 个回调收事件
   - text_delta              （token 来了）
   - tool_execution_start    （工具开始执行）
   - tool_execution_end      （工具执行完）
   - message_complete        （这轮说完了）
```

**我们只写 3 件事：**

1. **prompt** —— "你是 Explorer，回答 Chromium 代码问题，要引用 file:line"
2. **工具** —— "这是 gerrit.read 函数，签名是 …，执行逻辑是 …"
3. **UI** —— 收到事件后怎么画

---

## 一张图：pi 替我们抽象掉的那一层

```
       crbuddy 写的                pi 处理的（黑盒）             外部
  ┌───────────────────┐    ┌───────────────────────────┐   ┌──────────┐
  │                   │    │                           │   │          │
  │  Explorer prompt  │───▶│  pi-coding-agent          │──▶│ Anthropic│
  │                   │    │   · 包装 LLM 调用          │   │   API    │
  │  defineTool({     │───▶│   · 解析 tool_use         │◀──│          │
  │    name:gerrit,   │    │   · 触发工具执行           │   └──────────┘
  │    execute:async  │◀───│   · 把结果塞回 LLM         │
  │  })               │    │   · 流式发 token + 事件    │
  │                   │    │   · 持久化 session        │
  │  UI 渲染事件      │◀───│   · steer / followUp      │
  │                   │    │                           │
  └───────────────────┘    └───────────────────────────┘
```

---

## 4 个角色都是同一个 pi engine 跑

```
           ┌──────────── pi engine（一份代码） ────────────┐
           │                                              │
  Watcher  ▶  prompt: "watch ..."  + tools: [gerrit.read] │
  Explorer ▶  prompt: "answer ..." + tools: [codesearch]  │
  Reviewer ▶  prompt: "review ..." + tools: [diff, owners]│
  Fixer    ▶  prompt: "fix ..."    + tools: [git, upload] │
           │                                              │
           └──────────────────────────────────────────────┘
```

每个角色 = **一份 system prompt + 一个工具白名单**。其他全靠 pi。

---

## 类比

| 类比     | pi 是                                                |
|----------|------------------------------------------------------|
| Web 开发 | Express —— 你写 route，它处理 HTTP 协议              |
| 数据库   | Prisma —— 你写 model，它处理 SQL                     |
| 前端     | React —— 你写组件，它处理 DOM diff                   |
| **Agent**| **pi —— 你写 prompt + tool，它处理 LLM 协议** |

没有 pi，每个 agent 都是手搓的 fetch + JSON 拼接 + 状态机。

---

## 那 crbuddy 自己还干啥？

pi 是引擎，**crbuddy 是这辆车**：

| 层                                                                 | 谁做      |
|--------------------------------------------------------------------|-----------|
| LLM 协议 / agent runtime                                           | **pi**    |
| **角色定位**（4 个 agent 是谁、干什么）                            | crbuddy   |
| **Chromium 专属工具**（Gerrit / CodeSearch / Gitiles / depot_tools）| crbuddy   |
| **UI / UX**（Home chat、My work、Inbox、Sessions）                 | crbuddy   |
| **工作流**（Watcher 派活给 Fixer，Fixer 找 Reviewer 复核）         | crbuddy   |
| **配置 / 鉴权**（`CRBUDDY_EMAIL`、OAuth、`.gitcookies`）           | crbuddy   |

pi 让我们**专注做 Chromium 这一层**，而不是花 1.5 周写 agent 引擎再发现 bug。

---

## 相关文档

- `docs/pi-integration.md` —— 完整选型对比、能力映射、端到端请求图、风险表（英文）
- `docs/architecture.md` §3.3 / §3.4 —— pi 在系统架构中的位置
- `STATE.md` §2 —— 下一步：用 pi 接通 Explorer
