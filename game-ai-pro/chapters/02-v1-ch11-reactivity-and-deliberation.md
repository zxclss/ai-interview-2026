# [Vol.1 Ch.11] 决策系统中的反应性与深思熟虑（Reactivity and Deliberation in Decision-Making Systems）

> **原书出处**：*Game AI Pro: Collected Wisdom of Game AI Professionals* (Volume 1, Chapter 11, pp. 137–147)  
> **作者**：Carle Côté  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter11_Reactivity_and_Deliberation_in_Decision-Making_Systems.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文原著，**只需读完本部分（约 8 分钟）**，即可 100% 掌握本章提出的“反应性（Reactivity）与深思熟虑（Deliberation）正交解耦”架构哲学、感知防鬼畜滤波机制、生理反应四级优先级法则，以及工业级 **三层混合决策架构（Three-Layer Hybrid Architecture）** 的完整落地方法。

### 1. 核心痛点与设计定位：打破“大一统模型”的架构迷思

在游戏 AI 研发中，团队常常陷入无休止的架构重构与技术路线之争——究竟该用图模型类语言（如 FSM、HFSM、行为树 BT），还是符号规划类语言（如 GOAP、HTN）？本章一针见血地指出：之所以许多项目的状态机或行为树在后期沦为难以维护的“意大利面条”，**根本原因不在于选错了某一种算法，而在于试图用单一的决策模型（One Decision Model）和单一的概念模型（One Conceptual Model），去强行统一两种在本质上截然相反（Conceptual Antipodes）的决策机制——“反应性（Reactivity）”与“深思熟虑/审慎决策（Deliberation）”**。

教科书中最经典的 **感知—思考—行动（Sense–Think–Act）** 循环虽然直观，却把 `Think` 黑盒化了。实际上，任何一个令人信服的游戏角色，其内部决策都必须同时具备这一快一稳、一断一续的两套核心机制：

| 对比维度 | 反应性机制（Reactivity） | 深思熟虑 / 审慎决策机制（Deliberation） |
| :--- | :--- | :--- |
| **核心使命** | 对环境突发刺激做出**瞬时响应**，体现躯体本能与环境警觉性 | 综合多方知识决定下一步最优任务，并**尽可能长时间地稳定维持**该行动 |
| **触发决策的根源** | **高优先级外部中断（Interruptions）**：突发刺激强行打断当前正在进行的行为 | **主动闭环推进或上下文失效**：① 当前行动/反应自然结束；② 环境变化导致当前行动或计划不再有效 |
| **动作持续动态** | **瞬时改变（Instantaneous Change）**：可短至零点几秒（如转头），也可持续十余秒（如剧痛硬直），且中途可被更高优反应再次嵌套打断 | **持续维持（Sustaining State）**：拒绝无故频繁改主意，追求在当前情境下持续执行直至目标达成 |
| **响应延迟容忍度** | **极度苛刻（零延迟）**：慢半拍就会显得呆滞、穿帮或丧失挑战性 | **相对宽容**：虽在游戏里通常也需秒级内完成（避免 NPC 傻站着发呆），但响应速度并非唯一指标，**稳定性**同样关键 |
| **感知输入要求** | 直连**原始/低延迟刺激信号**（如受击事件、爆炸冲击、突发巨响） | 必须接入经**迟滞滤波（Hysteresis）后的逻辑状态表征**，严防传感器抖动引发行为鬼畜 |
| **核心概念域** | **危险感知（Danger Awareness）**：围绕躯体自我保护的生理反射与先发防御 | **程序性知识（Procedural Knowledge）**：围绕“如何管理与执行特定任务”的战术规则与策略（如近战博弈 vs. 远程掩体战） |
| **适配的决策模型** | 极简优先级规则集（Rule Set）、轻量决策树（Decision Tree） | FSM / HFSM、行为树（BT）、GOAP、HTN 等擅长表达状态维持与任务序列的模型 |

---

### 2. 系统架构演进与三层混合运行闭环

为了彻底根除单一大一统模型的耦合灾难，作者沿着**“先拆分决策模型 → 再隔离概念模型 → 最后分离任务决策与底层执行”**的演进脉络，最终推导出源自机器人学经典理论（Robin Murphy）并针对游戏 AI 改良的 **三层混合架构（Three-Layer Hybrid Architecture）**：

```mermaid
flowchart TD
    Stim["外部环境刺激与感知信号 (Stimuli)"] --> Delib["审慎决策模块 (Deliberation)\n领域：程序性知识 - 任务管理模型\n(如 FSM / BT / HTN / GOAP)"]
    Stim --> React["反应性模块 (Reactivity)\n领域：危险感知 - 生理与认知反应\n(如 优先级规则集 / 决策树)"]
    Stim --> Pool["底层动作执行池 (Action Pool)\n各动作拥有独立的局部执行模型与概念模型\n(如 巡逻 / 追击 / 近战博弈 / 受击硬直 / 窒息)"]

    subgraph L1["第一层：审慎决策层 (Deliberating Layer)"]
        Delib
        React
    end

    subgraph L2["第二层：序列调度层 (Sequencing Layer)"]
        Selector["动作选择器 (Action Selector)\n最小共享概念：仅区分 Deliberate Action 与 Reaction\n职责：中断仲裁 + 序列衔接 + 从动作池选定具体实现"]
    end

    subgraph L3["第三层：底层控制层 (Controlling Layer)"]
        Pool
    end

    Delib -- "输出动作描述 (Action Description)" --> Selector
    React -- "输出反应描述 (Action Description)" --> Selector
    Selector -- "控制信号 (Control Signals：取消当前任务 / 请求重决策)" --> Delib
    Selector -- "下发待执行动作 (Action to Execute)" --> Pool
```

下面通过一张运行时序图，直观展示当 NPC 在巡逻途中遭遇突发威胁与受击时，三层架构如何在不产生任何网状耦合的前提下完成**无缝打断、嵌套抢占与审慎恢复**：

```mermaid
sequenceDiagram
    participant Env as "环境刺激 (Stimuli)"
    participant React as "反应性模块 (Reactivity)"
    participant Delib as "审慎决策模块 (Deliberation)"
    participant Sel as "动作选择器 (Action Selector)"
    participant Ctrl as "底层控制层 (Action Pool)"

    Delib->>Sel: "请求审慎动作：Patrol (巡逻)"
    Sel->>Ctrl: "激活执行 Patrol"
    Env->>React: "突发刺激：发现威胁 (Threat Seen)"
    Env->>Delib: "同步更新感知上下文"
    React->>Sel: "触发认知反应：惊呼 'Hey you! Stop!!!'"
    Sel->>Delib: "发送 Control Signal：中断并取消 Patrol"
    Sel->>Ctrl: "切换执行反应动作：惊呼警告"
    Ctrl-->>Sel: "反应动作执行完毕"
    Sel->>Delib: "发送 Control Signal：请求新审慎决策"
    Delib->>Sel: "输出新审慎动作：Combat (进入战斗)"
    Sel->>Ctrl: "激活执行 Combat"
    Env->>React: "高优刺激：受到攻击 (Hit Received)"
    React->>Sel: "触发非自主生理反应：受击痛呼 'Ouch!!!'"
    Sel->>Delib: "发送 Control Signal：中断 Combat"
    Sel->>Ctrl: "抢占执行反应动作：Hurt (受击硬直)"
    Ctrl-->>Sel: "受击反应结束"
    Sel->>Delib: "发送 Control Signal：请求新审慎决策 (此时已受伤)"
    Delib->>Sel: "输出新审慎动作：Flee (逃跑)"
    Sel->>Ctrl: "激活执行 Flee"
```

