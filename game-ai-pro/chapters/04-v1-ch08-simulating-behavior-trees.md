# [Vol.1 Ch.08] 模拟行为树：行为树与规划器的混合方案（Simulating Behavior Trees: A Behavior Tree / Planner Hybrid Approach）

> **原书出处**：*Game AI Pro: Collected Wisdom of Game AI Professionals* (Volume 1, Chapter 8, pp. 99–111)  
> **作者**：Daniel Hilburn（Terminal Reality Inc.，《Kinect 星球大战》绝地武士 AI 开发者）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter08_Simulating_Behavior_Trees.pdf) ｜ [官方配套源码](http://www.gameaipro.com/code/GameAIPro_Ch8.zip)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文原著，**只需读完本部分（约 8 分钟）**，即可 100% 掌握《Kinect 星球大战》（*Kinect Star Wars™*）绝地武士 AI 所采用的“模拟行为树（Simulating Behavior Trees）”混合架构底层原理、C++ 核心类设计、离散启发式评估阶梯，以及应对策划高频改需求的 **5 项大师级工程技巧**。

### 1. 核心痛点与设计定位：为什么把“规划器”塞进“行为树”？

在商业动作游戏 AI 开发中，程序员与策划长期面临一对经典的二元对立矛盾——**“策划完全掌控（可控但脆弱）”** 与 **“AI 完全自主（抗变更但不可预测）”**：

- **传统行为树（Behavior Tree）的软肋 —— 擅长定义“能做什么（Can Do）”，拙于决定“该做什么（Should Do）”**：
  策划喜欢用行为树将“下蹲、跳跃、出拳、踢腿”等原子动作拼成“升龙拳（Dragon Punch）”、“飞踢（Flying Kick）”等特定连招。但为了让选择节点（`Selector`）知道何时出哪一招，必须在树上硬编码大量与底层实现强耦合的约束（如“距离 < 2m 选升龙拳”、“距离 > 5m 选飞踢”）。一旦招式位移改了，或“踢腿”新增了远程冲击波，整棵树从叶节点往上的父级 `Selector` 条件便大面积失效，形成**牵一发而动全身的脆弱依赖网（Brittle Web of Dependencies）**。
- **传统规划器（Planner）的软肋 —— 擅长权衡“该做什么（Should Do）”，却易在“能做什么”上失控穿帮**：
  规划器严格隔离了**动作效果（Actions）**与**目标启发式评分（Goal Heuristic）**。即使砍掉“跳跃”或给“踢腿”新增冲击波，只需增删动作的结果描述，无需改动上层决策目标，抗变更能力极强。但自由拼接原子动作极易涌现出鬼畜序列（如“连续原地跳 27 次”拉近距离），击碎角色智能幻觉。

Daniel Hilburn 在开发《Kinect 星球大战》绝地武士（Jedi）AI 时提出了**模拟行为树（Simulating Behavior Trees）**：**保留预制的行为树层级结构锁死合法连招空间，同时在每个行为树节点中植入规划器的“世界状态前向沙盒模拟”与“目标启发式评分”机制。**

| 对比维度 | 传统行为树（Behavior Tree） | 传统动作规划器（Action Planner） | 模拟行为树混合架构（本章方案） |
| :--- | :--- | :--- | :--- |
| **动作序列生成方式** | 策划预先手工编排树状层级与连招序列 | 运行期动态搜索并自由组合任意原子动作 | **沿用策划预先编排的行为树分支**（杜绝非法鬼畜组合） |
| **分支选择决策依据** | 靠父节点硬编码的静态条件/优先级顺序 | 模拟动作序列后的结果世界状态，由启发式打分选优 | **`Selector` 对各子分支做沙盒模拟，由启发式评估结果状态选优** |
| **子节点与父节点耦合度** | **极高**（父节点必须清楚每个子节点的适用条件） | **无层级耦合**（扁平动作池） | **零耦合**（`Attack Selector` 完全无需知道底下挂的是升龙拳还是飞踢） |
| **抗需求变更能力（Durability）** | 差，改一个叶节点效果需同步修改上层约束链 | 极强，增删改动作无需改动目标启发式 | **极强**，增删子树、改招式伤害/耗时、改全局战斗目标互不波及 |
| **策划控制力与可预测性** | ⭐⭐⭐ 极高 | ⭐ 低（易产生意料之外的怪异计划） | ⭐⭐⭐ **兼得策划的招式编排权与规划器的自适应决策力** |

---

### 2. 系统架构与递归沙盒模拟闭环

这套混合系统的核心思想只有一句话：**给行为树的每一种节点（叶节点、`Sequence`、`Selector`、装饰器）都增加一个 `simulate(simMemory, simSummary)` 沙盒推演接口。**

```mermaid
flowchart TD
    RealWorld["真实游戏世界与感知输入"] --> Memory["绝地记忆世界状态 (CJediAiMemory)"]
    Memory -- "传入当前记忆" --> RootSel["行为树选择节点 Selector::selectAction()"]

    subgraph Sandbox["沙盒前向推演阶段 (不污染真实世界)"]
        RootSel -- "克隆沙盒副本 1" --> BranchA["子分支 A: 序列节点 (CJediAiActionSequence)"]
        RootSel -- "克隆沙盒副本 2" --> BranchB["子分支 B: 叶动作节点 (如 SwingSaber)"]

        BranchA --> SeqStep["按序串联模拟各子动作 (前一步结果状态传给下一步)"]
        SeqStep --> SumA["对比初始快照与最终状态: computeSimResult()"]

        BranchB --> LeafStep["推进动作耗时 simulate(dt) + 模拟扣血 simulateDamage()"]
        LeafStep --> SumB["对比初始快照与最终状态: computeSimResult()"]
    end

    SumA -- "返回摘要 Summary A" --> Compare["compareAndSelectAction(): 按离散收益等级择优"]
    SumB -- "返回摘要 Summary B" --> Compare
    Compare -- "选中最高收益分支" --> Execute["标准行为树执行闭环: onBegin() -> update(dt) -> onEnd()"]
    Execute -- "驱动角色动画与物理交互" --> RealWorld
```

整个系统的运转建立在四大核心模块之上：

1. **世界状态模型 —— 绝地记忆（`CJediAiMemory`）**
   - 它是规划器眼中的“微缩沙盒世界”，只封装所有与战斗决策和动作推演直接相关的数据：
     - **自身状态（`selfState`）**：技能等级（`skillLevel`）、当前生命值（`hitPoints`）、坐标与朝向向量（`pos`、`frontDir`、`rightDir`）；
     - **当前锁定目标（`victimState`）** 与 **周边敌人列表（`enemyStates[8]`）**：固定大小栈数组（避免动态内存分配开销），记录敌人类型、血量、速度、距离及**双向朝向百分比**（`selfFacePct` 我正对敌人的程度、`faceSelfPct` 敌人正对我的程度）；
     - **来袭威胁列表（`threatStates[8]`）**：最多跟踪 8 个飞行物/攻击威胁及其预计伤害值；
     - **沙盒推进算子**：`simulate(float dt)` 负责按时间步长推演记忆中随时间自然变化的物理量（如双方位移、威胁逼近与受击结算），`simulateDamage(float dmg, actor)` 负责在沙盒中对目标结算预期伤害（自动处理护盾免疫等规则）。
2. **三位一体的动作基类（`CJediAiAction`）**
   - 树中所有节点（无论是复合节点还是叶子节点）统一继承自 `CJediAiAction`，同时具备三套接口：
     - **执行生命周期接口**：`onBegin()`、`update(float dt)`、`onEnd()`，返回标准的 `Success` / `InProgress` / `Failure`；
     - **约束检查链接口**：`checkConstraints(memory, simulating)`，遍历挂载在该节点上的单向链表 `CJediAiActionConstraint`；
     - **规划沙盒模拟接口**：`simulate(simMemory, simSummary)`，在传入的记忆副本上预演本节点执行后的世界状态并生成评估摘要。
3. **复合节点的递归模拟规则（`Sequence` vs `Selector`）**
   - **序列节点（`CJediAiActionSequence`）—— 状态接力累加**：模拟时，按顺序依次调用子节点的 `simulate()`，**将前一个子节点模拟输出的 `simMemory` 直接作为下一个子节点模拟的输入状态**（就像规划器推演动作链一样）。**关键细节**：如果该 `Sequence` 当前已经处于正在执行的状态（`InProgress`），则直接**从当前正在运行的那个子节点开始往后模拟剩余步骤**，所有子节点推演完毕后汇总计算出整个序列的最终摘要。
   - **选择节点（`CJediAiActionSelector`）—— 平行分叉竞优**：调用 `selectAction()` 时，用同一份初始记忆分别为每个候选子节点独立运行 `simulate()`，收集所有子节点的模拟摘要 `SJediAiActionSimSummary`，随后调用 `compareAndSelectAction()` 选出启发式评级最高的子节点执行，并将胜出分支的模拟结果作为自身模拟结果向上层父节点汇报。

---

### 3. 核心数据结构与离散启发式评估阶梯精讲

#### （1）模拟前后的“快照差分”机制（`SJediAiActionSimSummary`）
系统并不是只看动作结束后的绝对数值，而是看**这个动作让局势变好了还是变糟了**：
1. **模拟开始前（`initSimSummary`）**：先把当前真实（或上一步传入）记忆中的关键指标——自身血量 `selfHitPoints`、目标血量 `victimHitPoints`、当前威胁度 `threatLevel`——提取保存到 `summary` 结构体中作为**基准快照**，并将默认结果设为 `Impossible`（不可行，若中途因约束不满足直接退出则保持为不可行）。
2. **动作沙盒推演中（以挥舞光剑 `CJediAiActionSwingSaber::simulate` 为例）**：从当前已挥剑次数 `data.swingCount` 循环到总挥剑次数 `params.numSwings`；每一剑先调用 `simMemory.simulate(kJediSwingSaberDuration, simParams)` 把世界时间向前拨动一剑的耗时（期间若有来袭子弹打中自己，沙盒里的 `selfState.hitPoints` 也会真实扣血！），再调用 `simMemory.simulateDamage()` 扣减目标血量；若目标血量 `<= 0` 则提前跳出循环。
3. **模拟结束后（`setSimSummary`）**：调用核心启发式函数 `computeSimResult(summary, simMemory)`，拿推演后的 `simMemory` 与 `summary` 中保存的模拟前快照做对比定级，最后把最新状态写回 `summary` 供上层节点继续使用。

#### （2）从连续浮点数到离散语义枚举的启发式决策阶梯
作者最初曾用 `[0.0f, 1.0f]` 之间的连续浮点数给模拟结果打分，但在实战中发现多指标加权极难调平，微小的数值波动就会引发难以预测的动作跳变。最终团队将其重构为**按生存与战斗优先级严格排序的离散枚举档位**（注：正文 Listing 8.4 给出了精简版 6 档枚举 `Impossible < Hurtful < Irrelevant < Cosmetic < Beneficial < Urgent`，而在 Listing 8.10 实际启发式源码中还进一步细分出了致命档 `Deadly` 与微幅避险档 `Safe`）。

`computeSimResult()` 的核心判定优先级阶梯（自上而下短路求值，**保命永远优先于贪刀**）：

| 判定优先级 | 模拟后状态 (`memory`) vs 模拟前快照 (`summary`) 触发条件 | 输出评估等级 (`EJediAiActionSimResult`) | 战术语义解释 |
| :---: | :--- | :--- | :--- |
| **1（最高）** | `memory.selfState.hitPoints < summary.selfHitPoints` 且 `hitPoints <= 0` | `Deadly`（致命 / 极劣） | 执行该动作期间自己会被打死，绝对禁止选择 |
| **2** | `memory.selfState.hitPoints < summary.selfHitPoints`（但未死） | `Hurtful`（有害） | 贪这一招会导致自己掉血受伤（如挥剑硬直期被敌人击中） |
| **3** | `memory.threatLevel > summary.threatLevel` | `Hurtful`（有害） | 动作结束后自身所处的危险威胁度反而升高了 |
| **4** | `memory.threatLevel < summary.threatLevel` 且降幅 `d >= 0.05f` | `Urgent`（紧迫 / 最高正收益） | 大幅化解了眼前威胁（如格挡激光、闪避重击），最高优抢占执行！ |
| **5** | `memory.threatLevel < summary.threatLevel` 且降幅 `d < 0.05f` | `Safe`（安全 / 轻微正收益） | 略微改善了安全态势（走位微调） |
| **6** | `memory.victimState->hitPoints < summary.victimHitPoints` | `Beneficial`（有益） | 在自身未掉血且威胁未升高的前提下，成功对目标造成了有效伤害！ |
| **7（兜底）** | 以上均未触发 | `Irrelevant`（无关 / 中性） | 既没伤敌也没避险（如目标超出剑围空挥、或目标开着无敌盾）（气氛演出动作可标为 `Cosmetic`） |

通过这张表不难看出架构解耦的威力：哪怕 `Attack Selector` 下挂了 20 种剑招，只要敌人举起防光剑护盾，`simulateDamage` 算得敌人不掉血，挥剑便自动降为 `Irrelevant`；若挥剑硬直过长导致中途被冷枪击中，`simMemory.simulate(duration)` 算得自身掉血，挥剑便降为 `Hurtful`，`Selector` 会自动切去能大幅降低 `threatLevel` 的格挡或闪避分支（`Urgent`）——**全程无需在 `Selector` 中硬编码任何 `if (enemy.hasShield || underFire)`！**

---

### 4. 实战避坑指南与大师级工程巧思

1. **巧思一：约束节点的双跳过开关（`skipWhileInProgress` 与 `skipWhileSimulating`）防动画中途硬切**
   - **痛点**：给“升龙拳序列”挂载距离约束（`Distance Constraint`），若起手后敌人后退半步超出阈值，每帧校验会导致序列瞬间返回 `Failure` 中断，引发丑陋的动画抽搐。
   - **解法**：在 `CJediAiActionConstraint` 中内置 `skipWhileInProgress`。一旦动作进入 `InProgress` 执行态即跳过该距离约束，让角色自然打完收招（哪怕挥空），保障打击承诺感；`skipWhileSimulating` 则允许仅运行期有意义的引擎约束在模拟期被放行。
2. **巧思二：`Selector` 四大防抖参数组合拳**
   - `CJediAiActionSelector::SSelectorParams` 提炼了四个关键防抖开关：
     - `selectFrequency`：限制重新模拟与重选的时间间隔，省 CPU 且防高频横跳；
     - `ifEqualUseCurrentAction`（默认 `true`）：新旧动作评级打平时**维持当前动作**，杜绝同分抖动；
     - `debounceActions`：阻止刚做完的动作被紧接着无限重复选中；
     - `allowNegativeActions`：默认拒选 `Hurtful` 动作，特殊绝境下可放开以换取脱身。
3. **巧思三：参数结构体独立封装 + `memset` 一键清零**
   - `Sequence` 与 `Selector` 的配置参数均收拢进独立子结构体（`sequenceParams`、`selectorParams`），构造时一次 `memset(&selectorParams, 0, sizeof(selectorParams))` 即可确定性清零，彻底消灭多人迭代新增字段却忘写构造函数初始化列表的脏内存 Bug。
4. **巧思四：零动作改动应对后期大改需求 —— “绝地武士战力等级（Jedi Skill Level）”**
   - **需求突变**：游戏中既有绝地大师（如 Mavra Zane），也有低阶学徒（Padawan）和二号玩家同伴。后期策划要求拉开战力差距：大师应迅速秒杀杂兵，学徒则需缠斗良久。
   - **极简破局**：作者**未修改任何 `Action` 类或模拟代码**，仅在 `CJediAiMemory` 中新增锁定目标计时器 `victimTimer`，并在启发式函数 `computeSimResult` 中加了一条规则：**“在当前 `skillLevel` 对应的最短击杀时长到期前，对一切会致死目标（`victimState->hitPoints <= 0`）的动作降权。”** 系统能提前预知哪一招会砍死目标，学徒在计时未满前会自动避开致死斩击而选择周旋牵制，到点立即斩杀！
5. **巧思五：用 `FakeSim` 欺骗装饰器实现“AI 故意犯错与反面教学（Jedi Mistakes）”**
   - **需求死结**：策划要求绝地武士偶尔犯错，甚至面对开启无敌护盾的敌人时**故意拿光剑劈上去吃瘪**以做反面教学。但在层层 `Selector` 只选最高分的树里，若写一个“专挑最低分”的反向 `Selector`，它向上层父 `Selector` 汇报的仍是 `Hurtful` 负分，父节点当场就会淘汰该分支！
   - **哲学级破局（`FakeSim Decorator`）**：人类犯错并非“想选最坏结果”，而是**“想选最好结果，却依据了错误认知（Miscalculation）”**。团队编写了装饰器节点 `FakeSim` 包裹目标动作（如 `SwingSaber`），在调用子动作 `simulate()` **之前**，直接在沙盒副本 `simMemory` 中注入错误情报（如**在沙盒里偷偷关掉敌人的无敌护盾**）。于是 `SwingSaber` 在推演时误以为能重创敌人，向全树上报 `Beneficial` 高分并中标执行；而在真实世界中护盾依然开启，一剑劈上自然弹开吃瘪！零侵入原有动作类，即可在树上任意位置精准编排失误。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Simulating Behavior Tree** | 模拟行为树 | 在行为树各节点中引入规划器的世界状态前向模拟与启发式评估的混合 AI 架构 |
| **Elemental Action** | 基本动作（原子动作） | 不可再拆分的底层单一角色动作（如跳跃、踢腿、下蹲、挥光剑），对应行为树叶节点 |
| **Composite Action / Behavior** | 复合动作 / 复合行为 | 由多个子节点组合而成的上层行为树节点基类（`CJediAiActionComposite`，如序列、选择、装饰器） |
| **Constraint** | 约束（前置限制条件） | 挂载在任意层级动作节点上的条件检查对象（`CJediAiActionConstraint`），不满足时阻止该节点被选中或继续运行 |
| **World State / Jedi AI Memory** | 世界状态 / 绝地 AI 记忆 | 封装决策所需全部环境与实体信息的内存模型（`CJediAiMemory`），既用于感知记录，也用于克隆沙盒推演 |
| **Resultant World State** | 结果世界状态 | 某个动作或动作序列在沙盒记忆副本上模拟执行完毕后所推演出的未来世界状态 |
| **Goal Heuristic** | 目标启发式函数 | 对比模拟前后的世界状态摘要、评估某个分支对达成当前 AI 目标有多大价值的评分函数（`computeSimResult`） |
| **Simulation Summary** | 模拟摘要 | 浓缩记录世界状态核心指标快照及启发式评估等级的轻量结构体（`SJediAiActionSimSummary`） |
| **Desirability** | 期望度（可取度） | 启发式函数赋予某个候选动作的推荐等级（由离散枚举 `EJediAiActionSimResult` 表达，如 `Hurtful`、`Beneficial`、`Urgent`） |
| **Sequence Node** | 序列节点 | 按顺序依次执行（并在模拟期按序接力串联推演）所有子节点的复合节点（`CJediAiActionSequence`） |
| **Selector Node** | 选择节点 | 分别平行模拟所有候选子节点，并调用启发式比较选出期望度最高分支执行的决策节点（`CJediAiActionSelector`） |
| **Debounce Actions** | 动作去抖（防重复选中） | `Selector` 中的布尔配置项（`debounceActions`），用于阻止刚执行过的动作被紧接着连续重复选中 |
| **Decorator** | 装饰器节点 | 包裹单个子动作以在不改动原类代码的前提下附加额外逻辑的特殊复合节点 |
| **FakeSim Decorator** | 伪模拟装饰器（欺骗模拟节点） | 在沙盒模拟阶段故意向记忆副本注入错误领域信息（如假装敌人护盾已关闭），诱使 AI“误判”而自然犯错的装饰器 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 99–111 页）保持 **100% 逐段、逐代码块、逐图 1:1 严格对应**，零删减、零缩写。英文原文置于引用块中（保留原书斜体与粗体强调），紧随其后为中文精译与 C++ 源码注释。

---

### 8.1 Introduction ｜ 8.1 引言

> Game AI must handle a high degree of complexity. Designers often represent AI with complex state diagrams that must be implemented and thoroughly tested. AI agents exist in a complex game world and must efficiently query this world and construct models of what is known about it. Animation states must be managed correctly for the AI to interact with the world properly. AI must simultaneously provide a range of control from fully autonomous to fully designer-driven.

游戏 AI 必须应对极高的复杂度。策划通常会用复杂的状态图来描绘 AI 逻辑，而程序员必须将其完整实现并经过彻底测试。AI 智能体身处复杂的游戏世界中，必须高效地查询世界信息，并针对其所知晓的环境构建内部认知模型。为了使 AI 能够与游戏世界正确交互，动画状态也必须得到妥善管理。与此同时，AI 系统还必须能够同时提供从“完全自主决策”到“完全由策划驱动”的连续控制光谱。

> At the same time, game AI must be flexible. Designers change AI structure quickly and often. AI implementations depend heavily on other AI and game system implementations, which change often as well. Any assumptions made about these external systems can easily become invalid—often with little warning. Game AI must also interact appropriately with a range of player styles, allowing many players to have fun playing your game.

在此基础之上，游戏 AI 还必须具备高度的灵活性。策划会频繁且迅速地修改 AI 结构；而 AI 的具体实现又高度依赖于其他同样处于频繁变动中的 AI 模块与游戏子系统。针对这些外部系统所做的任何预设假设，都很容易在毫无征兆的情况下突然失效。此外，游戏 AI 还必须能够恰当地应对形形色色的玩家游玩风格，让不同类型的玩家都能在你的游戏中获得乐趣。

> There are many techniques available to the AI programmer to help solve these issues. As with any technique, all have their strengths and weaknesses. In the next couple of sections, we’ll give a brief overview of two of these techniques: behavior trees and planners. We’ll briefly outline which problems they attempt to solve and the ones with which they struggle. Then, we’ll discuss a hybrid implementation which draws on the strengths of both approaches.

AI 程序员手头有许多技术手段可以用来解决上述难题。与任何工程技术一样，每种方案都各有其长处与短板。在接下来的几小节中，我们将简要回顾其中的两种主流技术：**行为树（behavior trees）**与**规划器（planners）**。我们会先扼要梳理它们各自试图解决什么问题、又在哪些问题上捉襟见肘；随后，我们将深入探讨一种集两者之所长的混合实现方案。

#### 8.1.1 Behavior Trees ｜ 8.1.1 行为树

> A behavior tree in game AI is used to model the behaviors that an agent can perform. The tree structure allows elemental actions (e.g., jump, kick) to be combined to create a higher level behavior (e.g., flying kick). This higher level behavior can then be treated as an elemental behavior and used to compose even higher level behaviors (e.g., attack). Behavior trees also include the concept of *constraints*, which can be attached to behaviors at any level in the tree to keep that behavior from being selected when the state of the world does not match the state required by the constraint (Figure 8.1).

在游戏 AI 中，行为树被用来对智能体所能执行的各种行为进行建模。这种树状结构允许我们将底层的**基本动作**（elemental actions，例如“跳跃”、“踢腿”）组合起来，创建出更高层级的行为（例如“飞踢”）。随后，这个高层行为本身又可以被视作一个基本行为单元，继续用来拼装更高层级的复合行为（例如“攻击”）。行为树还引入了**约束（*constraints*）**的概念：约束可以挂载到树中任意层级的行为节点上，当目前的世界状态不符合约束所要求的状态时，阻止该行为被选中（见图 8.1）。

![Figure 8.1: Example of a behavior tree.](../images/04-fig8-1.png)
*图 8.1：行为树示例。顶层 `Attack Selector`（攻击选择器）下辖两个序列分支：左侧 `Dragon Punch Sequence`（升龙拳序列，挂有“敌人是否足够近”的距离约束，依次执行 `Crouch` 下蹲 → `Jump` 跳跃 → `Punch` 出拳）；右侧 `Flying Kick Sequence`（飞踢序列，挂有“敌人是否足够远”的距离约束，依次执行 `Jump` 跳跃 → `Kick` 踢腿）。*

> Behavior trees are great at modeling what an AI *can* do. They allow designers to take very low-level actions and combine them to create exactly the set of high-level actions that the designer wants available to the AI. The tree structure easily models any complex design that is thrown at it. Conveniently, this structure also closely resembles the diagrams that designers often use to describe the AI, which allows designers and programmers to speak the same language when discussing AI implementation. The tree structure is also easily configurable, especially if a graphical design tool is available. This allows the designer to rapidly iterate and refine the AI design.

行为树极其擅长对 **AI 能做什么（what an AI *can* do）** 进行建模。它允许策划拿非常底层的原子动作进行组合，分毫不差地打造出策划希望赋予 AI 的那套高层招式集合。无论策划抛出多么复杂的设计方案，树状结构都能轻松予以表达。更方便的是，这种层级结构与策划平时用来描述 AI 逻辑的框图高度相似，使得策划和程序员在讨论 AI 实现时能够使用同一种共同语言。此外，树状结构非常易于配置——如果配有一套图形化编辑工具就更是如虎添翼——这让策划能够对 AI 设计进行快速迭代与打磨。

> Unfortunately, behavior trees are not so great at specifying what an AI *should* do. In order for the tree to know which action it should perform, it must have intimate knowledge about the world state, including how other AI or game systems are implemented. It must also know how each of its behaviors affects—and is affected by—changes in the world state. This results in a web of dependencies on other systems which are likely to change. If any of these systems change, you’ll have to update your behavior tree accordingly. This sort of design is far more brittle than we would like. It is much more preferable that the behavior tree works properly with no modifications even when other systems or its own internal structure changes. Later, we’ll discuss ways to solve these issues by taking some cues from AI planners.

遗憾的是，行为树并不擅长指定 **AI 应该做什么（what an AI *should* do）**。为了让行为树知道当下究竟该执行哪一个动作，树本身必须对世界状态了如指掌——包括其他 AI 模块或游戏系统底层到底是怎么实现的；它还必须清楚自己的每一个行为会如何影响世界状态的变化，以及反过来又会如何受其影响。这就会交织出一张对其他易变外部系统的庞大依赖网。只要其中任何一个外部系统发生了改动，你就不得不相应地去修改行为树。这种设计远比我们期望的要脆弱（brittle）得多。我们真正梦寐以求的，是哪怕其他外部系统或者行为树自身的内部结构发生了变动，行为树依然无需任何修改就能正常运转。稍后，我们将探讨如何从 AI 规划器中汲取灵感来攻克这些难题。

#### 8.1.2 Planners ｜ 8.1.2 规划器

> A planner in game AI is used to create a sequence of elemental actions to achieve some goal, given the current world state. This sequence of actions is called a *plan*. The planner maintains a model of the world state, a collection of all elemental actions available to an AI, and a goal heuristic. The world state model contains any information about the world that the heuristic needs. For example, a world state might include a list of available enemies and their health values. The planner understands how each action affects the world state, and since a plan is simply a sequence of these actions, the planner also understands how any plan affects the world state. For example, a kick action deals some damage to an enemy if it is close by, while a jump action moves the AI closer to an enemy.

在游戏 AI 中，规划器（planner）用于在给定当前世界状态的前提下，生成一连串基本动作序列以达成某个目标。这一串动作序列就称为一个**计划（*plan*）**。规划器内部维护着三样核心要素：一份**世界状态模型（model of the world state）**、一个包含 AI 所有可用**基本动作的集合**，以及一个**目标启发式函数（goal heuristic）**。世界状态模型包含了启发式评估所需的关于游戏世界的一切信息——例如，世界状态中可能包含当前在场敌人的列表及其各自的生命值。规划器清楚每一个动作会如何改变世界状态；而既然一份计划无非就是这些基本动作组成的序列，规划器自然也就清楚任何一份计划会如何改变世界状态。举个例子：“踢腿（kick）”动作会在敌人处于近身范围时对其造成一定伤害，而“跳跃（jump）”动作则会让 AI 向敌人拉近距离。

> The goal heuristic scores a given plan by how much it achieves the heuristic’s goal. In our example, a combat heuristic would give a high score to a plan that results in enemies being damaged. So, if the AI is close to an enemy, a high scoring plan might consist of just a kick action. However, if the AI is too far from an enemy for the kick to deal damage, the plan will receive a low score. But if we insert a jump action before the kick, now the AI can move in and attack an enemy, a plan which would receive a high score. With all of these pieces available, the planner can create plans that achieve high-level goals dynamically, regardless of the current world state (Figure 8.2).

目标启发式函数会根据一份给定计划达成目标的程度为其打分。在我们的例子中，战斗启发式函数会给那些能够成功对敌人造成伤害的计划打出高分。因此，如果当前 AI 离敌人已经很近，那么一份高分计划可能仅仅包含单个“踢腿”动作；然而，如果 AI 离敌人太远，踢腿打不到敌人，单踢腿计划就会得到低分。但要是我们在踢腿之前先插入一个“跳跃”动作，现在 AI 就能先跳过去近身再踢中敌人，这份组合计划就会获得高分。集齐上述所有组件后，无论当前处于何种世界状态，规划器都能动态生成达成高层目标的动作计划（见图 8.2）。

![Figure 8.2: Example of a planner.](../images/04-fig8-2.png)
*图 8.2：规划器示例。上方展示了规划器的三大独立输入组件：`World State`（世界状态：含自身状态、敌人状态、物体状态、威胁状态等）、`Actions`（动作池：下蹲、跳跃、出拳、踢腿）与 `Goal Heuristic`（目标启发式：自身血量 `<= 0` 返回 `0.0f`，敌人血量 `<= 0` 返回 `1.0f`）。下方展示了 `Planning Algorithm`（规划算法）：从当前世界状态出发，分别推演不同动作组合（如 `Crouch -> Jump -> Punch` 与 `Jump -> Kick`）产生各自的 `Resultant World State`（结果世界状态），再交由当前目标启发式统一评分选出最优 `Plan`（计划）。*

> As you can see, planners are great at managing what an AI *should* do. They allow designers to specify high-level goals for the AI by evaluating world states in the planner’s heuristic, rather than trying design specific behaviors for specific situations. Planners are able to do this by keeping a very strict separation between what an AI *does* (actions) and what the AI *should do* (heuristics). This also makes the AI more flexible and durable in the face of design changes. If the jump action gets cut because the team didn’t have time to polish the animations, just remove it. The AI will still create the best possible plan for its current world state. If the kick action suddenly also sends out a shockwave, you only need to add that to the kick action’s result description. You don’t need to change what the AI *should do* just because you changed what it *does*.

如你所见，规划器极其擅长管理 **AI 应该做什么（what an AI *should* do）**。它允许策划通过在规划器的启发式函数中评估世界状态来为 AI 设定高层目标，而不必绞尽脑汁地去为每一种具体战况硬编码特定的应对行为。规划器之所以能做到这一点，秘诀在于它在 **AI 做什么（what an AI *does*，即动作本身）** 与 **AI 应该做什么（what the AI *should do*，即启发式目标）** 之间划定了一道极其严格的隔离边界。这也使得 AI 在面对策划需求变更时具备更强的灵活性与抗折腾能力（durable）。假如因为团队没时间打磨动画，“跳跃”动作被砍掉了，你只需直接删掉它，AI 依然会针对当前世界状态生成现有条件下最优的计划；假如“踢腿”动作突然新增了打出一道远程冲击波的效果，你也只需要把这一效果补充进踢腿动作的结果描述里即可——你完全不需要仅仅因为改变了 AI **能做什么（what it *does*）**，就去改动 AI **应该追求什么（what the AI *should do*）**。

> While the flexibility of planners is a great strength, it can also be a great weakness. Often, designers will want to have more control over the sequences of actions that an AI can perform. While it is cool that your AI can create a jump kick plan on its own, it could also create a sequence of 27 consecutive jumps. This breaks the illusion of intelligence our AI should produce, which is obviously not what we want to happen. There are techniques to prevent such undesirable plans, but it is difficult to predict all of the situations where a planner can break down. This, understandably, causes distaste for planners among many designers, as they often prefer more control over how their characters behave.

然而，规划器的高灵活性既是它最大的优势，也可能成为它致命的弱点。很多时候，策划希望对 AI 所能做出的动作序列拥有更强的控制力。看着你的 AI 完全靠自己推演出一套“跳踢（jump kick）”连招固然很酷，但它也完全有可能给你拼出一段“连续原地蹦跶 27 次”的奇葩计划。这种行为会瞬间击碎 AI 本应营造出的智能幻觉，显然是我们绝不希望看到的。业界固然有一些技术手段可以遏制这类糟糕的计划，但你很难穷尽预判规划器在所有极端局面下可能出现的失常表现。因此，许多策划对规划器心生抵触是完全可以理解的——他们通常更希望对自己设计的角色行为握有更精细的掌控权。

> This is the classic tradeoff that AI designers and programmers have to deal with constantly: the choice between the fully designed (brittle) AI that behavior trees provide and the fully autonomous (unpredictable) AI that planners provide. While this battle has been raging for a while now, it is happily not a binary choice. The space between these two approaches is where the best solutions lie. There are numerous implementations of behavior trees and planners and many other techniques that attempt to solve this problem, one of which is our next topic. I’ll quickly describe how this approach works, and then we’ll dive into how I implemented it on a recent project.

这正是 AI 策划与程序员必须时刻面对的经典权衡：一边是行为树提供的**“完全由人工设计（却脆弱易碎）”**的 AI，另一边是规划器提供的**“完全自主决策（却难以预测）”**的 AI。尽管这场路线之争已经持续了相当长的时间，但令人欣喜的是，它并非一道非此即彼的二元单选题——**最优解恰恰蕴藏在这两种方法的中间地带**。围绕行为树、规划器以及众多其他试图解决这一矛盾的技术，业界已经诞生了许多种变体实现，而我们接下来要探讨的主题正是其中之一。我将先快速阐述这种混合方案的运作原理，然后再深入剖析我在近期一个商业项目中的具体代码实现。

#### 8.1.3 A Behavior Tree/Planner Hybrid ｜ 8.1.3 行为树与规划器的混合方案

> The basic premise of the hybrid approach is simple: combine the strengths of behavior trees and planners to produce an AI system that is flexible and durable in the face of design changes while allowing the designers full control over the structure of the actions available to the AI. It uses a world state model and heuristic, just like the planner. However, where a planner builds sequences of elemental actions dynamically and uses its heuristic to choose the best one, the hybrid approach uses its heuristic to choose between branches of a premade behavior tree.

这种混合方案的基本出发点非常简单：将行为树与规划器的长处结合起来，打造出一套在面对策划变更时足够灵活耐改、同时又允许策划完全掌控 AI 可用动作结构的 AI 系统。它和规划器一样，也使用一套**世界状态模型**与一个**启发式函数**。但两者的核心区别在于：传统规划器是在运行期动态拼接基本动作序列，再用启发式函数挑出最优序列；而**混合方案则是用启发式函数在预先搭建好的行为树各个分支之间进行择优选择**。

> Using the behavior tree allows the designers to have full control over what actions are available and to easily redesign the structure of these actions while iterating. However, as we mentioned previously, the behavior tree is usually pretty resistant to design changes, as changing the internal structure of an action must be reflected in parent selector nodes back up the tree. This is where our planner half swoops in to save the day.

采用行为树结构，能够让策划对哪些动作组合可用拥有 100% 的控制权，并在开发迭代过程中轻松重组这些动作的层级结构。然而正如前文所言，传统行为树通常非常抗拒设计变更，因为一旦修改了某个动作的内部结构或效果，就必须沿着树一路向上同步修改所有的父级选择节点（selector nodes）。而这，正是我们架构中“规划器那一半基因”挺身而出拯救大局的地方。

> Remember that our approach also includes a planner’s world state model and a heuristic. We incorporate these into the behavior tree by implementing a simulation step for each node type. For *leaf* nodes, this simulation step simply returns a resultant world state just like elemental actions in the planner system. However, the recursive structure of the behavior tree allows us to recursively simulate composite behaviors as well. *Sequence* nodes simulate each of their child behaviors in sequence and then return the accumulated result. *Selector* nodes simulate each of their child behaviors to determine what the resultant world state would be if that node was selected. These results are then fed through the heuristic function to generate a score for each child behavior. The *selector* node then uses these scores to determine which node to select and returns that node’s result as its own.

请记住，我们的方案同样包含规划器的世界状态模型与启发式函数。我们通过**为行为树的每一种节点类型实现一个模拟步骤（simulation step）**，将这两者无缝融入行为树之中：
- 对于**叶节点（*leaf* nodes）**，该模拟步骤就像规划器系统中的基本动作一样，直接返回执行该动作后的结果世界状态；
- 而行为树天然的递归结构，使我们同样能够递归地模拟复合行为！**序列节点（*Sequence* nodes）**会按先后顺序依次模拟其每一个子行为，然后返回累积演进后的最终结果状态；
- **选择节点（*Selector* nodes）**则会分别模拟其每一个子行为，以探明“假如选中该子节点，最终会导致怎样的结果世界状态”。随后，这些模拟结果会被送入启发式函数，为每个子行为计算出一个评估分值。最后，*selector* 节点根据这些分值决定究竟选中哪一个子节点，并将胜出子节点的模拟结果作为自己的模拟结果向上返回。

> This design allows us to construct behavior trees that know nothing of their internal structure. We can make an *Attack Selector* node that is composed of any number of attack behaviors, and it will choose the one most appropriate to the current world state without knowing about *Dragon Punch* or *Flying Kick* or when they are most appropriate. Any selector node just needs to simulate each of its children and select the one with the highest heuristic score. This allows us to change the internal structure of the tree without changing any code further up the hierarchy. It also allows us to change how a leaf action affects the world without worrying about updating the entire tree to compensate for the changed design. This is what we are looking for. The behavior tree structure allows designers to have full control over what the AI *can* do, while the planner mechanism handles determining what the AI *should* do.

这种设计使我们能够构建出**对其内部子树结构完全无知（彻底解耦）**的行为树。我们可以创建一个包含任意数量攻击行为的 **攻击选择节点（*Attack Selector*）**，它会自动挑出最契合当前世界状态的那一招，而丝毫不需要知道底下挂的究竟是 *Dragon Punch*（升龙拳）还是 *Flying Kick*（飞踢），更不需要知道这些招式各自在什么条件下才最合适。任何一个选择节点只需统一做一件事：把它的每个子节点各自模拟一遍，然后选出启发式得分最高的那个。这样一来，我们就可以随意修改树内部的子结构，而完全无需改动层级上方任何一行代码；同样，我们也可以随意改变某个叶子动作对世界状态的影响效果，而不必担心为了适配新设计去翻修整棵行为树。**这正是我们苦苦追寻的理想架构：行为树结构赋予策划完全掌控“AI 能做什么（what the AI *can* do）”的权力，而规划器机制则全权接管“AI 应该做什么（what the AI *should* do）”的决策。**

---

### 8.2 The Jedi AI in *Kinect Star Wars*™ ｜ 8.2 《Kinect 星球大战》中的绝地武士 AI

> We developed this behavior tree/planner hybrid approach while working on the Jedi AI for *Kinect Star Wars*™ at Terminal Reality Inc.™, which has been gracious enough to provide the source code for this article as example material. We only have space to go over a subset of the system in this article, but the entire system with sample code is provided on the book’s website (http://www.gameaipro.com). The proprietary engine stuff is stubbed out, but all of the Jedi AI bits are there if you are interested in looking them over. Without further ado, let’s make a Jedi!

这套“行为树/规划器混合架构”是我们在 Terminal Reality Inc.™ 开发《Kinect 星球大战》（*Kinect Star Wars*™）的绝地武士（Jedi）AI 期间研发成型的；公司非常慷慨地授权将该系统的源代码作为本文的示例材料公开分享。受篇幅所限，本文只能剖析整套系统的核心子集，但包含完整系统的示例代码已托管在本书官方网站（http://www.gameaipro.com）上。其中涉及专有商业引擎的部分已替换为桩代码（stubbed out），但与绝地武士 AI 相关的全套逻辑都原汁原味地保留在里面，有兴趣的读者不妨下载研读。闲话少叙，让我们开始打造一位绝地武士吧！

#### 8.2.1 Jedi Memory ｜ 8.2.1 绝地记忆（世界状态模型）

> The first thing our Jedi needs is an internal knowledge of the world. This is the world state model from our previous discussion, which we called the Jedi AI Memory (see Listing 8.1). It encapsulates everything that our actions can manipulate in the world, including the Jedi, the Jedi’s current victim, any nearby enemies, and any incoming threats. It also provides a `simulate()` method, which allows any action to update the parts of memory that change over time (e.g., position), and a `simulateDamage()` method, which allows any behavior to easily simulate damage dealt to a given enemy.

我们的绝地武士首先需要的是一份关于外部世界的内部认知表示。这就是前文讨论过的**世界状态模型**，我们在代码中称之为 **绝地 AI 记忆（Jedi AI Memory）**（见代码清单 8.1）。它封装了我们的动作在游戏世界中所能影响和操纵的一切要素，包括绝地武士自身、当前锁定的攻击目标（victim）、周围的所有敌人，以及任何正在袭来的危险威胁。它还提供了两个关键的沙盒推演方法：`simulate()` 方法允许任意动作按时间步长推进记忆中随时间演化的状态部分（例如坐标位置）；`simulateDamage()` 方法则允许任意行为方便地模拟对指定敌人造成的伤害。

> **Listing 8.1.** The following is an example of the Jedi AI Memory (world state) that our AI uses to keep track of the world and simulate behaviors.
>
> **代码清单 8.1** 下面展示了供绝地武士 AI 跟踪外部世界并模拟推演各种行为的 `CJediAiMemory`（世界状态）类定义示例。

```cpp
class CJediAiMemory {
public:
    //simulate this AI memory over a given timestep
    // 在给定的时间步长 dt 内向前模拟推演这份 AI 记忆（更新位移、来袭威胁结算等）
    void simulate(float dt);

    //simulate damage to an actor
    // 模拟对指定角色施加 dmg 点伤害（内部可结合护盾、抗性等规则扣减目标血量）
    void simulateDamage(float dmg, SJediAiActorState &actor);

    //data about my self's current state
    // 绝地武士自身的当前状态数据
    struct SSelfState {
        float skillLevel, hitPoints;          // 技能等级、当前生命值
        CVector pos, frontDir, rightDir;      // 空间位置、正前方向量、正右方向量
    } selfState;

    //knowledge container for world entities
    // 世界实体的通用空间感知信息容器
    struct SJediAiEntityState {
        CVector pos, velocity;                // 实体位置、移动速度向量
        CVector frontDir, rightDir, toSelfDir;// 实体前向、右向、指向绝地武士自身的方向向量
        float distanceToSelf, selfFacePct, faceSelfPct; // 与自身的距离、自身朝向该实体的程度百分比、该实体朝向自身的程度百分比
    };

    //knowledge container for other actors
    // 其他战斗角色（NPC/敌人）的状态容器，继承自通用实体状态
    struct SJediAiActorState : SJediAiEntityState {
        EJediEnemyType type;                  // 敌人类型枚举
        float hitpoints;                      // 敌人当前生命值
    };

    //victim state
    // 当前锁定的攻击目标（受害者）状态指针
    SJediAiEntityState *victimState;

    //enemy state list
    // 周边敌人状态定长数组（最多跟踪 8 个敌人，避免堆内存动态分配）
    enum {kEnemyStateListSize = 8};
    int enemyStateCount;
    SJediAiActorState enemyStates[kEnemyStateListSize];

    //knowledge container for threats
    // 来袭威胁（如飞来的爆能枪激光束、手雷、近战攻击预警等）的状态容器
    struct SJediAiThreatState : SJediAiEntityState {
        EJediThreatType type;                 // 威胁类型枚举
        float damage;                         // 预计造成的伤害值
    };

    //threat state list
    // 来袭威胁定长数组（最多跟踪 8 个威胁）
    enum {kThreatStateListSize = 8};
    int threatStateCount;
    SJediAiThreatState threatStates[kThreatStateListSize];
};
```

#### 8.2.2 Jedi Behavior Tree ｜ 8.2.2 绝地行为树

> Now that we have our world state representation, let’s look at the Jedi’s behavior tree implementation. All of our behavior tree nodes, which we called *Actions*, provide the standard begin/update/end behavior tree node interfaces. These nodes return an `EJediAiActionResult` value to their parent from their begin and update operations to let the parent know the *Action*’s current status (see Listing 8.2).

有了世界状态表示之后，接下来看看绝地武士的行为树实现。我们把所有的行为树节点统一称为 **动作（*Actions*）**，它们都提供标准的行为树节点 `begin` / `update` / `end` 生命周期接口。这些节点会在执行启动（`onBegin`）和每帧更新（`update`）操作时向父节点返回一个 `EJediAiActionResult` 枚举值，用来告知父节点该 *Action* 当前的运行状态（见代码清单 8.2）。

> **Listing 8.2.** The returned results of an Action’s begin and update operations:
>
> **代码清单 8.2** `Action` 节点的 `onBegin` 与 `update` 操作返回的状态枚举：

```cpp
//jedi ai action results
// 绝地 AI 动作节点的标准行为树执行状态返回值
enum EJediAiActionResult {
    eJediAiActionResult_Success = 0, // 执行成功
    eJediAiActionResult_InProgress,  // 正在执行中（跨帧持续运行）
    eJediAiActionResult_Failure,     // 执行失败
    eJediAiActionResult_Count        // 枚举计数哨兵
};
```

> The *Actions* also provide a `checkConstraints()` method, which iterates over a list of attached *Constraint* objects (see Listing 8.3). This method may also be overridden to allow *Action* subclasses to check *Constraints* which are specific to those subclasses. The *Constraint* objects provide options to skip the constraint while the action is in progress or while the action is being simulated, which allow the constraint subclasses a bit of stability. For example, let’s consider the *Distance Constraint* attached to the *Dragon Punch* sequence to prevent our AI from executing it when the enemy is too far away. If we start the sequence and the enemy moves far enough away to cause the constraint to fail, the AI will immediately bail out of the sequence, which may not be desirable. It may be more desirable for the AI to continue executing the sequence and simply miss the enemy. If we set up the constraint to be skipped while the action is in progress, this is exactly what will happen.

所有 *Actions* 还提供了一个 `checkConstraints()` 方法，用于遍历挂载在该节点上的 **约束（*Constraint*）** 对象链表（见代码清单 8.3）。各 *Action* 子类也可以重写（override）该方法，以便检查专属于特定子类的特殊 *Constraints*。值得注意的是，*Constraint* 对象内置了两个布尔控制选项：允许在**动作正在执行期间（in progress）**跳过该约束，或者在**动作正处于模拟推演期间（being simulated）**跳过该约束——这赋予了各类约束子类宝贵的运行期稳定性。举个具体例子：假设我们在 *Dragon Punch*（升龙拳）序列节点上挂了一个 *Distance Constraint*（距离约束），用来阻止 AI 在敌人离得太远时施放升龙拳。假如在序列刚启动起手之后，敌人往后退开导致距离超出了约束阈值，若每帧都强制校验约束，AI 就会立刻半途中断退出升龙拳序列——这往往并不是我们想要的表现；很多时候，让 AI 把这套升龙拳完整打完、哪怕只是挥空没打中敌人，视觉上反而要自然合理得多。只要我们将该距离约束配置为“在动作执行中跳过检查（`skipWhileInProgress = true`）”，就能分毫不差地实现这种流畅的打空收招效果。

> **Listing 8.3.** The behavior tree’s Constraint implementation.
>
> **代码清单 8.3** 行为树的约束（`Constraint`）基类实现。

```cpp
//base class for all jedi ai constraints
// 所有绝地 AI 行为树约束节点的抽象基类（采用侵入式单向链表串联多个约束）
class CJediAiActionConstraint {
public:
    //next constraint in the list
    // 指向挂载于同一 Action 上的下一个约束节点
    CJediAiActionConstraint *nextConstraint;

    //don't check this constraint while in progress
    // 若为 true，则当动作已启动并处于 InProgress 执行中途时跳过此约束检查（防止动作半途硬切）
    bool skipWhileInProgress;

    //don't check this constraint while simulating
    // 若为 true，则在沙盒模拟推演阶段跳过此约束检查
    bool skipWhileSimulating;

    //check our constraint
    // 纯虚接口：基于给定记忆（真实或沙盒）与是否处于模拟态来校验约束是否满足
    virtual EJediAiActionResult checkConstraint(
        const CJediAiMemory &memory,
        const CJediAiAction &action,
        bool simulating) const = 0;
};
```

> Finally, the *Actions* provide our simulation interface. Each *Action* contains a simulation summary object which encapsulates everything that our heuristic function cares about. This summary also contains an `EJediAiActionSimResult` value, which is computed by the heuristic and specifies the desirability of the action. Originally, we used a floating-point number between 0 and 1 to specify this value, but it was very difficult to get stable, predictable results from the heuristic that way. We simplified the result to the values in Listing 8.4.

最后，*Actions* 提供了核心的**模拟接口（simulation interface）**。每一个 *Action* 都配有一个**模拟摘要对象（simulation summary object）**，用来浓缩封装启发式函数所关心的一切核心状态指标。该摘要对象中还包含一个由启发式函数计算得出的 `EJediAiActionSimResult` 枚举值，用以表征该动作的**期望度（desirability，即可取程度）**。在项目早期，我们原本使用的是 `0` 到 `1` 之间的连续浮点数来表示期望度分值，但在实践中发现，用连续浮点数很难让启发式函数产出稳定、可预测的选择结果。最终我们将评估结果简化成了代码清单 8.4 所示的离散枚举档位。

> **Listing 8.4.** The behavior tree’s simulation summary, which the heuristic uses to score an Action’s desirability.
>
> **代码清单 8.4** 行为树的模拟摘要定义，供启发式函数对 `Action` 的期望度进行定级评分。

```cpp
//jedi ai action simulation result
// 绝地 AI 动作模拟评估结果（按从劣到优递增排列的离散语义等级）
// 注：在下文 Listing 8.10 实际启发式源码中，作者还在此基础上进一步细分了 Deadly（致命）与 Safe（微幅安全）档位
enum EJediAiActionSimResult {
    eJediAiActionSimResult_Impossible, // 不可行（约束不满足，无法执行）
    eJediAiActionSimResult_Hurtful,    // 有害（会导致自身受伤或威胁升高）
    eJediAiActionSimResult_Irrelevant, // 无关（对敌我血量与威胁均无实质改变）
    eJediAiActionSimResult_Cosmetic,   // 装饰演出级（无实战收益但有表演/气氛价值的动作，如挑衅、转剑花）
    eJediAiActionSimResult_Beneficial, // 有益（能有效杀伤目标）
    eJediAiActionSimResult_Urgent,     // 紧迫（能大幅化解眼前危险威胁，最高优先级）
    eJediAiActionSimResult_Count       // 枚举计数哨兵
};

//jedi ai action simulation summary data
// 绝地 AI 动作模拟摘要数据结构（用于保存模拟前后的关键状态快照及评估定级结果）
struct SJediAiActionSimSummary {
    EJediAiActionSimResult result;                  // 启发式评估得出的期望度等级
    float selfHitPoints, victimHitPoints, threatLevel; // 自身血量、目标血量与当前综合威胁度快照
};
```

> Now that we have specified all of the pieces of an *Action*, we can bring them all together in the `CJediAiAction` class in Listing 8.5. It provides the standard begin/update/end interface, the simulation interface, and the *Constraint* interface.

至此，我们已经明确了构成一个 *Action* 的全部拼图，现在可以将它们统合到代码清单 8.5 所示的 `CJediAiAction` 抽象基类中了。它完整提供了标准的 `onBegin` / `update` / `onEnd` 执行接口、`simulate` 沙盒模拟接口以及 `checkConstraints` 约束校验接口。

> **Listing 8.5.** The behavior tree’s abstract base Action class.
>
> **代码清单 8.5** 行为树的抽象动作基类 `CJediAiAction`。

```cpp
class CJediAiAction {
public:
    //standard begin/update/end interface
    // 标准行为树节点生命周期接口：启动、每帧更新、结束清理
    virtual EJediAiActionResult onBegin();
    virtual EJediAiActionResult update(float dt) = 0;
    virtual void onEnd();

    //simulate this action on the specified memory object
    // 规划模拟核心接口：在传入的沙盒记忆副本 simMemory 上模拟本动作，并将评估摘要写入 simSummary
    virtual void simulate(
        CJediAiMemory &simMemory,
        SJediAiActionSimSummary &simSummary) = 0;

    //check my constraints
    // 校验挂载在本动作上的所有约束条件（simulating 标识当前是真实运行还是沙盒推演）
    virtual EJediAiActionResult checkConstraints(
        const CJediAiMemory &memory, bool simulating) const;
};
```

> Next, we define a *Composite Action*, the base class of all nodes which are composed of subnodes (e.g., *Sequence* or *Selector*). It is pretty simple, providing a common interface for accessing the list of child nodes (see Listing 8.6).

接下来，我们定义 **复合动作（*Composite Action*）**——它是所有由子节点组合而成的上层节点（例如 *Sequence* 序列节点或 *Selector* 选择节点）的共同基类。它的定义非常简洁，只负责提供访问子节点列表的统一接口（见代码清单 8.6）。

> **Listing 8.6.** The behavior tree’s abstract base Composite Action class.
>
> **代码清单 8.6** 行为树的抽象复合动作基类 `CJediAiActionComposite`。

```cpp
class CJediAiActionComposite : public CJediAiAction {
public:
    //child actions accessors
    // 子动作节点访问接口：按索引获取单个子节点，或获取整个子节点指针表及数量
    CJediAiAction *getAction(int index);
    virtual CJediAiAction **getActionTable(int *count) = 0;
};
```

> Next, let’s look at the *Sequence Action* (see Listing 8.7). It simply runs all of its child *Actions* in sequence, using the method `beginNextAction()`. If any of the actions fail, the *Sequence Action* fails as well. Also, simulating a sequence simulates each of its children, starting with the currently running child if the *Sequence* is currently executing. Each child is simulated using the resultant world state of the previous child’s simulation. After all children have been simulated, the *Sequence* computes its own simulation result from the resultant world state.

下面来看看 **序列动作节点（*Sequence Action*）**（见代码清单 8.7）。在实际执行时，它只是通过 `beginNextAction()` 方法按顺序逐一运行旗下的所有子 *Actions*；只要其中任何一个子动作宣告失败（默认配置下），整个 *Sequence Action* 也就随之失败。而在**模拟推演**一个序列节点时，它会按顺序依次模拟旗下的各个子节点——**如果该 *Sequence* 当前正处于执行中途，则会直接从当前正在运行的那个子节点开始往后模拟**。每一个子节点在模拟时，使用的都是前一个子节点模拟完毕后产出的**结果世界状态（resultant world state）**。当所有子节点都按序推演完毕后，*Sequence* 再基于最终累积演进出的结果世界状态，计算出整个序列自身的模拟评估结果。

> The *Sequence* class provides a few parameters to let you customize how it operates. One thing that you’ll notice is that we encapsulate the parameters into their own object. Encapsulating the parameters this way allows a simple `memset()` to initialize all of the parameter variables, preventing you from forgetting to initialize a new parameter.

*Sequence* 类还提供了一组配置参数，方便你定制它的运行行为。你会注意到一个代码细节：我们将这些配置参数单独封装进了一个内嵌结构体对象（`sequenceParams`）之中。采用这种方式封装参数，让我们只需在构造函数中调用一次简单的 `memset()` 就能把所有参数变量一次性清零初始化，从而彻底杜绝了日后新增参数时忘记编写初始化代码所引发的隐患。

> **Listing 8.7.** The behavior tree Sequence class.
>
> **代码清单 8.7** 行为树的序列节点类 `CJediAiActionSequence`。

```cpp
class CJediAiActionSequence : public CJediAiActionComposite {
public:
    //parameters
    // 独立封装的序列配置参数结构体（便于直接用 memset 一次性安全初始化）
    struct {
        //specify a delay between each action in the Sequence
        // 指定序列中相邻两个子动作之间的间隔延迟时间（秒）
        float timeBetweenActions;

        //allows the Sequence to loop on completion
        // 是否允许序列在全部子动作完成后自动循环重头执行
        bool loop;

        //allows the Sequence to skip over failed actions
        // 是否允许序列直接跳过执行失败的子动作继续往后跑（而不令整个序列失败）
        bool allowActionFailure;

        //specify what action result is considered a failure
        // 在沙盒模拟期，指定低于哪个模拟评级（minFailureResult）即视为子动作在模拟中失败
        EJediAiActionSimResult minFailureResult;
    } sequenceParams;

    //get the next available action in the sequence,
    //starting with the specified index
    // 从指定索引开始，查找并返回序列中下一个可执行（满足约束）的子动作
    virtual CJediAiAction *getNextAction(int &nextActionIndex);

    //begin the next available action in the sequence
    // 启动序列中的下一个可用子动作
    virtual EJediAiActionResult beginNextAction();
};
```

> Next up is the most important part of the behavior tree: the *Selector* (see Listing 8.8). This class is what decides what the AI will or won’t do. The *Selector* does this by calling `selectAction(CJediAiMemory *memory)`, which simulates each of its child behaviors using the provided memory to generate simulation summaries for each. It then calls `compareAndSelectAction()`, which compares these *Action* summaries and selects the *Action* whose summary has the highest result.

接下来登场的是整棵行为树最核心的灵魂组件：**选择节点（*Selector*）**（见代码清单 8.8）。正是这个类全权决定了 AI 接下来究竟要做什么、不做什么。*Selector* 做出决策的流程是：首先调用 `selectAction(CJediAiMemory *memory)`，利用传入的记忆状态分别独立模拟旗下的每一个子行为，为每个子行为生成一份模拟摘要；紧接着调用 `compareAndSelectAction()`，横向比对所有子 *Action* 的模拟摘要，并挑出摘要评估等级最高的那个 *Action* 予以执行。

> **Listing 8.8.** The behavior tree Selector class.
>
> **代码清单 8.8** 行为树的选择节点类 `CJediAiActionSelector`。

```cpp
class CJediAiActionSelector : public CJediAiActionComposite {
public:
    //parameters
    // 独立封装的选择器参数结构体（兼顾性能优化与防抖动控制）
    struct SSelectorParams {
        //specify how often we reselect an action
        // 指定重新运行模拟评估并重选分支的时间频率间隔（避免每帧全树重模拟）
        float selectFrequency;

        //prevents the selected action from being reselected
        // 动作去抖：阻止刚刚执行过的同一个子动作被紧接着连续重复选中
        bool debounceActions;

        //allow hurtful actions to be selected
        // 是否允许在别无他选时挑中模拟评级为负面（如 Hurtful 有害）的子动作
        bool allowNegativeActions;

        //if results are equal, reselect the selected action
        // 若多个候选分支的模拟评级打平，是否优先保持当前正在执行的动作（默认为 true，防同分鬼畜跳变）
        bool ifEqualUseCurrentAction;//default is true
    } selectorParams;

    //simulate each action and select which one is best
    // 对每个候选子动作分别运行沙盒模拟，并选出最优的一个
    virtual CJediAiAction *selectAction(CJediAiMemory *memory);

    //compare action simulation summaries and select one
    // 对比所有候选子动作的模拟摘要，返回最优子动作的下标索引
    virtual int compareAndSelectAction(
        int actionCount, CJediAiAction *const actionTable[]);
};
```

#### 8.2.3 Jedi Simulation ｜ 8.2.3 绝地沙盒模拟与启发式评估

> Now that we’ve defined our behavior tree components, let’s have a look at the planner side of things: the simulation. When we begin simulating an *Action*, we create a summary of the current world state. Then, we modify the world state in the same way that the simulating *Action* actually would if it were executed. For example, when simulating the *SwingSaber Action*, we apply damage to the victim and run the world state simulation forward by the same amount of time that it takes to swing our lightsaber. After the simulation is complete, we create a summary of the resultant world state and compute the desirability of this new state compared to the summary of the initial state (see Listing 8.9). This final summary is passed back to the parent *Action* and will be used by the behavior tree when selecting this *Action* from a set of other *Actions*.

既然行为树一侧的组件已经定义完毕，现在让我们把目光投向规划器那一侧的核心：**沙盒模拟（simulation）**。每当我们开始模拟某个 *Action* 时，首先会为模拟前的当前世界状态创建一份基准摘要。随后，我们会按照“假如该 *Action* 真的付诸执行将会如何改变世界”的完全相同逻辑，在沙盒世界状态副本上施加修改。例如，在模拟 **挥舞光剑动作（*SwingSaber Action*）** 时，我们会对目标施加光剑伤害，并将世界状态的时间轴向前推进与挥出一剑完全相同的持续时长。当沙盒推演完成后，我们再基于推演后的结果世界状态生成最终摘要，并通过将其与初始状态摘要进行对比，计算出这一新状态的期望度等级（见代码清单 8.9）。这份最终摘要会被传回给父级 *Action*，供行为树在众多候选 *Actions* 之间做横向择优选择时使用。

> **Listing 8.9.** This shows how we condense a Jedi Memory object into a Simulation Summary.
>
> **代码清单 8.9** 下面展示了如何将一份 `CJediAiMemory` 记忆对象浓缩提取为模拟摘要（`SJediAiActionSimSummary`），并在模拟前后完成基准初始化与结果定级。

```cpp
//condense the specified memory into a summary
// 从指定的 memory 对象中提取关键指标（自身血量、目标血量、综合威胁度）写入 summary
void setSimSummaryMemoryData(
    SJediAiActionSimSummary &summary,
    const CJediAiMemory &memory);

//initialize a summary from the specified memory
// 【模拟开始前调用】用模拟前的初始记忆初始化摘要快照，默认将结果置为 Impossible（不可行）
void initSimSummary(
    SJediAiActionSimSummary &summary,
    const CJediAiMemory &memory)
{
    summary.result = eJediAiActionSimResult_Impossible;
    setSimSummaryMemoryData(summary, memory);
}

//compute the resultant world state summary
// 【模拟完成后调用】先拿模拟后的 memory 与 summary 中保存的初始快照做对比算出定级结果，再将最新状态同步进 summary
void setSimSummary(
    SJediAiActionSimSummary &summary,
    const CJediAiMemory &memory)
{
    summary.result = computeSimResult(summary, memory);
    setSimSummaryMemoryData(summary, memory);
}
```

> The real meat of this system is the planner heuristic, where we compute the simulation result (see Listing 8.10). This function represents our AI’s current goal. In this case, the Jedi’s only goal was to avoid damage and threats while causing damage to his victim. The heuristic does this by classifying an *Action*’s post-simulation world state as one of the `EJediAiActionSimResult` values (impossible, hurtful, irrelevant, beneficial, etc.).

整套系统真正的重头戏在于计算模拟评估结果的**规划器启发式函数（planner heuristic）**（见代码清单 8.10）。这个函数直接代表了 AI 当前追求的战术目标。在我们的游戏场景中，绝地武士的核心目标非常纯粹：**在规避自身伤害与来袭威胁的前提下，对当前锁定的目标造成杀伤。** 启发式函数通过对比模拟前后的指标变化，将某个 *Action* 模拟后的世界状态归类为某个 `EJediAiActionSimResult` 枚举值（如不可行、有害、无关、有益、紧迫等），从而实现了这一目标导向。

> **Listing 8.10.** The planner heuristic, which computes the simulation result.
>
> **代码清单 8.10** 计算模拟定级结果的规划器核心启发式函数 `computeSimResult`。

```cpp
//determine the result of a simulation by comparing a summary
//of the initial state to the post-simulation state
// 通过对比模拟前的初始状态摘要（summary）与模拟后的结果状态（memory），评定本次模拟的战术价值等级
EJediAiActionSimResult computeSimResult(
    SJediAiActionSimSummary &summary,
    const CJediAiMemory &memory)
{
    //if we are more hurt than before, the action is hurtful
    //if we are dead, the action is deadly
    // 1. 最高优生存判定：如果模拟执行该动作后自身血量比模拟前降低了，说明这招会害自己挨打！
    //    若直接导致自身血量归零死亡，定级为 Deadly（致命）；若仅受伤未死，定级为 Hurtful（有害）
    if (memory.selfState.hitPoints < summary.selfHitPoints) {
        if (memory.selfState.hitPoints <= 0.0f) {
            return eJediAiActionSimResult_Deadly;
        } else {
            return eJediAiActionSimResult_Hurtful;
        }
    //if our threat level increased, the action is hurtful
    // 2. 风险恶化判定：虽然没立刻掉血，但如果动作结束后所受威胁度比之前升高了，同样定级为 Hurtful（有害）
    } else if (memory.threatLevel > summary.threatLevel) {
        return eJediAiActionSimResult_Hurtful;
    //if our threat level decreased, the action is helpful
    //if it decreased by a lot, the action is urgent
    // 3. 避险收益判定：如果动作成功降低了自身所受威胁度，按降幅大小区分：
    //    微幅降低（< 0.05f）定为 Safe（安全），大幅化解威胁（>= 0.05f）定为最高优 Urgent（紧迫）！
    } else if (memory.threatLevel < summary.threatLevel) {
        float d = (summary.threatLevel - memory.threatLevel);
        if (d < 0.05f) {
            return eJediAiActionSimResult_Safe;
        } else {
            return eJediAiActionSimResult_Urgent;
        }
    //if victim was hurt, the action is helpful
    // 4. 进攻收益判定：在自身安全无损的前提下，如果成功让目标血量减少，定级为 Beneficial（有益）
    } else if (memory.victimState->hitPoints < summary.victimHitPoints) {
        return eJediAiActionSimResult_Beneficial;
    }
    //otherwise, the sim was irrelevant
    // 5. 兜底判定：既没掉血/避险，也没伤到目标，定级为 Irrelevant（无关）
    return eJediAiActionSimResult_Irrelevant;
}
```

> Now that we’ve defined how our AI’s simulation result is computed, let’s have a look at how it fits into an actual simulation step: the *SwingSaber Action* (see Listing 8.11).

既然已经定义好了 AI 模拟评估结果的计算逻辑，下面让我们看看它是如何嵌入到一个真实叶节点的模拟步骤中的——以 **挥舞光剑动作（*SwingSaber Action*）** 为例（见代码清单 8.11）。

> **Listing 8.11.** The SwingSaber Action’s simulation method.
>
> **代码清单 8.11** 挥舞光剑动作 `CJediAiActionSwingSaber` 的具体沙盒模拟实现。

```cpp
void CJediAiActionSwingSaber::simulate(
    CJediAiMemory &simMemory,
    SJediAiActionSimSummary &simSummary)
{
    // 1. 记录模拟开始前的初始世界状态基准快照
    initSimSummary(simSummary, simMemory);
    EJediAiActionResult result;

    // 2. 从当前已挥出的剑数（data.swingCount）开始，逐剑模拟剩余连斩次数（支持动作执行中途重评估！）
    for (int i = data.swingCount; i < params.numSwings; ++i)
    {
        //simulate a single swing's duration
        // 将沙盒记忆向前推进挥出一剑所需的耗时（期间敌人移动或来袭子弹命中自己都会被真实推演出来）
        CJediAiMemory::SSimulateParams simParams;
        simMemory.simulate(
            kJediSwingSaberDuration, simParams);

        //apply damage to my target
        // 在沙盒中对当前攻击目标结算一次光剑伤害
        simMemory.simulateDamage(
            simMemory.selfState.saberDamage,
            *simMemory.victimState);

        //if my target is dead, I'm done
        // 若目标在沙盒中已经死亡，提前结束后续挥剑推演
        if (simMemory.victimState->hitPoints <= 0.0f)
            break;
    }

    // 3. 对比模拟后状态与初始快照，通过启发式算出本招的期望度定级并更新摘要
    setSimSummary(simSummary, simMemory);
}
```

---

### 8.3 Now Let’s Throw in a Few Monkey Wrenches … ｜ 8.3 现在，让我们往系统里扔几把“搞事的扳手”（需求突变实战考验）……

> Game development is an iterative process, and your system will change many times between conception and final product. Even when your system isn’t being redesigned, design changes in other systems can change how your implementation behaves. So, it is imperative that our system handles these changes well. As we discussed earlier, the whole point of our hybrid system is to provide flexibility to handle these changes with as few changes as possible. So let’s see how well it does by looking at some design changes from *Kinect Star Wars*™.

游戏开发是一个不断迭代演进的过程，从最初的概念原型到最终压盘上市，你的系统注定要经历无数次修改。哪怕你负责的 AI 系统本身没有被重新设计，其他外围系统的策划变更也照样会改变你现有代码的行为表现。因此，我们的系统必须具备优雅应对各种需求变更的能力。正如前文所言，我们构建这套混合系统的全部初衷，就是要提供足够的弹性，以尽可能少的代码改动来化解层出不穷的设计变更。那么它在实际战场上的表现究竟如何呢？让我们通过《Kinect 星球大战》研发过程中真实发生的几次策划半途改需求案例来检验一番。

#### 8.3.1 Jedi Skill Level ｜ 8.3.1 实战考验一：绝地武士的战力技能等级

> *Kinect Star Wars*™ featured three different types of Jedi: Master Jedi, low-level Padawan Jedi, and the second player Jedi. Originally, these were all implemented using the same design. Later, the design team added the caveat that each Jedi should have a skill level to specify how competent he was at combat. This would allow us to make a Master Jedi, like Mavra Zane, more capable in a fight than your Jedi buddy or the other Padawan Jedi in the game.

《Kinect 星球大战》中登场了三种不同定位的绝地武士：绝地大师（Master Jedi）、低阶绝地学徒（Padawan Jedi），以及供二号玩家扮演/搭档的绝地武士。起初，这三类角色完全共用同一套 AI 设计实现。然而到了开发中后期，策划团队追加了一项新需求：每位绝地武士都应该拥有一个**技能等级（skill level）**属性，用来体现其战斗实力的高低。这样就能让像玛芙拉·赞恩（Mavra Zane）这样的绝地大师在实战中表现得比你的绝地同伴或其他低阶学徒强悍得多。

> We implemented this by having the skill level specify how quickly the Jedi could defeat each enemy type. This allowed Mavra to dispatch enemies quickly, while the Padawan Jedi took much longer. To make this work, we added a `victimTimer` member to our world state to track how much time had elapsed since we acquired our current victim. Then, we added a statement to the heuristic to discourage killing the victim before timer specified by the current skill level had expired (see Listing 8.10).

我们是这样落地这一需求的：让技能等级直接决定该绝地武士击败各类敌人所需的最短交战时长——如此一来，玛芙拉大师就能干脆利落地迅速解决战斗，而绝地学徒则需要和敌人周旋缠斗久得多。为了实现这一效果，我们只在世界状态（`CJediAiMemory`）中新增了一个 `victimTimer` 成员变量，用来记录自锁定当前目标以来已经过去了多长时间；随后，我们在全局启发式函数（见代码清单 8.10）里仅仅加了一句判断：**在当前技能等级所规定的交战计时器走完之前，降低一切会直接杀死目标的动作评分**。

> That was it. We didn’t have to change any behavior tree *Actions* or simulation code. The heuristic was already aware if a given action would kill the victim, because we were simulating each action instead of hard-coding the selection logic into the selectors. So the planner held up its end of the bargain, allowing us to change goals without modifying any *Actions*.

**仅此而已，全部搞定！** 我们没有修改行为树里的任何一个 *Action* 节点，也没有改动任何一行动作模拟代码。因为我们原本就是对每个动作进行前向沙盒模拟、而非把选择逻辑硬编码死在各个 `Selector` 里的，所以启发式函数天生就能预知某一个候选动作执行后会不会砍死目标。在这场考验中，“规划器那一半基因”完美兑现了它的承诺——**让我们在不动任何底层动作（*Actions*）的前提下，轻松改变了 AI 的全局行为目标。**

#### 8.3.2 Jedi Mistakes ｜ 8.3.2 实战考验二：让绝地武士故意“犯错”与反面教学

> Another wrinkle that arose was the idea of mistakes. It isn’t realistic for the Jedi to always defeat their enemies; they should sometimes fail. Also, the designers wanted the Jedi AI to demonstrate what not to do against various enemy types. However, our entire system is built on the idea that the Jedi will choose the **best** option. We could make a custom selector that chooses the worst option instead of the best option, but it would still return a negative simulation result to its parent, which would then not select it to run.

开发途中冒出来的另一道棘手难题是 **“犯错（mistakes）”** 机制。让绝地武士同伴在战场上永远算无遗策地击败所有敌人并不真实，他们有时也应该失手受挫；不仅如此，策划还希望让友方绝地 AI 充当“反面教材”，向玩家直观演示面对某些特殊敌人类型时**不该怎么做**。然而，我们整套系统的根基恰恰建立在“绝地武士永远会挑选**最优（best）**选项”这一前提之上！假如我们特制一个专门挑最差选项而非最优选项的反向选择器（custom selector），它选出最差动作后，向上层父节点汇报的依然会是一个负面的模拟评估结果（如 `Hurtful` 或 `Irrelevant`），结果它的父节点转身就会把这个分支淘汰掉，根本不会选中它去运行！

> At first this seemed like a flaw in the system, until we thought about what defines a “mistake.” Obviously, the Jedi will always *try* to choose the best *Action* available. But what if they made a miscalculation and chose an *Action* which actually was hurtful? This would pass correctly back up the behavior tree and the hurtful *Action* would then be chosen. In order to create this miscalculation, we needed to insert incorrect information into the simulation step for any *Action*. Rather than add these special cases to each *Action*, we added a special *Action* called a *FakeSim*. The *FakeSim Action* is a special type of *Composite Action* called a *decorator*, which wraps another *Action* to add extra functionality to it. The *FakeSim* was responsible for adding incorrect information to the wrapped *Action*’s simulation step by modifying the world state directly. For example, there are some enemies that have a shield which makes them invulnerable to lightsaber attacks. If we want a Jedi to attack the enemy to demonstrate that the enemy is invulnerable while the shield is up, we can wrap the *SwingSaber Action* with a *FakeSim Decorator* which lowers the victim’s shield during the simulation step. Then, the *SwingSaber* simulation will think that the Jedi can damage the enemy and give it a good simulation result. This would allow *SwingSaber* to be chosen, even though it won’t actually be beneficial.

乍看之下，这似乎是整套架构的一个先天缺陷——直到我们静下心来思考：**究竟什么才叫“犯错”？** 显而易见，绝地武士在主观意愿上永远都在**试图（*try*）**挑选当下最好的 *Action*；但**假如他发生了误判（miscalculation），误以为某个实际上有害或无效的 *Action* 是个好主意呢？** 这样一来，这份“虚假的高分好评”就会顺畅地沿着行为树一路向上传递，最终让那个有害或无效的 *Action* 顺理成章地被选中执行！为了制造这种主观误判，我们需要在任意指定 *Action* 的沙盒模拟步骤中注入错误的情报信息。我们没有去污染每一个具体 *Action* 类来硬塞这些特例逻辑，而是新增了一个名为 **`FakeSim`（伪模拟）** 的特殊 *Action*。*FakeSim Action* 属于一种特殊的复合动作节点——**装饰器（*decorator*）**，它包裹在另一个子 *Action* 外面以赋予其额外功能。*FakeSim* 的职责，就是在调用被包裹子 *Action* 的模拟步骤时，直接修改传入的沙盒世界状态副本以注入错误认知。举个例子：游戏里有一种带有能量护盾的敌人，当护盾开启时对光剑攻击完全无敌免疫。如果我们希望某位绝地武士故意挥光剑去砍这种敌人，以此向玩家示范“护盾开启时光剑砍不动他”，我们只需用一个 *FakeSim Decorator* 把 *SwingSaber Action* 包裹起来，让 *FakeSim* **仅在沙盒模拟阶段偷偷把目标的护盾设为关闭状态**。于是，*SwingSaber* 在模拟推演时就会误以为绝地武士这一剑能砍伤敌人，从而给出一个漂亮的正面模拟评级（`Beneficial`）。这就使得 *SwingSaber* 能够顺利中标被选中执行——尽管在真实世界中砍上去其实毫无收益！

> This ended up being a great way to handle this design requirement. It allows us to insert specific mistakes anywhere in the system without modifying any of the *Action* classes. And it allows us to avoid writing special case code to handle inserting these mistakes. We simply insert a bit of incorrect domain knowledge into the system, which reflects how people make mistakes in real life. So the behavior tree held up its end of the bargain, allowing us to easily design very specific *Action* sequences that the planner couldn’t handle on its own.

实践证明，这是解决此类策划需求的一种绝妙方案。它允许我们在行为树的任意位置精准插入特定的失误行为，却无需修改任何一个原有 *Action* 类的代码，也无需编写丑陋的特判分支代码来硬塞失误逻辑。我们仅仅是往系统的沙盒推演里注入了一点点“错误的领域认知”，而这恰恰如实映射了现实生活中人类犯错的真实机理。在这场考验中，“行为树那一半基因”同样完美兑现了它的承诺——**让我们能够轻而易举地编排出纯规划器凭一己之力根本无法处理的特定动作序列。**

---

### 8.4 Conclusion ｜ 8.4 总结

> We’ve discussed some of the strengths and weakness with both behavior trees and planners. Behavior trees are great at allowing designers to define exactly what an AI *can* do, and planners are great at allowing designers to easily specify what an AI *should* do. And we’ve discussed how we can utilize a hybrid approach to realize the strengths of both approaches. Finally, we looked at how this system was used in *Kinect Star Wars*™ to create the Jedi AI. This approach provides designers with all of the control of a behavior tree and all of the durability and flexibility of a planner, allowing it to handle design changes smoothly and with few changes to the code. And that is really the whole point.

本文深入探讨了行为树与规划器各自的优缺点：行为树极擅于让策划精确定义 **AI 能做什么（what an AI *can* do）**，而规划器则极擅于让策划轻松指定 **AI 应该做什么（what an AI *should* do）**。随后，我们阐述了如何利用一种混合架构将这两种方法的优势融于一体，并结合《Kinect 星球大战》（*Kinect Star Wars*™）中绝地武士 AI 的真实工业级源码剖析了该系统的具体落地实践。这套混合方案既赋予了策划如行为树般十足的招式控制力，又兼具了如规划器般强大的抗变更韧性与灵活性，使整个系统能够以极少的代码改动从容应对高频迭代的设计变更——而这，正是我们架构设计的全部意义所在。

---

> [!NOTE]
> **原书章节完结说明**：原书第 8 章正文至此（第 111 页 `8.4 Conclusion` 末尾）完整结束，原书本章未附独立参考文献（References）小节。配套完整 C++ 示例工程源码可由文首官方链接 `GameAIPro_Ch8.zip` 获取。
