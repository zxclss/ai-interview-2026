# [Vol.1 Ch.12] 通过实例探索 HTN 规划器（Exploring HTN Planners through Example）

> **原书出处**：*Game AI Pro: Collected Wisdom of Game AI Professionals* (Volume 1, Chapter 12, pp. 149–167)  
> **作者**：Troy Humphreys（High Moon Studios，《变形金刚：塞伯坦的陨落》AI 架构师）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter12_Exploring_HTN_Planners_through_Example.pdf)  
> **工程延伸**：本章正是如今 Unity 社区主流开源框架 **Fluid HTN** 以及 Unreal Engine 热门插件 **HTN Planner** 的直接架构蓝本。

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段啃英文，**只需读完本部分（约 8 分钟）**，即可完整掌握工业级前向分解 HTN 规划器的底层数据结构、核心算法伪代码，以及实战开发中最容易踩的 **5 个隐蔽深坑与标准解法**。

### 1. 为什么要用 HTN？（HTN vs 行为树 vs GOAP）

在《变形金刚：塞伯坦之战》中，High Moon Studios 最初使用的是 **GOAP（目标导向动作规划）**，而在续作《变形金刚：塞伯坦的陨落》中全面转向了 **全序前向分解 HTN（Total-Order Forward Decomposition HTN）**，原因在于它同时兼具了**行为树的结构可控性**与**规划器的未来推演能力**：

| 对比维度 | 行为树（Behavior Tree） | GOAP / STRIPS（反向规划器） | 前向分解 HTN（本章架构） |
| :--- | :--- | :--- | :--- |
| **核心思维方式** | 从根节点按优先级逐帧检查**当前时刻**条件 | 从期望目标状态**反向搜索（Backward）**回当前状态 | 从高层复合任务出发，沿**前向时间轴（Forward）**递归拆解为原子动作序列 |
| **能否推演未来** | ❌ 不能，节点只看当下状态，不知道前一步动作会带来什么后果 | ✅ 能，按动作前置条件与效果反向拼接路径 | ✅ 能，在沙盒世界状态副本上逐步模拟动作 `Effects`，基于未来状态决定后续动作 |
| **策划控制力** | ⭐⭐⭐ 极强，层级直观 | ⭐ 较弱，容易涌现出策划意料之外的怪异组合 | ⭐⭐⭐ 极强，任务树（Domain）完全契合人类拆解任务的直觉 |
| **运行期搜索开销** | 极低（无规划搜索） | 较高（需 A\*/Dijkstra 代价排序，且**必须搜完整条链**才知道第一步做什么） | **极快**（按复合任务的方法条件整枝剪掉无效子树，**无需代价排序**，且支持只规划前几步的**局部规划**） |

---

### 2. HTN 的四大积木与系统运行闭环

```mermaid
flowchart LR
    Env["外部游戏世界\n(玩家移动 / 伤害 / 地形)"] --> Sensors["分帧感知器\n(Sensors)"]
    Sensors -- "编码写入" --> WS["世界状态\n(World State: vector&lt;byte&gt;)"]
    WS -- "拷贝沙盒副本 WorkingWS" --> Planner["HTN 规划器\n(Forward DFS + 回溯栈)"]
    Domain["HTN 域 (Domain)\n复合任务 Compound + 原子任务 Primitive"] --> Planner
    Planner -- "输出原子任务序列" --> Plan["当前计划\n(Plan)"]
    Plan --> Runner["计划执行器\n(Plan Runner)"]
    Runner -- "驱动底层引擎 Operator" --> Env
    Runner -- "每步成功完成后写入 Effects" --> WS
```

1. **世界状态（World State）—— 极简决策向量**
   - 本质是一个用 `enum` 作下标的紧凑数组（如 `vector<byte> CurrentWorldState`），每个槽位存放布尔值或离散枚举。
   - **黄金法则**：不要把整个游戏世界塞进去，**只存决策必需的抽象粒度**！例如不需要存与敌人的精确浮点距离 `13.47m`，只需存枚举 `MeleeRange / ViewRange / OutOfRange`。
2. **感知器（Sensors）—— 外部变化的翻译官**
   - 规划器自己知道“我跑向敌人会改变自身位置”，但不知道“玩家自己跑开了”。分帧切片（Time-sliced）运行的视觉、听觉、距离、血量感知器负责观测外部世界，把变化翻译写入 `World State`。
3. **原子任务（Primitive Tasks）—— 计划的最小落地单元**
   - 最终输出的计划（Plan）**100% 由原子任务组成**。每个原子任务包含三部分：
     - **`Preconditions`（前置条件，可选但强烈推荐）**：把执行硬性门槛收拢在原子任务自身，避免在上层多个复合任务里重复写条件引发漏检 Bug。
     - **`Operator`（底层算子）**：真正调用引擎寻路或播动画的原子动作。**精妙之处在于算子复用**：例如 `SprintToEnemy`（冲刺追敌）和 `WalkToNextBridge`（慢走巡桥）底层调用同一个 `NavigateTo` 算子，但在 HTN 语义层赋予不同的参数与不同的 `Effects`（冲刺导致 `WsIsTired = true`，巡桥导致 `WsBored += 1`）。
     - **`Effects`（状态效果）**：描述该动作成功后如何修改 `World State`——这正是 HTN 能在脑海中“推演未来”的根基。
4. **复合任务（Compound Tasks）与域（Domain）—— 纯粹的层级分解容器**
   - 复合任务代表“有多种实现途径的高层目标”（如 `AttackEnemy`：有树干就冲过去砸；没树干就搬石头砸）。
   - 它内部包含按**从高到低优先级排列**的若干 **方法（Method = 条件 Conditions + 子任务列表 Subtasks）**，子任务里可以继续嵌套复合任务或原子任务。
   - **注意**：复合任务在计划**执行期不运行任何代码**，它只是规划期用于剪枝和展开的静态结构容器。整棵任务层级树合称 **HTN Domain**。

---

### 3. 核心算法：前向深度优先分解（Planner）与动态校验执行（Plan Runner）

#### （1）何时触发重新规划（Re-plan）？
满足以下任一条件时触发：① 当前计划全部执行完，或当前执行的算子宣告失败；② NPC 当前没有计划；③ 外部感知器（Sensor）修改了 `World State`。

#### （2）规划器搜索与回溯算法（DFS + 快照栈回滚）
1. **初始化**：复制一份沙盒状态 `WorkingWS = CurrentWorldState`（规划全程只改沙盒，绝不污染真实状态）；把根复合任务（如 `BeTrunkThumper`）压入待处理栈 `TasksToProcess`。
2. **循环弹栈分解**（直到 `TasksToProcess` 为空）：
   - **若弹出的是复合任务**：基于**当前 `WorkingWS`** 按序查找第一个条件满足的 `Method`。
     - 找到：将当前分解快照（`TasksToProcess`、`FinalPlan`、当前复合任务及所选 Method）压入回溯历史栈 `DecompHistory`，再把该 Method 的 `Subtasks` 压入 `TasksToProcess` 栈顶；
     - 没找到：调用 `RestoreToLastDecomposedTask()` 从 `DecompHistory` 弹栈回滚到上一个复合任务，尝试它的下一个备选 Method（若退无可退则宣告无可用计划）。
   - **若弹出的是原子任务**：基于**当前 `WorkingWS`** 检查其 `Preconditions`。
     - 满足：**假定该任务必然成功，立即将其 `Effects` 应用到 `WorkingWS`**（让后续待分解任务看到“执行完这一步之后的未来世界”！），并将该原子任务推入 `FinalPlan` 尾部；
     - 不满足：同样触发 `RestoreToLastDecomposedTask()` 回滚。

#### （3）计划执行器（Plan Runner）与前瞻校验（Plan Validation）
- 按顺序逐个执行 `FinalPlan` 中原子任务的 `Operator`；每当一个任务**真正执行成功**时，才把它的 `Effects` 写入真实的 `World State`。
- **前瞻持续校验**：执行过程中，每帧同样用一份临时工作状态，按序模拟检验“当前正在跑的任务 + 后面还没跑到的剩余任务”的前置条件（每验过一步就把它的 `Effects` 叠加上去供下一步验证）。只要链条上任意一环因外部环境剧变而失效，立刻中止计划并重规划。

---

### 4. 实战必踩的 5 大深坑与大师级解法（全章最高价值精华！）

#### 技巧 1：用“任务递归（Recursion）”优雅实现资源耗尽与补给闭环
- **场景**：巨魔手里的树干敲 3 下就会碎（`WsTrunkHealth` 每次 `-1`），碎了以后必须去找棵新树拔出来再继续打。
- **做法**：在 `AttackEnemy` 复合任务中：
  - `Method 0`（条件 `WsTrunkHealth > 0`）：`[NavigateToEnemy(), DoTrunkSlam()]`
  - `Method 1`（兜底 `true`）：`[FindTrunk(), NavigateToTrunk(), UprootTrunk(), AttackEnemy()]`（末尾**递归调用自己**！）
- **为什么不会死循环？** 因为 `UprootTrunk` 的 `Effects` 在沙盒 `WorkingWS` 里把 `WsTrunkHealth` 重置为了 `3`！当规划器紧接着展开末尾递归的 `AttackEnemy()` 时，直接命中 `Method 0`，一次性拼出完整的五连动作计划：`找树 → 走过去 → 拔树 → 走向敌人 → 树干猛砸`！

#### 技巧 2：用“预期效果（`Expected Effects`）”打通外部感知器断层
- **痛点**：策划希望巨魔丢失玩家视野后（`WsHasSeenEnemyRecently == true`），先走到玩家最后现身位置 `NavToLastEnemyLoc()`，一旦重新看到玩家就播一个震慑咆哮 `RegainLOSRoar()`（前置条件：`WsCanSeeEnemy == true`）。但**规划阶段巨魔还没走过去，视觉感知器不可能提前把 `WsCanSeeEnemy` 设为 `true`**，导致规划器在推演到 `RegainLOSRoar` 时必定校验失败并放弃整条分支！
- **解法**：给原子任务引入 **`ExpectedEffects`（预期效果）**——它**只在规划推演期（Planning）和计划持续校验期（Plan Validation）被应用到沙盒状态**，而任务实际执行完时**绝不写入真实世界状态**（真实状态仍交由视觉感知器去更新）。给 `NavToLastEnemyLoc` 加上 `ExpectedEffects [WsCanSeeEnemy = true]`，规划器就能顺畅地基于“假设走过去就能看见他”继续往后规划；万一真走过去还是没看见，真实 `WsCanSeeEnemy` 仍为 `false`，下一步 `RegainLOSRoar` 前置条件失败自动触发重规划，逻辑天衣无缝！

#### 技巧 3：用 `MTR（方法遍历记录）` 做高优先级打断 + 严防“吞掉攻击后摇硬直”（超级易踩 Bug！）
- **痛点 A（如何比较新旧计划谁优先级更高）**：计划拍平后只剩一串原子任务，不知道当初走的是高优先级分支还是保底分支。如果不加区分只要世界状态一变就换新计划，巨魔刚砸完地面正在播 `RecoveryRoar`（收招咆哮硬直），因为砸地写入了 `AttackedRecently = true` 导致第一分支进不去，重规划会立刻切去保底分支“捡石头扔”，硬生生把收招硬直切断！
- **解法 A（Method Traversal Record, MTR）**：在分解复合任务时，顺手把沿途每个复合任务选中的 `Method` 序号记成数组（例如选了第 0 个分支下的第 1 个子分支，MTR 就是 `[0, 1]`，优先级高于 `[1]`，低于 `[0, 0]`）。重规划时，**只有新计划的 MTR 优先级高于或等于当前计划时才允许打断**（甚至可以在搜索时直接拿着当前 MTR 剪掉所有序号更大的低优先级分支以提速）。
- **痛点 B（MTR 引入后的连招“吞后摇”隐蔽 Bug）**：策划设计“普通砸地 3 次攒满 `WsPowerUp == 3` 后可放高优先级大招旋风斩 `DoWhirlwind`”，每次普通砸地序列是 `[DoTrunkSlam(), DoRecovery()]`。结果第 3 次 `DoTrunkSlam` 刚播完、`Effects` 把 `WsPowerUp` 加到 `3` 的瞬间，如果触发重规划，高优先级的旋风斩会**直接抢占并取消掉还没播的 `DoRecovery()` 硬直动画**，变成无后摇秒接大招！
- **两层根治方案**：
  1. **机制层**：原子任务自身成功完成并写入 `Effects` 时，**不要触发重规划**（因为原计划本来就是算准了这些 `Effects` 才生成出来的）。
  2. **建模层（最关键！）**：即便屏蔽了自身触发，如果在播 `DoRecovery` 期间恰好有外部感知器变化触发了重规划，旋风斩照样会吞掉后摇！不要为了省事把后摇跟攻击合死成一段动画（会毁掉动作复用性），正确的做法是在世界状态里**显式表达“为什么需要后摇”**：让 `DoTrunkSlam` 产生 `WsIsTired = true`，给旋风斩加上前置条件 `WsIsTired == false`，再让 `DoRecovery` 负责把 `WsIsTired` 恢复为 `false`。任何时候遇到离奇打断 Bug，先问自己：**是不是漏建了一个解释行为因果的世界状态？**