---

### 3. 核心机制、状态复杂度分析与领域建模精讲

#### （1）为什么单一大一统模型注定失控？（状态转移组合爆炸量化分析）
假设在一个传统 FSM 中有 $M$ 个审慎状态（如 `Patrol`、`Chase`、`Combat`、`Flee`，$M=4$）以及 $N$ 个反应状态（如 `Hurt` 受击、`Suffocate` 窒息，$N=2$）：
- **打断边爆炸**：由于审慎状态的设计目标是尽可能长时间地维持运行，它们在任意时刻都可能被突发刺激打断。因此，**每一个审慎状态都必须连出通往每一个反应状态的转移边**，仅打断边就需要 $M \times N$ 条；
- **恢复边爆炸与概念污染**：更糟糕的是，当 `Hurt` 或 `Suffocate` 反应播完后，状态机该回到哪个审慎状态？为了回到正确的状态，**每一个反应状态都必须被迫复制审慎层的判断条件**（如“未受伤且距离近 → 回 `Combat`”、“未受伤且距离远 → 回 `Chase`”、“已受伤 → 去 `Flee`”），又产生 $O(N \times M)$ 条返回边！
- **解耦收益**：在单一模型中，总转移复杂度高达 $\Theta(M \times N)$ 二次方级耦合，每新增 1 个反应状态都要改遍所有现有状态。而引入 `Action Selector` 拆分模块后，`Reactivity` 模块完全不需要知道反应结束后该接什么审慎行为（只需在反应结束时由 `Action Selector` 发一条 `Control Signal` 让 `Deliberation` 按最新上下文重选即可），系统结构复杂度瞬间降为 **$O(M + N)$ 线性可加**！

#### （2）反应性的生理学分类与 4 条核心设计法则（危险感知建模）
反应性系统的本质是模拟生物体自我保护的生理与心理警觉机制（Danger Awareness）。作者将反应划分为两大类：**非自主反应（Involuntary Reactions，躯体受创时的被动本能反射，如疼痛、窒息、打喷嚏、灼烧）**与**认知反应（Cognitive Reactions，需要最低限度语境解读的主动先发防御反应，如听到异响转头警觉）**，并提炼出 4 条可直接编码落地的优先级法则：
1. **非自主反应优先级绝对高于认知反应**：躯体已经承受实质物理伤害（如剧痛、窒息、着火）时，必须无条件压制任何预防性的惊奇或警觉反应。
2. **同时发生的非自主反应支持并行叠加（Combination）**：多种物理伤害可以同时作用于躯体，例如角色在毒气中“窒息咳嗽”的同时又被远程子弹击中产生“受击晃动”，系统应支持非自主反应的并发合成（如上半身叠加受击动画或双通道表现）。
3. **非自主反应内部存在严重度优先级梯度**：致命或剧烈的物理创伤（如被爆炸气浪掀飞、重度剧痛硬直）优先级高于轻微擦伤。
4. **认知反应的触发阈值取决于当前的“危险预期水平（Level of Danger Awareness）”**：同一个刺激在不同语境下意义截然不同——在安静的图书馆或教室里听到玻璃碎裂巨响会触发强烈的震惊反应；但在建筑工地或混战斗殴（Brawl）现场，同样的巨响完全符合预期，不应触发一惊一乍的认知反应。

#### （3）程序性知识的双重拆分：任务管理（Management）vs. 任务执行（Execution）
审慎决策关注的是完成任务所需的**程序性知识（Procedural Knowledge）**。作者敏锐地指出，任何任务的程序性知识实际上包含两个截然不同的层面：
- **管理任务的决策模型（Decision Model to Manage the Task）**：回答“何时启动该任务、何时取消该任务、何时算任务完成”（例如图 11.4 的顶层 FSM 其实只管了 `Combat` 和 `Chase` 的切换条件，根本没写怎么打架）。
- **执行任务的决策模型（Decision Model to Execute the Task）**：回答“任务进行期间具体走什么动作序列、有哪些战术分支、如何处理局部事件”（例如近战格斗看重架势、距离与出招帧数；远程枪战看重掩体、弹药与射界——两者依赖的概念模型完全不同）。

将这两者拆开，让第一层（审慎层）只输出抽象的 `Action Description`（动作描述），把具体的执行逻辑下沉到第三层（底层控制层）的独立 `Action` 对象池中，就能实现**“修改近战具体算法绝不影响远程动作或顶层状态机”、“在单个动作内部独立扩展新概念而零全局副作用”**的极致模块化。

---

### 4. 实战避坑指南与大师级工程巧思

1. **防鬼畜铁律：绝不把原始传感器布尔值直连审慎层！务必插入“逻辑数据表征 + 迟滞滤波（Hysteresis）”**
   - **真实惨案**：在追击（`Chase`）玩家途中，场景里的柱子、箱子会导致视觉传感器的视线检测（Line-of-Sight）在短短几秒内反复出现“看见 → 遮挡丢失 → 又看见 → 又丢失”的高频跳变。如果把 `threat sighted` 转移条件直接绑在原始视觉输出上，NPC 会在几秒内连续在“狂奔追击姿态”和“慢步巡逻姿态”之间来回抽搐切换（行为鬼畜），甚至导致动画系统来不及混合而产生严重的**动画闪现穿帮（Animation Popping）**。
   - **大师解法**：在传感器与审慎决策层之间引入一层**逻辑数据表征（Logical Data Representation）**（例如 `Logical Threat Seen`），采用**迟滞算法（Hysteresis，如丢失视线后需持续不可见满 $T$ 秒或到达最后已知点未果才翻转为 `Logical Threat Lost`）**进行滤波平滑。这样既保证了反应层能对第一眼看见敌人做出毫秒级瞬时反应，又保证了审慎层追击状态的持久连贯。
2. **警惕“反应中嵌套反应（Reaction-within-a-Reaction）”的边界处理**
   - 千万不要假设反应都是瞬间播完的短动画！一个疼痛翻滚或毒气咳嗽反应可能持续长达 10 秒。在这 10 秒内，新感知到的高优刺激完全可能触发**第二个反应直接打断第一个反应**（如图 11.3 听到异响刚喊出“那是什么？”就被一棍打中变成惨叫，随后直接切入战斗）。设计 `Action Selector` 时必须支持反应对反应的优先级抢占，且确保整个反应链全部结束后再统一向审慎层请求新决策。
3. **恪守调度层（Action Selector）的“最小概念共享原则”**
   - 很多程序员在写中间仲裁层时，容易不自觉地把“血量低于 20%”、“是否持枪”等业务概念写进 `Action Selector`，导致它膨胀成第二个大泥球。记住：**`Action Selector` 只需要与上层共享最极简的概念——“这是一个反应（Reaction）还是一个审慎动作（Deliberate Action）”以及其优先级与生命周期信号**，依靠寥寥数条固定规则即可永久稳定运行。
4. **终结流派宗教战争：在三层架构中“因地制宜”混用 FSM / BT / 规划器**
   - 理解了反应性与深思熟虑的正交性后，选型不再是非此即彼的单选题：你可以用**轻量规则表**写 `Reactivity`，用 **GOAP 或 HTN** 写 `Deliberation` 层的宏观任务管理，用**几行状态开关**写 `Action Selector`，而在 `Controlling Layer` 的动作池里，让近战动作内部跑**微状态机（Micro-FSM）**、让战术搜寻动作内部跑**行为树（BT）**——各展所长，复杂度分而治之。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Sense–Think–Act paradigm** | “感知—思考—行动”范式 | 智能体从环境收集信息、执行决策并采取行动以形成自主性的最基础循环模型 |
