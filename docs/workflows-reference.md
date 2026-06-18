# Claude Code 动态工作流（Dynamic Workflows）参考

> 一份让你**从零跑通并掌握** Claude Code workflow 的速查 + 原理文档。
> 内容溯源自三处官方来源（见文末「来源」），引用尽量用原话，便于核对。

---

## 0. 一句话

**动态工作流 = Claude 替你写的一段 JavaScript 编排脚本**，由一个独立运行时在后台执行，
脚本里调度**几十到几百个 subagent** 协作，而你的会话保持可交互。

> 官方定义："A dynamic workflow is a JavaScript script that orchestrates subagents
> at scale. Claude writes the script for the task you describe, and a runtime
> executes it in the background while your session stays responsive."

**什么时候用**：一个任务需要的 agent 多到一轮对话协调不过来，或者你想把"编排过程"
固化成一份可读、可重跑的脚本。典型：全仓库 bug 扫描、500 文件迁移、需要多源交叉验证的
研究、值得从多个独立角度起草再择优的硬方案。

---

## 1. 环境要求（前置条件）

跑 workflow 之前，这些必须满足：

| 项 | 要求 | 本机现状 |
|---|---|---|
| **Claude Code 版本** | **≥ 2.1.154** | ✅ 2.1.178 |
| **套餐 / 接入** | 任一付费计划（Pro/Max/Team/Enterprise）、Anthropic API，或 Bedrock / Vertex AI / Microsoft Foundry | 按你的接入而定 |
| **Pro 用户额外** | 在 `/config` 的 **Dynamic workflows** 一行手动打开 | — |
| **Node** | workflow 脚本是 JS，运行时自带执行环境（你不用手动装 node 跑它） | ✅ v24 |
| **`/deep-research` 需 WebSearch 工具** | 内置研究工作流依赖 WebSearch 可用 | 视配置 |

**确认是否可用**：
```bash
claude --version          # 看是否 ≥ 2.1.154
```
在 Claude Code 里打开 `/config`，确认 **Dynamic workflows** 开着；若 `/effort` 菜单里有
`ultracode` 选项，说明你的模型支持 `xhigh` effort（ultracode 的前提）。

**关掉 workflow**（三选一，都持久）：
- `/config` 里 toggle off Dynamic workflows
- `~/.claude/settings.json` 设 `"disableWorkflows": true`
- 环境变量 `CLAUDE_CODE_DISABLE_WORKFLOWS=1`

---

## 2. 怎么跑起来（三种入口）

### A. 先跑内置的 `/deep-research`（最快看到效果）
```text
/deep-research What changed in the Node.js permission model between v20 and v22?
```
1. Claude 问是否允许 workflow → 选 **Yes**
2. 后台开跑，`/workflows` 打开进度视图（每个 phase 显示 agent 数 / token / 耗时）
3. 跑完，**带引用的报告**落回会话（没通过交叉验证的论断已被过滤掉）

### B. 让 Claude 为你的任务写一个（单次，不改会话 effort）
prompt 里带关键词 **`ultracode`**（或直接用自然语言"use a workflow" / "run a workflow"）：
```text
ultracode: audit every API endpoint under src/routes/ for missing auth checks
```
> 注：v2.1.160 之前的字面触发词是 `workflow`；自然语言请求两个版本都认。
> 误触了：macOS 按 `Option+W`、Win/Linux 按 `Alt+W` 取消高亮；或在 `/config` 关掉
> "Ultracode keyword trigger"。

### C. 让 Claude 自己决定（整个会话）
```text
/effort ultracode
```
`ultracode` = `xhigh` reasoning effort **+** 自动 workflow 编排。开了之后，**每个实质任务**
Claude 都可能规划成 workflow（一个请求可能拆成"理解→改动→验证"好几个 workflow 串跑）。
**更费 token、更慢**。只在当前会话有效，新会话重置；回到日常活用 `/effort high` 退回。

### 批准（approve）
CLI 里每次跑会显示**计划的 phase 列表** + 选项：
- **Yes, run it** — 开跑
- **Yes, and don't ask again for `<name>` in `<path>`** — 本项目本 workflow 以后不再问
- **View raw script**（`Ctrl+G` 在编辑器打开）— 先读脚本再决定
- **No** — 取消（`Tab` 可在开跑前改 prompt）

> 是否每次都问，取决于你的 [permission mode]。`claude -p` / Agent SDK 无人可问，直接开跑。
> ⚠️ workflow spawn 的 subagent **永远以 `acceptEdits` 模式跑**、继承你的 tool 白名单，
> 文件编辑自动批准。长任务前把 agent 需要的 shell/web/MCP 命令加进白名单，免得中途被打断。

### 保存复用
`/workflows` → 选中那次 run → 按 `s` → 选位置：
- `.claude/workflows/`（项目内，clone 仓库的人都能用）
- `~/.claude/workflows/`（个人，所有项目可用，仅你可见）

存完它就是个 `/<name>` 命令，跟内置的一样出现在 `/` 补全里。同名时**项目的盖过个人的**。