#### 技巧 4：并发行为（如“边追击移动，边举臂挡子弹”）的架构选型
- **方案 1（拆成上半身/下半身两个 Domain + 两个 Planner，靠 `Navigating` 状态同步）**：能跑通，但**作者强烈劝退**——双倍规划开销、跨规划器状态同步极难维护、查 Bug 会让同事崩溃。
- **方案 2（单 Planner + 后台异步导航 —— 强烈推荐）**：不要让 `NavigateToEnemy` 阻塞占着 Plan Runner 直到走到终点！改为让 `NavigateToEnemy` **只向后台寻路移动系统发一个启动指令就立刻返回成功**，同时把 `Effects` 设为 `Navigating = true`（由传感器持续更新距离并在到达时清零）。这样在跑路全过程中，唯一的 HTN 规划器完全空闲，随时可以根据被远程击中状态规划执行 `GuardFaceWithArm`（举臂护脸）！

#### 技巧 5：局部规划（`Partial Plans`）—— 别去规划太遥远的未来
- **核心思想**：得益于前向分解，面对耗时很长的动作（尤其是远距离移动），中途世界状态大概率已经变了，把移动到达后的整套动作全规划出来纯属浪费 CPU。
- **为什么不要搞“按预估耗时自动截断”？** 如果给每个原子任务标一个时间，让规划器自动在超出时间阈值处截断，会导致**被截断在后面的动作前置条件（如 `DoTrunkSlam` 要求 `WsStamina > 0`）根本没机会校验**——结果巨魔明明体力为 0 根本砸不了人，却还是傻乎乎冲了过去；而且截断后续接时无法回滚已经执行掉的前半截错误动作。
- **最佳实践**：直接在编写 Domain 时**手动显式拆分局部计划**——把“远距离追击”拆成独立的高优先级 Method（条件：`看见敌人 && 距离 > 近战范围`，子任务只放 `[NavigateToEnemy()]`），走近之后自然落入下一个 Method `[DoTrunkSlam()]`（或者直接使用技巧 4 的异步后台导航，它天然就是局部规划）。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Hierarchical Task Network (HTN)** | 分层任务网络 | 将高层抽象任务层层递归分解为可执行原子任务序列的规划架构 |
| **Total-order forward decomposition planner** | 全序前向分解规划器 | 从当前世界状态出发、按严格先后执行顺序向前推演分解任务的 HTN 规划器 |
| **HTN Domain** | HTN 域（任务域） | 描述某类 NPC 全部行为逻辑的完整复合任务与原子任务层级树 |
| **World State / Working World State** | 世界状态 / 工作世界状态 | 描述决策所需属性的状态数组；规划时拷贝一份“工作副本”用于在内存沙盒中推演未来 |
| **Compound Task** | 复合任务 | 含多种实现方式的高层任务容器，由若干按优先级排列的 Method 组成，运行期不执行代码 |
| **Method** | 方法（分解分支） | 完成某个复合任务的一种具体途径，包含“触发条件（Conditions）”与“子任务列表（Subtasks）” |
| **Primitive Task** | 原子任务（基本任务） | 不可再分的最小任务单元，由前置条件（Preconditions）、算子（Operator）和效果（Effects）组成 |
| **Operator** | 算子（执行器） | 真正驱动游戏引擎底层（如寻路、播放动画）的具体原子操作接口 |
| **Preconditions / Effects / Expected Effects** | 前置条件 / 效果 / 预期效果 | 任务执行前需满足的条件 / 成功后对世界状态的修改 / **仅在规划与校验期生效**的假设外部状态变化 |
| **Plan / Plan Runner / Plan Validation** | 计划 / 计划执行器 / 计划校验 | 规划输出的原子任务序列 / 负责按序驱动算子的组件 / 执行期持续模拟检查后续任务条件是否仍成立 |
| **Method Traversal Record (MTR)** | 方法遍历记录 | 记录生成某个计划时沿途每个复合任务所选 Method 下标的数组，用于衡量计划优先级与剪枝 |
| **Partial Plan / Partial Planning** | 局部计划 / 局部规划 | 不一次性将长耗时计划彻底展开到底，只先规划并执行眼前阶段以提升性能与响应性的技术 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 149–167 页）保持 **100% 逐段、逐代码块、逐图 1:1 严格对应**，无任何缩写或删减。英文原文置于引用块中，紧随其后为中文精译与代码注释。

---

### 12.1 Introduction ｜ 12.1 引言

> As programmers we may find ourselves perpetually looking for that “better solution” to whatever problems we’ve encountered—better performance, maintainability, or usability. It’s only after we implement those solutions that we understand some of the nuances that come with them. Often, these nuances might be the deciding factor in what solution we go with.

作为程序员，面对遇到的各种问题，我们常常会发现自己总在永无止境地寻找那个“更好的解决方案”——追求更高的性能、更好的可维护性，或是更强的易用性。然而，往往只有亲手把这些方案实现出来之后，我们才会真正体会到伴随它们而来的种种微妙细节（nuances）。很多时候，恰恰是这些微妙的细节，成了决定我们最终采用哪种方案的关键因素。

> In AI development, a common problem to solve is behavior selection. There are many solutions to this problem, such as finite-state machines, behavior trees, utility-based selection, neural networks, and planners. This article aims to explore the nuances of a type of planner called hierarchical task networks (HTN) by using real world examples that one can run into during development.

在游戏 AI 开发中，一个需要解决的经典核心问题是**行为选择（behavior selection）**。针对这一问题业界有许多解决方案，例如有限状态机（FSM）、行为树（BT）、基于效用的选择（utility-based selection）、神经网络以及规划器（planners）。本文旨在通过实际项目开发中经常会碰到的真实案例，深入剖析一种名为**分层任务网络（Hierarchical Task Networks，简称 HTN）**的规划器背后的精妙细节。

> Planning architectures such as HTN take a problem as input and supply a series of steps that solves it. In HTN terms, the series of steps is called a plan. What makes hierarchical task networks unique to other planners is that it allows us to represent the problem as a very high level task, and through its planning process, recursively breaks this task into smaller tasks. When this process is completed, we are left with a series of atomic tasks that represent a plan. Breaking up high level tasks into smaller ones is a very natural way of solving many sorts of problems. In our case, the problem is simply “figuring out what to do.” With a high degree of modularity and fast run time execution, HTNs make an attractive choice as a solution. For those of you that are familiar with behavior trees, these benefits might also seem familiar. Unlike behavior trees, however, HTN planners can reason about the effects of possible actions. This ability to reason about the future allows HTN planners to be incredibly expressive in how they describe behavior.

像 HTN 这样的规划架构，会将一个待解决的问题作为输入，并输出求解该问题的一系列步骤。用 HTN 的术语来说，这一系列步骤就称为一个**计划（plan）**。分层任务网络之所以在其他规划器中独树一帜，在于它允许我们将问题表示为一个非常高层的任务，并通过规划过程，递归地将这个高层任务拆解为越来越小的子任务。当拆解过程结束时，留下的就是一串代表最终计划的原子任务（atomic tasks）。把高层大任务拆分成小任务，是人类解决各类问题时非常自然的一种思维方式。而在我们的游戏 AI 场景里，要解决的问题其实就是“弄清楚接下来该干什么”。凭借高度的模块化特性与极快的运行期执行速度，HTN 成为了一个极具吸引力的解决方案。对于熟悉行为树的读者来说，这些优点听起来或许很眼熟。但**与行为树不同的是，HTN 规划器能够推理潜在动作所产生的后果（effects）**。这种**对未来进行推理（reason about the future）**的能力，使得 HTN 规划器在描述角色行为时拥有极其强大的表达力。

> There have been many different systems used for HTN planning [Erol 95]. The system we will be exploring is the system that we used on *Transformers: Fall of Cybertron* [HighMoon 12], which is based on a total-order forward decomposition planner. The following example will walk through some of the challenges we faced and the benefits we received during development by using a simplified, fictional example.

历史上出现过许多不同流派的 HTN 规划系统 [Erol 95]。本文所要探讨的，是我们在《变形金刚：塞伯坦的陨落》（*Transformers: Fall of Cybertron*）[HighMoon 12] 中实际使用的那套系统，它基于一种**全序前向分解规划器（total-order forward decomposition planner）**。接下来，我们将通过一个简化虚构的实例，带你一步步走过我们在实际研发中遇到的挑战以及从中收获的益处。

> For our example, we will use a troll NPC called a “Trunk Thumper.” The designer’s initial description is that he’s a big, nasty, lumbering troll that patrols its numerous bridges and attacks passing enemies with a large tree trunk. And just like development in the real world, this design is bound to change.

在本文的示例中，我们将设计一个名叫 **“树干猛击者”（Trunk Thumper）** 的巨魔 NPC。策划最初对它的设定是：一只体型庞大、凶狠笨重的巨魔，平日里在它的多座桥梁之间巡逻，并用一根粗大的树干猛砸路过的敌人。而正如真实的游戏开发过程一样，这个策划需求在后面注定会不断发生变更。

---

### 12.2 Building Blocks of HTN ｜ 12.2 HTN 的基本构成要素

> Before building the behavior for our Trunk Thumper, it’s important to go over the basic building blocks of hierarchical task networks so you can get an idea of how it all works. An NPC, in our case the Trunk Thumper, has a planner that uses a domain and world state to build a sequence of tasks called a plan. This plan will be run by the Trunk Thumper’s plan runner. The world state is updated by the NPC’s sensors and by the successfully completed tasks executed by the plan runner. A diagram of the system is Figure 12.1.

在动手为“树干猛击者”编写行为之前，有必要先梳理一下分层任务网络的基本构成要素，以便你对整个系统的运作机制建立整体认识。一个 NPC（在我们例子中就是这只树干猛击者）拥有一个**规划器（planner）**，规划器利用**域（domain）**和**世界状态（world state）**来构建出一串被称为**计划（plan）**的任务序列。随后，这个计划会交由该巨魔的**计划执行器（plan runner）**来运行。而世界状态则由两方面共同更新：一是 NPC 的**感知器（sensors）**，二是计划执行器成功执行完毕的各个任务。整个系统的架构如图 12.1 所示。

![Figure 12.1: Overview of the HTN system.](../images/01-fig12-1-htn-overview.png)
*图 12.1：HTN 系统整体架构概览（Sensors 感知器与 Plan Runner 计划执行器共同更新 World State 世界状态；Planner 规划器读取 World State 与 HTN Domain 任务域，生成 Plan 计划交由 Plan Runner 执行）。*

#### 12.2.1 The World State ｜ 12.2.1 世界状态

> Like any type of behavior algorithm, hierarchical task networks need some type of knowledge representation that describes the current problem space. In the case of our Trunk Thumper, this would be a representation that describes what our troll knows about the world and himself in it. Other types of behavior algorithms might query the actual state of different objects in the world. For example, query an object’s location or their health. But with HTN, this information needs to be encoded into something it can understand, called the world state. The world state is essentially a vector of properties that describe what our HTN is going to reason about. Here is some simple pseudocode.

和任何类型的行为决策算法一样，分层任务网络也需要某种形式的知识表示（knowledge representation）来描述当前的问题空间。对于“树干猛击者”而言，这就是对“巨魔所知晓的外部世界以及它自身在世界中的状态”的一种数据结构表示。其他类型的行为算法可能会在判断时直接去查询游戏世界里各个对象的真实状态（例如直接查询某个对象的位置坐标或生命值）。但在 HTN 中，这些信息需要被编码成规划器能够理解的统一格式，即**世界状态（world state）**。从本质上讲，世界状态就是一个属性向量（vector of properties），用来描述我们的 HTN 规划器在推理时所关心的一切信息。下面是一段简单的伪代码：

```cpp
// 定义 HTN 世界状态中需要追踪的属性枚举（作为数组的索引下标）
enum EHtnWorldStateProperties
{
    WsEnemyRange, // 敌人所处的距离区间
    WsHealth,     // 自身生命值状态
    WsIsTired,    // 自身是否处于疲劳状态
    …
};

// 将连续距离抽象为决策所需的离散枚举区间
enum EEnemyRange
{
    MeleeRange,   // 近战范围
    ViewRange,    // 视野范围
    OutOfRange,   // 超出范围
    …
};

// 世界状态本质上就是一个按属性枚举索引的紧凑字节数组
vector<byte> CurrentWorldState;
EEnemyRange currentRange = CurrentWorldState[WsEnemyRange];
CurrentWorldState[WsEnemyRange] = MeleeRange;
```

> As you can see from the pseudocode, world state can simply be an array or vector indexed by an enum such as `EhtnWorldStateProperties`. Each entry in the world state can have its own set of values. In the case of `WsIsTired`, the byte can represent the Boolean values zero and one. With `WsEnemyRange`, the values in the enum `EEnemyRange` are used. It’s important to note that the world state only needs to represent what is needed for the HTN to make decisions. That’s why `WsEnemyRange` is represented by abstract values, instead of the actual range. The goal of the world state isn’t to represent every possible state of every possible object in the game. It only needs to represent the problem space that our planner needs to make decisions. What this means for our example, of course, is that it only needs to represent what the Trunk Thumper needs to make decisions.