| **Reactivity** | 反应性（反应机制） | 智能体对环境中感知到的突发刺激做出快速、即时动作响应的能力与机制 |
| **Deliberation** | 深思熟虑（审慎决策机制） | 智能体综合多维度知识（逻辑、经验、情绪、分析等）决定下一步行动并持续维持的机制 |
| **Involuntary reaction** | 非自主反应（生理本能反应） | 躯体面对疼痛、窒息、灼烧等物理事件时不受意识控制的本能自我保护反应 |
| **Cognitive reaction** | 认知反应 | 需要结合当前环境上下文进行最低限度解读后才会触发的主动预防性反应（如安静处的惊觉） |
| **Decision model** | 决策模型 | 用于实现推理与行为选择的具体计算/形式化机制（如 FSM、HFSM、BT、GOAP、HTN、规则集等） |
| **Conceptual model** | 概念模型 | 构建某一决策子系统所需的全部领域概念定义及其静态/动态关系集合 |
| **Behavioral artifacts / Animation popping** | 行为瑕疵（行为鬼畜）/ 动画闪现 | 因状态高频无故跳变导致的违和虚假行为表现，以及动画系统来不及平滑过渡产生的突变穿帮 |
| **Hysteresis / Logical representation** | 迟滞滤波 / 逻辑数据表征 | 对原始传感器抖动信号进行平滑过滤（如延迟消退）后供审慎决策层消费的稳定逻辑状态 |
| **Action Selector** | 动作选择器 | 位于审慎模块与反应模块之间的仲裁调度组件，负责中断切换、发送控制信号及选定执行动作 |
| **Danger awareness** | 危险感知（危险警觉度） | 反应性机制的核心概念域，衡量个体对潜在身体威胁的预期与自保紧迫程度 |
| **Procedural knowledge** | 程序性知识 | 审慎决策机制的核心概念域，指关于“如何管理并执行一项具体任务”的步骤、策略与条件知识 |
| **Hybrid architecture (Three-layer architecture)** | 混合架构（三层架构） | 将复杂 AI 系统拆分为**审慎决策层（Deliberating）**、**序列调度层（Sequencing）**与**底层控制层（Controlling）**的解耦架构 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 137–147 页）保持 **100% 逐段、逐列表、逐图 1:1 严格对应**，零删减、零缩写。英文原文置于引用块中（已修复原 PDF 排版断词软连字符），紧随其后为中文精译，全章共 11 幅原书插图均已原位高清嵌入并附详细中文导读图注。

---

### 11.1 Introduction ｜ 11.1 引言

> Designing decision-making systems for video games can be quite complex and is typically based on experience, intuition, and continuous refactoring. Over the years, successful games shipped using two main types of decision models: graphical modeling language-based decision models such as finite-state machines (FSMs), hierarchical finite-state machines (HFSMs), and behavior trees (BTs), and symbolic planning language-based decision models such as goal-oriented action planners (GOAP) and hierarchical task networks (HTNs). Unfortunately, little literature exists that explains how and when each approach should be used and for which family of architectural problems they are best suited.

为电子游戏设计决策系统（decision-making systems）往往相当复杂，通常高度依赖开发者的个人经验、直觉以及持续不断的重构。多年来，市面上成功发售的各类游戏主要采用两大类决策模型：一类是基于图形化建模语言的决策模型，例如有限状态机（FSM）、分层有限状态机（HFSM）以及行为树（BT）；另一类则是基于符号规划语言的决策模型，例如目标导向动作规划器（GOAP）以及分层任务网络（HTN）。遗憾的是，目前鲜有文献能够阐明究竟应当在何时、以何种方式使用上述每种方法，以及它们各自最适合解决哪一类架构问题。

> This chapter will present a collection of considerations and thoughts about Reactivity and Deliberation, two key decision-making system mechanisms. Reactivity is about the ability of an agent to be responsive when stimuli are perceived in its environment, while deliberation is about the ability of an agent to make decisions and engage consequent actions. Typically, both are required to some extent in the design of every video game agent. By showing how to integrate these key concepts as core design principles, we’ll explain how to avoid common pitfalls and create more scalable and flexible decision-making systems.

本章将围绕决策系统中的两大核心机制——**反应性（Reactivity）**与**深思熟虑（Deliberation，亦译作审慎决策）**——展开一系列深入的探讨与思考。反应性关乎智能体在感知到环境刺激时能否迅速做出响应的能力；而深思熟虑则关乎智能体进行权衡决策并付诸相应行动的能力。通常来说，在设计任何一个电子游戏智能体时，这两者在不同程度上都是不可或缺的。通过展示如何将这两个关键概念融入核心设计原则，我们将阐明如何规避常见的架构陷阱，从而打造出更具扩展性与灵活性的决策系统。

---

### 11.2 Let’s Begin at the Beginning ｜ 11.2 让我们从头说起

> At its simplest expression, a typical decision-making system revolves around the Sense–Think–Act model, as shown in Figure 11.1. It describes that an agent needs to gather information from its environment (Sense), use the collected information in some decision process to decide what to do next (Think), engage new actions accordingly (Act), and repeat these steps over and over to create autonomy.

用最简练的形式来表达，一个典型的决策系统总是围绕着如图 11.1 所示的 **“感知—思考—行动”（Sense–Think–Act）** 模型运转。该模型描述了智能体需要从周围环境中收集信息（感知，`Sense`），将收集到的信息输入某种决策过程以决定下一步该做什么（思考，`Think`），据此执行新的动作（行动，`Act`），并周而复始地重复这些步骤，从而展现出自主性（autonomy）。

![Figure 11.1: Sense-Think-Act paradigm.](../images/02-fig11-1.png)
*图 11.1：“感知—思考—行动”（Sense–Think–Act）经典循环范式。*

> While this model shows a very intuitive relationship between an agent’s “inner self” and its environment, it doesn’t describe anything about the nature of the decision-making mechanisms involved in creating adapted behaviors. In fact, most games require at least two main decision-making mechanisms: reactivity and deliberation. The next sections describe in more detail what they are and their specific roles in a decision-making system.

尽管这一模型非常直观地揭示了智能体“内在自我”与外部环境之间的交互关系，但它对于生成适应性行为（adapted behaviors）所涉及的决策机制本质却只字未提。事实上，大多数游戏至少需要两种主要的决策机制：**反应性（reactivity）**与**深思熟虑（deliberation）**。接下来的几节将详细阐述它们的具体定义，以及它们在决策系统中各自扮演的角色。

#### 11.2.1 What Is Reactivity? ｜ 11.2.1 什么是反应性？

> Reactivity is the ability of an agent to be responsive to stimuli perceived in its environment. Most of the fun in video games comes from the fact that agents will react to the player’s presence—either from direct perceptions (e.g., seeing the player) or indirect perceptions (e.g., hearing broken objects crashing on the ground). In order to be responsive, an agent must engage certain actions in a very short time, otherwise it would create behavioral artifacts that could be perceived by the player as either not believable or not challenging enough compared to their own abilities. These specific actions are called “reactions” and are, as we will see later, crucial when designing decision-making systems. Figure 11.2 illustrates a behavioral timeline with typical examples of reactions.