### 传参
保存的 workflow 可接收 `args`（脚本里读全局 `args`）：
```text
> Run /triage-issues on issues 1024, 1025, and 1030
```
Claude 会把列表当**结构化数据**传进去，脚本可直接 `args.map(...)`，不用先 parse。

---

## 3. 怎么验证它跑对了

| 验证手段 | 怎么做 |
|---|---|
| **看进度** | `/workflows` 进度视图：每 phase 的 agent 数 / token / 耗时；`Enter`/`→` 钻进某个 agent 看它的 prompt、最近工具调用、结果 |
| **读脚本** | 每次 run 的脚本都落盘在 `~/.claude/projects/<session>/` 下，开跑时 Claude 拿到路径 —— 可以问它"脚本路径"，打开读它写的编排逻辑 |
| **小切片试跑** | 先在一个目录 / 一个窄问题上跑，`/workflows` 实时看 token，随时 `x` 停掉不丢已完成的活 |
| **断点续跑** | 停了能 resume：已完成的 agent 返回缓存结果，其余继续（`resumeFromRunId`；改脚本后未变的前缀秒级命中缓存）。**仅同一会话内有效**，退出 Claude Code 后下次重新跑 |
| **结果质量** | `/deep-research` 这类内置 workflow 自带交叉验证 —— 报告里每个论断带来源，没通过验证的已过滤 |

**进度视图按键**：`↑↓` 选；`Enter`/`→` 钻入；`Esc` 退一层；`p` 暂停/继续；
`x` 停选中 agent（焦点在 run 上则停整个 workflow）；`r` 重启某 agent；`s` 保存脚本。

---

## 4. 关键构件（脚本原语）— building blocks

脚本本质是 JS，但有一套编排原语。**这部分是它"动态"的核心**：

| 原语 | 作用 | 编排语义 |
|---|---|---|
| `agent(prompt, {schema})` | 派一个 subagent，**独立上下文窗口**；带 schema 时强制返回结构化 JSON（工具层校验+重试，不用自己 parse） | 一个 worker 节点 |
| `parallel([thunks])` | 并发跑 + **栅栏**：等全部完成再返回 | 需要"汇总全部结果"时（去重、计票） |
| `pipeline(items, s1, s2…)` | 每个 item 独立穿过所有 stage，**stage 间无栅栏** | **默认选择**：item A 已在 stage3，item B 还在 stage1 |
| `phase()` / `log()` | 进度分组、向用户播报 | 可观测性（透明性原则） |
| `budget` | 读 token 预算，`while (budget.remaining() > ...)` 动态扩张 | 按预算决定深度 |
| 自动 journaling | 每次 `agent()` 结果落盘，可 `resumeFromRunId` 断点续跑 | 确定性 + 可恢复 |

**"动态"体现在哪**：子任务不是预先定义的，而是**运行时根据上一阶段输出**决定。
典型动态模式 **loop-until-dry**（不知道有多少 bug，连续 N 轮挖不到新东西才停）：

```js
let dry = 0
while (dry < 2) {
  const found = (await parallel(FINDERS.map(f => () => agent(f.prompt, {schema: BUGS}))))
                  .filter(Boolean).flatMap(r => r.bugs)
  const fresh = found.filter(b => !seen.has(key(b)))   // 纯代码去重，不耗 token
  if (!fresh.length) { dry++; continue }
  dry = 0; fresh.forEach(b => seen.add(key(b)))
  // 对抗式验证：每个发现派 3 个"专挑毛病"的 verifier 投票
  // ...
}
```

### 反复被强调的质量模式
- **对抗式验证（adversarial verify）**：派 N 个怀疑者去**证伪**，多数证伪就 kill。
- **judge panel**：多角度独立打分再综合。
- **multi-modal sweep**：不同检索角度并行，各自看不见对方。
- **completeness critic**：最后专门派一个 agent 问"漏了什么"。

> 这些不是花活 —— 它们是把"质量"也搬进脚本：让独立 agent **对抗式互查**，比单遍跑更可信。

---

## 5. 行为与硬限制

| 限制 | 原因 |
|---|---|
| 跑中**不能**接收用户输入（只有 agent 权限弹窗能暂停） | 要分阶段签字，就把每阶段拆成独立 workflow |
| 脚本本身**无**文件系统 / shell 访问 | agent 才读写和跑命令；脚本只负责"调度 agent" |
| 最多 **16** 个并发 agent（CPU 核少时更少） | 限本机资源 |
| 单次 run 总计 **1000** 个 agent 上限 | 防失控循环 |

**成本**：workflow spawn 很多 agent，单次 run 可能比对话做同一件事**贵不少**（Anthropic 数据：
agent 比 chat 多用 ~4×，多 agent 系统 ~15× token）。先小切片试跑估成本；每个 agent 默认用
**会话当前 model**，除非脚本给某 stage 路由到别的 model —— 大 run 前 `/model` 确认一下。

---

## 6. 设计血统（这套东西从哪来）