从上面的伪代码可以看出，世界状态完全可以只是一个用枚举（如 `EHtnWorldStateProperties`）作为索引的简单数组或 `vector`。世界状态中的每一个条目都可以拥有各自的值域定义：对于 `WsIsTired`（是否疲劳），这一个字节可以表示布尔值 `0` 和 `1`；而对于 `WsEnemyRange`（敌人距离），则存放 `EEnemyRange` 枚举中的各项数值。**需要特别注意的关键一点是：世界状态只需要表达 HTN 做决策所必需的信息即可。** 这正是为什么 `WsEnemyRange` 用的是抽象的区间枚举值，而不是精确的实际距离数值。世界状态的目标绝不是把游戏里所有对象的所有可能状态都照搬进来，它只需要刻画出供规划器做决策的那个最小问题空间——放到我们的例子里，它只需要表达“树干猛击者”做决策所需的信息就够了。

#### 12.2.2 Sensors ｜ 12.2.2 感知器

> If you recall, an HTN outputs a plan or sequence of tasks. These tasks will have an effect on the world state as it is executed. There are outside influences such as the player or other NPCs, however, that will affect the world state as well. For example, both the enemy and the troll can affect the world state property, `WsEnemyRange`. The tasks executed by the troll could update this property if they were to move the troll. There is nothing in the HTN planner to handle changes produced by the enemy moving, however.

回顾一下，HTN 输出的是一个计划（即一连串任务序列）。随着计划的执行，这些任务会对世界状态产生影响（effect）。然而，诸如玩家或其他 NPC 等外部因素同样会影响世界状态。举个例子，敌人和巨魔双方都能改变 `WsEnemyRange`（敌人距离）这个世界状态属性：如果巨魔执行的任务移动了巨魔自身的位置，任务可以主动更新该属性；但对于**敌人自己移动**所造成的状态改变，HTN 规划器内部本身是没有任何机制去感知和处理的。

> There are many different ways these changes can be translated into the world state. One preferable way is a simple sensor system that manages a set of time-sliced sensors. Each sensor can manage different world state properties. Examples of some different sensors include vision, hearing, range, and health sensors. These sensors would work the same as in any other AI system, with an added step of encoding their information into the world state that our HTN can understand.

要把这些外部变化同步转化到世界状态中，有很多种实现方式。其中比较理想的一种做法是构建一套简洁的**感知器系统（sensor system）**，统一管理一组**分帧时间切片（time-sliced）**运行的感知器，每个感知器负责维护不同的世界状态属性。常见的感知器包括视觉感知器、听觉感知器、距离感知器以及生命值感知器等。这些感知器的底层检测原理与其他任何游戏 AI 系统并无二致，只是多了一步：把感知到的信息编码写入到 HTN 能够理解的世界状态数组中。

#### 12.2.3 Primitive Tasks ｜ 12.2.3 原子任务（基本任务）

> As we mentioned already, a hierarchical task network is made up of tasks. There are two types of tasks that are used to build a HTN, called compound tasks and primitive tasks. Primitive tasks represent a single step that can be performed by our NPC. In our Trunk Thumper example, uprooting a tree or attacking with a trunk slam would be examples of primitive tasks. A set of primitive tasks is the plan that we are ultimately getting out of the HTN. Primitive tasks are comprised of an operator and sets of effects and conditions.

如前所述，分层任务网络是由“任务（tasks）”构成的。构建 HTN 需要用到两类任务：**复合任务（compound tasks）**与**原子任务（primitive tasks，亦译基本任务）**。原子任务代表 NPC 可以直接执行的单个步骤——在我们的“树干猛击者”例子中，“连根拔起一棵树”或者“用树干猛砸攻击”都是原子任务。我们最终从 HTN 规划器求出的“计划（plan）”，就是由一串原子任务组成的序列。一个原子任务由三部分构成：一个**算子（operator）**、一组**效果（effects）**以及一组**条件（conditions）**。

> In order for a primitive task to execute, its set of conditions must be valid. This allows the task’s implementer to ensure the correct conditions are met for the task to run. It’s important to note that a primitive task’s conditions are not a requirement for the implementation of HTN. They are, however, recommended to reduce the redundancy of checks that would be needed higher in the HTN hierarchy. In addition, doing so will avoid potential bugs that can arrive from having to do these checks in multiple places.

原子任务要想得以执行，它的条件集合（前置条件）必须成立。这使得任务的实现者能够确保只有在满足正确条件时该任务才会运行。需要注意的是，从纯理论上讲，给原子任务设置前置条件并不是实现 HTN 的强制要求；但在工程实践中**强烈建议这么做**，因为它可以大幅减少在 HTN 上层分支中重复编写相同条件检查的冗余。此外，把硬性前提内聚在原子任务自身，还能有效避免因不得不在多处重复写检查条件而埋下的遗漏类 Bug。

> A primitive task’s effects describe how the success of the task will affect the NPC’s world state. For example, the task `DoTrunkSlam` executes the troll’s tree trunk melee attack and results in the troll becoming tired. The `DoTrunkSlam`’s effects are the manner in which we describe this result. This allows the HTN to reason about the “future” as was mentioned earlier. Since the effect of “being tired” is represented, our Trunk Thumper is able to make a better decision of what to do after `DoTrunkSlam` or if it’s even worth doing so at all.

原子任务的**效果（effects）**描述了当该任务成功完成后，将会如何改变 NPC 的世界状态。例如，`DoTrunkSlam` 任务会执行巨魔的树干近战猛击，并导致巨魔进入疲劳状态——`DoTrunkSlam` 的 `Effects` 就是我们用来向系统描述这一结果的手段。正是这一机制，赋予了前文提到的 HTN **对“未来”进行推理**的能力：因为“变疲劳”这一后果被明确表达了出来，我们的“树干猛击者”就能在规划时更聪明地决定执行完 `DoTrunkSlam` 之后该接着做什么，甚至评估当下到底值不值得去执行这一下猛击。

> The operator represents an atomic action that a NPC can do. This might sound exactly like the primitive task itself. The difference being that the primitive task along with its effects and conditions describe what the operator means in terms of the HTN we are building.

**算子（operator）**代表 NPC 在游戏引擎中能执行的一个底层原子动作。这听起来似乎和原子任务本身一模一样？两者的区别在于：**原子任务连同它附带的效果（effects）与前置条件（conditions），共同定义了该底层算子在当前构建的 HTN 逻辑域中究竟具有怎样的业务语义。**

> As an example, let’s take the two tasks `SprintToEnemy` and `WalkToNextBridge`. Both of these tasks use the `MoveTo` operator, but the two tasks change the state of our NPC in different ways. On the successful completion of `SprintToEnemy`, our NPC will be at the enemy and tired, specified by the task’s effects. `WalkToNextBridge` task’s effects would set the NPC’s location to the bridge and he’d be a little more bored. As you can see, we are able to use the same operator but describe two different uses for it in terms of our network. Here is the notation we will use to describe a primitive task going forward along with the `SprintToEnemy` and `WalkToNextBridge` tasks as an example.

举个具体例子，来看看 `SprintToEnemy`（冲刺跑向敌人）和 `WalkToNextBridge`（步行前往下一座桥）这两个原子任务。它们底层使用的都是同一个移动算子（`MoveTo` / `NavigateTo`），但这两个任务对 NPC 世界状态的改变方式却截然不同：当 `SprintToEnemy` 成功完成时，其任务效果规定 NPC 将到达敌人所在位置，并且变得疲劳（`WsIsTired = true`）；而 `WalkToNextBridge` 的任务效果则是把 NPC 的位置设为目标桥梁，同时让它的无聊程度增加一点（`WsBored += 1`）。如你所见，我们可以复用同一个底层算子，却在任务网络中为它赋予两种截然不同的用途与状态语义。下面展示了本文后续描述原子任务所采用的标准记法，并以 `SprintToEnemy` 和 `WalkToNextBridge` 作为示例：

```text
// 原子任务标准定义格式：
Primitive Task [TaskName(term1, term2,...)]
    Preconditions [Condition1, Condition2, …] // 可选：执行前置条件
    Operator [OperatorName(term1, term2,...)] // 底层引擎执行的原子算子
    Effects [WorldState op value, WorldState = value, WorldState += value] // 可选：成功后对世界状态的修改

// 示例 1：冲刺追向敌人（复用 NavigateTo 算子，快速移动，完成后进入疲劳状态）
Primitive Task [SprintToEnemy]
    Preconditions [WsHasEnemy == true]
    Operator [NavigateTo(EnemyLoc, Speed_Fast)]
    Effects [WsLocation = EnemyLoc, WsIsTired = true]

// 示例 2：慢走前往下一座桥（同样复用 NavigateTo 算子，慢速移动，完成后无聊值 +1）
Primitive Task [WalkToNextBridge]
    Operator [NavigateTo(BridgeLoc, Speed_Slow)]
    Effects [WsLocation = BridgeLoc, WsBored += 1]
```

#### 12.2.4 Compound Tasks ｜ 12.2.4 复合任务

> Compound tasks are where HTN get their “hierarchical” nature. You can think of compound task as a high level task that has multiple ways of being accomplished. Using the Trunk Thumper as an example, he may have the task `AttackEnemy`. Our Thumper may have different ways of accomplishing this task. If he has access to a tree trunk, he may run to his target and use it as a melee weapon to “thump” his enemy. If no tree trunks are available, he can pull large boulders from the ground and toss them at our enemy. He may have a multitude of other approaches if the conditions are right.

**复合任务（compound tasks）**正是 HTN 获得“分层（hierarchical）”特性的来源。你可以把复合任务理解为一个**拥有多种实现途径的高层任务**。拿“树干猛击者”举例，它可以拥有一个名为 `AttackEnemy`（攻击敌人）的复合任务，并且有多种不同的方式来完成这一目标：如果手头有树干，它可以跑向目标，把树干当成近战武器去“猛砸”敌人；如果周围没有树干可用，它可以从地上抱起巨石朝敌人扔过去；只要条件合适，它甚至还可以有更多其他的攻击手段。

> In order to determine which approach we take to accomplish a compound task, we need to select the right method. Methods are comprised of a set of conditions and tasks. In order for the method to be the selected approach, the conditions are validated against the world state. The set of tasks, or subtasks, represent the method’s approach. This subtask set can be comprised of primitive tasks as well as compound. The ability to put compound tasks into the methods of other compound tasks is where hierarchical task networks get their hierarchical nature. Here is an example of the notation we will use to describe a compound task going forward.

为了确定到底采用哪种途径来完成一个复合任务，我们需要挑选出合适的**方法（method）**。每个方法由一组**条件（conditions）**和一组**任务（tasks）**组成。某个方法要想被选中，它的条件必须通过针对当前世界状态的校验。该方法下的任务列表——称为**子任务（subtasks）**——就代表了这一途径的具体执行步骤。子任务列表中既可以包含原子任务，也可以继续包含其他复合任务。**正是这种“在复合任务的方法里继续嵌套其他复合任务”的能力，构成了分层任务网络的层级本质。** 下面展示了本文后续描述复合任务所用的记法格式：

```text
// 复合任务标准定义格式（按 Method 排列顺序隐含优先级）：
Compound Task [TaskName(term1, term2,...)]
    Method 0 [Condition1, Condition2,...]
        Subtasks [task1(term1, term2,...), task2(term1, term2,...),...]
    Method 1 [Condition1, Condition2,...]
        Subtasks [task1(term1, term2,...), task2(term1, term2,...),...]
```

> In our previous example, using the tree trunk as a melee weapon and throwing boulders are both methods to the `AttackEnemy` compound task. The conditions in which we decide which method to use depend on whether the troll has a tree trunk or not. Here is an example of the `AttackEnemy` task using the notation above.

回到刚才的例子，“拿树干当近战武器猛砸”和“搬巨石投掷”都是 `AttackEnemy` 复合任务下属的方法（methods），决定选用哪个方法的条件取决于巨魔当前手里有没有树干。用上述记法写出的 `AttackEnemy` 复合任务如下所示：

```text
Compound Task [AttackEnemy]
    // 方法 0（高优先级）：手里有树干时，走向敌人并用树干猛砸
    Method 0 [WsHasTreeTrunk == true]
        Subtasks [NavigateTo(EnemyLoc), DoTrunkSlam()]
    // 方法 1（备选方案）：手里没树干时，从地上拔起巨石并砸向敌人位置
    Method 1 [WsHasTreeTrunk == false]
        Subtasks [LiftBoulderFromGround(), ThrowBoulderAt(EnemyLoc)]
```

> By understanding how compound tasks work, it’s easy to imagine how we could have a large hierarchy that may start with a `BeTrunkThumper` compound task that is broken down into sets of smaller tasks—each of which are then broken into smaller tasks, and so on. This is how HTN forms a hierarchy that describes how our troll NPC is going to behave.

理解了复合任务的运作方式后，我们就不难想象出这样一棵庞大的层级树：以一个最顶层的 `BeTrunkThumper`（扮演树干猛击者）复合任务作为起点，将它拆解成若干组较小的子任务，而其中每一个复合子任务又继续向下拆解为更细小的任务，以此类推。HTN 就是通过这种方式组织起一棵完整的任务层级树，来刻画这只巨魔 NPC 的全部行为逻辑。

> It’s important to understand that compound tasks are really just containers for a set of methods that represent different ways to accomplish some high level task. There is no compound task code running during plan execution.