**反应性（Reactivity）**是指智能体对环境中感知到的刺激做出及时响应的能力。电子游戏的很大一部分乐趣，恰恰源于智能体会对玩家的存在做出反应——无论是通过直接感知（例如亲眼看到玩家），还是通过间接感知（例如听到碎裂物体砸落在地面的声音）。为了体现出这种灵敏的响应性，智能体必须在极短的时间内启动特定动作；否则就会产生**行为瑕疵（behavioral artifacts）**，让玩家觉得角色虚假不可信，或者与玩家自身的操作能力相比缺乏足够的挑战性。这些特定的动作被称为 **“反应”（reactions）**，正如我们稍后将看到的，它们在决策系统设计中起着至关重要的作用。图 11.2 展示了一条包含典型反应示例的行为时间轴。

![Figure 11.2: Behavioral timeline with reactions.](../images/02-fig11-2.png)
*图 11.2：包含反应动作的行为时间轴（巡逻 `Patrol` 途中听到异响刺激 `Strange Sound Stimulus`，立即触发反应“咦？那是什么？”，随后转入调查 `Investigate`；调查途中受到攻击 `Hit Received`，立即触发痛呼反应“啊！！！”，随后切入战斗 `Combat`）。*

> Reactions can be classified in two categories: involuntary reactions and cognitive reactions. Involuntary reactions refer to a body’s uncontrolled reactions to some events like pain, suffocation, or sneezing. Cognitive reactions are reactions that require a minimum of contextual interpretations to be triggered. For example, a loud sound will probably attract attention in a library but would probably be expected on a construction field.

反应可以划分为两大类：**非自主反应（involuntary reactions）**与**认知反应（cognitive reactions）**。非自主反应是指躯体对某些事件（如疼痛、窒息或打喷嚏）产生的不受意识控制的本能生理反应；认知反应则是指需要经过最低限度的上下文语境解读后才会触发的反应。举个例子，一声巨响在安静的图书馆里大概率会引起注意，但在嘈杂的建筑工地上则完全在预料之中（因此不会触发惊觉反应）。

> According to our definition, a reaction can have a very short duration (e.g., split second necessary to reorient an agent toward the player) or it can last for a while (e.g., an agent in pain for 10 seconds). This means that during a reaction, other stimuli can be perceived which can potentially create other reactions as illustrated in the timeline in Figure 11.3.

按照我们的定义，一次反应的持续时间可以非常短暂（例如智能体转向面对玩家所需的零点几秒），也可以持续相当长一段时间（例如智能体因剧痛而硬直挣扎 10 秒钟）。这意味着，**在一次反应正在进行的过程中，智能体仍可能感知到其他新刺激，并由此触发新的反应**——这种“反应中嵌套反应”的模式如图 11.3 的时间轴所示。

![Figure 11.3: Behavioral timeline showing a reaction within a reaction pattern.](../images/02-fig11-3.png)
*图 11.3：展示“反应中嵌套反应（reaction within a reaction）”模式的行为时间轴（智能体听到异响刚触发 `Reaction #1`“咦？那是什么？”，话音未落便遭受攻击 `Hit Received`，直接打断前一反应并进入 `Reaction #2` 惨叫“啊！！！”，结束后直接进入战斗 `Combat`）。*

#### 11.2.2 What Is Deliberation? ｜ 11.2.2 什么是深思熟虑（审慎决策）？

> Deliberation is the ability of an agent to take into consideration many elements of knowledge to decide what to do next. In video games, it’s mostly what defines agent behavior in every situation, from high-paced action situations (e.g., combat) to more strategic situations (e.g., investigating an area). In fact, deliberation includes all the rational and irrational introspection mechanisms necessary to execute any tasks. For example, it includes information analysis process, intuition, past experiences, emotions, thinking process, random evaluation, logic, etc. In this article, we’ll use the term “decision model” to refer to all these types of introspection mechanisms.

**深思熟虑（Deliberation）**是指智能体综合考量多方面知识要素，从而决定下一步该做什么的能力。在电子游戏中，无论是快节奏的动作场面（如激烈战斗），还是偏重策略的情境（如搜索调查一片区域），智能体在各种情境下的行为表现主要由深思熟虑机制来定义。事实上，深思熟虑涵盖了执行任何任务所需的一切理性与非理性的内省机制（introspection mechanisms），例如信息分析过程、直觉、过往经验、情绪、思维推演、随机评估、逻辑推理等等。在本文中，我们将统一使用 **“决策模型”（decision model）** 这一术语来指代所有这些类型的内省机制。

> A decision model can take split second, seconds, minutes, days, or even years. For video games, most of the decisions are generally done in seconds or less.

从理论上讲，一个决策模型完成一次思考可能耗时零点几秒、几秒、几分钟、几天甚至数年。不过在电子游戏中，绝大多数决策通常都会在几秒钟甚至更短的时间内完成。

---

### 11.3 Common Pitfall #1 : One Decision Model to Rule Them All! ｜ 11.3 常见陷阱一：妄图用单一决策模型统御一切！

> A typical approach to support reactivity in decision-making systems is to use a decision model that can fulfill both reactivity and deliberation requirements. Although this approach seems tempting, it has many drawbacks that are discussed in the following sections.

在决策系统中支持反应性的一种常见做法，是试图选用某一种能够同时满足反应性与深思熟虑双重需求的单一决策模型。这种“一统江湖”的做法虽然初看十分诱人，却暗藏诸多弊端，我们将在以下几节中逐一剖析。

#### 11.3.1 Different by Nature ｜ 11.3.1 本质上的截然不同

> Based on reactivity and deliberation definitions, it is effectively possible to conclude that reactivity and deliberation can be merged together as long as the deliberation implementation allows for taking decisions and engaging actions in a very short time. However, this conclusion only considers the responsiveness aspect of the decision model itself; it doesn’t consider what triggered the need for a decision and the dynamics of the engaged actions itself. So, let’s analyze this a bit.

仅从反应性与深思熟虑的字面定义来看，人们确实很容易得出这样一个结论：“只要深思熟虑模型的底层实现足够快，能够在极短时间内做出决定并启动动作，那么反应性和深思熟虑就完全可以合并到一起。”然而，这一结论仅仅考虑了决策模型本身的**响应速度（responsiveness）**，却忽略了两个更为根本的问题：**究竟是什么触发了决策需求**，以及**所执行动作本身的动态特性（dynamics）**。下面让我们深入分析一下。

> The first distinction about deliberation and reactivity is the difference between what triggers the need for new actions in both mechanisms. For reactivity, triggering reactions is caused by interruptions that have a higher priority than what is currently ongoing. For deliberation, the need for a decision comes from two different sources: (1) the current deliberate action (or reaction) is completed and a new action must be engaged, and (2) the current context is changed in a way that it is invalidating or canceling the current action or plan of actions. While some deliberation decisions must be taken rapidly, others can take awhile without causing any problems. This means that deliberation isn’t only about responsiveness. On the other hand, it is the main aspect of reactivity. In video games in general, deliberation tends to be fast because it isn’t fun to see inactive agents in a thinking position for a long period of time before taking any action. It is mainly accepted that agents know instantly what to do and how to do it, without hesitation. Still, the very nature of what triggered the need for a decision in both cases is fundamentally different.