不是凭空设计的，是 Anthropic 几篇工程文章的**工程化落地**：

### 6.1 《Building Effective Agents》→ 五个工作流模式
该文把 agentic 系统分成 **workflows**（"LLMs and tools are orchestrated through
predefined code paths"）和 **agents**（"LLMs dynamically direct their own processes
and tool usage"）。五个 workflow 模式，与 Claude Code 原语基本一一对应：

| 文中模式 | 定义（原文） | 对应原语 |
|---|---|---|
| **Prompt chaining** | "decomposes a task into a sequence of steps" | `pipeline` 串接 |
| **Routing** | "classifies an input and directs it to a specialized followup task" | 脚本里按 input 分派 |
| **Parallelization** | *sectioning*（拆独立子任务并行）+ *voting*（同任务多跑取多样结果） | `parallel` |
| **Orchestrator-workers** | 中央模型"dynamically breaks down tasks, delegates them to worker LLMs, and synthesizes their results"（**由编排者而非开发者决定子任务**） | `agent()` + 运行时循环 |
| **Evaluator-optimizer** | "one LLM call generates a response while another provides evaluation and feedback in a loop" | adversarial verify / judge panel |

### 6.2 《How we built our multi-agent research system》→ lead + subagent
该研究系统是 **orchestrator-worker 模式**："a lead agent coordinates the process while
delegating to specialized subagents that operate in parallel."（LeadResearcher → Subagents → CitationAgent）

几个被代码化的关键点：
- **独立上下文窗口 = 智能过滤器**："Subagents facilitate compression by operating in
  parallel with their own context windows" —— 对应 `agent()` 每个独立窗口 + `schema` 把结果压成结构化数据。
- **运行时动态分解**："You can't hardcode a fixed path for exploring complex topics"
  → lead 分析任务、起策略、spawn subagent 探不同方向 —— 对应 loop-until-dry / budget 驱动的动态扩张。
- **派活要交代清楚**：每个 subagent 需要"an objective, an output format, guidance on the
  tools and sources to use, and clear task boundaries" —— 对应 `agent(prompt, {schema})` 里 prompt 要写明目标+输出格式。
- **并行提速**："3-5 subagents in parallel" + "subagents use 3+ tools in parallel" → 复杂查询研究时间砍掉 ~90%。
- **验证**：CitationAgent 交叉核对来源；状态变更类 agent 用 **end-state evaluation**（看最终态），不逐步校验。

### 6.3 三大原则（出自《Building Effective Agents》结尾）
1. **Simplicity（简单）**："Maintain simplicity in your agent's design" —— 能简单就别复杂。
2. **Transparency（透明）**："explicitly showing the agent's planning steps" —— 对应 `phase()`/`log()` 把过程播报出来。
3. **Agent-computer interface（ACI，精心设计工具接口）**：给工具的 documentation 和 testing
   投入，像对待人机界面一样对待 agent-computer 界面。

---

## 7. 它和 subagent / skill / agent team 的区别

四者都能跑多步任务，区别在**谁拿着计划**：

| | Subagents | Skills | Agent teams | **Workflows** |
|---|---|---|---|---|
| 是什么 | Claude spawn 的 worker | Claude 遵循的指令 | lead agent 督导若干 peer 会话 | **运行时执行的脚本** |
| 谁决定下一步 | Claude，逐轮 | Claude，按 prompt | lead agent，逐轮 | **脚本** |
| 中间结果存哪 | Claude 上下文窗口 | 同左 | 共享任务列表 | **脚本变量** |
| 可复用的是 | worker 定义 | 指令 | team 定义 | **编排本身** |
| 规模 | 每轮几个 | 同 subagent | 一把长跑 peer | **每次 run 几十到几百 agent** |

一句话：**workflow 把"计划"搬进了代码** —— 循环、分支、中间结果都在脚本里，Claude 的上下文
只留最终答案。这也让它能施加**可复用的质量模式**（对抗式互查、多角度择优），而不只是"跑更多 agent"。

---

## 来源

1. **Claude Code · Dynamic Workflows 文档**
   <https://code.claude.com/docs/en/workflows>（含 "Have Claude write a workflow" / "How a workflow runs" 两节）
2. **Claude Code · Workflow 工具内置 spec**（构件 `agent/parallel/pipeline/phase/budget`、
   质量模式 loop-until-dry / adversarial verify / judge panel / multi-modal sweep / completeness critic 出处）
3. **Anthropic 工程博客 ·《Building Effective Agents》**（2024-12）
   <https://www.anthropic.com/engineering/building-effective-agents>（五模式 + 三原则）
4. **Anthropic 工程博客 ·《How we built our multi-agent research system》**（2025-06）
   <https://www.anthropic.com/engineering/multi-agent-research-system>（lead+subagent 架构、token 数据、验证）

> 你之前看到的那段"二、关键构件 / 三、设计血统"总结，就是把来源 1+2（Claude Code 工具）
> 与来源 3+4（两篇 Anthropic 工程文章）揉在一起的二次提炼 —— 本文已把每条对回原文核实。