这里必须认清一个核心概念：**复合任务本质上仅仅是一组方法（methods）的静态容器**，用来表达达成某个高层任务的不同途径；**在最终计划的实际执行阶段（plan execution），是没有任何复合任务代码在运行的。**

---

### 12.3 Putting Together an HTN Domain ｜ 12.3 组装完整的 HTN 任务域（Domain）

> Now that we have an overview of the main building blocks of HTN, we can build a simple domain for our Trunk Thumper to illustrate how it works. A domain is the term used to describe the entire task hierarchy. As we mentioned before, our troll has numerous bridges that he actively patrols and attacks enemies with a large tree trunk. We start with a compound task called `BeTrunkThumper`. This root task encapsulates the “main idea” of what it means to be a Trunk Thumper.

既然已经了解了 HTN 的主要构成模块，现在我们可以为“树干猛击者”搭建一个简单的**域（domain）**来演示它是如何运转的。“域（domain）”是 HTN 中用来指代整棵任务层级树的专有术语。如前所述，我们的巨魔管辖着好几座桥，平日里在桥与桥之间巡逻，并用大树干攻击看到的敌人。我们从一个名为 `BeTrunkThumper` 的根复合任务开始，它概括了“作为一只树干猛击者该干什么”的核心逻辑：

```text
Compound Task [BeTrunkThumper]
    // 最高优先级分支：只要看见敌人，就走过去用树干猛击
    Method [WsCanSeeEnemy == true]
        Subtasks [NavigateToEnemy(), DoTrunkSlam()]
    // 默认兜底分支（条件恒为 true）：没看见敌人时，挑下一座桥走过去检查
    Method [true]
        Subtasks [ChooseBridgeToCheck(), NavigateToBridge(), CheckBridge()]
```

> As you can see with this root compound task, the first method defines the troll’s highest priority. If he can see the enemy, he will navigate using `NavigateToEnemy` task and attack his enemy with the `DoTrunkSlam` task. If not, he will fall to the next method. This next method will run three tasks; choose the next bridge to check, navigate to that bridge, and check the bridge for enemies. Let’s take a look at the primitive tasks that make up these methods and the rest of the domain.

从这个根复合任务可以看到，第一个方法定义了巨魔的最高优先级行为：只要它能看见敌人，就会执行 `NavigateToEnemy` 任务走过去，再用 `DoTrunkSlam` 任务猛砸敌人。如果没看见敌人，就会顺延落入下一个方法。第二个方法会依次执行三个任务：选择下一座要巡查的桥、导航走到那座桥、检查桥上有没有敌人。下面来看看构成这些方法及剩余任务域的各个原子任务定义：

```text
// 原子任务：执行树干猛砸动画算子
Primitive Task [DoTrunkSlam]
    Operator [AnimatedAttackOperator(TrunkSlamAnimName)]

// 原子任务：导航至敌人位置，成功后将自身世界状态位置更新为敌人位置
Primitive Task [NavigateToEnemy]
    Operator [NavigateToOperator(EnemyLocRef)]
    Effects [WsLocation = EnemyLocRef]

// 原子任务：选择下一座要巡查的桥
Primitive Task [ChooseBridgeToCheck]
    Operator [ChooseBridgeToCheckOperator]

// 原子任务：导航至选定的桥梁，成功后将自身世界状态位置更新为该桥位置
Primitive Task [NavigateToBridge]
    Operator [NavigateToOperator(NextBridgeLocRef)]
    Effects [WsLocation = NextBridgeLocRef]

// 原子任务：在桥上播放东张西望的搜索动画
Primitive Task [CheckBridge]
    Operator [CheckBridgeOperator(SearchAnimName)]
```

> The first task `DoTrunkSlam` is an example of how a primitive task can describe an operator in terms of the HTN domain. Here, the task is really executing an animated attack operator and the animation name is being passed in as a term. The next task `NavigateToEnemy` is also an example of this, but on the successful completion of this task, the world state `WsLocation` is set to `EnemyLocRef` via the primitive task’s effect.

第一个任务 `DoTrunkSlam` 展示了原子任务如何在 HTN 域的语境下包装一个底层算子：它实际上执行的是通用的动画攻击算子 `AnimatedAttackOperator`，并把具体的树干猛砸动画名作为参数（term）传了进去。接下来的 `NavigateToEnemy` 也是如此，只不过当该任务成功完成时，还会通过原子任务的 `Effects` 将世界状态中的 `WsLocation` 更新为 `EnemyLocRef`。

---

### 12.4 Finding a Plan ｜ 12.4 搜索并生成计划（Finding a Plan）

> With a domain made up of compound and primitive tasks, we are starting to form an image of how these are put together to represent an NPC. Combine that with the world state and we can talk about the work horse of our HTN, the planner. There are three conditions that will force the planner to find a new plan: the NPC finishes or fails the current plan, the NPC does not have a plan, or the NPC’s world state changes via a sensor. If any of these cases occur, the planner will attempt to generate a plan. To do this, the planner starts with a root compound task that represents the problem domain in which we are trying to plan for. Using our earlier example, this root task would be the `BeTrunkThumper` task. This root task is pushed onto the `TasksToProcess` stack. Next, the planner creates a copy of the world state. The planner will be modifying this working world state to “simulate” what will happen as tasks are executed.

有了由复合任务与原子任务共同构成的任务域（domain），我们已经能够清晰地看到它们是如何组合起来刻画一个 NPC 的。现在把任务域和世界状态结合起来，就可以探讨 HTN 的核心引擎——**规划器（planner）**了。有**三种情况**会强制触发规划器去寻找新计划：
1. NPC 完成了当前计划，或者当前计划在执行中途失败；
2. NPC 当前手头没有任何计划；
3. NPC 的世界状态因感知器（sensor）输入而发生了改变。

只要出现上述任一情况，规划器就会尝试生成一份新计划。具体做法是：规划器首先从代表整个待求解问题域的根复合任务（在前面例子中即 `BeTrunkThumper`）出发，将这个根任务压入待处理栈 `TasksToProcess`。紧接着，**规划器会拷贝一份当前世界状态的副本**——在接下来的搜索过程中，规划器会不断修改这份**工作世界状态（working world state）**，以此在内存中“模拟推演”随着各个任务陆续执行将会发生的状态变化。

> After these initialization steps are taken, the planner begins to iterate on the tasks to process. On each iteration, the planner pops the next task off the `TasksToProcess` stack. If it is a compound task, the planner tries to decompose it—first, by searching through its methods looking for the first set of conditions that are valid. If a method is found, that method’s subtasks are added on to the `TaskToProcess` stack. If a valid method is not found, the planner’s state is rolled back to the last compound task that was decomposed. We will go into more detail about restoring the planner’s state later.

完成上述初始化步骤后，规划器开始循环处理待处理栈中的任务。在每一次迭代中，规划器从 `TasksToProcess` 栈顶弹出下一个任务：
- **如果弹出的是复合任务（compound task）**：规划器会尝试对它进行分解——首先按顺序遍历该复合任务下的各个方法（methods），寻找第一个条件集合在当前工作世界状态下成立的方法。如果找到了合法方法，就把该方法的全部子任务压入 `TasksToProcess` 栈顶；如果遍历完所有方法都没找到满足条件的分支，就把规划器的内部状态**回滚（roll back）**到上一次分解复合任务时的状态（稍后我们会详细拆解状态恢复的实现细节）。

> If the next task is primitive, we need to check its preconditions against the working world state. If the conditions are met, the task is added to the final plan and its effects are applied to the working world state. The effects are applied because the planner assumes that task is going to succeed. This allows future methods to consider that new state. If the primitive task’s conditions are not met, the planner’s state is rolled back such as was done for the compound task. This iteration process is continued until the `TasksToProcess` stack is empty. Upon completion, the planner will either end up with a list of primitive tasks or the planner will have rolled back far enough that the result was no plan. Below is the example pseudocode that shows this process.

- **如果弹出的是原子任务（primitive task）**：我们需要针对当前**工作世界状态（working world state）**检查该原子任务的前置条件（preconditions）。如果前置条件满足，就把该原子任务追加到最终计划列表 `FinalPlan` 中，并**立即将该任务的效果（effects）应用到工作世界状态上**。之所以现在就应用效果，是因为规划器在推演时假定该任务届时一定会执行成功——这样一来，后续继续分解的其他方法就能把这个新状态纳入考量！反之，如果该原子任务的前置条件不满足，规划器就会像处理复合任务失败时一样执行状态回滚。

这一循环迭代过程会一直持续到 `TasksToProcess` 栈变空为止。循环结束时，规划器要么成功得到一串由原子任务组成的完整计划列表，要么因为一路回滚到底而得出“当前无可用计划”的结果。下面展示了整个规划流程的伪代码：

```cpp
// 1. 拷贝一份工作世界状态沙盒，并将根复合任务压入待处理栈
WorkingWS = CurrentWorldState
TasksToProcess.Push(RootTask)

// 2. 深度优先前向分解循环
while TasksToProcess.NotEmpty
{
    CurrentTask = TasksToProcess.Pop()
    if CurrentTask.Type == CompoundTask
    {
        // 在当前沙盒状态 WorkingWS 下按顺序查找第一个条件满足的 Method
        SatisfiedMethod = CurrentTask.FindSatisfiedMethod(WorkingWS)
        if SatisfiedMethod != null
        {
            // 记录本次分解前的快照到 DecompHistory 栈，以便后续失败时回溯
            RecordDecompositionOfTask(CurrentTask, FinalPlan, DecompHistory)
            // 将选中方法的子任务序列插入待处理栈顶部（保持按序优先处理）
            TasksToProcess.InsertTop(SatisfiedMethod.SubTasks)
        }
        else
        {
            // 没有任何 Method 满足条件：回滚至上一个分解的复合任务尝试其他分支
            RestoreToLastDecomposedTask()
        }
    }
    else // Primitive Task（原子任务）
    {
        // 检查原子任务在沙盒状态下的前置条件
        if PrimitiveConditionMet(CurrentTask)
        {
            // 假定执行成功：将效果立即写入沙盒状态，供后续任务推演未来，并加入最终计划
            WorkingWS.ApplyEffects(CurrentTask.Effects)
            FinalPlan.PushBack(CurrentTask)
        }
        else
        {
            // 原子任务前置条件不满足：同样回滚至上一个分解点
            RestoreToLastDecomposedTask()
        }
    }
}
```

> There is a bit of magic going on in the `RecordDepositionOfTask` and `RestoreToLastDecomposedTask` functions that should be explained in more detail. The record function records the planner’s state onto the `DecompHistory` stack. This includes the `TasksToProcess` and `FinalPlan` containers as well as the method chosen for the decomposition and its owning compound task. By popping off this recorded state to the planner via the restore function, the planner can backtrack either when a compound task cannot be decomposed or when a primitive’s conditions aren’t satisfied.

伪代码中的 `RecordDecompositionOfTask`（注：原文正文笔误写作 `RecordDepositionOfTask`）和 `RestoreToLastDecomposedTask` 这两个函数背后藏着一点关键机制，值得展开细说。记录函数负责把规划器当时的完整快照压入分解历史栈 `DecompHistory` 中——这份快照包含当时的 `TasksToProcess` 容器、`FinalPlan` 容器、（注：实际实现中也需包含当时的 `WorkingWS` 沙盒副本）、本次分解所选中的 `Method` 以及它所属的复合任务。当后续遇到某个复合任务无法分解、或者某个原子任务前置条件不满足时，只要通过恢复函数从历史栈弹出这份快照覆盖回规划器，规划器就能实现**回溯（backtrack）**（从上次选中的 Method 之后继续尝试下一个备选 Method）。

> As you might have realized, the planner uses a depth-first search to find a valid plan. This does mean that you may have to explore the whole domain to find a valid plan. However, it’s important to remember that you are traversing a hierarchy of tasks. This hierarchy allows the planner to cull large sections of the network via the compound task’s methods. Because we aren’t using a heuristic or cost—such as with A\* and Dijkstra searches—we can skip any kind of sorting. These features allowed the HTN planner in *Transformers: Fall of Cybertron* to be considerably faster than our GOAP system used in *Transformers: War for Cybertron* [HighMoon 10].

你可能已经意识到了，这套规划器采用的是**深度优先搜索（depth-first search, DFS）**来寻找合法计划。在最坏情况下，这确实意味着你可能需要遍历整个任务域才能找到合法计划。但请记住：**你遍历的是一棵分层组织的任务树！** 这种层级结构让规划器能够利用复合任务的方法条件，一下子**剪除（cull）**掉网络中的大片分支。而且，由于我们不使用类似 A\* 或 Dijkstra 搜索那样的启发式函数或代价值，我们可以**完全省去任何排序开销**。正是凭借这些特性，我们在《变形金刚：塞伯坦的陨落》中实现的 HTN 规划器，比前作《变形金刚：塞伯坦之战》[HighMoon 10] 中使用的 GOAP 系统快出了相当多。

> Now that the planner has been explained, we can expand our example and see how a modified version of the Trunk Thumper domain might decompose (Figure 12.2). This domain’s root task is still `BeTrunkThumper`, but the `DoTrunkSlam` is now a compound task. `DoTrunkSlam` has two methods—each doing a different version of the trunk slam. The method’s conditions for both compound tasks have been omitted for simplicity. Underneath the domain you can see the planner’s iterations going from top to the bottom. For each iteration, you can see the left-most task in the `TasksToProcess` stack being processed.