深思熟虑与反应性的**第一点本质区别**，在于两种机制中**触发新动作需求的根源不同**。对于反应性而言，反应的触发源自优先级高于当前正在进行行为的**外部中断（interruptions）**。而对于深思熟虑而言，需要重新决策的动因则来自两个不同的源头：（1）当前的审慎动作（或反应动作）已经执行完毕，必须衔接启动下一个新动作；（2）当前环境上下文发生了变化，导致正在执行的动作或动作计划失效（invalidating）或被取消（canceling）。虽然某些审慎决策也必须迅速做出，但另一些审慎决策即便多花一点时间也毫无问题。这意味着，响应速度并不是深思熟虑机制的唯一考量；相反，响应速度却是反应性机制最核心的命脉。在电子游戏中，审慎决策之所以通常也做得很快，主要是因为玩家不想看到 NPC 在采取行动前摆出一副思考姿势傻站半天——大家普遍默认游戏角色应当毫不犹豫、瞬间知道该干什么以及怎么干。即便如此，在这两种机制背后，触发决策需求的根本动因依然有着天壤之别。

> The second observation about reactivity and deliberation’s nature is related to the nature of their respective undertaken actions. While it is accepted that an agent knows instantly what to do and how to do it, it is also expected that agents will engage in deliberate actions without changing their minds every second for unapparent reasons. Based on this, we can see a second important distinction between reactivity and deliberation: the goal of reactivity mechanisms is to create instantaneous changes in action to reflect body/environmental awareness, while the goal of deliberation mechanisms is to engage the best action possible that can be sustained for the longest time possible according to the context. While this difference seems pretty subtle, it has a big impact on the reactivity and deliberation decision models.

关于反应性与深思熟虑本质的**第二点观察**，则与它们各自所执行动作的性质有关。玩家固然默认智能体应该瞬间知道该做什么，但玩家同样期望智能体在投入某项审慎行动后，**不要毫无来由地每一秒钟都变卦改主意**。由此我们可以看出反应性与深思熟虑之间的第二个重要区别：**反应性机制的目标是制造动作上的瞬时改变（instantaneous changes），以体现躯体本能与对环境的警觉；而深思熟虑机制的目标则是根据当前上下文，选出并投入当下最优的动作，并尽可能长时间地稳定维持（sustained）该动作**。这一差别看似微妙，却对反应性与深思熟虑各自的决策模型设计有着巨大的影响。

> The example illustrated in Figure 11.4 represents a very simple FSM describing the deliberation decision models of an agent in a typical action game.

图 11.4 所示的例子是一个非常简单的有限状态机（FSM），它描述了典型动作游戏中一个智能体的审慎决策模型。

![Figure 11.4: Example of a simple FSM describing the deliberation decision model of an agent.](../images/02-fig11-4.png)
*图 11.4：描述智能体审慎决策模型的简单 FSM 示例（包含追击 `Chase (Ch)`、巡逻 `Patrol (Pa)`、战斗 `Combat (Co)`、逃跑 `Flee (Fl)` 四个高层状态，以及基于发现/丢失威胁 `threat sighted / lost`、是否受伤 `wounded / not wounded`、距离远近 `far from / close to threat` 的状态转移边）。*

> This FSM can evaluate and execute transitions instantly, that is, it can be used to support reactivity decision models. The states are describing very high-level behaviors like chasing a threat, patrolling the environment, engaging combat, and fleeing a threat. These behaviors can be decomposed in many sub-actions, but they aren’t part of the deliberation decision model expressed into that FSM. The transitions are described using symbols that are also representing high-level concepts such as seeing a threat, being wounded, or being close or far from a threat. It’s important to note that no reactivity decision model is shown in this example.

这个 FSM 能够瞬间评估并执行状态转移——也就是说，从执行速度上看，它似乎完全可以用来承载反应性决策模型。图中的各个状态描述的是非常高层级的行为，例如追击威胁（`Chase`）、巡逻环境（`Patrol`）、交战（`Combat`）以及逃离威胁（`Flee`）。这些高层行为内部还可以进一步拆解为许多子动作，但那些子动作并不属于该 FSM 所表达的审慎决策模型范畴。图中的状态转移条件同样使用代表高层概念的符号来描述，例如看到威胁（`threat sighted`）、受伤（`wounded`）、距离威胁较近或较远（`close to / far from threat`）。请注意，在这个例子中目前还完全没有加入任何反应性决策模型。

> To understand the proper dynamic of this FSM, we need to understand how the agent perceives and analyzes information from its sensors and what it means for this agent to be wounded. For this example, we’ll focus on the perception system and presume that the transitions’ threat sight symbol is directly hooked to the vision system. Figure 11.5 shows a timeline of a situation where the agent can momentarily lose sight of the threat during a chase because of objects preventing the agent to see the threat at all time.

为了理解这个 FSM 的真实运行动态，我们需要搞清楚智能体究竟是如何从传感器感知并分析信息的，以及“受伤”对该智能体而言意味着什么。在这个例子里，我们将焦点放在感知系统上，并假设状态转移条件中的 `threat sighted`（看到威胁）符号直接挂接在底层视觉系统（vision system）的实时输出上。图 11.5 展示了一条行为时间轴：在追击过程中，由于场景中的障碍物阻挡，智能体无法时刻保持对威胁目标的视线，从而出现了短暂丢失目标视野的情况。

![Figure 11.5: Behavioral timeline showing undesirable behavioral artifacts.](../images/02-fig11-5.png)
*图 11.5：展示不良行为瑕疵（行为鬼畜）的时间轴（当底层视觉系统 `Vision System` 因障碍物遮挡在 `Threat Seen` 与 `Threat Lost` 之间短暂跳变时，直连该信号的 FSM 在短短数秒内反复在追击 `Chase/Ch` 与巡逻 `Patrol/Pa` 之间高频振荡切换，产生严重的 `Undesirable Behavioral Artifacts`）。*

> By looking at the timeline, we can observe a lot of transitions in the behavior track. They represent the agent changing its stance from running at the threat to a slow-paced patrol stance multiple times within a couple of seconds because of the vision system losing direct line of sight with the threat. From the player’s perspective, the behavior transitions would seem off, and they would most likely be judged as undesirable behavioral artifacts caused for no apparent reason. This is without mentioning that the animation system might not even be responsive enough to execute these fast stance transitions without creating animation popping artifacts. This is a good example to show where responsiveness isn’t the only criterion that needs to be considered by deliberation decision models; sustaining actions for the proper amount of time is also crucial to delivering believable behaviors.

观察图 11.5 的时间轴可以发现，行为轨道上出现了大量密集的状态切换。这意味着，仅仅因为视觉系统短暂失去了与威胁目标的直接视线（line of sight），智能体就在短短几秒钟之内，反复多次地从“朝威胁狂奔追击的姿态”切换回“慢悠悠踱步巡逻的姿态”。从玩家的视角来看，这种行为切换显得极其违和，几乎肯定会被判定为莫名其妙的不良**行为瑕疵（behavioral artifacts）**——更不用说底层的动画系统很可能根本来不及响应如此高频的姿态切换，从而引发刺眼的**动画闪现穿帮（animation popping artifacts）**。这个绝佳的例子充分证明：对于审慎决策模型而言，响应速度绝非唯一需要考量的标准；**将动作稳定维持恰当的时长，对于呈现出真实可信的行为同样至关重要**。

> In this case, we can solve this issue by hooking the transition’s threat-sighted symbol to a logical representation of seeing/losing a threat in a chase that would include some form of filtering (using hysteresis algorithms or other similar methods) to avoid creating undesirable oscillations. Figure 11.6 shows an ideal version of the timeline resulting from that logical representation.