讲清楚规划器的原理后，我们可以把刚才的例子稍微扩展一下，直观看看修改后的“树干猛击者”任务域是如何一步步完成分解的（见图 12.2）。该任务域的根任务依然是 `BeTrunkThumper`，但现在 `DoTrunkSlam` 升级成了一个**复合任务**，下面包含两个方法——各自执行不同版本的树干猛击（`Method 0` 为 `Taunt → SuperSlam` 嘲讽蓄力超级猛击，`Method 1` 为 `Tell → Slam` 前摇普通猛击，完成后衔接外层的 `Recover` 收招）。为简洁起见，图中省略了两个复合任务的方法条件。在任务域结构图的下方，展示了规划器从上到下逐轮迭代的过程：在每一轮迭代中，你都可以看到位于 `TasksToProcess` 栈最左侧（栈顶）的任务被弹出并处理，最终一步步转移到右侧的 `FinalPlan` 中。

![Figure 12.2: Decomposition of the Trunk Thumper domain](../images/01-fig12-2-domain-decomposition.png)
*图 12.2：“树干猛击者”任务域的分解过程示意图，展示了当依次选中 `BeTrunkThumper.Method 0` 与 `DoTrunkSlam.Method 1` 时，`TasksToProcess` 待处理栈与 `FinalPlan` 最终计划随规划器迭代逐行演化的过程。*

---

### 12.5 Running the Plan ｜ 12.5 执行计划（Running the Plan）

> Running an HTN plan is pretty straightforward. The NPC’s plan runner will attempt to execute each primitive task’s operator in sequence. As it successfully completes each task, the planner applies the task’s effects to the world state. If the task fails for some reason that is specific to the operator it’s running, the plan also fails and forces a re-plan.

执行一份 HTN 计划非常直观：NPC 的**计划执行器（plan runner）**会按先后顺序逐个执行计划中每个原子任务的底层算子（operator）。每当一个原子任务成功执行完毕时，系统就把该任务的效果（effects）真正应用到 NPC 的世界状态上。如果某个任务因为其底层算子的特定原因在运行中宣告失败（例如寻路被锁死的门堵住），则整份计划宣告失败，并强制触发重新规划（re-plan）。

> The plan can also fail if the current or any of the remaining task’s conditions become invalid. The plan runner monitors these tasks’ preconditions against a “working world state” much like the planner. As it confirms each task’s preconditions, its effects are applied to the working world state. It’s important that it applies the effects because following task’s preconditions might rely on these effects being applied in order to be valid. This plan validation allows the HTN domain to be a bit more expressive and reactive to the changes of the world state.

除此之外，**如果当前正在执行的任务、或者队列后面尚未执行到的任何一个剩余任务的前置条件变为无效，当前计划同样会宣告失败。** 计划执行器会像规划器那样，维护一份临时的“工作世界状态（working world state）”来持续监控这些任务的前置条件：它从当前任务开始往后逐个验证前置条件，每确认一个任务的前置条件成立，就把该任务的效果叠加应用到这份工作世界状态上。**在校验时同步叠加效果至关重要**，因为排在后面的任务，其前置条件往往必须依赖前面任务产生的效果才能成立。这套**计划动态校验（plan validation）**机制，让 HTN 任务域具备了更强的表达力，也能更敏锐地响应外部世界状态的变化。

---

### 12.6 Using Recursion for Greater Expressiveness ｜ 12.6 利用递归提升表达力

> After seeing our troll in game, the designers think that the tree trunk attack is a little overpowered. They suggest that the trunk breaks after three attacks, forcing the troll to search for another one. First we can add the property `WsTrunkHealth` to the world state. By wrapping up the attack method into its own compound task and adding a little recursion, we will be able to modify the troll’s attack behavior. The changed domain would now be:

在游戏里实际看过巨魔的表现后，策划觉得它的树干攻击有点过于强力了。他们提议：让树干在猛砸三次之后折断损毁，迫使巨魔不得不去寻找一棵新的树。为此，我们首先可以在世界状态中新增一个属性 `WsTrunkHealth`（树干耐久度）。随后，只需将原本的攻击逻辑封装进一个独立的复合任务，并加入一点**递归（recursion）**技巧，就能优雅地改造巨魔的攻击行为。修改后的任务域如下所示：

```text
Compound Task [BeTrunkThumper]
    Method [WsCanSeeEnemy == true]
        Subtasks [AttackEnemy()] // 调用新封装的复合任务
    Method [true]
        Subtasks [ChooseBridgeToCheck(), NavigateToBridge(), CheckBridge()]

Compound Task [AttackEnemy] // 新增的攻击复合任务
    // 方法 0：树干还有耐久度时，走向敌人并用树干猛砸
    Method [WsTrunkHealth > 0]
        Subtasks [NavigateToEnemy(), DoTrunkSlam()]
    // 方法 1（兜底）：树干已碎时，找树 -> 走向树 -> 连根拔树 -> 递归调用 AttackEnemy()！
    Method [true]
        Subtasks [FindTrunk(), NavigateToTrunk(), UprootTrunk(), AttackEnemy()]

// 每次猛砸成功后，树干耐久度 -1
Primitive Task [DoTrunkSlam]
    Operator [DoTrunkSlamOperator]
    Effects [WsTrunkHealth += -1]

// 拔树成功后，将树干耐久度重置为 3
Primitive Task [UprootTrunk]
    Operator [UprootTrunkOperator]
    Effects [WsTrunkHealth = 3]

Primitive Task [NavigateToTrunk]
    Operator [NavigateToOperator(FoundTrunk)]
    Effects [WsLocation = FoundTrunk]
```

> When our troll can see the enemy, he will attack just as before—only now, the behavior is wrapped up in a new compound task called `AttackEnemy`. This task’s high priority method performs the navigate and slam like the original domain, but now has the condition that the trunk has some health. The change to the `DoTrunkSlam` task will decrement the trunk’s health every successful attack. This allows the planner to drop to the lower priority method if it has to accommodate a broken tree trunk.

当巨魔看见敌人时，它会像之前一样发起攻击——只不过现在这段行为被封装到了新复合任务 `AttackEnemy` 里面。该任务的高优先级方法与原任务域一样执行“走过去并猛砸”，但现在增加了一个前提条件：树干必须还有剩余耐久（`WsTrunkHealth > 0`）。而对 `DoTrunkSlam` 原子任务的修改，使得每次成功攻击后都会令树干耐久度减 1。这样一来，一旦树干损毁，规划器就会顺延落入下方优先级较低的方法去处理断树补给。

> The second method of `AttackEnemy` handles getting a new tree trunk. It first chooses a new tree to use, navigates to that tree, and uproots it, after which it is able to `AttackEnemy`. Here is where the recursion comes in. When the planner goes to decompose the `AttackEnemy` task again it can now consider the methods again. If the tree trunk’s health was still zero, this would cause the planner to infinite loop. But the new task `UprootTrunk`’s effect sets `WsTrunkHealth` back to three, allowing us to have the plan `FindTrunk → NavigateToTrunk → UprootTrunk → NavigateToEnemy → DoTrunkSlam`. This new domain allows us to reuse methods already in the domain to get the troll back to thumping.

`AttackEnemy` 的第二个方法专门负责获取一根新树干：它先挑选一棵可用的新树，导航走到树旁，将其连根拔起，随后就能继续执行 `AttackEnemy`。**这里正是递归发挥妙用的地方**：当规划器推进到末尾、再次展开 `AttackEnemy` 任务时，它会重新评估其中的各个方法。假如这会儿工作世界状态里的树干耐久度依然是 `0`，规划器确实会陷入无限死循环；然而，前面新增原子任务 `UprootTrunk` 的 `Effects` 已经在沙盒中将 `WsTrunkHealth` 重新设回了 `3`！这使得递归展开命中了第一个方法，从而一次性生成出完整的五步连贯计划：`FindTrunk → NavigateToTrunk → UprootTrunk → NavigateToEnemy → DoTrunkSlam`。借助这种递归结构，新任务域直接复用了已有的攻击方法，就让拔完树的巨魔无缝重返猛砸战斗。

---

### 12.7 Planning for World State Changes not Controlled by Tasks ｜ 12.7 为不受任务直接控制的世界状态变化做规划

> So far all of the plans we have been building depend on the primitive task’s effects changing the world state. What happens when the world state is changed outside the control of primitive tasks, however? To explore this, let’s modify our example once again. Let us assume that a designer notices that when the troll can’t see the enemy, he simply goes back to patrolling the bridges. The designer asks you to implement a behavior that will chase after the enemy and react once he sees the enemy again. Let’s look at the changes we could make to the domain to handle this issue.

到目前为止，我们构建的所有计划都依赖于“由原子任务自身的 `Effects` 去改变世界状态”。可是，如果某个世界状态是由**原子任务控制范围之外**的外部机制（如感知器）来改变的，规划时会发生什么情况呢？为了探究这个问题，让我们再次修改示例需求：假设策划注意到，一旦巨魔看不见敌人，它居然扭头就回去巡逻桥梁了；策划要求你新增一段追击行为——当敌人刚脱离视野时，巨魔应当追上去搜寻，并在重新看到敌人的瞬间做出反应演出。来看看为了满足这个需求，我们可能会对任务域做出的修改：

```text
Compound Task [BeTrunkThumper]
    Method [WsCanSeeEnemy == true]
        Subtasks [AttackEnemy()]
    // 新增分支：虽然当前看不见，但刚刚还见过敌人 -> 追去最后目击位置并咆哮
    Method [WsHasSeenEnemyRecently == true] // New method
        Subtasks [NavToLastEnemyLoc(), RegainLOSRoar()]
    Method [true]
        Subtasks [ChooseBridgeToCheck(), NavigateToBridge(), CheckBridge()]

Primitive Task [NavToLastEnemyLoc]
    Operator [NavigateToOperator(LastEnemyLocation)]
    Effects [WsLocation = LastEnemyLocation]

// 重获视野咆哮：前置条件要求必须能看见敌人
Primitive Task [RegainLOSRoar]
    Preconditions [WsCanSeeEnemy == true]
    Operator [RegainLOSRoar()]
```

> With this rework, if the Trunk Thumper can’t see the enemy, the planner will drop down to the new method that relies on `WsHasSeenEnemyRecently` world state property. This method’s tasks will navigate to the last place the enemy was seen and do a big animated “roar” if he once again sees the enemy. The problem here is that the `RegainLOSRoar` task has a precondition of `WsCanSeeEnemy` being `true`. That world state is handled by the troll’s vision sensor. When the planner goes to put the `RegainLOSRoar` task on the final task list it will fail its precondition check, because there is nothing in the domain that represents what the expected world state will be when the navigation completes.

按照上面这版改法，当“树干猛击者”看不见敌人时，规划器会落入依赖 `WsHasSeenEnemyRecently`（近期见过敌人）属性的新方法。该方法的本意是：先导航走到敌人最后现身的位置，一旦重新看见敌人就播放一个威猛的“咆哮”动画。**然而这里隐藏着一个致命问题**：`RegainLOSRoar` 任务带有前置条件 `WsCanSeeEnemy == true`，而 `WsCanSeeEnemy` 这个世界状态是由巨魔的**视觉感知器**负责维护的！因此，当规划器在推演阶段准备把 `RegainLOSRoar` 放入最终计划列表时，它的前置条件检查**必定会失败**——因为整个任务域里没有任何地方告诉规划器：“等这段导航走完时，预期的外部世界状态会变成什么样”。

> To solve this, we are going to introduce the concept of expected effects. Expected effects are effects that get applied to the world state only during planning and plan validation. The idea here is that you can express changes in the world state that should happen based on tasks being executed. This allows the planner to keep planning farther into the future based on what it believes will be accomplished along the way. Remember that a key advantage planners have at decision making is that they can reason about the future, helping them make better decisions on what to do next. To accommodate this, we can change `NavToLastEnemyLoc` in the domain to:

为了解决这一难题，我们要引入**预期效果（expected effects）**的概念。所谓预期效果，是指**仅在“规划搜索阶段（planning）”与“计划持续校验阶段（plan validation）”被应用到工作世界状态上、而在任务实际执行完成时绝不写入真实世界状态**的一类特殊效果。它的核心思想是：允许你表达“随着某项任务被执行，按理应当由外部环境同步发生的世界状态变化”。这让规划器能够基于“相信沿途大概率会达成的局面”，继续向更远的未来推演规划。别忘了，规划器在决策上的核心优势正是能够推理未来，从而更好地决定下一步行动。引入该机制后，我们只需将任务域中的 `NavToLastEnemyLoc` 改为：

```text
Primitive Task [NavToLastEnemyLoc]
    Operator [NavigateToOperator(LastEnemyLocation)]
    Effects [WsLocation = LastEnemyLocation]
    // 预期效果：仅在规划与校验沙盒中假定走到最后目击点后就能重新看见敌人
    ExpectedEffects [WsCanSeeEnemy = true]
```

> Now when this task gets popped off the decomposition list, the working world state will get updated with the expected effect and the `RegainLOSRoar` task will be allowed to proceed with adding tasks to the chain. This simple behavior could have been implemented a couple of different ways, but expected effects came in handy more than a few times during the development of *Transformers: Fall of Cybertron*. They are a simple way to be just a little more expressive in a HTN domain.

现在，当 `NavToLastEnemyLoc` 在规划期间从待分解栈弹出时，工作世界状态沙盒会被打上 `WsCanSeeEnemy = true` 的预期效果，从而让紧随其后的 `RegainLOSRoar` 顺利通过前置条件校验并加入计划链条（注：等到实际跑完 `NavToLastEnemyLoc` 那一刻，如果敌人真的在那里，视觉感知器会把真实的 `WsCanSeeEnemy` 设为 `true`，咆哮正常执行；如果敌人早已溜走，真实 `WsCanSeeEnemy` 仍为 `false`，咆哮任务前置条件失效，便会立即干净利落地触发重规划）。虽然这个简单行为也可以换别的绕弯写法实现，但在《变形金刚：塞伯坦的陨落》的实际研发中，`ExpectedEffects` 不止一次帮了我们大忙——它是提升 HTN 任务域表达力的一种极其轻量而优雅的手段。

---

### 12.8 How to Handle Higher Priority Plans ｜ 12.8 如何处理高优先级计划的抢占与打断

> To this point, we have been decomposing compound tasks based on the order of the task’s methods. This tends to be a natural way of going about our search, but consider these attack changes to our Trunk Thumper domain.

到目前为止，我们一直都是严格按照复合任务内部方法（methods）的书写顺序来依次尝试分解的。这是一种非常符合直觉的搜索方式，但请仔细看看下面这版针对“树干猛击者”攻击逻辑的修改：

```text
Compound Task [AttackEnemy]
    // 方法 0（最高优先级）：树干未碎、近期没刚攻击过、且能寻路到达敌人 -> 走过去猛砸 + 恢复咆哮硬直
    Method [WsTrunkHealth > 0, AttackedRecently == false, CanNavigateToEnemy == true]
        Subtasks [NavigateToEnemy(), DoTrunkSlam(), RecoveryRoar()]
    // 方法 1（次优先级）：树干碎了 -> 去拔新树并递归攻击
    Method [WsTrunkHealth == 0]
        Subtasks [FindTrunk(), NavigateToTrunk(), UprootTrunk(), AttackEnemy()]
    // 方法 2（保底低优先级）：寻路过不去或刚砸过处于冷却中 -> 捡石头远程投掷
    Method [true]
        Subtasks [PickupBoulder(), ThrowBoulder()]

Primitive Task [DoTrunkSlam]
    Operator [DoTrunkSlamOperator]
    // 猛砸完成后：树干耐久 -1，并标记“近期刚攻击过”
    Effects [WsTrunkHealth += -1, AttackedRecently = true]

Primitive Task [RecoveryRoar]
    Operator [PlayAnimation(TrunkSlamRecoverAnim)]

Primitive Task [PickupBoulder]
    Operator [PickupBoulder()]

Primitive Task [ThrowBoulder]
    Operator [ThrowBoulder()]
```

> After some play testing, our designer commented that our troll is pretty punishing. It only lets up on its attack against the player when it goes to grab another tree trunk. The designer suggests putting in a recovery animation after the trunk slam and a new condition not allowing the slam attack if the troll has attacked recently. Our designer has also noticed that our troll behaves strangely if he could not navigate to his enemy (due to an obstacle, for example). He decided to put in a low priority attack to throw a boulder if this happened.

经过几轮试玩测试后，策划反馈说这只巨魔压迫感太过了——除了去拔新树的时候，它几乎一刻不停地追着玩家猛砸。因此策划建议：在每次树干猛砸之后加一段收招恢复咆哮动画（`RecoveryRoar`），并新增一个限制条件，规定如果巨魔近期刚砸过（`AttackedRecently == true`）就暂时不允许再次猛砸。同时策划还发现，如果巨魔被障碍物挡住而无法寻路走到敌人身边，表现会很呆滞；于是他决定在最底下加一个低优先级的保底攻击手段：遇到这种情况就从地上捡石头扔过去。

> Everything about these behavior changes seems fairly straightforward, but we need to take a closer look at what could happen while running the trunk slam plan. After the actual slam action, we start running the `RecoveryRoar` task. If, while executing this roar, the world state were to change and cause a re-plan, the `RecoveryRoar` task will be aborted. The reason for this is that, when the planner gets to the method that handles the slam, the `AttackRecently` world state will be set to `true` because the `DoTrunkSlam` completed successfully. This will cause the planner to skip the “slam” method tasks and fall through to the new “throw boulder” method, resulting in a new plan. This will cause the `RecoveryRoar` task to be aborted mid-execution, even though the currently running plan is still valid.

表面上看，这些行为改动再直观不过了；但我们必须放大审视一下**正在运行这套树干猛砸计划期间**会发生什么：当实际的猛砸动作（`DoTrunkSlam`）播完后，计划执行器开始运行下一步收招动画 `RecoveryRoar`。**就在播放这段收招咆哮的半途中，假如外部世界状态恰好发生任何细微变化触发了一次重规划（re-plan），`RecoveryRoar` 任务就会被当场腰斩打断！** 原因在于：由于前一步 `DoTrunkSlam` 已经成功完成，真实世界状态里的 `AttackedRecently` 已经被设为了 `true`；此时重规划走到 `AttackEnemy` 的第一个方法时，条件检查失败，规划器便会跳过“猛砸”分支，一路滑落到最底下新增的“捡石头投掷”保底方法，进而产出一份全新的扔石头计划！结果就是：明明当前正在运行的收招计划依然完全合法，却被一个**更低优先级**的新计划生生打断了。

> In this case, we need a way to identify the “priority” of a running plan. There are a couple ways of solving this. Since HTN is a graph, we can use some form of a cost-based search such as A\* or Dijkstra, for example. This would involve binding some sort of cost to our tasks or even methods. Unfortunately, tuning these costs can be pretty tricky in practice. Not only that, we would now have to add sorting to our planner, which will slow its execution.

面对这种情况，我们需要一种机制来识别当前正在运行计划的**“优先级（priority）”**。解决这个问题有几种思路：既然 HTN 本质上是一张图，我们当然可以引入类似 A\* 或 Dijkstra 那样基于代价（cost-based）的搜索，给各个任务或方法绑上代价值。遗憾的是，在实战中调平这些代价值是一件非常棘手的事；不仅如此，这还会迫使我们在规划器里引入排序操作，从而拖慢规划器的运行速度。

> Instead we would like to keep the simplicity and readability of “in-order priority” for our methods. The problem is a plan does not know the decomposition order of compound tasks that the planner took to arrive at the plan—it just executes primitive tasks’ operators. The order of a compound task’s methods are what we want to use to define priority—yet the plan isn’t aware of what a compound task is. To get around this, we can encode our traversal through the HTN domain as we search for a plan. This method traversal record (MTR) simply stores the method index chosen for each compound task that was decomposed to create the plan. Now that we have the MTR we can use it in two different ways to help us find the better plan. The simplest method would be to plan normally and compare the newly found plan’s MTR with the currently running plan’s MTR. If all of the method indexes chosen in the new plan are equal or higher priority, we found our new plan. An example is shown in Figure 12.3.

相比之下，我们更希望能保留“按方法书写顺序决定优先级”那种天然的简洁性与可读性。但难点在于：最终生成的计划里只剩下一串待执行算子的原子任务，**计划本身根本不知道规划器当初是沿着哪条复合任务分解路径才得出这份计划的**——我们想用复合任务的方法序号来定义优先级，可最终计划压根不知道复合任务是什么！为了绕开这个障碍，我们可以在规划器搜索生成计划的过程中，顺手把遍历 HTN 任务域的选择轨迹编码记录下来。这份**方法遍历记录（Method Traversal Record，简称 MTR）**非常简单：它只按顺序存下在生成该计划的过程中，每一个被分解的复合任务当时选中的是第几个方法下标（method index）。有了 MTR 之后，我们可以用两种方式来帮我们筛选出真正更优的计划：最简单的一种方式是照常跑完新规划，然后把新计划的 MTR 与当前正在运行计划的 MTR 做对比——只有当新计划选中的方法下标优先级更高（或相等）时，才采纳这份新计划。图 12.3 直观展示了 MTR 的优先级排序示例。

![Figure 12.3: Method Traversal Record (MTR) for each plan, sorted by priority](../images/01-fig12-3-mtr-priority.png)
*图 12.3：“树干猛击者”任务域中所有可能生成的计划及其对应的方法遍历记录（MTR），右侧展示了按字典序从低优先级（`MTR: 1`）到高优先级（`MTR: 0, 1` → `MTR: 0, 0`）的排列关系。*

> We can also choose to use the current plan’s MTR during the planning process, as we decompose compound tasks in the new search. We can use the MTR as we search for a valid method only allowing methods that are equal to or higher priority. This allows us to cull whole branches of our HTN based on the current plan’s MTR. Our first method is the easier of the two, but if you find you’re spending a lot of your processing time in your planner, the second method could help speed that up.

第二种方式是：**直接在新一轮规划搜索分解复合任务的过程中，实时利用当前运行计划的 MTR 进行剪枝**——在某个复合任务下寻找合法方法时，只允许尝试那些优先级高于或等于当前 MTR 对应位序号的方法，序号更大的低优先级分支一律不看。这让我们能够基于当前运行计划的 MTR 直接剪掉 HTN 中的整片低优子树！前一种事后对比法实现起来最简单；但如果你发现规划器占用了较多 CPU 时间，第二种搜索期剪枝法能显著帮你提速。

> Now that we have the ability to abort currently running plans for higher priority plans, there is a subtle implementation detail that can cause unexpected behaviors in your NPCs. If you set up your planner to re-plan on world state changes, the planner will try to re-plan when tasks apply their effects on successful execution. Consider this altered subsection of the Trunk Thumper’s domain below.

然而，当我们拥有了“允许高优先级新计划打断当前运行计划”的能力之后，又会浮现出一个**极其隐蔽的实现细节陷阱**，足以让你的 NPC 表现出意料之外的诡异行为！如果你把规划器设置为“只要世界状态一改变就触发重规划”，那么**当计划中的原子任务成功执行完毕、并将自身的 `Effects` 写入世界状态的那一瞬间，规划器也会立刻尝试重规划**。请看下面这段修改后的“树干猛击者”攻击子域：

```text
Compound Task [AttackEnemy]
    // 方法 0（高优先级大招）：蓄力满 3 层时，释放树干旋风斩 + 收招恢复
    Method [WsPowerUp == 3]
        Subtasks [DoWhirlwindTrunkAttack(), DoRecovery()]
    // 方法 1（常规普攻）：普通树干猛砸 + 收招恢复
    Method [WsEnemyRange > MeleeRange]
        Subtasks [DoTrunkSlam(), DoRecovery()]

Primitive Task [DoTrunkSlam]
    Operator [AnimatedAttackOperator(TrunkSlamAnimName)]
    // 每次普通猛砸完成后，蓄力层数 +1
    Effects [WsPowerUp += 1]

Primitive Task [DoWhirlwindTrunkAttack]
    Operator [DoWhirlwindTrunkAttack()]
    Effects [WsPowerUp = 0]

Primitive Task [DoRecover]
    Operator [PlayAnimation(TrunkSlamRecoveryAnim)]
```

> This new behavior is designed to have the troll do the `DoWhirlwindTrunkAttack` task, after executing the `DoTrunkSlam` three times. This is accomplished by having the `DoTrunkSlam` task’s effect increase the `WsPowerUp` property by one each time it executes. This might seem fine at first glance, but you will have designers at your desk informing you that the troll now combos a trunk slam directly into a whirlwind attack every time. The problem arises on the third execution of `DoTrunkSlam`. The task’s effects are applied and the planner forces a re-plan. With `WsPowerUp` equal to three, the planner will pick the higher priority Whirlwind attack method. This cancels the `DoRecovery` task that is designed to break the attacks up, allowing the player some time to react.

这套新行为的设计初衷是：让巨魔在执行三次普通猛砸（`DoTrunkSlam`）之后，释放一次强力的树干旋风斩（`DoWhirlwindTrunkAttack`），实现手段是让 `DoTrunkSlam` 每次完成时通过 `Effects` 将 `WsPowerUp` 属性加 1。乍看之下这毫无破绽，但很快策划就会跑到你工位前报 Bug：**巨魔每次打第三下普通猛砸时，都会零帧无缝取消后摇、直接连招派生出旋风斩！** 问题就出在第三次执行完 `DoTrunkSlam` 的那一刻：它的 `Effects` 刚一写入，世界状态发生改变，规划器立刻强制重规划；此时 `WsPowerUp` 恰好等于 `3`，规划器瞬间选中了优先级更高的“旋风斩”方法（MTR 更高，允许打断！），结果**硬生生取消掉了原本排在 `DoTrunkSlam` 后面、专门用来拉开攻击间隔给玩家留出喘息反应窗口的 `DoRecovery` 收招硬直任务**！

> Normally, the whirlwind method should be able to cancel plans of lower priority. But the currently running plan is still valid, and the only reason this bug is occurring is that the planner is replanning on all world state changes, including changes by successfully completed primitive task’s effects. Simply not replanning when the world state changes via effects being applied from a primitive tasks will solve this problem—which is fine, because the plan was found with those world state changes in mind anyway. While this is a good change to make, it won’t be the full solution. Any world state changes outside of the tasks the plan runner is executing will force a replan and cause the bug to resurface.