针对上述问题，我们的解决办法是：不要将状态转移中的 `threat sighted` 符号直连底层视觉传感器，而是将其挂接到追击过程中“看到/丢失威胁”的一层**逻辑数据表征（logical representation）**上，并在其中引入某种形式的滤波处理（例如采用**迟滞算法 hysteresis algorithms** 或其他类似方法），从而消除不良的高频振荡。图 11.6 展示了引入这层逻辑数据表征后所得到的理想行为时间轴。

![Figure 11.6: Behavior timeline showing the usage of a logical data representation to avoid behavioral artifacts.](../images/02-fig11-6.png)
*图 11.6：引入逻辑数据表征以消除行为瑕疵的理想时间轴（尽管底层 `Vision System` 依然因遮挡多次短暂丢失视线，但经迟滞滤波后的 `Logical Threat Seen` 保持稳定高电平，使 `Chase` 追击状态得以平滑维持，直到确认彻底跟丢后才干净利落地切回 `Patrol`）。*

#### 11.3.2 Hard to Unify ｜ 11.3.2 难以强行统一

> Considering the different natures of the reactivity and deliberation mechanisms, trying to unify them is very challenging: reactivity is mostly about interruptions while deliberation is mostly about sustaining states. Any attempt to conciliate them using a unique model is trying to represent conceptual antipodes.

鉴于反应性与深思熟虑这两种机制在本质上的巨大差异，想要将它们强行统一起来是极具挑战性的：**反应性的核心在于“中断”（interruptions），而深思熟虑的核心在于“维持状态”（sustaining states）**。任何试图用单一模型去调和这两者的做法，本质上都是在试图用同一种结构去表达两个**截然对立的概念极点（conceptual antipodes）**。

> Figure 11.7 represents the same FSM example presented in Section 11.3.1 but including two reaction states: Hurt and Suffocate.

图 11.7 展示了在 11.3.1 节同一个 FSM 示例的基础上，强行塞入两个反应状态——受击（`Hurt`）与窒息（`Suffocate`）——之后的样子。

![Figure 11.7: Example of an FSM including reaction states.](../images/02-fig11-7.png)
*图 11.7：将反应状态混入同一个 FSM 后的复杂度爆炸示例（上方四个审慎状态 `Chase`、`Patrol`、`Combat`、`Flee` 中的每一个都必须引出通往 `Hurt (Hu)` 和 `Suffocate (Su)` 的打断转移边；而下方 `Hurt (Hu)` 和 `Suffocate (Su)` 结束后又必须各自复制一套审慎条件边才能返回 `Ch`、`Co` 或 `Fl`）。*

> Because Chase, Patrol, Combat, and Flee are deliberation states that are designed to be active as long as possible, they are susceptible to be interrupted at any time. This explains why, in Figure 11.7, we can see that every deliberation state has transitions to every reaction state. Consequently, adding new reaction states to the model would require new transitions from all of the existing deliberation states. The same applies when adding new deliberation states to the model. With increased complexity, it’s easy to see that the model will be hard to understand and maintain mostly because it tries to mix two very different kinds of transition dynamics within the same model. To solve this issue, it would be interesting to consider using multiple decision models that can interact together.

由于 `Chase`（追击）、`Patrol`（巡逻）、`Combat`（战斗）和 `Flee`（逃跑）都是设计为“尽可能长时间保持激活”的审慎状态，它们在任何时刻都有可能被突发刺激打断。这就解释了为什么在图 11.7 中，**每一个审慎状态都必须拥有通往每一个反应状态的转移边**。由此带来的后果是：每当向模型中新增一个反应状态时，就必须从所有现有的审慎状态向它拉出新的转移边；反之，每当新增一个审慎状态时也是如此（同时反应状态结束后的返回转移边也会成倍膨胀）。随着系统规模的增长，不难预见这个模型将变得极难理解与维护——其罪魁祸首正是试图在同一个模型内部混杂两种截然不同的状态转移动态。为了解决这一难题，一个非常值得探索的思路是：**引入多个能够相互协作的独立决策模型**。

#### 11.3.3 Using Multiple Decision Models ｜ 11.3.3 使用多种决策模型协同工作

> It is possible to avoid the limitation of using only one decision model. Figure 11.8 shows an architectural solution allowing multiple decision models. The design principle is pretty simple: create a module (Action Selector) responsible to act as a selector switch between Deliberation and Reactivity modules.

我们完全可以跳出“只用一个决策模型”的局限。图 11.8 展示了一种允许多种决策模型共存的架构方案。它的核心设计原则非常简洁：创建一个名为**动作选择器（`Action Selector`）**的模块，专门充当**深思熟虑模块（`Deliberation`）**与**反应性模块（`Reactivity`）**之间的选择开关（selector switch）。

![Figure 11.8: Using a selector switch between Deliberation and Reactivity modules.](../images/02-fig11-8.png)
*图 11.8：在深思熟虑模块（`Deliberation`）与反应性模块（`Reactivity`）之间引入选择开关（`Action Selector`）的解耦架构（外部刺激 `Stimuli` 同时输入两个模块；`Action Selector` 仲裁输出最终要执行的动作 `Action to Execute`，并通过控制信号 `Control Signals` 反向通知 `Deliberation` 模块）。*

> With this architectural solution, Deliberation and Reactivity modules can use their own decision models as long as they can both receive the same stimuli and output their respective set of actions. For example, the Deliberation module could use the FSM presented in Figure 11.4, while the Reactivity module could use a very simple set of rules or a decision tree to evaluate which reaction should be requested according to perceived stimuli. As for the implementation of the Action Selector itself, it can also be done with its own decision model as long as it’s able to signal the Deliberation module when a new decision must be taken or to cancel the current deliberate action in order to execute a reaction. Figure 11.9 shows the resulting timeline.

采用这套架构方案后，只要 `Deliberation` 模块和 `Reactivity` 模块都能够接收相同的刺激信号并输出各自的一组动作，它们内部就可以自由选用最适合自己的决策模型。举例来说，`Deliberation` 模块可以直接采用图 11.4 中那个清爽的 4 状态 FSM，而 `Reactivity` 模块则可以采用一套非常简单的规则集（set of rules）或一棵决策树（decision tree），根据感知到的刺激评估应当请求哪一个反应动作。至于 `Action Selector` 自身的实现，它同样可以拥有自己独立的轻量决策模型，只要能做到以下两点即可：一是在需要执行反应动作时取消当前的审慎动作，二是在反应结束需要做出新决策时向 `Deliberation` 模块发送控制信号（`Control Signals`）。图 11.9 展示了该架构运行时的行为时间轴。

![Figure 11.9: Behavioral timeline showing the results of the Action Selector.](../images/02-fig11-9.png)
*图 11.9：展示动作选择器（`Action Selector`）仲裁结果的三轨行为时间轴（`Patrol` 巡逻时收到 `Threat Seen Stimulus` 发现威胁刺激，`Reactivity` 触发惊呼反应“喂！站住！！！”，`Action Selector` 暂停/取消巡逻并执行该反应；反应一结束，`Deliberation` 切入 `Combat` 战斗；战斗中收到 `Hit Received` 受击刺激，`Reactivity` 触发痛呼“哎哟！！！”，结束后 `Deliberation` 根据已受伤状态平滑切入 `Flee` 逃跑）。*

---

### 11.4 Common Pitfall #2 : One Conceptual Model to Rule Them All! ｜ 11.4 常见陷阱二：妄图用单一概念模型统御一切！

> Another common pitfall is that reactivity and deliberation mechanisms are implemented using the same conceptual model to describe how an agent must behave in every situation. A conceptual model comprises all of the required concepts’ definitions and their static/dynamic relationships to create a decision-making system. In fact, when looking closely at each mechanism, we can see many important distinctions that are discussed in the following sections.