正常情况下，高优先级的旋风斩确实理应能够打断低优先级计划；但此时正在运行的普通猛砸收招计划依然合法，引发这个 Bug 的直接导火索，只是因为规划器对“包括原子任务自身成功完成所写入的 `Effects` 在内”的一切世界状态变化都无脑触发了重规划。因此，**规定“由原子任务成功应用自身 `Effects` 所引起的世界状态变化不触发重规划”**就能拦住这一步——这么做在逻辑上完全合理，因为当前计划本就是规划器当初把这些 `Effects` 算在内才推演出来的。虽然这是一项应该采纳的好改动，但**它还不是彻底的根治方案**：只要在播放 `DoRecovery` 期间，外部有任何不属于当前执行任务的感知器恰好改变了世界状态并触发重规划，上面那个吞后摇的 Bug 还是会原样复现！

> The real problem here is the domain and how it’s currently setup. There are a couple of different ways we can solve this, and it really matters how you view it. One could say that the recovery animation is part of the attack, so it might be worth incorporating that animation into the attack animation. That way the recovery always plays after the slam attack. This hurts the modularity of the domain. What if the designers want to chain three slams then do a recovery?

**这里真正的病根，其实出在任务域（domain）本身的建模方式上。** 对此有两种解决思路，取决于你如何看待这个行为：一种看法是认为“收招硬直本来就是攻击不可分割的一部分”，干脆把收招动画和猛砸攻击合并进同一段动画（或同一个原子任务）里算了——这样猛砸完就永远必定会播完收招。但这种做法严重破坏了任务域的模块化：万一明天策划又想改成“连续猛砸三下之后，最后只播一次大硬直”呢？

> A better way would be to use world state to describe the reason that `DoRecovery` is needed. Consider the change below:

**更优雅的正道，是用世界状态把“为什么需要执行 `DoRecovery`”的因果理由显式描述出来。** 请看下面这版改进：

```text
Compound Task [AttackEnemy]
    Method [WsPowerUp == 3]
        Subtasks [DoWhirlwindTrunkAttack(), DoRecovery()]
    Method [WsEnemyRange > MeleeRange]
        Subtasks [DoTrunkSlam(), DoRecovery()]

Primitive Task [DoTrunkSlam]
    Operator [AnimatedAttackOperator(TrunkSlamAnimName)]
    // 猛砸不仅攒 1 层能量，还会显式令巨魔进入“疲劳（需要收招喘息）”状态！
    Effects [WsPowerUp += 1, WsIsTired = true]

Primitive Task [DoWhirlwindTrunkAttack]
    // 关键约束：处于疲劳硬直中时，绝对不允许释放旋风斩！
    Preconditions [WsIsTired == false]
    Operator [DoWhirlwindTrunkAttack()]
    Effects [WsPowerUp = 0]

Primitive Task [DoRecover]
    Operator [PlayAnimation(TrunkSlamRecoveryAnim)]
    // 只有播完收招恢复动画后，才解除疲劳状态
    Effects [WsIsTired = false]
```

> Using the `WsIsTired` world state, we can properly describe the reason we need the `DoRecovery` task. The `DoTrunkSlam` task now makes the Trunk Thumper tired, and he can’t execute `DoWhirlwindTrunkAttack` until he gets a chance to recover. Now, when the world state changes, the `DoRecovery` task won’t be interrupted and yet we save the modularity of `DoTrunkSlam` and `DoRecovery`. When implementing priority plan picking, these subtle details can really throw a wrench in your HTN behaviors. It’s important to ask yourself if you are properly representing the world when you run into these types of behavior issues. As we saw in this case, a simple world state is all that was needed.

借助 `WsIsTired` 这个世界状态属性，我们就把需要 `DoRecovery` 的内在逻辑严密地表达了出来：`DoTrunkSlam` 执行完会让“树干猛击者”进入疲劳状态，而在它完成收招喘息解除疲劳之前，`DoWhirlwindTrunkAttack` 的前置条件 `WsIsTired == false` 根本无法通过！这样一来，即便中途外部世界状态发生变化触发了重规划，`DoRecovery` 也绝不会被旋风斩错误打断，同时我们还完好保留了 `DoTrunkSlam` 与 `DoRecovery` 各自独立的模块化复用能力。在实现高优先级计划抢占机制时，诸如此类的微妙细节极易把你的 HTN 行为搅得一团糟。**每当遇到这类反常的行为打断问题时，请务必先反问自己：“我真的把决策所需的世界状态因果完整表达出来了吗？”** 正如本例所示，往往只需要补上一个简单的世界状态属性，一切便迎刃而解。

---

### 12.9 Managing Simultaneous Behaviors ｜ 12.9 管理并发同时执行的行为

> A lot of different behavior selection algorithms are very good at doing one thing at a time, but complications arise when it comes time to do two things at once. Luckily, there are a couple ways you can handle this problem with HTN.

许多行为选择算法在“同一时刻只做一件事”时都游刃有余，可一旦遇到需要“同时做两件事”的场景，麻烦就接踵而至了。幸运的是，在 HTN 中我们有几种清晰的模式可以应对这一问题。

> One’s first reaction might be to roll multiple operators into one. This will work, but this has a couple pitfalls: it removes the ability to reuse operators we have already developed, the combining of multiple operators brings an added complexity that hurts maintainability, and any variation to this combined operator can force us to duplicate code if not handled correctly. Chances are you are going to run into behavior that will need to do multiple things at once, often enough that you are going to want to avoid this method.

很多人的第一反应可能是把多个底层算子硬揉成一个复合大算子（比如写一个“边寻路边举盾算子”）。这当然能跑起来，但伴随着好几个弊端：它丧失了对已开发原子算子的复用能力；把多个算子揉在一起会带来额外的耦合复杂度、损害可维护性；而且一旦这个组合算子需要派生新变种，处理不好就会迫使我们大量复制粘贴代码。在实际游戏开发中，需要同时做多件事的行为出现频率非常高，因此你绝对应该避开这种硬绑算子的做法。

> A more intuitive way to handle this is to build a separate HTN domain to handle different components of your NPC. Using our troll example, we might have a behavior where we need him to navigate towards his enemy but guard himself from incoming range attacks. We can break this up into multiple operators that control different parts of the body—a navigation operator that would handle the lower body and a guard operator to handle the upper body. Knowing that, we can build two domains and use two planners to deal with the upper and lower bodies.

一种更直观的思路是：**为 NPC 身上的不同组件分别构建独立的 HTN 任务域**。拿巨魔举例，假设我们需要它在朝敌人寻路逼近的同时，在遭到远程射击时能抬起手臂护住脸部。我们可以把它拆成控制身体不同部位的独立算子——控制下半身的导航移动算子，以及控制上半身的格挡护脸算子。基于这一划分，我们可以建立上、下半身两个任务域，并用**两个独立的规划器**分别驱动上半身和下半身。

> You may find early on that this can be tricky to implement. The issue that arises is that you need to sync up the tasks in each planner. You can accomplish this by making sure you have world state that describes what’s going on in each planner. In our troll example, we can have a world state called `Navigating` that will be set to `true` when any lower body navigation task is running. This will allow the upper body planner to make decisions based on this information. Below is an example of how these two domains might be set up.

但很快你就会在实现中发现这并不好伺候——核心难题在于**你必须让两个规划器里的任务保持状态同步**。你可以通过在共享世界状态中记录各个规划器当前正在干什么来实现同步：在巨魔的例子里，我们可以设立一个名为 `Navigating` 的世界状态属性，只要下半身有任何导航任务正在运行，就将其置为 `true`，从而让上半身规划器能够依据这一信息做出决策。下面展示了这种上/下半身双任务域的配置示例：

```text
// 上半身任务域（独立运行规划器 1）
Compound Task [BeTrunkThumperUpper] // Upper domain
    // 近战范围内：上半身执行猛砸攻击
    Method [WsHasEnemy == true, WsEnemyRange <= MeleeRange]
        Subtasks [DoTrunkSlam()]
    // 正在移动中且遭受远程攻击：上半身抬手护住脸部
    Method [Navigating == true, HitByRangedAttack == true]
        Subtasks [GuardFaceWithArm()]
    Method [true]
        Subtasks [Idle()]

// 下半身任务域（独立运行规划器 2）
Compound Task [BeTrunkThumperLower] // Lower domain
    // 敌人在近战范围外：下半身持续导航逼近
    Method [WsHasEnemy == true, WsEnemyRange > MeleeRange]
        Subtasks [NavigateToEnemy(), BeTrunkThumperLower()]
    Method [true]
        Subtasks [Idle()]

Primitive Task [DoTrunkSlam]
    Operator [DoTrunkSlamOperator]

Primitive Task [GuardFaceWithArm]
    Operator [GuardFaceWithArmOperator]

Primitive Task [NavigateToEnemy]
    Operator [NavigateToOperator(Enemy)]
    Effects [WsLocation = Enemy]

Primitive Task [Idle]
    Operator [IdleOperator]
```

> Now this works great, but there are a couple minor problems with it. A second planner will add a bit of performance hit. Keeping these domains synchronized will hurt their maintainability. Lastly, you will not gain any friends when other programmers run into the debugging headache you just created with your multiple planners—trust me.

这套双规划器方案确实能跑通，但它也带来了好几个不容忽视的毛病：多跑一个规划器会增加额外的性能开销；维持多个任务域之间的状态同步会显著拖累可维护性；最重要的是——**相信我，当团队里其他程序员被迫去调试你搞出来的这套多规划器并发乱麻时，你绝对交不到任何朋友。**

> There is another alternative for our troll shielding example that does not involve two planners. Currently, navigation tasks complete after successfully arriving at the destination. Instead, we can have the navigation task start the path following and complete immediately, since the path following is happening in the background and not as a task in the plan runner. This frees us to plan during navigation, which allows us to put an arm up to shield the troll from incoming fire. This works as long as we have a world state that describes that we are navigating and the current distance to the destination. With this we can detect when we arrive and plan accordingly. Below is an example of how the domain would look.

针对巨魔边走边举臂挡子弹的需求，其实还有**另一种完全不需要双规划器的绝佳替代方案**！在前面的设计中，导航任务一直要等到角色真正走到目的地之后才算执行完毕返回。如果我们换个思路：**让导航原子任务只负责“向后台移动系统发起路径跟随指令”，然后当场立刻返回完成！** 因为真正的沿路移动是在后台底层系统中异步推进的，并不需要一直霸占着计划执行器（plan runner）。这样一来，整个移动途中规划器就被彻底解放了出来，随时可以在跑路过程中规划执行“抬手护脸挡子弹”！只要我们在世界状态里维护好“当前是否正在后台导航中（`Navigating`）”以及“当前与目标的距离（`WsEnemyRange`）”，就能在抵达近战距离时立刻感知并规划下一步攻击。采用这种单规划器异步导航模式的任务域如下所示：

```text
// 单一任务域（仅需 1 个规划器！）
Compound Task [BeTrunkThumper]
    // 1. 已进入近战距离：执行树干猛砸
    Method [WsHasEnemy == true, WsEnemyRange <= MeleeRange]
        Subtasks [DoTrunkSlam()]
    // 2. 敌人在近战距离外（且尚未启动导航，注：避免每帧重复下发）：异步启动后台导航并立即完成
    Method [WsHasEnemy == true, WsEnemyRange > MeleeRange]
        Subtasks [NavigateToEnemy()]
    // 3. 后台正在导航途中且遭受远程射击：规划执行上半身抬臂护脸！
    Method [Navigating == true, HitByRangedAttack == true]
        Subtasks [GuardFaceWithArm()]
    Method [true]
        Subtasks [Idle()]

Primitive Task [DoTrunkSlam]
    Operator [DoTrunkSlamOperator]

Primitive Task [GuardFaceWithArm]
    Operator [GuardFaceWithArmOperator]

// 关键改动：发起后台寻路后立即返回成功，并将 Navigating 置为 true
Primitive Task [NavigateToEnemy]
    Operator [NavigateToOperator(Enemy)]
    Effects [Navigating = true]

Primitive Task [Idle]
    Operator [IdleOperator]
```

> As you can see, this domain is similar to our dual domain approach. Both approaches rely on world state to work correctly. With the dual domain, the `Navigating` world state was used to keep the planners in sync. In the later approach, world state was used to represent the path following happening in the background, but without the need of two domains and two planners running.

如你所见，这个单一任务域的结构与前面的双任务域方案非常相似，两者都依赖世界状态来正确协同：在双任务域方案中，`Navigating` 世界状态被用来同步两个独立的规划器；而在后面这种方案中，世界状态被用来表征正在后台异步运行的路径跟随状态，却彻底省去了同时运行两套任务域和两个规划器的复杂度与性能负担。

---

### 12.10 Speeding up Planning with Partial Plans ｜ 12.10 利用局部计划（Partial Plans）加速规划

> Let us assume that we have built the Trunk Thumper’s domain into a pretty large network. After optimizing the planner itself, you have found the need to knock a couple milliseconds off your planning time. There are a couple of ways we can still eek more performance out of it. As we explained, HTN naturally culls out large portions of the search space via the methods in compound tasks. There may be instances, however, where we can add a few more methods to cull more search space. In order to do this, we need to have the right world state representation.