另一个常见的架构陷阱是：开发者在实现反应性与深思熟虑机制时，试图用**同一个概念模型（conceptual model）**去描述智能体在所有情境下的行为方式。所谓“概念模型”，是指构建一个决策系统所需的全部领域概念定义，以及这些概念之间的静态与动态关系总和。事实上，只要近距离审视这两种机制，我们就会发现它们在概念层面上存在着诸多至关重要的区别，下面分节详述。

#### 11.4.1 Awareness versus Procedural Knowledge ｜ 11.4.1 危险感知与程序性知识的对立

> Reactivity is concerned with “danger awareness,” whereas deliberation deals with procedural knowledge. Reactions play an important role in a decision-making system that is trying to mimic the physiology associated with the body’s inner mechanisms towards self-protection. Two main categories of reaction are presented in Section 11.2.1: involuntary reactions and cognitive reactions. Involuntary reactions are typically created by the body to motivate the individual to withdraw from a dangerous situation. Cognitive reaction is the proactive counterpart where an individual will react preemptively before something can threaten its physical integrity.

**反应性机制关注的核心是“危险感知”（danger awareness），而深思熟虑机制处理的则是“程序性知识”（procedural knowledge）**。在试图模拟生物体内部自我保护生理机制的决策系统中，反应扮演着举足轻重的角色。我们在 11.2.1 节中曾将反应划分为两大类：非自主反应与认知反应。其中，**非自主反应（involuntary reactions）**通常由躯体本能产生，旨在驱使个体尽快脱离危险处境；而**认知反应（cognitive reactions）**则是前者的主动预防对应物——个体会在潜在威胁真正伤及自身躯体完整性之前，先发制人地做出预警反应（react preemptively）。

> By looking closely at these physiological phenomena, we can extract interesting design requirements:

仔细剖析这些生理与心理现象，我们可以提炼出以下四条极具价值的设计需求：

> - Involuntary reactions have a higher priority level than cognitive reactions. Reactions due to taking physical damages like pain, suffocation, or burning have precedence over any preemptive reactions.

- **非自主反应的优先级高于认知反应**。因遭受实质性物理伤害（如疼痛、窒息或灼烧）而引发的躯体本能反应，优先于一切预防性的认知反应。

> - Simultaneous involuntary reactions can be combined. Different physical damages can be received at the same time resulting in simultaneous involuntary reactions. For example, an individual suffocating can simultaneously be hurt by a ranged weapon.

- **同时发生的非自主反应可以并行叠加（combined）**。个体在同一时刻可能会承受多种不同的物理伤害，从而同时产生多个非自主反应。例如，一个正在毒雾中窒息咳嗽的角色，完全可能在同一时刻被远程武器击中而产生受击反应。

> - Some involuntary reactions have higher priority than others. Some critical physical damages like being blown away by an explosion or being in heavy pain have precedence over less critical ones.

- **非自主反应内部同样存在优先级高低之分**。某些致命或剧烈的物理伤害（例如被爆炸气浪掀飞、或是陷入重度剧痛）具有比轻微物理伤害更高的优先级。

> - Cognitive reactions depend on the level of danger awareness. Depending on whether an individual expects danger or not, it might or might not be reacting to some stimuli. For example, hearing a loud broken object sound in the middle of a brawl won’t surprise anyone, while it might create a huge surprise reaction in a quiet classroom.

- **认知反应取决于当前的“危险感知（危险预期）水平”**。取决于个体当下是否预料到有危险存在，面对相同的刺激，他可能会做出反应，也可能毫无波澜。例如，在混乱的斗殴现场听到物体碎裂的巨响不会让任何人感到惊讶；但如果在安静的教室里响起同样的声音，则会引发强烈的吃惊反应。

> Deliberation isn’t tied the same way to the notion of danger awareness. In fact, deliberation is taking this danger awareness notion into account along with many other notions to execute tasks that are important but not necessarily endangering an agent. This means that deliberation’s main focus is knowledge and, more precisely, procedural knowledge. Procedural knowledge is the knowledge required to perform any task. When programming an agent to do tasks in its environment, a programmer is actually encoding all of its required procedural knowledge using various decision mechanisms. Depending on what the agent is trying to achieve, different conceptual models can be used. For example, an agent will not use the same decision rules when he’s involved in a close-combat situation as when he’s involved in a ranged-combat situation. Typically, both situations use different concepts to represent what’s important in the environment and the best strategies to use.

相比之下，深思熟虑机制并不会以同样的方式死死绑定在“危险感知”这一概念上。事实上，深思熟虑只是把“危险感知”当作众多参考因素之一纳入通盘考量，用以执行那些虽重要却未必危及智能体生命安全的各类任务。这意味着，深思熟虑的核心焦点在于**知识**——更准确地说，在于**程序性知识（procedural knowledge）**。所谓程序性知识，就是执行任何一项任务所需的步骤与方法知识。当程序员编写代码让智能体在环境中完成各种任务时，本质上就是在利用各种决策机制对所需的全部程序性知识进行编码。根据智能体试图达成的目标不同，完全可以选用截然不同的概念模型。例如，当智能体身处**近战肉搏（close-combat）**情境时，其使用的决策规则与身处**远程交火（ranged-combat）**情境时绝不会相同——这两种情境通常会使用完全不同的领域概念，来表征环境中哪些要素最为关键以及应当采取何种最优策略。

#### 11.4.2 Using Multiple Conceptual Models ｜ 11.4.2 使用多种概念模型分而治之

> Using different conceptual models generally allows breaking the complexity in simpler models. This means that, by using the right level of abstraction, it should be easier to write simpler rules and less complex code to maintain. The Action Selector presented in Section 11.3.3 is a good example of this approach. In addition to allowing Reactivity and Deliberation modules to use their own decision models, it also allows them to use their own conceptual models independently. Using the Action Selector as a sequencer between Reactivity and Deliberation modules also simplified the Reactivity module implementation by removing most of the dependencies on Deliberation’s conceptual model to select which deliberate action should follow every reaction (as illustrated in Figure 11.7).

针对不同问题采用不同的概念模型，通常能够将原本庞大的系统复杂度拆解为若干个更简单的子模型。这意味着，只要选对了恰当的抽象层级（level of abstraction），我们就能更容易地编写出简洁明了的规则以及更易于维护的低复杂度代码。11.3.3 节提出的 **动作选择器（`Action Selector`）** 正是这一思想的绝佳范例：它不仅允许 `Reactivity` 模块和 `Deliberation` 模块各自选用独立的**决策模型**，同时还允许这两个模块各自独立使用专属的**概念模型**。不仅如此，将 `Action Selector` 作为序列调度器（sequencer）置于反应性模块与深思熟虑模块之间，还极大地简化了 `Reactivity` 模块本身的实现——因为它彻底剥离了对 `Deliberation` 概念模型的依赖，再也不需要像图 11.7 那样在每个反应状态内部去操心“反应结束后究竟该衔接哪一个审慎动作”。

> The same reasoning applies to the implementation of the Action Selector. It can be implemented with a few simple rules because it uses the right level of abstraction. In this case, the Action Selector only needs to share a minimum set of concepts with the Reactivity and Deliberation modules, that is, knowing if a specific action is a reaction or deliberate action. Figure 11.10 shows the expected timeline from the Action Selector according to its conceptual model.