假设随着项目推进，我们已经把“树干猛击者”的任务域扩充成了一张相当庞大的网络。在把规划器代码本身优化到极致之后，你发现还是需要从规划耗时里再抠出几毫秒来。此时我们仍有几种办法可以进一步榨出性能：正如前文解释过的，HTN 天然能够借助复合任务的方法条件剪掉大片搜索空间；在某些情况下，只要世界状态表达得当，我们还可以通过增设更细化的上层方法分支来提前剪除更多无效子树。

> If those techniques don’t get you the speed you need, partial planning should. Partial planning is one of the most powerful features of HTN. In simplest terms, it allows the planner the ability to not fully decompose a complete plan. HTN is able to do this because it uses forward decomposition or forward search to find plans. That is, the planner starts with the current world state and plans forward in time from that. This allows the planner to only plan ahead a few steps.

如果常规剪枝还达不到你需要的速度，那么**局部规划（partial planning）**一定能帮到你。局部规划是 HTN 最强大的王牌特性之一。用最通俗的话说，它允许规划器**不必一次性把整份长计划彻底分解到底**。HTN 之所以能做到这一点，核心在于它采用的是**前向分解（forward decomposition，即前向搜索）**来构建计划——也就是说，规划器是从“当前这一刻的世界状态”出发，顺着时间轴往未来推演的，因此它完全可以只往前规划寥寥几步就先停手付诸执行！

> GOAP and STRIPS planner variants, on the other hand, use a backward search [Jorkin 04]. This means the search makes its way from a desired goal state toward the current world state. Searching this way means the planner has to complete the entire search in order to know what first step to take. We will go back to a simple version of our Trunk Thumper domain to demonstrate how to break it up into a partial plan domain.

反观 GOAP 以及各类 STRIPS 规划器变体，它们采用的是**反向搜索（backward search）**[Jorkin 04]——即从期望达成的“目标状态”一路倒推回“当前世界状态”。这种倒推搜索方式决定了：**规划器必须把整条搜索链彻底跑完，才能知道当下第一步究竟该迈哪只脚！** 下面我们回到一个简化版的“树干猛击者”任务域，来演示如何将完整规划改造为局部规划（partial plan）任务域：

```text
// 改造前（完整规划）：一旦看见敌人，必须一口气把复杂的 NavigateToEnemy 子树和后续 DoTrunkSlam 全部展开
Compound Task [BeTrunkThumper]
    Method [WsCanSeeEnemy == true]
        Subtasks [NavigateToEnemy(), DoTrunkSlam()]

Primitive Task [DoTrunkSlam]
    Operator [DoTrunkSlamOperator]

Compound Task [NavigateToEnemy]
    Method […]
        Subtasks […]
```

> Here, we have a method that will expand both the `NavigateToEnemy` and `DoTrunkSlam` tasks if `WsCanSeeEnemy` is `true`. Since whatever tasks that make up `NavigateToEnemy` might take a long time, it would make this a good option to split into a partial plan. There isn’t much point to planning too far into the future since there is a good chance the world state could change, forcing our troll to make a different decision. We can convert this particular plan into a partial plan:

在上面这段原版定义里，只要 `WsCanSeeEnemy == true`，规划器就会一次性把 `NavigateToEnemy`（注意这里它本身也是一个复杂的复合任务）以及后面的 `DoTrunkSlam` 全部展开。既然组成 `NavigateToEnemy` 的移动过程往往要耗费很长时间，它就是拆分为局部计划的绝佳候选对象——**去规划太遥远的未来根本没有多大意义，因为等巨魔跋涉过去的时候，世界状态极大概率早就变了**，到时候反正也得被迫重新做决策。我们可以把这个计划改写为如下的局部计划形式：

```text
// 改造后（手动拆分的局部计划）：
Compound Task [BeTrunkThumper]
    // 阶段 1：看见敌人但还在近战范围外 -> 当前只规划“移动靠近”，暂不规划到达后的攻击！
    Method [WsCanSeeEnemy == true, WsEnemyRange > MeleeRange]
        Subtasks [NavigateToEnemy()]
    // 阶段 2：已经走入近战范围内 -> 此时再规划具体的树干猛砸动作
    Method [WsCanSeeEnemy == true]
        Subtasks [DoTrunkSlam()]

Primitive Task [DoTrunkSlam]
    Operator [DoTrunkSlamOperator]

Compound Task [NavigateToEnemy]
    Method […]
        Subtasks […]
```

> Here, we have broken the previous method into two methods. The new high priority method will navigate to the enemy only if the troll is currently out of range. If the troll is not outside of melee range, he will perform the trunk slam attack. Navigation tasks are also prime targets for partial plans, since they often take a long time to complete. It’s important to point out that splitting this plan is only doable if there is a world state available to differentiate the split.

在这里，我们把原先的一个方法拆成了两个前后衔接的方法：新增的高优先级方法只在巨魔处于近战范围之外时触发，且仅仅规划 `NavigateToEnemy()`；而当巨魔不再处于近战范围之外（即已贴近敌人）时，才会落入第二个方法去规划执行 `DoTrunkSlam()`。由于导航移动类任务通常执行耗时较长，它们正是应用局部规划的首要目标。需要指出的是：**只有当世界状态中存在能够区分这两个阶段的属性（如本例中的 `WsEnemyRange`）时，这种手动拆分才行得通。**

> This method of partial planning requires the author of the domain to create the split themselves. But there is a way to automate this process. By assigning the concept of “time” to primitive tasks, the planner can keep track of how far into the future it has already planned. There are a couple issues with this approach, however. Consider the domain.

上面这种局部规划方式需要任务域的编写者自己动手去拆分方法。其实也有一种把这一过程**自动化**的思路：给每个原子任务赋予预估“耗时（time）”属性，让规划器在展开时累加已规划到未来多长时间，一旦超过时间阈值就自动截断停止展开。然而，**这种自动截断方案潜藏着好几个严重隐患**！请看下面这个任务域：

```text
Compound Task [BeTrunkThumper]
    Method [WsCanSeeEnemy == true]
        Subtasks [NavigateToEnemy(), DoTrunkSlam()]

// 注意：树干猛砸有一个硬性前置条件“体力必须大于 0”
Primitive Task [DoTrunkSlam]
    Preconditions [WsStamina > 0]
    Operator [DoTrunkSlamOperator]

Compound Task [NavigateToEnemy]
    Method […]
        Subtasks […]
```

> With this domain, assume the primitive tasks that make up the navigation cross the time threshold that is set in the planner. This would cause the troll to start navigating to the enemy. But if the world state property `WsStamina` is zero, the troll can’t execute the `DoTrunkSlam` anyway because of its precondition. The automated partial plan split removed the ability to validate the plan properly. Of course the method can be written to include the stamina check to avoid this problem. But since both ways are valid, it is better to insure both will produce the same results. Not doing so will cause subtle bugs in your game.

在这个任务域下，假设构成 `NavigateToEnemy` 的一串导航原子任务在展开完时，累计耗时刚好超过了规划器设定的时间阈值被自动截断——这会导致巨魔立刻开始动身朝敌人跑过去。**可是，假如当前世界状态里的体力值 `WsStamina` 其实是 `0` 呢？** 受限于 `DoTrunkSlam` 的前置条件，巨魔就算跑过去也根本砸不出这一下！（原本如果不截断，`DoTrunkSlam` 前置条件失败会触发整条分支回滚，巨魔根本不会白跑这一趟。）**自动化的局部计划截断，直接破坏了规划器对完整计划链条做前瞻合法性校验的能力！** 当然，你也可以辩解说“只要把体力检查提早写到上层方法的条件里就能避免”，但既然在 HTN 语法里把前置条件写在原子任务上和写在上层方法上都是合法写法，系统就应当保证两种写法产出一致的行为结果——否则必定会在游戏里埋下极难排查的诡异 Bug。

> Even if you feel that this isn’t a real concern, there is also the question of how to continue where the partial plan left off. We could just replan from the root, but that would require us to change the domain in some way to understand that it’s completed the first part of the full plan. In the case of our example, we would have to add a higher priority method that checks to see if we are in range to do the melee attack. But if we have to do this, what’s the point of the automated partial planning?

退一步讲，即便你觉得上面这个问题不足为虑，自动截断还面临着第二个难题：**等前半截局部计划执行完之后，该怎么从上次截断的地方接着往下规划？** 如果我们直接从根节点重新规划，那就迫使我们必须修改任务域，让它能识别“前半部分已经做完了”（放到上面的例子里，我们就得专门加一个检查是否已在近战范围内的高优先级方法）——可既然都得手动改任务域了，那搞“自动局部规划”的意义又何在呢？

> A better solution would be to record the state of the unprocessed list. With that we can modify the planner to start with a list of tasks, instead of the one root task. This would allow us to continue the search where we left off. Of course, we would not be able to roll back to before the start of the second part of the plan. Running into this case would mean that you’ve already run tasks that you should not have. So if the user runs into this case, they can’t use partial planning because there are tasks later in the plan that need to be validated in order to get the correct behavior.

针对续接问题，一个稍好的技术解法是把截断时剩余未处理的 `TasksToProcess` 栈保存下来，并改造规划器使其支持从一组待处理任务列表（而不仅仅是单个根任务）恢复启动，从而在截断点继续往后搜索。但即便如此，**你也永远不可能回滚到后半截计划起点之前了**——一旦后半截在展开时发现走不通需要回滚到前半截，就意味着 NPC 已经在真实游戏世界里执行了本不该执行的错误动作！所以，只要某个行为依赖后续任务的前置条件验证才能保证前面动作的合理性，就绝对不能对它启用自动局部规划。

> With *Transformers: Fall of Cybertron*, we simply built the partial plans into the domains. For us, the chance of putting subtle bugs into the game was high and we found that we were naturally putting partial plans in our NPC domains anyway when full plan validation wasn’t necessary. A lot of our NPCs were using the last example from Section 12.9 for navigation, which is also an example of partial planning.

正因如此，在《变形金刚：塞伯坦的陨落》实际开发中，**我们干脆放弃了自动截断，而是直接把局部计划显式编写在任务域（domains）的结构里**。对我们而言，自动截断引入隐蔽 Bug 的风险太高了；而且我们发现，在那些确实不需要做全链条校验的地方，编写任务域的人本来就会很自然地写出局部计划结构——事实上，我们游戏里大量 NPC 的移动逻辑直接采用的就是前文 **12.9 节末尾那种“发起后台异步导航后立即返回”** 的写法，而那本身就是局部规划的一种绝佳形态！

---

### 12.11 Conclusion ｜ 12.11 结语

> Going through the process of creating a simple NPC can be a real eye-opener to the details involved with implementation of any behavior selection system. Hopefully we have explored enough of hierarchical task networks to show its natural approach to describing behaviors, the re-usability and modularity of its primitive tasks. HTN’s ability to reason about the future allows an expressiveness only found with planners. We have also attempted to point out potential problems a developer may come across when implementing it. Hierarchical task networks were a real benefit to the AI programmers on *Transformers: Fall of Cybertron* and we’re sure it will be the same for you.

亲身走完一遍哪怕只是一个简单 NPC 的构建全过程，往往也足以让人大开眼界，看清实现一套实战级行为选择系统背后究竟牵涉多少魔鬼细节。希望本文对分层任务网络（HTN）的这番深入探索，已经向你充分展现了它在行为描述上的自然直观，以及其原子任务高度的可复用性与模块化优势。HTN 对未来状态进行推演的能力，赋予了它唯有规划器才具备的强大表达力；与此同时，我们也毫无保留地指出了开发者在亲手落地实现 HTN 时极易踩到的各种潜在陷阱与解法。在《变形金刚：塞伯坦的陨落》项目中，分层任务网络让全体 AI 程序员获益匪浅——我们相信，它也一定能为你带来同样的价值。

---

### References ｜ 参考文献

> - **[Erol et al. 94]** K. Erol, D. Nau, and J. Henler, “HTN planning: Complexity and expressivity.” *AAAI-94 Proceedings*, 1994.（HTN 规划的形式化复杂度与表达力奠基论文）
> - **[Erol et al. 95]** K. Erol, J. Henler, and D. Nau. “Semantics for Hierarchical Task-Network Planning.” Technical report TR 95-9. The Institute for Systems Research, 1995.（HTN 规划语义学技术报告）
> - **[Ghallab et al. 04]** M. Ghallab, D. Nau, and P. Traverso, *Automated Planning*. San Francisco, CA: Elsevier, 2004, pp. 229–259.（自动规划经典教材中关于 HTN 的专章）
> - **[HighMoon 10]** *Transformers: War for Cybertron*, High Moon Studios/Activision Publishing, 2010.（前作《变形金刚：塞伯坦之战》，采用 GOAP 架构）
> - **[HighMoon 12]** *Transformers: Fall of Cybertron*, High Moon Studios/Activision Publishing, 2012.（本作《变形金刚：塞伯坦的陨落》，采用本章所述全序前向分解 HTN 架构）
> - **[Jorkin 04]** Jeff Orkin. “Applying goal-oriented action planning to games.” In *AI Game Programming Wisdom 2*, edited by Steve Rabin. Hingham, MA: Charles River Media, 2004, pp. 217–227.（Jeff Orkin 关于将 GOAP 应用于游戏的经典开山文献）