同样的道理也完全适用于 `Action Selector` 自身的实现。正因为站在了恰当的抽象层级上，`Action Selector` 只需寥寥几条极简规则即可实现。在这个架构里，`Action Selector` 只需要与 `Reactivity` 和 `Deliberation` 模块共享**最小集合的概念**——即**只需知道某个特定动作究竟是一个“反应动作（`Reaction`）”还是一个“审慎动作（`Deliberate Action`）”**即可。图 11.10 展示了在 `Action Selector` 自身的极简概念模型视角下所看到的行为时间轴。

![Figure 11.10: Action Selector’s timeline.](../images/02-fig11-10.png)
*图 11.10：在动作选择器（`Action Selector`）自身概念模型视角下的行为时间轴（所有具体业务细节均被抽象剥离，只剩下干净交替的“审慎动作 `Deliberate Action`”与“反应动作 `Reaction`”序列）。*

#### 11.4.3 Separating Decision from Execution ｜ 11.4.3 将任务决策与具体执行分离

> As described in Section 11.4.2, procedural knowledge is a key concept when programming an agent to perform some tasks (or actions). In fact, procedural knowledge generally describes two aspects of what is required to perform a task: the decision model to execute the task (e.g., sequence of actions, various options, how to manage events, etc.) and the decision model to manage the task (e.g., starting conditions, canceling conditions, completing conditions, etc). Splitting these decision models can be very useful to reduce the complexity.

正如前文（11.4.1 与 11.4.2 节）所述，在编写智能体执行任务（或动作）的逻辑时，程序性知识是一个核心概念。更进一步剖析，完成一项任务所需的程序性知识通常包含两个层面的内容：一是**用于“执行该任务”的决策模型**（例如具体的子动作序列、各种战术分支选项、局部事件处理方式等）；二是**用于“管理该任务”的决策模型**（例如任务的启动条件、取消条件、完成条件等）。将这两类决策模型拆分开来，对于进一步降低系统复杂度大有裨益。

> In the FSM in Figure 11.4, each state describes a task that an agent should perform if the conditions are met. In fact, it doesn’t describe what the agent will do precisely during the execution of this task; it only describes the decision model to manage the task. This means that details of the execution model can somehow be abstracted from the decision model itself without impacting the deliberation mechanisms. This idea has been used many times to create what is called “hybrid architecture” [Murphy 01]. Figure 11.11 illustrates an example of hybrid architecture based on the example presented in Section 11.3.3.

回顾图 11.4 中的那个 FSM，其中的每个状态只描述了当满足特定条件时智能体“应当去执行哪项任务”。事实上，那个状态机压根没有描述智能体在执行该任务期间具体要做哪些细节动作——它仅仅描述了**管理任务的决策模型**。这意味着，只要做好抽象隔离，我们完全可以把**任务执行模型（execution model）**的内部细节从顶层决策模型中剥离出去，而丝毫不影响上层的审慎决策机制。这一思想在机器人学与人工智能领域已被广泛运用于构建所谓的 **“混合架构”（hybrid architecture）**[Murphy 01]。图 11.11 展示了在 11.3.3 节架构基础上演进而来的一个**三层混合架构**实例。

![Figure 11.11: An example of a three-layer architecture.](../images/02-fig11-11.png)
*图 11.11：三层混合决策架构（Three-Layer Architecture）示例——顶层为**审慎决策层（`Deliberating Layer`）**，其中的 `Deliberation` 与 `Reactivity` 输出抽象的动作描述（`Action Description`）；中间层为**序列调度层（`Sequencing Layer`）**，由 `Action Selector` 负责调度仲裁并向顶层回传 `Control Signals`；底层为**控制执行层（`Controlling Layer`）**，维护独立封装的动作实现池（`Action` Pool），且各底层动作可直接接收外部刺激 `Stimuli` 以满足局部执行期的快速反应需求。*

> There are only three differences with the example presented in Section 11.3.3. The first one is that the Deliberating Layer explicitly uses decision models to manage actions, instead of the action itself. The second difference is that the role of the Action Selector must not only sequence actions but must also select which actions to execute from the Controlling Layer’s action pool. The last difference is the addition of the Controlling Layer, which contains a pool of actions containing the necessary implementations to be executed. Each of these actions can use different decision models and/or conceptual models. They must also be designed to be reactive if required by their respective execution model.

对比 11.3.3 节（图 11.8）的方案，图 11.11 的三层架构只有三处关键差异：
1. **第一处差异**：顶层的**审慎决策层（`Deliberating Layer`）**明确只使用决策模型来**管理动作（输出动作描述 `Action Description`）**，而不再直接包含动作的具体执行逻辑本身。
2. **第二处差异**：位于中间**序列调度层（`Sequencing Layer`）**的 `Action Selector`（动作选择器），其职责不再仅仅是对动作进行先后排期调度，还必须负责从底层控制层的动作池中选定究竟要激活哪一个具体动作实现（`Action to Execute`）。
3. **第三处差异**：新增了底层的**控制层（`Controlling Layer`）**，其中包含一个封装了全部具体执行实现的**动作池（pool of actions）**。动作池中的每一个动作都可以自由选用各自不同的决策模型与/或概念模型；同时，如果某个动作自身的执行模型有实时响应需求，它还可以直接接收外部刺激（`Stimuli`）并被设计为具备局部反应性。

> This kind of architecture can be very powerful to use as it offers many ways to break the complexity of a big decision-making system into simpler modules. For example, it can be really easy to change a specific algorithm used to implement an action without impacting other actions or any component from the other layers. Adding a new concept into the conceptual model of an existing action to enhance its implementation could also represent a very isolated modification to the system.

这种三层混合架构在实际工程中威力巨大，因为它提供了丰富的手段，能够将一个庞大复杂的决策系统拆解为若干职责单一的简单模块。举例来说，当我们想要替换某个特定动作的底层实现算法时，修改起来可谓轻而易举，既不会波及动作池里的其他动作，也不会对其他两层的任何组件产生丝毫影响；同样地，如果为了增强某个现有动作的表现而需要往它的局部概念模型中引入一个新概念，这一改动也能被严格隔离在该动作内部，不会污染全局系统。

---

### 11.5 Conclusion ｜ 11.5 总结

> This article presented deliberation and reactivity mechanisms as two primary elements to consider when designing decision-making systems. And by understanding their fundamental distinctions, it was discussed that it can be possible to reduce inherent complexity of decision-making systems. Consequently, choosing when to use an FSM, a BT, a Planner, or any other decision models can be a lot easier and based on more solid grounds than pure empirical methods.

本文阐述了在设计游戏决策系统时必须重点考量的两大基础要素——**深思熟虑（审慎决策）机制**与**反应性机制**。通过深入剖析这两者在触发根源、持续动态与概念领域上的本质区别，我们探讨了如何通过分层解耦来大幅降低决策系统的固有复杂度。在此基础上，开发者在决定究竟何时该选用有限状态机（FSM）、行为树（BT）、规划器（Planner）或是其他任何决策模型时，都将变得清晰而笃定，从而建立起比纯粹凭经验试错更为坚实的架构理论根基。

---

### References ｜ 参考文献

> [Murphy 01] R. R. Murphy, *Introduction to AI Robotics*. MIT Press, Cambridge, MA, 2001, pp. 257–274.

- **[Murphy 01]** R. R. Murphy 著，《人工智能机器人学导论》（*Introduction to AI Robotics*），麻省理工学院出版社（MIT Press），马萨诸塞州剑桥，2001 年，第 257–274 页（经典三层混合机器人架构的理论出处）。
