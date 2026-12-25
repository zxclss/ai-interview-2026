# [Vol.1 Ch.26] 战术位置选择：架构与查询语言（Tactical Position Selection: An Architecture and Query Language）

> **原书出处**：*Game AI Pro: Collected Wisdom of Game AI Professionals* (Volume 1, Chapter 26, pp. 337–359)  
> **作者**：Matthew Jack（Crytek / Moon Collider，《孤岛危机 2》AI 核心架构师）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter26_Tactical_Position_Selection.pdf)  
> **工程延伸**：本章介绍的 CryEngine **TPS（Tactical Point/Position System）** 与同书第 27 章《子弹风暴》的空间查询系统一脉相承，正是如今 Unreal Engine 标准组件 **EQS（Environment Query System，环境查询系统）** 最直接的工业界先驱与架构蓝本。

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段啃英文，**只需读完本部分（约 10 分钟）**，即可 100% 掌握《孤岛危机 2》工业级战术选点系统（TPS）的全链路架构、零运行时开销的查询 DSL 设计、一招鲜吃遍天的 `Directness` 空间推进公式、基于最大二叉堆与 `[minScore, maxScore]` 区间的动态剪枝求值算法，以及小队协同和主机级性能优化的全部实战精髓。

### 1. 核心痛点与设计定位：如何为 AI 注入空间移动的“人类常识”？

在任何游戏（尤其是射击游戏）中，**移动与站位选择是 AI 最外显的门面**——它既决定了 AI 的战斗力，也向玩家直观传递了角色当前的战术意图与性格。战术选点最核心的难题，归根结底是策划与玩家都会发出的灵魂拷问：**“为什么他非要跑去这里，明明凭常识应该躲去那边才对？”**

为了模拟这种空间“人类常识”，业界演化出了三种典型路径，本章架构在“策划可控性”与“动态沙盒涌现”之间取得了极佳的工业平衡：

| 对比维度 | 触发器与硬编码脚本（Triggers & Scripting） | 单一全能巨型效用查询（Über-Query） | 上下文查询库 + 专用 DSL 架构（本章 TPS 方案） |
| :--- | :--- | :--- | :--- |
| **核心思路** | 由关卡策划逐个战斗区域手摆触发器、硬指定移动路线 | 试图用一条包含十几个权重的超级查询通吃所有地形与战术 | 将问题按 **上下文（Context = 行为 × 环境）** 拆解为轻量查询库，用声明式 DSL 组合原子准则 |
| **沙盒与动态适应性** | ❌ 极差，仅限线性关卡，无法应对可破坏掩体与开放沙盒 | ✅ 具备动态性，但极端地形下极易算出反直觉怪点 | ⭐⭐⭐ **极强**，支持静态掩体库 + 动态网格/环形采样 + 多级 Fallback 降级兜底 |
| **调参难度与可预测性** | 无需调参，但人肉铺设耗时巨大 | ❌ **灾难级**，十几个权重互相拉扯，改一处坏十处 | ⭐⭐⭐ **极高**，倡导“重过滤条件、轻打分权重（仅留 1～2 个）”与正交准则，结果高度可预测 |
| **与决策层的闭环协同** | 单向执行脚本指令 | 总是强行返回最高分点，掩盖了战术不可行的事实 | **双向反馈闭环**：彻底找不到合法点时返回 **查询失败（Failure）** 写黑板/发信号，驱动行为树临机变阵 |
| **运行期 CPU 开销** | 极低 | 极高（所有候选点跑满昂贵射线与路径计算） | **高度可控**（Lua 预编译字节码 + 二叉堆上下界动态剪枝跳过昂贵权重 + 异步射线与分帧时间切片） |

---

### 2. 系统整体架构与运行闭环

TPS 系统并不是一个孤立的算点函数，而是一套由**离线解析器、上下文查询库、多源候选点数据库、异步分帧调度器与三段式动态求值管线**组成的完整闭环子系统：

```mermaid
flowchart LR
    subgraph Offline["加载期：零运行时开销 DSL 编译"]
        DSL["Lua 表查询脚本\n(Options: Generation / Conditions / Weights)"] --> Parser["查询语言解析器\n(剥离胶水词 + 类型校验 + 编译为类字节码)"]
        Parser --> QLib["上下文查询库\n(Query Library)"]
    end

    subgraph Brain["高层决策层"]
        BT["行为树 / 状态机\n(结合当前 Behavior × Environment 选定 Context)"]
    end

    QLib -- "按 Context 匹配查询" --> BT
    BT -- "发起异步选点请求" --> Sched["TPS 调度器 (Scheduler)\n分帧时间切片 + 异步射线挂起/恢复"]

    subgraph Pipeline["TPS 核心求值管线 (按 Option 顺序逐级尝试)"]
        DB["多源点数据库\n(静态掩体锚点 / 掩体导轨 / 关卡语义点)"] --> Gen["1. 候选点收集与即时生成\n(空间哈希检索 / 动态网格与同心圆采样)"]
        Sched --> Gen
        Gen --> Cheap["2. 廉价准则一趟批处理\n(廉价 Conditions 快速剔除 + 廉价 Weights 算初分)"]
        Cheap --> Heap["3. 最大二叉堆动态求值\n(按 maxScore 建堆，交错执行昂贵过滤与昂贵权重剪枝)"]
        Heap --> Res["4. 结果输出与可视化调试\n(返回 Top-K 点/实体元数据，渲染四色调试球)"]
    end

    Res -- "成功：驱动移动 / 锁定目标" --> BT
    Res -- "所有 Option 均失败：写黑板 / 发信号切换战术!" --> BT
```

1. **查询语言与预编译解析器（Query Language & Parser）**：借用宿主脚本（如 Lua 表、JSON 或可视化节点）编写人类易读的声明式查询，但在**加载期直接解析编译为紧凑的 C++ 类字节码结构**，保证运行期 **0 脚本虚拟机开销**，同时支持开发期热重载（Hot-reload）秒级调参。
2. **上下文与查询库（Contexts & Query Library）**：放弃“一条超级查询打天下”的幻想，把每个具体行为（如左翼包抄、交替掩护、撤退）与具体环境（如茂密森林、城市废墟街道）的组合定义为独立 **Context**。对环境有了明确假设后，每条查询只需寥寥几行准则即可精准表达意图。
3. **多级备选降级（Options & Fallbacks）与失败反馈（Failure Feedback）**：
   - **内部降级（Fallback Option）**：一条查询可包含按优先级排列的多个子查询（`Option 1`, `Option 2`...）。例如脚下掉手雷时，`Option 1` 找 15m 内能防敌人的硬/软掩体；若局部刚好没树，自动退入 `Option 2` 在周围 10m 动态撒网格点，随便找个能挡住视线的开阔点先躲开爆炸——**把局部地形瑕疵消化在查询内部，不惊动高层行为树**。
   - **外部反馈（Informative Failure）**：若所有 Option 全军覆没，说明**当前战术本身已不成立**（如森林左翼已经包抄到地图死角无路可走）。TPS 拒绝“矮子里拔将军”强行给烂点，而是向黑板写入状态或发送失败信号，通知行为树立刻切换战术或终止小队协同动作。
4. **多源候选点统一抽象（Database + On-the-fly Generation）**：无论是策划手摆的带朝向锥掩体锚点（Hide Anchors）、《孤岛危机 2》基于掩体轮廓自动生成的连续**掩体导轨（Cover Rails）**、狙击点/咽喉要道等语义点，还是运行时按需生成的矩形网格（Grid）、同心圆环（Circles）乃至场上特定类型实体（Entities），在进入求值管线后全部封装为统一接口的候选对象。缺失某属性的动态点自动返回符合直觉的默认值（如开阔地网格点查 `providesHighCover` 直接返回 `false`）。

---

### 3. 核心语法、评分数学公式与二叉堆动态剪枝算法精讲

#### （1）精巧正交的查询 DSL 语法设计
Crytek TPS 将每条准则写成 `键 = 值` 的词法组合：`[min_|max_]<准则名>_[胶水词]_[目标对象] = <阈值或权重>`：
- **准则与作用对象解耦（`Criterion` + `Object`）**：绝不硬编码 `distanceFromTarget`、`distanceFromPlayer` 等冗余函数，而是将计算逻辑 `distance` 与目标对象（`puppet` 请求者自身、`target`/`attentionTarget` 当前攻击目标、`player`、`referencePoint`、`squadCenter` 小队中心等）正交组合，令准则复用率呈指数级放大。
- **胶水词零成本可读性（Glue Keywords）**：允许在准则与对象之间自由插入 `from`、`to`、`at`、`the` 等介词（如 `canReachBefore_the_target`、`distance_from_puppet`），解析器在编译期直接丢弃胶水词，兼顾自然语言般的阅读体验与底层严谨性。
- **`min_` / `max_` 前缀实现“权重↔条件”无缝双栖转换**：
  - **无前缀（作 `Weights` 打分）**：所有连续值准则都预先声明了合理物理上下限（例如把距离截断在游戏有效交战半径 `[0, 30m]` 内），**先统一归一化到 `[0, 1]` 区间**，再乘以用户指定的正/负权重系数累加。这彻底消除了极端远距离异常值把总分冲垮的隐患，也让后面的二叉堆上下界剪枝成为可能！
  - **加 `min_` 或 `max_` 前缀（作 `Conditions` 过滤）**：跳过 `[0, 1]` 归一化，直接拿**原始物理数值**与给定阈值做比较输出布尔值（如 `min_distance_from_puppet = 5` 表示硬性要求距离自身至少 5 米）。

#### （2）黄金空间推进准则：`Directness`（直达率 / 趋近效率）公式
当 AI 需要从掩体到掩体分段跃进逼近目标时，直接给“离目标距离”挂负权重（`distance_from_goal = -1.0`）非常难调——它会拼命怂恿 AI 一步跨到终点脸上，且与其它权重极难平衡。作者提出了极其优雅的**每单位移动距离所换取的向目标推进效率**指标 —— **`Directness`（直达率）**（原书公式 26.1）：

$$\text{directness} = \frac{d(\text{agent}, \text{goal}) - d(\text{point}, \text{goal})}{d(\text{agent}, \text{point})}$$

由三角不等式可知，$\text{directness}$ 恒落在 **`[-1, 1]`** 之间（候选点恰好位于自身通往目标的直线上时为 `+1`，完全背道而驰时为 `-1`，与目标保持等距横向移动时为 `0`）。**仅仅这一个正交无量纲公式，就能零调参派生出 4 种截然不同的核心战术动作**：
1. **稳步掩体跃进（Hop-by-hop Advance）**：设硬条件 `min_directness_to_referencePoint = 0.5`（不管这步跨多远，每跑 10 米至少把与目标的距离拉近 5 米，步幅大小完全交由生成半径或其它条件独立控制）。
2. **有序掩体撤退（Tactical Retreat）**：设硬条件 `max_directness_to_referencePoint = -0.5`。
3. **侧翼包抄（Flanking）**：同时卡死上下界 `min_directness_to_target = -0.1, max_directness_to_target = 0.1`——强制筛选出“既不明显靠近敌人、也不远离敌人”的等距圆弧侧向掩体，天然形成绕侧包抄！
4. **森林蛇皮折线突进（Zigzagging Charge）**：既想要快速逼近玩家，又不能走直线当活靶子？直接组合 **`Conditions: min_directness_to_target = 0.5`** + **`Weights: directness_to_target = -1.0`**！AI 会在死守“每跑 2 米至少推进 1 米”底线的前提下，**故意挑选最曲折、最偏离直线的掩体**，配合森林树木的不规则分布与玩家移动，瞬间涌现出极具压迫感的之字形高速突进！

#### （3）基于最大二叉堆与 `[minScore, maxScore]` 的动态惰性求值算法
传统的三段式求值顺序（`1. 廉价过滤 → 2. 算完所有权重并排序 → 3. 从高分到低分跑昂贵射线过滤，一旦通过立即返回`）有一个明显短板：**它无法跳过“昂贵的权重”（如真实 NavMesh 寻路距离、对多敌人的综合暴露度评估）**。为此，本章设计了一套保证结果与全量求值 **100% 数学等价** 的动态分支定界求值算法：

1. **一趟扫清廉价准则**：对所有候选点同步跑完所有**廉价过滤条件**（淘汰非法点）和**廉价打分权重**，得到每个幸存点的当前基础分 `baseScore`。
2. **利用 `[0, 1]` 归一化性质预估理论得分上下界**：
   - 统计尚未执行的**昂贵权重**中，所有正用户乘数之和 $W_{\text{pos}} = \sum_{w_i > 0} w_i$，以及所有负用户乘数之和 $W_{\text{neg}} = \sum_{w_j < 0} w_j$。
   - 因为每个昂贵权重未来的归一化返回值必在 `[0, 1]` 之间，每个点最终可能拿到的理论最低分与最高分初始即为：
     $$\text{minScore} = \text{baseScore} + W_{\text{neg}}, \qquad \text{maxScore} = \text{baseScore} + W_{\text{pos}}$$
3. **构建最大二叉堆（Binary Max-Heap）**：为每个点维护元数据 `{ point, evalStep, minScore, maxScore }`，在连续内存数组（如 `std::vector`）上按 **`maxScore` 最大** 建堆——堆顶 `pointHeap[0]` 永远是当前**理论上限潜力最高**的候选点。
4. **单步惰性求值与“堆性质”权重剪枝循环**：每次循环查看堆顶 `best = pointHeap[0]`：
   - **终止判定**：若 `best.evalStep > finalEvaluationStep`，说明理论上限最高的点已经跑完了所有考验，它的分数已彻底确定且不可能被任何其他点反超——**直接作为全局最优解返回**（如需返回 Top-K 个点则弹出堆顶继续循环）！
   - **若下一步是昂贵过滤条件（Condition）**：对 `best` 执行该条件；不通过则 `pop_heap` 淘汰该点，通过则 `best.evalStep++`。
   - **若下一步是昂贵权重（Weight）—— 核心剪枝魔法**：利用完全二叉堆的性质，堆顶元素的左右子节点 `pointHeap[1]` 和 `pointHeap[2]` 分别是左右两棵子树中 `maxScore` 最大的元素！因此只需做 **2 次浮点比较**：
     ```cpp
     if (best.minScore > pointHeap[1].maxScore && best.minScore > pointHeap[2].maxScore)
     ```
     一旦成立，意味着 **`best` 哪怕在最倒霉情况下的保底分（`minScore`），都已经碾压了全场任何其他点在最理想情况下的理论天花板（`maxScore`）**！此时 `best` 稳坐钓鱼台，**直接跳过当前及后续所有尚未计算的昂贵权重**（仅需继续验证剩余的硬过滤条件即可）！
   - **收紧区间并更新堆**：若尚不满足剪枝条件，则老实计算该昂贵权重的归一化值 $v \in [0, 1]$ 与乘数 $m$，消除该项的不确定性以收窄 `[minScore, maxScore]`（无论 $m$ 正负，`minScore` 必单调递增、`maxScore` 必单调递减）：
     - 当 $m > 0$ 时：`minScore += v * m`；`maxScore -= (1 - v) * m`；
     - 当 $m \le 0$ 时：`minScore -= (1 - v) * m`；`maxScore += v * m`；
     随后 `best.evalStep++` 并调用 `update_heap`（等价于 `pop_heap` + `push_heap`，复杂度 $O(\log n)$）重排堆序。

---

### 4. 实战避坑指南与 3A 大师级工程巧思

1. **防调参泥潭铁律：能写 Condition 绝不写 Weight，把每个 Option 的权重压到 1～2 个**
   - 新手最爱把所有偏好都塞进 `Weights` 慢慢凑系数；老手则会把方向限制（如“必须在左侧”）、推进下限（`min_directness`）统统写成非黑即白的 `Conditions`，把掩体材质偏好拆成“Option 1 只看硬掩体 + Option 2 Fallback 看软掩体”，最后留在 `Weights` 里的往往只有唯一的 `distance_from_puppet = -1.0`。这样写出的查询行为极其稳定、一眼看穿结果。
2. **防被敌人抢先截胡（`canReachBefore`）与防半路折返鬼畜（`CurrentHidepoint`）**
   - **抢点穿帮**：AI 吭哧吭哧跑向一个掩体，结果敌人离得更近先把掩体占了，AI 呆在开阔地急刹车拐弯，显得极其愚蠢。在《孤岛危机 1》中，`canReachBefore_the_target = true`（假定双方移速相近，直接剔除离敌人比离自己更近的点）甚至是不可关闭的底层硬约束；同时全局注册“已被队友认领的移动目标点”严禁重复认领。
   - **移动决策惯性**：一旦选好点迈步出发，千万不要每帧重跑完整查询（否则某个备选点分数高了 0.01 分就会导致角色在战场上左右横跳鬼畜）。正确做法是周期性对**当前已选中的单点（`CurrentHidepoint`）**跑一条**无权重、仅含核心生死底线条件**的轻量复验查询——只要该点依然“够用（Good enough）”就坚定跑完；只有暴露失效时才重跑完整查询（手雷落脚等剧变则直接由行为树打断切换行为）。
3. **无中心编排的小队凝聚力与“涌现式交替蛙跳推进（Leapfrogging）”**
   - 不要用 `Weights = {distance_to_squadCenter = -1.0}` 去拉扯队员（会跟其它战术权重打架），而是直接把小队平均位置 `squadCenter` 作为**候选点收集圆心与最大半径约束**：`Generation = {hidespots_from_target_around_squadCenter = 10}`！
   - **神奇的涌现效果**：小队向共同目标推进时，跑得快的前锋一旦冲到 `squadCenter` 半径边缘，其查询就会因为“更靠前的点都在小队半径之外”而返回无点可用，前锋只需对这种失败做“原地待命掩护”；等落后的殿后队员跟上来、推着 `squadCenter` 往前挪动后，前锋的查询自然解锁继续前插——**无需一行显式检查队友相对位置的代码，全自动涌现出极其逼真的小队交替掩护蛙跳推进**！即便某队员为躲手雷或捡弹药临时脱离约束，他依然参与计算 `squadCenter`，大部队也不会丢下他跑太远。
4. **掩体争抢（Contention）与玩家友军同伴（Companions）的黄金准则**
   - 多线程/多智能体并发查询可能同时相中同一个掩体：无需退化为全列表返回（会废掉二叉堆早停优化），只需让每次查询**多返回 1～2 个次优备选点（Top-2 / Top-3）**，增量开销极小却能优雅化解抢点冲突。
   - 与玩家并肩作战的友军 NPC 最怕“挡枪线、抢掩体、或者缩在玩家视野外毫无存在感”。组合两条专用准则即可破局：
     - `crossesLineOfFire_from_player = false`：做 2D 线段相交测试，严禁选需要横穿玩家前向射界才能到达的点；
     - `min_cameraCenter = 0`（必须在屏幕视锥内，屏中心为 `1`、边缘为 `0`、屏外为负）配合负权重 `cameraCenter = -1.0`：逼着队友**既留在玩家余光视野里刷存在感，又自觉贴着屏幕边缘站位不挡视野**！（实战中需对玩家朝向做时间平滑滤波，并结合关卡移动主干道“Golden Path”与潜在射击目标预测，防止玩家转头张望时队友跟着瞎跑。）
5. **主机级性能优化与四色可视化调试闭环**
   - **消灭与延迟物理射线**：优先用带方向锥的静态掩体锚点做点积测试，或像《孤岛危机 2》那样预映射掩体几何轮廓（被炸毁时动态重映射）来做免射线遮挡判定；真正躲不掉的“探头射击姿态验射界”射线必须推迟到二叉堆最末端异步提交。
   - **分帧切片与推测性预投递（Speculative Execution）**：廉价阶段一气呵成跑完后建堆；堆阶段每算完堆顶 1 个昂贵准则就看一眼帧耗时预算，超时或遇到异步射线时直接挂起堆状态留待下帧恢复。为掩盖异步射线跨帧延迟，可在等待期间**切换去跑其他 AI 的查询提升吞吐量**，甚至对堆顶排名前几的候选点**推测性地并发提前发起异步射线**！
   - **四色球实时调试器**：千万别按分数高低搞渐变色（关键分差往往很微小，肉眼根本分不清颜色深浅）！Crytek 实践证明最清晰的方案是**离散状态四色球 + 头顶印精确数字分**：⚪**白色** = 最终夺冠点、🟢**绿色** = 通过全部条件合法点、🔴**红色** = 条件失败淘汰点（可像《子弹风暴》那样附带打印死于哪条条件）、🔵**蓝色** = 因二叉堆剪枝优化而仅被部分求值的点，辅以控制台输出解析后的字节码清单防写错脚本。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Tactical Position Selection (TPS)** | 战术位置选择（战术选点系统） | CryEngine 中负责基于效用评估与硬条件过滤为 AI 挑选最佳移动、射击或刷新位置的子系统 |
| **Domain-Specific Language (DSL)** | 领域特定语言 | 本章基于 Lua 表语法构建、加载期编译为无虚拟机开销字节码的空间查询声明语言 |
| **Context** | 上下文（情境） | 智能体当前执行的“具体行为（Behavior）”与所处“环境类型（Environment）”的特定组合 |
| **Option / Fallback** | 查询选项 / 备选降级方案 | 单条查询内按序排列的子查询；首选 Option 找不到合法点时自动放宽条件或换生成方式尝试下一 Option |
| **Criterion / Object / Glue Keyword** | 准则 / 作用对象 / 胶水关键字 | 查询词条的三大要素：评估方法（如 `distance`）、参照目标（如 `puppet`/`target`）及仅用于提升可读性的介词 |
| **Hidespot / Hide Anchor** | 隐蔽点（掩体点） / 隐蔽锚点 | 能提供掩护的候选位置；早期《孤岛惊魂》《孤岛危机》中由策划放置、带遮挡方向锥的静态掩体点称为隐蔽锚点 |
| **Cover Rail** | 掩体导轨 | 《孤岛危机 2》引入的连续路径式掩体表示，AI 可沿导轨任意位置躲避或移动，查询时按需在导轨上动态采样候选点 |
| **Hard Cover / Soft Cover** | 硬掩体 / 软掩体 | 能真正阻挡子弹物理穿透的坚固掩体（如混凝土墙、车体） / 仅能遮挡视线的掩体（如灌木丛、薄木板） |
| **Directness** | 直达率（趋近效率） | 移动到候选点所缩短的目标距离与实际移动路程之比（范围 `[-1, 1]`），用于正交控制推进、撤退、包抄与之字冲锋 |
| **CanReachBefore** | 抢先可达判定 | 检验智能体是否比主要对手离候选点更近的过滤条件，防止选出会被敌人抢先占领的尴尬掩体 |
| **CurrentHidepoint** | 当前已选隐蔽点生成准则 | 仅生成智能体当前正前往的那一个目标点以做轻量级“是否依然够用”周期复验的准则，赋予移动决策惯性 |
| **Spatial Coherency / `squadCenter`** | 空间凝聚力 / 小队中心 | 保持小队成员聚拢作战的空间约束属性；常以小队成员平均位置 `squadCenter` 作为候选点生成圆心来实现 |
| **Leapfrogging** | 蛙跳推进（交替掩护推进） | 小队前锋受限于 `squadCenter` 半径自动停下等待后卫跟上、随后交替前插的涌现式战术协同移动 |
| **Hidespot Contention** | 隐蔽点争抢（掩体竞争） | 多名队友或多线程并发查询时争夺同一优质掩体点的冲突问题，常通过小队级分配或返回 Top-K 备选点解决 |
| **Line-of-Sight (LOS) / Line-of-Fire (LOF)** | 视线 / 射界（枪线） | 角色与目标间的视觉通视连线 / 武器射击弹道方向线（友军同伴 AI 需避免横穿玩家的 LOF） |
| **Binary Heap Dynamic Evaluation** | 二叉堆动态求值策略 | 基于 `maxScore` 最大堆与 `[minScore, maxScore]` 区间收紧，在不影响结果精度的前提下动态跳过昂贵权重的算法 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 337–359 页）保持 **100% 逐段、逐列表、逐代码块、逐公式、逐图 1:1 严格对应**，零删减、零合并、零缩写。英文原文置于引用块中，紧随其后为中文精译与代码详注。

---

### 26.1 Introduction ｜ 26.1 引言

> Agent movement is arguably the most visible aspect of AI in any game, and this is particularly true of shooters. Choosing between positions—and generating those positions to consider in the first place—is critical to the success of these games. Not only is it key to an agent’s effectiveness in combat, but it also visibly communicates his role and status in that combat. More generally in games, an agent’s movement helps define his personality and often much of the core gameplay.

在任何游戏中，智能体（agent）的移动都可以说是 AI 最直观外显的方面，在射击游戏中尤为如此。在众多位置之间做出抉择——以及首先生成这些可供考量的候选位置——对于这类游戏的成败至关重要。这不仅直接决定了智能体在战斗中的作战效能，还能以可视化的方式向玩家传递它在当前战斗中所扮演的角色与所处的状态。更广泛地说，在各类游戏中，智能体的移动方式有助于塑造其性格特征，并往往构成了核心玩法体验的重要组成部分。

> In this article, we describe a complete architecture for choosing movement positions as part of sophisticated AI behavior. We outline a query language for specifying those positions, consider how position selection integrates with our behaviors, and give some specific building blocks and best practices that will allow us to develop queries quickly and to the best effect. Performance is given special attention, both to ensure our results reach the final game and to allow us to employ more powerful query criteria. We also discuss techniques for handling group movement behavior and the tools required for effective development.

在本文中，我们将完整阐述一套用于挑选移动位置的系统架构，以作为复杂精细 AI 行为的有机组成部分。我们将勾勒出一门用于描述这些目标位置的查询语言（query language），探讨位置选择如何与高层行为逻辑相集成，并给出若干具体的构建模块与最佳实践，帮助开发者快速编写出效果拔群的查询。我们还会对**性能（performance）**给予特别关注——这既是为了确保我们的设计成果能够真正落地到最终发售的游戏中，也是为了让我们有足够的算力预算去运用更强大的查询准则（query criteria）。此外，我们还将讨论处理群体移动行为（group movement behavior）的技术，以及高效开发所必需的配套工具。

> Techniques developed for the Tactical Position Selection (TPS) system, a CryEngine component used in *Crysis 2* and other upcoming titles, provide the core of this chapter [Crytek 11]. We supplement this with a number of approaches seen in other games, as well as promising directions for future work.

本章的核心内容源自为 **战术位置选择（Tactical Position Selection，简称 TPS）** 系统所研发的一系列技术——TPS 是 CryEngine 引擎的一个核心组件，已应用于《孤岛危机 2》（*Crysis 2*）及后续多款新作中 [Crytek 11]。在此基础上，我们还补充了其他多款游戏中采用的方法，以及未来值得探索的若干极具潜力的研究方向。

---

### 26.2 Motivation ｜ 26.2 设计动机

> Any system used for choosing movement locations faces design pressures from many directions. It must be flexible and expressive, as it will define the movement possible for our agents. It must be capable of rapid, iterative development, and it must include powerful tools, as these will limit the quality of our final behaviors. Finally, since it is used frequently and in reaction to the player, it must be a fast and efficient workhorse, delivering results within a few frames while always remaining within CPU budgets.

任何用于挑选移动位置的系统都会面临来自四面八方的设计压力。首先，它必须足够灵活且富有表达力，因为它直接定义了智能体所能展现出的移动上限；其次，它必须支持快速迭代开发，并且必须配备强大的调试工具，因为工具链的水平将直接限制最终 AI 行为的品质上限；最后，由于该系统需要针对玩家的动作做出高频响应，它必须是一匹快而高效的主力驮马——既要在短短几帧之内交付选点结果，又必须时刻严格控制在 CPU 性能预算之内。

> The core problem of tactical position selection comes down to the question that designers will ask you when they are working with your behaviors: “Why did he move here, when it’s just common sense that he should move there instead?” It’s a question you should be asking yourself as you test your AI, because it’s the question that players will ask themselves too.

战术位置选择的核心痛点，归根结底可以浓缩为策划在调试你的 AI 行为时会向你发出的那个灵魂提问：“为什么他非要移动到这儿，明明凭常识也知道他应该去那儿才对啊？”这也是你在测试自己的 AI 时最应该反复追问自己的问题，因为玩家在游玩时同样会在心里问出一模一样的问题。

> Modeling that “common sense” is what makes this such a tough problem. Indeed, many shooters decide to use triggers and scripting to orchestrate the movements of their AI, leaving it to designers to provide that human judgment in each and every case—and this can be highly effective. However, this is a time-consuming process not suited to all development cycles, inherently limited to linear gameplay, and unsuitable for open sandbox games.

正是对这种“人类常识（common sense）”的建模，让战术选点成了一道如此棘手的难题。事实上，许多射击游戏干脆决定使用触发器（triggers）和关卡脚本（scripting）来编排 AI 的一举一动，把每一种具体情境下的人类判断力完全交由关卡策划去逐一手工填补——这种做法确实能达到非常出色的演出效果。然而，这是一个极其耗时的过程，并不适合所有的研发周期；而且它天然局限于线性流程玩法，完全无法胜任开放沙盒游戏（open sandbox games）。

> With the right abstractions and efficient processing, we can describe that human intuition for the range of contexts that our agent will encounter, and strike a powerful balance between specification and improvisation. In the process, we greatly speed up our behavior prototyping and development and gain a versatile tool for a wide range of gameplay applications.

只要拥有恰当的抽象层次与高效的底层处理机制，我们就能针对智能体将会遭遇的各类情境把这种人类直觉描述出来，并在“精确指定（specification）”与“临机发挥（improvisation）”之间达成强有力的平衡。在此过程中，我们不仅能大幅加快行为原型验证与正式开发的速度，还能收获一件可广泛应用于各类玩法场景的多面手利器。

---

### 26.3 Fundamentals ｜ 26.3 基本原理

> At their core, systems of this kind typically take a utility-based approach [Mark 09, Graham 13], evaluating the fitness of a set of points with respect to the requirements of a particular agent in order to identify the best candidate. Sources for these points are discussed in the Generation section, but they may be placed by designers, generated automatically, or some combination of the two. Usually we will collect or generate points within a specified radius of our agent’s current position before beginning evaluation.

从核心机制上看，这类系统通常采用**基于效用（utility-based）**的方法 [Mark 09, Graham 13]：对照特定智能体的需求，对一组位置点的契合度（fitness）进行评估，从而找出最佳候选点。这些位置点的来源将在后文的“收集与生成（Generation）”小节中详细探讨，它们既可以由策划手动放置，也可以由程序自动生成，或者是两者的某种结合。通常在开始评估之前，我们会先在智能体当前位置周围的指定半径范围内收集或生成这批候选点。

> Evaluation will first filter out unsuitable points based on criteria such as the minimum distance from a threat and the direction(s) from which they provide cover. It will then score the remaining points based on desirability criteria such as how close they are to a goal point or how exposed they are to a number of threats.

评估过程首先会依据一系列过滤准则（例如与威胁源的最小安全距离、能够提供掩护的方向等）筛除掉不合格的点；随后，再依据一系列偏好度准则（例如距离目标点有多近、暴露在多个威胁源下的程度如何等）对剩余的合格点进行打分。

> We then choose the highest-scoring valid point as the result and use this as a movement target for our agent. By combining various criteria in different ways and weighting their effect on the score, we can produce effective queries for different agent types, environments, and behaviors. We can also use the same system for other applications, such as targets to shoot at or spawn locations. Good examples of tactical position selection have been given in previous work [Sterren 01, Straatman et al. 06] and in this book [Zielinski 13].

接着，我们选出得分最高的有效点作为最终结果，并将其用作智能体的移动目标。通过以不同方式组合各类准则，并为它们对总分的影响赋予不同权重，我们就能针对不同的智能体类型、环境以及行为构造出行之有效的查询。不仅如此，我们还可以将同一套系统复用于其他应用场景，比如挑选射击目标或出生刷新位置（spawn locations）。此前的经典文献 [Sterren 01, Straatman et al. 06] 以及本书的另一章节 [Zielinski 13] 中都给出了战术位置选择的优秀实例。

---

### 26.4 Architecture ｜ 26.4 系统架构

> Our tactical position selection system comprises a number of subsystems, and it must also integrate with the rest of the AI framework. Figure 26.1 shows the overall structure of the architecture.

我们的战术位置选择系统由多个子系统共同组成，同时它还必须与整个 AI 框架的其余部分紧密集成。图 26.1 展示了该架构的整体结构。

![Figure 26.1: An architecture for tactical position selection.](../images/16-fig26-1.png)
*图 26.1：战术位置选择（TPS）系统整体架构图（`Query Language Parser` 将查询语言解析存入 `Query Library` 查询库；`Behavior Tree` 行为树中的具体 `Behavior` 行为节点按当前上下文从库中选定查询，提交给 TPS 系统的 `Scheduler` 调度器；随后结合 `Point Database` 点数据库依次经过 `Generation` 候选点生成、`Evaluation` 过滤与权重评估，最终通过 `Results` 将选点结果或失败反馈回传给行为节点）。*

> The specification of individual queries can be thought of as the first step in the process of position selection, and a powerful specification language forms the first component in our architecture. We use this to build a library of context-specific queries to express each of our agent’s behaviors in each of the environments it will encounter.

单条查询的编写定义可以看作位置选择流程的第一步，因此一门强大的**查询描述语言（specification language）**构成了我们架构中的第一个核心组件。我们利用它来构建一个**特定于上下文的查询库（library of context-specific queries）**，用以表达智能体在将会遭遇的每一种环境中所执行的每一种行为。

> We employ a high-level AI framework, such as a behavior tree or finite-state machine, to provide the current context, which is the combination of the agent’s current behavior and its current environment. We then use the context to select the appropriate query from the library. Should a query fail to find a valid location, this can serve as an input to the high-level framework, allowing it to respond should circumstances change.

我们使用一套高层 AI 决策框架（例如行为树或有限状态机）来提供当前的**上下文（context）**——即智能体“当前行为”与“当前所处环境”的组合。随后，我们根据该上下文从查询库中选出对应的查询。一旦某条查询未能找到任何合法位置，这一失败结果本身就可以作为反馈输入回传给高层 AI 框架，使其能够在战局环境发生变化时及时做出应变。

> We use a database of points, which may be manually placed or procedurally generated, to form the main input data for the evaluation process. A scheduler will often be required to help manage asynchronous queries and to amortize their cost.

我们使用一个**点数据库（database of points）**（其中的点既可由人工手动布置，也可由程序化算法自动生成）作为评估流程的主要输入数据源。此外，通常还需要一个**调度器（scheduler）**来协助管理异步查询，并将它们的计算开销分摊到多帧之中。

> Evaluation itself begins with generation, where points are collected from the database or generated on the fly, as required by the query specification, to form the set of candidate points for each query. We then filter those candidates with conditions, and apply weights to those that remain, as described above. In practice these two tasks may be interleaved for more efficient evaluation and spread over multiple frames by the scheduler. Finally, the full results of that evaluation may be displayed in the world graphically and summarized in the log for debugging before being reduced to the one or more points required by the query. In addition, each of these stages may be monitored by profiling systems.

评估流程本身始于**生成阶段（generation）**：系统按照查询定义的规范，从点数据库中收集现成点，或者在运行时即时动态生成点，从而构成该条查询的候选点集合。接着，正如前文所述，我们用条件（conditions）对这些候选点进行过滤，并对留存下来的点应用权重（weights）打分。在实际工程实现中，为了获得更高的求值效率，过滤与打分这两项工作可能会交错穿插进行，并由调度器分摊到多个帧上执行。最后，在将评估结果缩减为查询所要求的一个或多个最终输出点之前，系统可以在游戏世界中以图形化方式把完整的评估结果渲染出来，并在日志中输出摘要以供调试。此外，上述每一个执行阶段都可以接入性能剖析（profiling）系统的监控。

#### 26.4.1 A Query Specification Language ｜ 26.4.1 查询描述语言

> Expressing common-sense spatial reasoning is not something C++ or any common scripting language was designed for. The case for Domain-Specific Languages (DSLs) has been eloquently argued at the Game Developer’s Conference [Evans 11] and here a powerful means of expression allows us to focus on the intrinsic problem and achieve rapid iteration. The key attributes of a successful query language for position selection are:

无论是 C++ 还是任何常见的通用脚本语言，其设计初衷都不是为了表达基于常识的空间推理。关于在游戏 AI 中引入**领域特定语言（Domain-Specific Languages，简称 DSL）**的必要性，在游戏开发者大会（GDC）上已有过非常精彩透彻的论证 [Evans 11]；而在战术选点这一问题上，一套强大的表达手段能够让我们聚焦于空间问题本身，并实现极速迭代。一门成功的位置选择查询语言应当具备以下四大关键特质：

> - *Abstraction*—We gain a lot of power if we can reapply existing criteria (keywords) in new ways.
> - *Readability*—The intent of a query should be understood as easily as possible by developers.
> - *Extensibility*—It should be easy to add new criteria to the language.
> - *Efficiency*—The language itself should not add overhead to the evaluation process.

- **抽象性（Abstraction）**——如果我们能够以全新的组合方式重复运用已有的准则（关键字），就能释放出巨大的威力。
- **可读性（Readability）**——开发人员应当能够尽可能轻松直观地看懂一条查询背后的战术意图。
- **可扩展性（Extensibility）**——向语言中新增自定义准则应当非常简便。
- **高效性（Efficiency）**——语言本身不应当给运行期的求值过程增加额外性能开销。

> Many DSLs are built on top of existing languages. When developing the query language for tactical position selection within Crytek, we exploited Lua tables to provide the basic structure, but then parsed the content into a bytecode-like format so that no Lua was used by the system at runtime. The following is a simple example in that syntax.

许多 DSL 都是构建在现有宿主语言之上的。在 Crytek 内部研发战术位置选择的查询语言时，我们巧妙利用了 Lua 表（Lua tables）来提供基础语法结构，但随后在加载时将其内容解析成一种**类字节码（bytecode-like）格式**，从而保证系统在运行期求值时完全不涉及任何 Lua 调用开销。下面就是采用该语法编写的一个简单示例。

> Listing 26.1 shows a query that is made up of two subqueries, called “options.” The first option is preferred but, should it fail, subsequent options will be tried in the order that they are specified before failure is reported. In this example, the first option will collect hidespots effective against the current attack target within a radius of 15 m around the agent, discarding any that are less than 5 m from the agent and discard any point closer to the attack target than the agent himself. Of the points that remain, it will prefer any hard cover that is available to any soft cover and prefer the closest point. The second option (the fallback) generates a grid of points to move sideways or away from the target and prefers to block Line-of-Sight (LOS). Both options share the goal of moving to a new, safe location at least 5 m away. Thus, this query might be used in reaction to a grenade landing at the agent’s feet.

代码清单 26.1 展示了一条由两个被称为 **“选项（options）”** 的子查询组成的查询。系统优先采用第一个选项；但如果第一个选项未能找到合法点，系统会在最终报告失败之前，按照声明顺序依次尝试后续的备选选项。在这个例子中，第一个选项（`Option 1`）会在智能体周围 15 米半径内收集能够有效防御当前攻击目标的隐蔽点（hidespots），剔除掉任何距离智能体自身不足 5 米的点，同时剔除掉任何离攻击目标比智能体自身还要近的点；在剩下来的合格点中，它会优先选择坚固的硬掩体（hard cover）而非软掩体（soft cover），并倾向于挑选离自身最近的点。第二个选项（`Option 2`，即备选降级方案 fallback）则会在周围动态生成一片网格点，以便向侧面或背离目标的方向转移，同时优先挑选能够阻断视线（Line-of-Sight, LOS）的位置。这两个选项共同的目标都是“转移到一个至少 5 米开外的新安全位置”。因此，这条查询非常适合用来应对一颗手雷突然落在智能体脚下的紧急状况。

*代码清单 26.1：Crytek 查询语言语法的一个简单示例。*

```lua
-- Listing 26.1. A simple example in the Crytek query language syntax.
Query_CoverCompromised_FindNearby =
{-- Chiefly for use when our current spot has been compromised
 -- 主要用于当前藏身掩体已暴露失效（如脚下被扔手雷）时的紧急转移
    {   -- Option 1（首选方案）
        -- Find hidespot from our target a short distance from us
        -- 在自身周围 15m 半径内，收集能有效遮挡当前攻击目标的现成隐蔽点
        Generation = {hidespots_from_target_around_puppet = 15},
        -- 硬过滤条件：距离自身至少 5m，且自身必须能比攻击目标更早到达该点
        Conditions = {min_distance_from_puppet = 5, 
                      canReachBefore_the_target = true},
        -- 打分权重：软掩体扣 10 分（即强烈偏好硬掩体），离自身越远扣分越多（偏好最近点）
        Weights = {softCover = -10, distance_from_puppet = -1.0},
    },
    {   -- Option 2 (fallback)（备选降级兜底方案：附近无现成掩体时触发）
        -- Move away from target, taking a position in the open
        -- but preferring any that blocks line-of-sight
        -- 在自身周围 10m 方形网格上动态生成开阔地候选点
        Generation = {grid_around_puppet = 10},
        -- 硬过滤条件：距离自身至少 5m，且向目标方向的直达率不超过 0.1（只能横向移动或远离目标）
        Conditions = {min_distance_from_puppet = 5,
                      max_directness_from_target = 0.1},
        -- 打分权重：会被目标直接看到的点扣 10 分（强烈偏好能挡住视线的点），同时偏好离自身较近的点
        Weights =    {visible_from_target = -10,
                      distance_from_puppet = -1.0}
    }
}
```

> The `Generation` section of each option specifies the source of our candidate points. The `Conditions` section contains the filters that should be applied during evaluation, which must all pass if a point is to be valid. The `Weights` section tells the AI how to score the fitness of those valid points.

每个选项中的 `Generation`（生成）部分指明了候选点的来源；`Conditions`（条件）部分包含了评估过程中应当施加的过滤器，一个候选点必须通过这里的全部条件才算合法有效；而 `Weights`（权重）部分则告诉 AI 应当如何为这些合法点的契合度进行打分。

> Each line in those sections is a Lua table entry comprising a string and a value. The string, in the syntax of our DSL, is formed from a sequence of keywords joined by underscores, which is trivially parsed back into the keywords themselves. Usually the most important keyword comes first—for example, `hidespots` or `distance`—and specifies the evaluation or generation method that we are going to apply. This can be referred to as the criterion.

上述各个部分中的每一行都是一个由“字符串键”和“对应值”组成的 Lua 表项。在我们 DSL 的语法规则中，这个字符串是由下划线连接的一串关键字序列构成的，解析器可以轻而易举地将它拆解还原为各个独立关键字。通常最重要的核心关键字排在最前面——例如 `hidespots`（隐蔽点）或 `distance`（距离）——用来指明我们要调用的具体评估或生成方法。这个核心关键字即可称为**准则（criterion）**。

> Criteria often take an object, which allows the same method to be applied in different ways. For example, rather than having a `distanceFromTarget` keyword, we allow the same keyword to be used with many different objects, such as `puppet` (the requesting agent), `referencePoint` (general-purpose position), `player` (in single-player contexts), `leader` etc., and in particular `target` (the agent we are attacking if any). Objects are key to turning a set of parameters into a versatile query language. Some criteria do not take any objects—e.g., `softCover`, which is simply a property of the point.

准则通常会接受一个**作用对象（object）**，从而使同一个底层方法能够以不同方式灵活复用。举例来说，我们并没有专门定义一个定死的 `distanceFromTarget`（到目标的距离）关键字，而是允许将同一个 `distance` 关键字与许多不同的对象自由搭配使用，比如 `puppet`（发起查询请求的智能体自身）、`referencePoint`（通用参考位置点）、`player`（单人战役模式下的玩家）、`leader`（小队队长）等等，尤其是最常用的 `target`（当前正在攻击的目标智能体，如果有的话）。**引入“作用对象”这一抽象，正是把一堆死板参数升华为一门通用查询语言的关键所在。**当然，也有一些准则不需要任何作用对象——例如 `softCover`（软掩体），因为它纯粹是候选点自身携带的一项固有属性。

> The `min` and `max` keywords may prefix a criterion string, such as `distance`, that represents a float value. This changes the way the criterion is applied and also where it is used. Without the `min` or `max` keyword, it would simply be applied as a weight, but with these keywords we instead produce a Boolean result, depending on whether the actual value is above or below the specified limit. This allows us to use the same criteria in either the `Weights` or the `Conditions` section, as needed. In the example above, for instance, `min_distance_from_puppet = 5` is used to specify that points must be at least 5 m from the requesting agent.

对于返回浮点数值的准则（例如 `distance`），可以在准则字符串最前面加上 `min` 或 `max` 关键字前缀。这会改变该准则的作用方式以及它所处的配置区块：不加 `min` 或 `max` 前缀时，它会被当作一项权重（weight）参与连续打分；而加上这两个前缀后，系统则会根据实际计算值高于还是低于所指定的阈值，转而产出一个布尔（Boolean）结果。这一设计让我们能够按需把完全相同的底层准则既用在 `Weights` 区块，也能用在 `Conditions` 区块。例如在上文的代码示例中，`min_distance_from_puppet = 5` 就被用来规定候选点距离发起请求的智能体必须至少有 5 米远。

> There is also a set of “glue” keywords such as `from`, `to`, `at`, and `the`, which must be put between the criterion and its object, serving only to produce a more human-readable sentence—such as `distance_from_puppet`. The user is free to pick the word that forms the most natural expression in each case; the glue word is simply discarded during parsing.

语言中还设有一组诸如 `from`、`to`、`at` 和 `the` 之类的 **“胶水（glue）”关键字**。它们必须放在准则名与其作用对象之间，唯一的作用就是拼出更符合人类自然阅读习惯的短语——例如 `distance_from_puppet`（距智能体自身的距离）。使用者在每种场合下都可以自由挑选读起来最自然顺口的介词；在底层解析阶段，这些胶水词会被直接忽略丢弃。

> Each keyword is registered with type markers as to where it can be employed. This allows us to detect and reject invalid queries during the parsing process, and to provide useful debug output.

每一个关键字在系统中注册时都带有类型标记（type markers），严格标明了它可以出现在哪些位置。这使得我们能够在加载解析阶段就及时检测并拒绝非法拼写的查询，同时输出有价值的调试报错信息。

> While Lua was the most natural choice in the Crytek codebase, JSON, XML, or a simple custom format would also be reasonable vehicles for this kind of language. Queries can, of course, be changed while the game is running, in this case by editing and reloading the appropriate script files. A similar language has been implemented with a Kismet-style graphical interface under Unreal 3 [Zielinski 13].

尽管在 Crytek 的代码库中 Lua 是最顺理成章的载体选择，但 JSON、XML 或者某种简单的自定义文本格式也完全可以作为这类语言的合理承载形式。当然，查询可以在游戏运行过程中动态修改——在我们的实现中，只需编辑并热重载对应的脚本文件即可立即生效。在 Unreal Engine 3 引擎下，也有开发者采用类似 Kismet 的可视化图形连线界面实现过一套异曲同工的空间查询语言 [Zielinski 13]。

> Documentation of the Crytek TPS system can be found online [Crytek 11] and it is available for use in the CryEngine Free SDK [Crytek 12]. Should you try any queries from the article, note that the common keyword `target` is shortened here; the correct keyword is `attentionTarget`.

Crytek TPS 系统的官方文档可以在网上查阅 [Crytek 11]，并且该系统已在 CryEngine 免费开发套件（CryEngine Free SDK）中开放使用 [Crytek 12]。如果你想在 SDK 中亲手测试本文给出的查询代码，请注意文中为了排版简洁将常用的目标对象关键字简写成了 `target`；引擎中的真实完整关键字应当是 `attentionTarget`。

#### 26.4.2 Contexts and Query Library ｜ 26.4.2 上下文与查询库

> As we discussed in the Motivation section, our agents face a complex and dynamic world, and players expect the agents to consistently make judgments similar to the ones that they themselves would make. One approach to achieving believable, reactive movement behavior across the range of environments in our game is to build a very complex “über-query.” However, the problem becomes much more tractable if we break it down into bite-size chunks, each consisting of a specific behavior (such as flanking, retreating, or providing covering fire) that we wish to perform in a specific environment (such as a dense forest or a postapocalyptic New York street). We refer to each combination of behavior and environment as a context, and we can form a library of such queries.

正如我们在“设计动机”一节中所讨论的，智能体面对的是一个复杂多变的动态世界，而玩家则期望智能体始终能做出与玩家自身相仿的合理空间判断。要想在游戏的各式各样环境中都实现可信且反应灵敏的移动行为，一种思路是去打造一条包罗万象、极其复杂的 **“终极全能查询（über-query）”**。然而，如果我们把大问题拆解成一口一个的小块——每一小块只对应我们希望在**某种特定环境**（比如茂密的丛林，或是末日浩劫后的纽约街头）下执行的**某种特定行为**（比如侧翼包抄、掩护撤退，或是提供火力压制）——整个问题就会变得容易驾驭得多。我们将这种“特定行为 + 特定环境”的每一种组合称为一个**上下文（context）**，并由此构建起一座由这类精细化查询组成的查询库。

> It is much easier to describe exactly where to move if we make assumptions about our environment. For example, while we might be able to tweak a query until it allows us to advance effectively both between trees in a dense forest and from car to car in a city street, if we consider them separately, then our separate queries become much simpler. In fact, with the right criteria available, query construction becomes very predictable to the developer, and with some thought good results can be achieved without spending a lot of time tuning the queries. We discuss this further in the Best Practices and Specific Criteria section.

一旦我们对当前所处的环境做出了明确假设，想要准确描述“该往哪儿移动”就会变得轻松太多。举例来说，虽然我们也许能绞尽脑汁反复微调同一条查询，勉强让它既能在茂密森林的树木之间有效推进，又能在城市街道的废弃汽车之间交替掩护前进；但只要我们把这两种环境拆开分别考量，拆分后的两条独立查询就会变得极其简洁明了。事实上，只要手头备有设计得当的准则，编写查询对开发者而言就会变得高度可预测——只需稍加构思，无需花费大量时间去反复凑参数微调，就能直接获得相当理想的效果。我们将在后文的“最佳实践与特定准则”一节中对此展开进一步探讨。

#### 26.4.3 Integrating with Behavior Selection ｜ 26.4.3 与行为选择系统的集成

> To make use of a library of queries specific to context—the combination of behavior and environment—we must be able to choose the appropriate context at any given time. This can be achieved by viewing each behavior as having a core movement query and incorporating the current environment type as part of our behavior selection framework. This maps well onto a “first-generation” behavior tree, such as that used at Crytek [Martins 11], consisting essentially of a decision tree with behaviors as the leaves; different environments can form branches of the tree. Alternatively, the same behavior might use different queries in different environments; which is best will depend how much behavior is shared between environments. In *Bulletstorm*, a FPS game from People Can Fly, a similar system was used with a more sophisticated behavior tree [Zielinksi 13], and it could also be done with other architectures.

要想真正发挥这套特定于上下文（即“行为 + 环境”组合）的查询库的威力，我们必须能够在任意时刻准确选出恰当的上下文。实现这一点的方式是：将每一个行为都视为绑定了一条核心移动查询，并将“当前环境类型”纳入行为选择框架的判断条件之中。这种模式能够非常自然地映射到诸如 Crytek 所使用的那种“第一代”行为树上 [Martins 11]——它本质上是一棵以具体行为作为叶子节点的决策树，不同的环境类型可以直接构成树上的不同分支。另一种替代做法是：让同一个行为节点在不同的环境类型下动态切换调用不同的查询；至于哪种组织方式更优，取决于不同环境之间共享了多少相同的行为逻辑。在 People Can Fly 工作室开发的第一人称射击游戏《子弹风暴》（*Bulletstorm*）中，一套类似的选点系统则与更为复杂的现代行为树进行了深度结合 [Zielinski 13]，当然它也完全可以适配其他类型的决策架构。

> Basic knowledge of our current environment can be based on simple high-level cues, such as a per-level setting, or designer volumes or triggers. However, the behavior selection framework can also receive feedback from the queries we run and use this both to guide the selection of behavior and to inform us reactively about our environment. This feedback takes the form of failed queries—queries that return no valid results—which can occur for a couple of different reasons.

智能体对当前所处环境的基础认知，完全可以建立在简单的高层提示之上，比如按关卡配置的全局环境属性，或是策划在场景中划定的包围盒区域（volumes）与触发器。但除此之外，行为选择框架还可以反过来从我们所运行的查询那里接收**执行反馈（feedback）**，并利用这种反馈既指导后续的行为选择，又被动感知周围环境的真实状况。这种反馈的具体表现形式就是**失败的查询（failed queries）**——即未能返回任何有效候选点的查询。导致查询失败的原因通常分为截然不同的两类。

> One way failure could occur is that we have designed our query for a common case, and this is an unusual example. For instance, our behavior and thus our queries might be designed for a dense forest, but obstacles or a path could mean there are very few trees in the local area. This might be a level design problem, but we may choose to provide a fallback for such cases—a second “option” in the query.

第一类失败原因是：我们的查询是针对常规情况设计的，而当前恰好撞上了一个罕见的局部特例。比方说，我们的行为及其配套查询都是专为茂密森林设计的，但由于局部恰好有岩石障碍物或林间空地小径，导致智能体身边这一小块区域里几乎没有树。这或许属于关卡美术布置上的疏漏，但我们完全可以选择在查询内部针对这类特例提供一个**备选降级方案（fallback）**——也就是在查询里配置第二个“选项（option）”。

> The fallback might often relax the filters and/or extend the query radius, especially if we used that smaller radius simply for performance reasons. It might also use different generation criteria: perhaps generating some points without cover around us and looking for one that at least has blocked line-of-sight to our target. The fallback essentially hides the failure from behavior selection and lowers our quality bar on this occasion, to get us smoothly past this tricky spot.

这个备选降级方案通常会适当放宽过滤条件，或者扩大查询搜索半径（尤其是当我们原先设置较小半径纯粹是出于节省性能考量的时候）。它也可以干脆换用另一种候选点生成准则：比如在周围没有掩体的空地上动态生成一批采样点，从中挑一个至少能挡住攻击目标视线的点。从本质上讲，**备选降级方案对高层行为选择系统屏蔽了这次局部失败**，通过临时降低一次选点品质门槛，帮助智能体平顺自然地度过眼前这块棘手的地形盲区。

> However, there is a more informative case: our context isn’t as we thought, and what we are trying to do is wrong for this situation. If we have designed our query correctly, it has not simply ranked all the points in order of preference, but also eliminated all the points that were not appropriate. If, for example, we are flanking left around a target in a forest, failure indicates that there is no suitable location to our left—we have run out of cover or our way is blocked. We can acknowledge this—for instance, by flagging this state in our blackboard—in order to choose a different behavior or indeed, in a squad context, to inform allies that a group action may have to be aborted. In the Crytek system, a query specification can include a specific signal to send or blackboard state to set in the event of failure.

然而，还有另一类信息量丰富得多的失败情形：**当前的真实上下文根本不像我们原本以为的那样，我们正在尝试执行的战术动作在当前局势下本身就是行不通的。**如果我们设计的查询足够严谨，它绝不会只是把所有候选点按喜好排个名次了事，而是会毫不留情地淘汰掉所有不符合战术要求的点。举例来说，假设智能体正在森林里向目标的左翼迂回包抄，此时查询彻底失败就明确传达了一个事实：我们的左侧已经没有任何合适的位置了——要么左侧掩体已经用尽，要么去路已被堵死。我们可以主动接纳并响应这一信息——例如在智能体的黑板（blackboard）中标记该状态——从而改选其他行为；甚至在小队协同作战的上下文中，及时通知友军“当前这波群体包抄行动可能不得不中止”。在 Crytek 的 TPS 系统中，查询定义脚本本身就可以直接配置一条在查询彻底失败时自动发送的特定信号（signal）或需要写入的黑板状态。

#### 26.4.4 Forming a Database of Input Points ｜ 26.4.4 构建输入点数据库

> Most games will form a static database of hidespots for consideration, and these form a mainstay of the candidate points for evaluation. These may have been placed by designers—for instance, the oriented “hide anchors” of *Far Cry* and *Crysis*, which indicated a position for the point as well as having a directional cone from which cover was provided. They may be automatically embedded in certain objects, such as trees; manually embedded in static or dynamic objects, such as vehicles; or generated automatically around complex objects. All of these have been combined in Crytek titles—with *Crysis 2* introducing automatic generation based on designer hints [Martins 11]. Notably, *Killzone 3* pregenerated its hidespots with an automatic process [Mononen 11], while *Brink* had no such static database and relied entirely on dynamically generated points [Nelson 11].

大多数游戏都会预先建立一个静态的隐蔽点（hidespots）数据库以备查询使用，这些隐蔽点构成了进入评估流程的主力候选点源。它们的来源多种多样：可以由关卡策划手工摆放——例如初代《孤岛惊魂》（*Far Cry*）与《孤岛危机》（*Crysis*）中带有朝向属性的 **“隐蔽锚点（hide anchors）”**，它们不仅标明了点的空间坐标，还附带一个方向锥（directional cone），用以指示该点能够抵御来自哪个扇面方向的攻击；也可以自动内嵌在特定类别的物件中（例如树木）；或者由美术/策划手动绑定在静态或动态物件上（例如载具车辆）；又或者围绕复杂几何体通过算法自动生成。在 Crytek 历代作品中，上述所有方式都被有机结合在了一起——其中《孤岛危机 2》进一步引入了基于策划标记提示的自动化掩体生成机制 [Martins 11]。值得一提的是，《杀戮地带 3》（*Killzone 3*）采用了一套全自动烘焙流程来预生成所有隐蔽点 [Mononen 11]，而《边缘战士》（*Brink*）则完全没有这类静态数据库，100% 依赖运行期动态生成的采样点 [Nelson 11]。

> In general, such a database allows more time to be put into offline processing or designer work and provides a cheap resource of reliable points as input to a TPS system. Of course, the database can contain other types of positions in addition to (or instead of) hiding locations. Locations representing choke points, doorways, sniper spots, vantage points, respawn points, etc. may also be used as candidates, using specific criteria to generate a particular type or to distinguish between them. This represents a rich source of designer hints about the environment.

总体而言，建立这样一个点数据库，能让我们把更多计算时间转移到离线预处理阶段，或是充分吸纳关卡策划的精雕细琢，从而为 TPS 系统提供一份开销极低又高度可靠的输入点资源。当然，点数据库中除了隐蔽掩体位置之外，还可以包含（或替换为）其他各种语义类型的位置点。代表咽喉要道（choke points）、门框通道（doorways）、狙击点（sniper spots）、制高观察点（vantage points）、复活刷新点（respawn points）等位置均可作为候选点存入库中，只需通过特定准则按指定类型提取或加以区分即可。这为 AI 理解关卡环境提供了极其丰富的策划先验提示（designer hints）。

#### 26.4.5 Collection and Generation ｜ 26.4.5 候选点的收集与生成

> The first part of evaluating any query is to form a set of candidate points, whether by collecting them from a database or generating them at runtime. Typically, our primary source is to collect them from the static database described above, using a criterion such as that in our example:

评估任何一条查询的第一步，都是构建出一组候选点集合——无论是从数据库中检索收集，还是在运行时即时生成。通常情况下，我们的首要候选点来源是使用类似前文示例中的生成准则，从上文所述的静态点数据库中进行收集：

```lua
-- 在自身（puppet）周围 15m 半径内收集能遮挡当前目标（target）的隐蔽点
Generation = {hidespots_from_target_around_puppet = 15}
```

> This finds hidespots from a target and illustrates three parameters that are key to this phase: the center of the query—here, the `puppet` object, the agent itself; a radius for collection/generation—15 m; and an object, which for this criterion represents the primary target from which we wish to hide—in this case, the `target` object.

这行语句用于查找能够躲避特定目标的隐蔽点，同时也清晰展示了该阶段的三个关键参数：一是**查询中心**——此处为 `puppet` 对象，即发起请求的智能体自身；二是**收集/生成半径**——此处为 15 米；三是**关联作用对象**——对于这条准则而言，它代表我们首要希望躲避的威胁目标，此处即 `target` 对象。

> The best basis for an efficient query is to generate points in the specific location or locations we’re actually interested in and within as small a distance as possible; the choice of center and radius should be made with this in mind. Centering on the requesting agent is not always the best choice: for instance, when entering close combat we might center it on our target or the center of our squad (as we will discuss in the Group Techniques section). A common technique for designer control is to restrict agent movement to an area—for example, to defend, patrol, or advance upon. We can provide generation criteria for this based on an associated point or polygon, rather than relying upon conditions.

编写高效查询的最佳起点，就是**只在我们真正关心的特定位置处、以尽可能小的半径范围去生成候选点**；在选择查询圆心和半径时都应当牢记这一原则。以发起请求的智能体自身作为圆心并不总是最佳选择：举例来说，当准备切入近身肉搏战时，我们完全可以把生成圆心设在攻击目标身上，或是设在我方小队的中心位置（这一点将在后文的“群体技术”一节中详述）。策划控制 AI 的一种常见手法是将智能体的移动限制在某片划定区域内——比如驻守防区、巡逻区或进攻目标区。针对这种需求，我们可以直接提供基于关联参考点或多边形（polygon）区域的候选点生成准则，而不必先大范围撒点再靠过滤条件去剔除界外点。

> If we provide a primary hide-target (in this case `target`, the current attack target), this enables a range of powerful and efficient generation criteria. In *Far Cry* and *Crysis*, hidespots around trees were neatly handled by generating a hidespot on the opposite side from the hide-target. These omnidirectional hidespots are also useful in that they were refreshed on each hide request, moving an agent around the obstacles as its hide-target moved. The hide-target also allows us to use directional hidespots effectively—immediately rejecting cover points that are not correctly oriented for this hide-target using a dot-product test.

如果我们在生成阶段明确指定了一个首要躲避目标（本例中即当前攻击目标 `target`），就能解锁一系列既强大又高效的生成准则。在《孤岛惊魂》和《孤岛危机》中，树木周围的隐蔽点就是通过“动态在树干背对躲避目标的另一侧生成一个点”来优雅处理的。这类全向隐蔽点（omnidirectional hidespots）还有一个妙处：每次发起隐蔽请求时它的精确位置都会重新刷新，从而让智能体随着敌方目标的移动而自动绕着树干走位躲藏。此外，明确指定躲避目标还能让我们高效利用带方向属性的静态隐蔽点——在收集阶段只需做一次极廉价的向量点积测试（dot-product test），就能立刻剔除掉所有掩护朝向不对准该躲避目标的掩体点。

> As well as collecting from our database, we may generate points on demand—for example, as we do in our fallback option in the query above:

除了从静态数据库中收集现成点，我们还可以按需即时生成候选点——正如前文查询示例的备选降级选项（`Option 2`）中所写的那样：

```lua
-- 在自身周围 10m 方形网格内动态生成采样候选点
Generation = {grid_around_puppet = 10}
```

> In this case, we generate the candidate positions in a 10 m square grid around the agent. These arbitrary points can then be analyzed for their potential as cover or other properties. For example, if there is no explicit cover nearby, we may still try to block line-of-sight to our target; we may simply want to escape an overriding threat, such as a grenade, or specifically to move out into the open.

在这个例子中，我们在智能体周围 10 米见方的矩形网格上动态生成了一批候选坐标。随后，求值管线就可以分析这些任意空间点的掩护潜力或其他空间属性。比如，即便附近没有任何显式标记的掩体，我们依然可以尝试寻找能利用地形起伏阻断目标视线的位置；或者我们只是单纯想逃离迫在眉睫的致命威胁（如脚下的手雷），又或者是专门想从掩体后走出来进入开阔地带。

> *Brink* generated points in concentric rings to find all of its cover dynamically [Nelson 11]. We could simulate something similar with a query such as the following (which would find the nearest point to the agent which blocks LOS to the target):

《边缘战士》（*Brink*）通过按同心圆环撒点的方式，在运行期全动态地寻找场景中的所有掩体 [Nelson 11]。利用我们的查询语言，只需下面短短三行就能模拟出非常相似的机制（该查询会找出距离智能体最近、且能阻断敌方目标视线的点）：

```lua
-- 在自身周围 10m 范围内按同心圆环动态生成候选点
Generation = {circles_around_puppet = 10},
-- 硬过滤条件：从目标处必须看不到该点（阻断 LOS）
Conditions = {visible_from_target = false},
-- 打分权重：优先挑选距离自身最近的点
Weights    = {distance_from_puppet = -1.0},
```

> Cover rails, as used in *Crysis 2*, are a relatively recent development that avoids representing cover as discrete points and instead stores a path, anywhere along which an agent may take cover or move in cover. On demand, we generate locations on the rail for tactical position selection. This allows us to, for instance, generate at least one location at the closest point on the rail to the agent or to generate locations at an optimal spacing from other agents using the rail.

《孤岛危机 2》中所采用的**掩体导轨（cover rails）**是一项相对较新的技术演进：它不再把掩体表示为一个个离散的孤立点，而是存储为一条连续路径——智能体可以在导轨沿线的任意位置进入掩护状态，或贴着掩体沿轨横向移动。当执行战术位置选择时，我们会按需在导轨上动态采样生成候选位置。这种机制带来了极大的灵活性：例如，我们可以确保至少在导轨上离智能体最近的投影点处生成一个候选位置，或者在与其他正在共用同一条导轨的友军保持最佳间隔的位置处动态生成候选点。

> Given the benefits of these different kinds of points, the role of this phase is to collect or generate relevant candidates from all these possible sources and to present them in a uniform manner to the rest of the process. While explicit hidespots may come with properties such as flags for high or low cover, cover quality or direction, grid points will have none of these, but ideally we will otherwise be able to treat them just the same in our conditions and weights.

鉴于上述各类不同来源的点各有千秋，生成阶段的核心职责就是：**从所有这些潜在数据源中收集或生成相关的候选点，并以完全统一的抽象格式将它们呈递给后续的评估流程。**尽管显式的静态隐蔽点可能自带“高姿/低姿掩体标记”、“掩体材质质量”或“掩护朝向”等丰富元数据，而动态生成的网格点则完全没有这些属性，但在理想架构下，除了这些专有属性之外，后续的所有过滤条件和打分权重都应当能够一视同仁地处理它们。

#### 26.4.6 Filters ｜ 26.4.6 过滤器（条件）

> Filters (or conditions) are criteria that will check the validity of a point and may then reject it. We can think of them as logically forming a second phase of the process, but in practice it can make sense to interleave them with weights for performance reasons (as we will discuss in the Performance section).

过滤器（即条件 `Conditions`）是负责检验候选点合法性并将不合格点直接淘汰出局的准则。在逻辑概念上，我们可以把它们看作整个选点流程的第二阶段；但在实际工程实现中，出于性能优化的考量，将过滤条件与打分权重交错穿插执行往往要明智得多（这一点将在后文的“性能优化”一节详述）。

> Filters may simply be a property of a point, such as whether it provides high or low cover, soft cover, or hard. They may also involve some kind of evaluation against an object or position, such as raycasts to check whether, from relevant firing stances, we would be able to shoot our target. We can require these criteria to be either `true` or `false`—it can be useful, for instance, to find points that are visible from a target or to find those that are not.

过滤器可以仅仅是读取点自身的一项静态属性（比如该点提供的是高掩体还是低掩体、是软掩体还是硬掩体）；也可以涉及针对某个对象或空间位置的动态几何计算（比如发射物理射线，检验智能体在该点摆出相应的探头射击姿态时，能否顺利射中攻击目标）。在查询配置中，我们既可以要求这些布尔准则为 `true`，也可以要求其为 `false`——举例来说，有时我们需要专门找暴露在目标视野内的点，有时则需要找目标看不见的隐蔽点，正反两种需求都非常实用。

> When points have been generated from multiple sources, some filters may not make sense on some points. For instance, the condition `providesHighCover` simply looks up a Boolean flag in a collected hidespot, while a point generated in the open has no concept of direct cover at all. The Crytek system handles this by criteria returning the value that makes the most intuitive sense—for instance, a non-cover point returning `false` for `providesHighCover`—but a system might also be structured to skip over criteria that are irrelevant to a given point.

当候选点混合了多种生成来源时，某些过滤器放在特定类型的点上可能并没有直接定义。例如，`providesHighCover`（提供高姿掩护）这一条件在收集来的静态隐蔽点上只需简单查一下布尔标记位，但对于在开阔地上动态生成的网格点而言，根本就不存在“直接掩体”的概念。Crytek TPS 系统对此的处理策略是：**让准则统一返回最符合直觉常识的默认值**——比如非掩体点在面对 `providesHighCover` 查询时一律返回 `false`；当然，你也可以在架构上设计成直接跳过与给定点类型无关的准则。

#### 26.4.7 Weights ｜ 26.4.7 权重

> Weights are criteria that make a contribution to the score of a point. In most such systems the value returned by the evaluation itself is multiplied by a user-defined weight, allowing the contribution to be balanced against other weights. In the Crytek system, the values returned by all such criteria are first normalized to the 0–1 range, which makes balancing more intuitive. The user-specified weights we multiply those values by are over any range and can be either positive or negative. The results are summed and the best point is that with the highest, or least negative, score.

权重（`Weights`）是对候选点的综合得分做出加减贡献的准则。在绝大多数此类效用系统中，准则自身评估返回的数值都会乘以一个用户自定义的权重系数，以便与其他权重项的贡献度进行平衡。在 Crytek 的系统中，**所有此类准则返回的原始值都会先统一归一化到 `[0, 1]` 区间内**，这让多权重之间的平衡调参变得直观得多。而用户指定用来与归一化值相乘的权重乘数则不受范围限制，既可以是正数也可以是负数。所有权重项的乘积累加求和后，总分最高（或者负得最少）的那个合法点即为最终胜出的最佳位置。

> Most commonly, criteria that return a continuous value, for instance representing distance, will be used as weights but Boolean criteria may also be employed, returning simply 0 or 1. This allows us to give a fixed advantage or disadvantage to points in an easily balanced manner, for instance based on high or low cover.

最常见的情况是将返回连续浮点值（例如代表距离）的准则用作权重；但布尔型准则同样可以放进 `Weights` 区块中使用，此时它们只需简单返回 `0` 或 `1` 即可。这使我们能够以一种极易平衡的方式，根据某些离散特征（例如是高掩体还是低掩体）为候选点赋予固定的加分奖励或扣分惩罚。

> Many weights are based on distances, and here clamping to known limits makes an enormous difference to the ease of specifying a query. If we simply return the raw distance, say, from a goal point or the closest enemy, then the maximum value is simply unknown, and while we may tweak for a common case of, say, 0–20 meters, when less common cases occur, our scores may be quite unbalanced. We can avoid this problem by choosing an appropriate maximum useful range for our game—say, 30 meters—and clamping to this, normalizing all distance criteria within that range. This means that we can then confidently predict the range of values when choosing our multiplier and comparing those to the expected effect of other weights in the query.

许多权重都是基于距离计算的，而在这一环节中，**将距离截断（clamping）到已知的合理上下限内**，对于降低查询编写与调参难度有着天壤之别的影响。试想，如果我们直接返回未截断的原始距离（比如距某个目标点或最近敌人的距离），那么它的理论最大值根本就是未知的；即便我们针对常见的 `0–20` 米交战场景把权重系数调得很舒服，一旦偶尔遇上远距离的罕见情况，暴涨的距离分就会彻底冲垮其他权重的平衡。要根除这一隐患，只需结合自己游戏的交战尺度选定一个合理的“最大有效作用距离”——比方说 `30` 米——将超出部分直接截断，并在 `[0, 30m]` 范围内把所有距离准则统一线性归一化到 `[0, 1]`。如此一来，当我们在挑选权重乘数、并将其与查询中其他权重的预期影响做对比权衡时，就能胸有成竹地精确预判每一项的数值波动范围。

> To achieve this, each criterion that returns a continuous value has declared limits for its output, so that when used as weights all such criteria are normalized in output to the [0–1] range. This also facilitates some of the optimizations we will discuss in the Performance section. When `min` or `max` are applied to make it a condition, we do not apply these limits; instead, we use the original, unnormalized value.

为了实现这一机制，系统中每一个返回连续数值的准则在注册时都声明了其输出的物理上下限，从而确保当它们被用作权重时，所有输出都会严格归一化到 `[0, 1]` 区间。这一严格有界性质还为我们后文“性能优化”一节将要探讨的动态剪枝优化铺平了道路。反之，当准则加上了 `min` 或 `max` 前缀被用作硬过滤条件（condition）时，系统则不会套用这套截断上限，而是直接使用未经归一化的原始物理测量值。

#### 26.4.8 Returning Results ｜ 26.4.8 返回结果

> We have considered our context and chosen the relevant query, generated the appropriate candidate points for that query, applied conditions to filter them down to those that are acceptable, and evaluated their weights to score their fitness. We can now take the top points and return them as the result of the query.

至此，我们已经结合上下文选定了对应的查询，为该查询生成了恰当的候选点集，施加过滤条件筛除了不合格项，并通过计算权重评估了它们的契合度得分。现在，我们终于可以取出排名最靠前的点，作为整条查询的最终结果返回了。

> In the ideal case, we are only interested in one point: the point that our agent will now move to. However, there can be good reasons to return multiple results, such as to help with hidespot contention, as we will discuss later. In general we should not need to return a set of points for a subsequent system to choose between; if our API or query language is flexible enough, we should be able to do this within our system. Further, each point returned forces us to fully evaluate its criteria and lose the potential optimizations that we will discuss in the Performance section.

在最理想的情况下，我们只关心**唯一的一个点**——也就是智能体接下来马上要动身前往的那个目标点。不过，在某些场景下返回多个排名前列的结果也确有其合理价值，比如用来缓解后文将要讨论的“隐蔽点争抢（hidespot contention）”问题。但从架构原则上讲，**我们绝不应该为了交给下游另一个系统去做二次筛选而返回一大批点**；只要我们的 API 或查询语言设计得足够灵活，所有决策筛选逻辑都应当在 TPS 系统内部一次性闭环完成。更何况，每多返回一个结果点，都会迫使系统对该点的所有昂贵准则做完整求值，从而损失掉我们将在“性能优化”一节中介绍的惰性早停剪枝红利。

> We can widen the applicability of the system by returning more than just a position vector. For example, we might return the type of point (i.e., cover point, point generated in the open, etc.), and any type-specific metadata. If the point is a hidespot from a database, we can specify this and give its unique ID, useful when marking the hidespot as occupied. In the Crytek system, points can be generated at the position of all entities of a specific type, and with these we return the original entity ID. Regarding results as objects in the world, rather than just points, allows us to consider reusing the architecture for a host of other AI and gameplay applications: from choosing which of our squad mates to signal for assistance, to prioritizing between opponents in target selection, to finding nearby objects to interact with.

如果我们在返回结果时**不仅仅返回一个三维坐标向量（position vector）**，就能大幅拓宽整套系统的应用边界。举例来说，我们可以一并返回该点的来源类型（例如：静态掩体点、开阔地动态生成点等）以及任何与该类型绑定的专属元数据。如果胜出点是来自数据库的静态隐蔽点，我们可以指明这一身份并附上它的全局唯一 ID，这在将该隐蔽点标记为“已被占用”时极为实用。在 Crytek 的系统中，甚至还支持“在场上所有特定类型实体（entities）的所在位置处生成候选点”，并在返回结果时直接带回原始的实体 ID（entity ID）。**把查询结果视为“游戏世界中的对象”而不仅仅是“空间坐标点”**，能让我们将整套 TPS 架构无缝复用到海量其他 AI 与玩法逻辑之中：从挑选该向哪位小队队友发信号请求支援，到在目标选择（target selection）中对多名敌人划分攻击优先级，再到搜寻附近可交互的场景道具，全都游刃有余。

---

### 26.5 Best Practices and Specific Criteria ｜ 26.5 最佳实践与核心特定准则

> For great results from your tactical positioning system, you don’t just need a good architecture, you also need powerful criteria that fit the task at hand, and you need to use those criteria effectively. Here, we discuss some criteria and approaches that have proven effective in the development of games at Crytek or elsewhere.

要想让你的战术选点系统发挥出惊艳的表现，光有一副好架构还远远不够，你还需要一批契合实战任务的强力准则，并懂得如何高效地组合运用它们。本节我们将分享若干在 Crytek 及其他工作室的真实游戏研发中久经考验的高效准则与设计心法。

#### 26.5.1 Weights and Balancing ｜ 26.5.1 权重与调参平衡

> Queries can be built by using a large number of weights and tweaking and tuning them until your desired results are seen. However, more rapid and robust development can be achieved by preferring to use criteria as conditions rather than weights, by making use of fallbacks, and by further breaking down our queries to be more context-specific.

诚然，你可以通过堆砌一大堆打分权重、再反复试错微调系数的方式来凑出想要的选点效果。但是，**优先将准则用作非黑即白的硬过滤条件（conditions）而非柔和权重（weights）、善用多级备选降级（fallbacks），以及将查询进一步拆细到更具体的上下文（context-specific）中**，才是实现快速且稳健开发的康庄大道。

> For example: when we want to flank left, rather than weighting all points according to “leftness,” just invalidate any point that is not left of your current position; rather than tweaking a tradeoff between hard/soft cover and distance, write an option that only considers hard cover, then a fallback that only considers soft.

举两个直观的例子：当我们想要向左侧翼包抄时，与其给场上所有点按“偏左程度”赋一个连续权重去打分，不如干脆一刀切地把所有不在当前位置左侧的点直接判为非法淘汰；同样，与其苦苦微调“硬掩体/软掩体材质”与“跑动距离”之间的权重兑换比例，不如直接在 `Option 1` 里规定只考虑硬掩体，再写一个 `Option 2` 备选降级方案去考虑软掩体。

> Keeping the number of weights down—ideally to one or two—results in queries with predictable results for given contexts and saves a lot of tuning time.

把每个查询选项中的权重数量严格压低——**理想情况下控制在仅剩 1 到 2 个权重**——能让查询在给定上下文中产出高度可预测的结果，从而省下海量的反复调参时间。

> Effective criteria will also help you keep your queries simple—we examine some examples now.

设计精良的高效准则同样能帮你保持查询的极致简洁——下面我们就来剖析几个极具代表性的黄金准则。

#### 26.5.2 Directness ｜ 26.5.2 直达率（`Directness`）

> When approaching a goal, an obvious basis for our query would be a weight based on inverse distance to the goal:

当智能体需要向某个目标点推进时，最容易想到的查询写法就是给“到目标点的距离”挂一个负权重（即距离越近分越高）：

```lua
-- 传统直观写法：离目标参考点越近，扣分越少（得分越高）
Weights = {distance_from_referencePoint = -1.0}
```

> However, in many cases we do not wish to reach the goal directly, but to approach it in a series of hops—for example, ducking from cover to cover along the way. When this is the case, pure distance to the goal quickly becomes hard to work with and to balance other weights against. It is encouraging us to get as close to the goal as possible, when what we’re really looking for is a succession of carefully selected waypoints. In other words, what we really need is a measure of progress towards the goal, with distances to be specified separately.

然而在许多实战情境下，我们并不希望智能体一步直接冲到终点，而是希望它通过一连串分段跃进（a series of hops）逐步逼近——比如一路从这个掩体闪身躲到下一个掩体。在这种需求下，单纯的“距终点距离”很快就会变得极难驾驭，也极难与其他权重达成平衡：因为它在拼命怂恿智能体单次跨出尽可能远的距离直扑终点，而我们真正想要的却是一连串经过精挑细选的阶段性途经点。换言之，**我们真正需要的，是一个纯粹衡量“向目标取得了多少推进进展”的指标，同时把步幅距离留给其他参数去独立控制。**

> Directness is a measure of how much closer a point will get us to a goal for the distance traveled.

**直达率（`Directness`）**正是这样一个衡量“每付出单位移动路程，候选点能让我们离目标拉近多少距离”的指标：

$$\text{directness} = \frac{\text{distance from agent to goal} - \text{distance from point to goal}}{\text{distance from agent to point}} \tag{26.1}$$

> Using Equation 26.1, if we are 50 m from our goal, a point that is 10 m away from us and 45 m from the goal will score 0.5 on directness. This measure is very predictable: the closer to a straight line to our goal, the higher the score, regardless of distance. We can ignore distance and simply request the point closest to a straight line to the goal:

按照公式 (26.1) 计算：假设智能体当前距离目标 50 米，某个候选点距离智能体自身 10 米、距离目标 45 米，那么移动到该点相当于跑了 10 米路、把与目标的距离缩短了 $50 - 45 = 5$ 米，其 `directness` 得分就是 $5 / 10 = 0.5$。这个度量指标极其稳定且可预测：**无论候选点离我们是远还是近，它越贴近我们通往目标的笔直连线，得分就越高（最高为 `1.0`）。**我们可以完全剥离距离因素，单纯请求那个最贴近目标直线的点：

```lua
-- 无论远近，优先挑选最贴近通往目标点直线方向的候选点
Weights = {directness_to_referencePoint = 1.0}
```

> Even simpler, rather than using it as a weight, we can make it a condition by specifying that it should just be positive, so we will always make progress towards our goal, however small, or that it should be at least 0.5, so that for every 10 m we move, we will get at least 5 m closer to our target. These are easy to reason about and orthogonal to other criteria we might introduce, so we can apply it to existing queries without long sessions of retweaking.

甚至还可以更简单——与其把它用作权重，不如直接把它变成一条**硬过滤条件（condition）**：比如规定它只要为正数即可（保证无论步伐多小，每一步总归是在朝目标取得正向进展），或者规定它至少达到 `0.5`（保证每跑动 10 米，至少能离目标拉近 5 米）。这类条件极易做逻辑推演，并且与我们可能引入的其他准则**完全正交（orthogonal）**，因此可以直接塞进现有的查询里，而无需经历漫长的重新调参。

```lua
-- 正交硬条件：每移动 1m 至少向目标拉近 0.5m
Conditions = {min_directness_to_referencePoint = 0.5}
```

> Further, this simple measure of `directness` actually offers a lot of power beyond goal-seeking. We can, of course, retreat from a goal in the same way by using a negative weight or requiring a negative directness:

更妙的是，`directness` 这个看似简单的度量指标，在“向目标寻路推进”之外还蕴藏着巨大的战术表现力。首先，顺理成章地，只需赋予负权重或者硬性要求负的直达率，我们就能用完全相同的方式实现**从目标处撤退（retreat）**：

```lua
-- 有序撤退硬条件：每移动 1m 至少离参考点拉远 0.5m
Conditions = {max_directness_to_referencePoint = -0.5}
```

> However, we can also get quite different behavior from the same criterion. By making a condition that the weight must fall in a set range around zero—for instance [–0.1, 0.1]—we specify locations where, by moving to them, we will have made no real progress towards or away from the target. This is a great basis for flanking, which we might specify as the following (note that this query does not imply any particular direction—which we can easily add):

不仅如此，我们还能用这同一个准则变出截然不同的战术花样。如果我们设下过滤条件，强制要求 `directness` 必须落在 `0` 附近的一个窄区间内——例如 `[-0.1, 0.1]`——就相当于精准圈定了那些“跑过去之后，既没有明显靠近目标、也没有明显远离目标”的位置。这恰恰构成了**侧翼包抄（flanking）**的绝佳基石！我们可以按如下方式编写侧翼包抄查询（注意这条基础查询尚未限定具体向左还是向右绕侧——只需再加一条左右方位条件即可轻松指定）：

```lua
-- 侧翼包抄查询：在自身周围 15m 内找掩体，要求对目标的直达率卡在 [-0.1, 0.1] 之间（即沿等距圆弧横向移动）
Generation = {hidespots_from_target_around_puppet = 15},
Conditions = {min_directness_to_target = -0.1,
              max_directness_to_target = 0.1},
Weights    = {distance_from_puppet = -1.0}
```

> Directness can also bring out zigzagging. In one case, core to gameplay on a Crytek project, designers desired agents to approach the player rapidly through forests, dashing from cover to cover, often without stopping. If they approached directly, their movements would be very predictable and offer too easy a target. Here, we can specify directness both as conditions with a maximum value and as a negative weight:

`Directness` 甚至还能轻松催生出**之字形蛇皮突进（zigzagging）**！在 Crytek 某个项目的核心战斗玩法中，策划希望敌方 AI 能够穿过森林快速逼近玩家，在掩体与掩体之间高速冲刺闪转，途中往往毫不停留。如果 AI 沿着直线径直冲过来，它们的移动轨迹就会显得过于死板可测，沦为玩家枪口下的活靶子。针对这一需求，我们可以把 `directness` **同时**既设为带下限的过滤条件，又设为一个负向打分权重（注：原文笔误写为“with a maximum value”，结合下方代码 `min_directness_to_target = 0.5` 及下一段解释“minimum progress of 1 m... for every 2 m”，实际为设定最小推进底线条件并配合负权重）：

```lua
-- 之字形蛇皮突进查询：底线要求每跑 2m 至少推进 1m（min_directness = 0.5），但打分上故意偏好最不走直线的点（weight = -1.0）
Generation = {hidespots_from_target_around_puppet = 15},
Conditions = {min_directness_to_target = 0.5},
Weights    = {directness_to_target = -1.0}
```

> Thus we take a route that is as indirect as it can be, while always making minimum progress of 1 m towards the player for every 2 m traveled, with irregularly placed trees and player movement providing a “random” factor. The result is zigzagging movement converging rapidly on the player.

通过这种巧妙的组合，智能体会挑选一条**在允许范围内尽可能曲折偏斜的路线**，同时又严格守住了“每跑动 2 米至少向玩家逼近 1 米”的最低推进底线；再加上森林中天然不规则分布的树木以及玩家自身的走位充当“随机扰动因子”，最终呈现出的视觉效果就是极具压迫感、呈之字形折线向玩家快速收拢的高速突进！

#### 26.5.3 CanReachBefore ｜ 26.5.3 抢先可达判定（`CanReachBefore`）

> If an agent runs towards a hidespot only to have an opponent occupy it before him, it can hurt us twice: first by the agent appearing to lack any anticipation of his opponent, and second by leaving him stranded in the open and abruptly changing direction towards other cover.

如果一名智能体吭哧吭哧跑向某个掩体点，结果半路却被对手捷足先登抢先占领了，这会给我们造成双重暴击伤害：第一，这会让智能体看起来蠢得毫无对敌人动向的基本预判；第二，这会把智能体尴尬地晾在毫无遮挡的开阔地中央，被迫生硬突兀地急转弯改奔其他掩体。

> This is easy to prevent with a couple of provisions. The simplest is to focus on our current primary opponent and discard any point closer to our enemy than to us, effectively assuming that both agents will move with the same speed. We can implement this as a simple condition, such as:

其实只需几项简单的预防措施就能彻底杜绝这种穿帮。最简捷的办法是紧盯当前的首要交战对手，直接剔除掉任何“离敌人比离我们自己还要近”的候选点——这相当于默认假设敌我双方的移动速度大致相同。我们可以把它实现为一条非常简单的过滤条件：

```lua
-- 过滤掉离目标比离自身更近的点，确保自身能比目标抢先一步到达该掩体
Conditions = {canReachBefore_the_target = true}
```

> This rule of thumb is so pervasive to good behavior that in the *Crysis 1* hiding system it was not optional; you might make it a default in all queries.

这条经验法则对于塑造聪明可信的战斗行为是如此普适而关键，以至于在初代《孤岛危机》的隐蔽系统中它甚至被写死成了不可关闭的强制规则；在你的系统中，也完全可以考虑将它设为所有掩体查询的默认内置条件。

> This focuses on just one opponent. *Far Cry* and *Crysis* also exploited perfect knowledge of which hidespots all agents are moving towards, never picking a hidespot that another agent had already claimed. Here prominent visual debugging is advised, since queries from one behavior or agent will have non-obvious interactions with others.

上述条件只针对单个主要敌手。在此基础上，《孤岛惊魂》与《孤岛危机》还充分利用了全局上帝视角的完美信息——实时追踪场上所有智能体当前正跑向哪些隐蔽点，绝不挑选任何已经被其他智能体抢先认领（claimed）的隐蔽点。不过在启用这种全局互斥认领机制时，强烈建议配备醒目的可视化调试显示，因为此时某一个行为或智能体发出的选点查询，会与其他智能体产生肉眼不易察觉的跨个体连锁交互影响。

#### 26.5.4 CurrentHidepoint ｜ 26.5.4 当前已选隐蔽点复验（`CurrentHidepoint`）

> Often, it can be useful to generate just the point that we have already chosen, either to adjust it or to verify that it is still good enough.

很多时候，构造一条**仅仅生成“我们当前已经选定的那唯一一个点”**的特殊查询会非常有用——无论是为了对它做微调修正，还是为了核实它眼下是否依然“够用（good enough）”。

> Sometimes the exact position of a point will be determined on demand—for instance, the hidespots for trees in *Crysis*, mentioned earlier, that would always be generated on the opposite side from the hide-target. If we are using cover rails, we might just want to adjust our position on the rail, to reflect the movement of our target or to maintain separation from a nearby squadmate who is sharing the rail.

有时，某个隐蔽点的精确落点坐标是按需动态决定的——比如前文提到《孤岛危机》里围绕树干生成的隐蔽点，它总是动态刷新在树干背对敌方目标的那一侧。而如果我们使用的是连续掩体导轨（cover rails），我们可能只是想顺着当前所在的导轨稍微挪动调整一下站位，以便应对敌方目标的走位偏移，或是与共用同一条导轨的邻近队友保持合理的间距。

> Once we have started to move towards a point, we usually want to show a certain amount of inertia behind that decision: changing direction if it becomes slightly less desirable, or, as a slightly better spot becomes available, will often look artificial to players. However, if circumstances change considerably—perhaps as a grenade lands or an enemy movement leaves a position clearly exposed—we do need to react.

更重要的是，一旦智能体已经迈步朝某个选定点跑去，我们通常希望在这一决策背后展现出一定的**行为惯性（inertia）**：如果仅仅因为该点的吸引力略微下降了一丁点、或者旁边恰好空出了一个得分稍微高一截的新点，智能体就半途变卦折返改道，在玩家眼里往往会显得极其机械虚假（鬼畜）。然而，倘若战场局势发生了重大剧变——比如一颗手雷落在了附近，或者敌人的大幅绕侧走位导致目标掩体已经彻底暴露——智能体又确实必须及时做出反应。

> Hence, once we have chosen a point, we can periodically check it with a simplified query that generates just that single point, where weights are irrelevant and just the critical conditions are employed—making it cheaper, simpler, and more tolerant than the original query. This query is verifying that the point is still “good enough.” When this does fail, we may fall back to the full version of the query to pick a new point with the same criteria, or go back to our behavior tree to reevaluate our context. Should the situation change dramatically—for instance, due to the presence of a grenade—we rely upon the behavior tree to switch us to a different behavior and thus a different query.

因此，一旦选定了某个目标点，我们就可以在移动和驻留期间，周期性地用一条**极简版查询**对它进行复验：这条查询利用 `CurrentHidepoint` 准则只生成当前这一个点，此时任何打分权重都已不再重要（全部省去），只保留最核心的底线过滤条件——这使得它比原始选点查询开销更低、逻辑更简单，且容忍度更高。这条复验查询的唯一使命就是确认当前点是否依然“够用”。只有当这条宽松复验真正失败时，我们才回退去重新运行完整版查询，按完整准则挑选一个新位置，或是退回行为树重新评估当前上下文。至于手雷落脚这类戏剧性的突发剧变，我们则直接交由高层行为树去打断当前状态、切换到全新的躲避行为及对应的紧急查询。

> *Bulletstorm* used a similar validation of chosen hidespots, but implemented it as a specific type of criteria within a single query, rather than separate versions [Zielinksi 13].

《子弹风暴》（*Bulletstorm*）同样对已选定的隐蔽点采用了类似的持续复验机制，只不过它是将其实现为单条查询内部的一种特殊准则类型，而非拆成两条独立版本的查询 [Zielinski 13]。

---

### 26.6 Group Techniques ｜ 26.6 群体与小队协同技术

> So far we have discussed individual agents making the best decisions about their own movement. When we start to consider agents as members of groups or squads, or indeed companions, then new criteria can help us build their behaviors while coping with this added complexity.

到目前为止，我们讨论的都是单个智能体如何为自己的移动做出最优决策。而当我们开始把智能体视为群体或战术小队（squads）的一员、乃至玩家身边的同伴战友（companions）时，引入一批全新的专属准则就能帮助我们在从容应对额外复杂度的同时，构建出令人信服的群体协同行为。

#### 26.6.1 Spatial Coherency—A Squad Center ｜ 26.6.1 空间凝聚力 —— 小队中心（`squadCenter`）

> In considering a squad, our most fundamental property is spatial coherency—that is, keeping the squad together. We can do this by defining a center for the squad—for instance, its current average position—so that each member’s queries can specify they should stay close to that point. We can implement this by reapplying our existing criteria with a new object, `squadCenter`.

在设计小队行为时，最基础的一项核心属性就是**空间凝聚力（spatial coherency）**——即让整支小队保持聚拢队形协同行动。实现这一点的方法是为小队定义一个中心点——例如所有存活队员当前坐标的平均值——从而让每名队员在各自运行选点查询时都能声明“尽量靠近小队中心”。借助我们的查询语言抽象，只需新增一个名为 `squadCenter` 的作用对象，就能直接复用现有的全部空间准则来实现这一功能。

> Perhaps the most obvious approach is to weight our queries to prefer points inversely proportional to their distance from the center.

最容易想到的直观做法，或许是在查询中加一项权重，使候选点的得分与其到小队中心的距离成反比（越靠近中心分越高）：

```lua
-- 直观权重写法：离小队中心越远扣分越多（若改成正权重则变成向四周散开）
Weights = {distance_to_squadCenter = -1.0}
```

> This is very useful when our squad needs to converge (perhaps reacting to being surrounded) or, conversely, to spread out (perhaps under threat of mortars). However, as a building block, it has the problem of being a weight that must be balanced against any others in our query. Coherency is not a behavior in itself, but a property of all the other behaviors we would like to show—hence, ideally we would specify this in a manner orthogonal to other criteria.

当小队确实需要专门执行“向中心紧急收拢”（比如遭遇包围时）或者反过来执行“迅速分散队形”（比如遭到迫击炮轰炸威胁时），这种权重写法非常管用。然而，如果把它当作所有日常小队战术的基础积木，它就暴露出了“作为一项打分权重必须去和查询中所有其他权重相互拉扯平衡”的老毛病。要知道，**队形凝聚力本身并不是一种独立行为，而是我们希望小队在执行其他所有战术行为时都附带展现的一项底层空间属性**——因此最理想的方式应当是用一种与其他准则**完全正交（orthogonal）**的机制来声明它。

> A simple way to achieve that is to simply limit the maximum distance. Our members are then entirely free to move within that radius of the squad center, which will travel with the squad as its members progress [Champandard et al. 11]. Note that we can achieve this very efficiently by centering our collection/generation on the squad center and setting the radius appropriately.

实现正交约束的一个极简妙招，就是**单纯限制与小队中心的最大允许距离**。在该半径范围之内，每名队员都拥有 100% 的选点自由；而随着队员们向前推进，小队中心 `squadCenter` 也会自然而然地跟着整支队伍同步向前移动 [Champandard et al. 11]。请注意，在我们的架构中，可以用一种计算效率极高的方式直接达成这一约束：**直接把候选点收集/生成的圆心设在 `squadCenter` 上，并赋予恰当的生成半径即可！**

```lua
-- 正交且极高效的写法：直接以小队中心（squadCenter）为圆心收集 10m 半径内的掩体点
Generation = {hidespots_from_target_around_squadCenter = 10}
```

> The results have some very nice properties. If some of our squad is trailing behind while moving towards a goal—for instance due to a scattered starting configuration or some members taking long paths around obstacles—then those at the front will find their queries return no new valid points, as the only ones that progress towards the goal are outside of range of the squad center. In this case they should handle this “failure” by waiting, until those at the rear catch up and the squad center moves forward. This gives rise to a loose leapfrogging behavior without any explicit consideration of the relative position of squad members.

这一简单改动涌现出了一些妙不可言的战术特性！假设小队正朝某个共同目标推进，途中部分队员落在了后面——比如开战时初始站位本来就比较分散，或者某些队员为了绕开障碍物走了较远的绕行路线——此时，冲在队伍最前面的先锋队员在运行下一次推进选点查询时，就会发现**查询返回了“无合法点可用”**：因为所有能继续朝目标取得正向推进（`directness > 0`）的新掩体点，此刻全都落在了 `squadCenter` 的 10 米半径范围之外！在这种情况下，先锋队员只需将这次查询“失败”处理为**就地依托掩体架枪等待**，直到殿后的队友跟上来、带动小队中心 `squadCenter` 向前推移之后，前方的点进入半径内，先锋便可继续前插。就这样，**无需编写哪怕一行显式计算队员间相对站位关系的代码，系统就自然涌现出了松散而逼真的小队交替掩护蛙跳推进（leapfrogging）行为！**

> Here, we generally assume that the goal we are progressing towards is a common one across the squad—and by choosing that goal’s location appropriately we can present that as the squad advancing or retreating, or even give designers direct control of the goal, allowing them to direct the squad according to scripted events.

在这种模式下，我们通常假定全队正朝同一个共享目标点推进——只要合理设置该共享目标点的位置，我们就能让整支小队呈现出协同进攻或协同撤退的态势；甚至可以把该共享目标点的控制权直接开放给关卡策划，让他们能够根据关卡脚本事件指挥整支小队机动转移。

> However, individuals can also choose a completely different behavior and move independently for a time without disrupting the group. If, for example, an individual is avoiding a grenade, or collecting nearby ammo, he may well ignore the group coherency criteria in that query. While he may appear to leave the group, he still contributes to the squad center and so they will not proceed too far without him, allowing him to catch back up.

与此同时，任何一名队员也完全可以临时切换到截然不同的个体行为、独自行动一小段时间，而绝不会把整支小队的协同逻辑搞崩。举例来说，如果某名队员正在紧急翻滚躲避脚下的手雷，或是跑去旁边捡拾弹药补给，他对应的那条个体查询里完全可以不带任何小队凝聚力约束。虽然表面上看他暂时脱离了大部队，但因为他的坐标依然参与 `squadCenter` 平均位置的计算（在身后拖住了一点小队中心），大部队绝不会抛下他一个人跑得太远，等他忙完手头的事就能轻松追回队列。

#### 26.6.2 Hidespot Contention ｜ 26.6.2 隐蔽点争抢（`Hidespot Contention`）

> Whenever we operate within a group while maintaining spatial cohesion, there will be more contention for available hidespots. This can present both behavioral and architectural problems.

每当我们让一群智能体在保持空间聚拢的前提下协同作战时，有限的可用隐蔽点必然会面临更激烈的争抢（contention）。这会同时引发行为表现层面与系统架构层面的双重难题。

> Whenever individuals are responsible for the choice of location, they can only optimize choices, given their own preference and the points currently available. Hence, the rifleman who occupies the ideal location for a grenadier, or the agent who takes the nearest available cover for himself, leaving his squadmate to run awkwardly around him to reach any at all.

只要选点决策是由每名个体各自独立负责的，每个个体就只能基于它自身的局部偏好以及当下尚未被占用的剩余点来做局部贪心优化。于是你就会看到：一名普通步枪兵一屁股占住了本该最适合榴弹兵发挥的绝佳掩体；或者排头那名士兵自顾自抢占了手边最近的一个掩体，害得紧随其后的队友不得不尴尬地绕过他跑大老远才能找到落脚之处。

> This can be resolved by performing queries at the squad level rather than the individual level, maintaining a central set of points that are assigned to squad members with the whole squad in mind. This approach was used effectively for the group behaviors in *Crysis*. However, this can lead to tightly coupled behaviors that are hard to extend.

解决这一问题的一种思路是：**把选点查询提升到“小队层级（squad level）”而非“个体层级”来执行**——由小队统一维护一组中心候选点池，通盘权衡全队所有成员的角色与站位后进行集中指派。初代《孤岛危机》中的群体战术行为就曾采用这种集中分配方案并取得了不错的效果。然而，这种做法极易导致个体行为与小队逻辑高度紧耦合（tightly coupled），后续很难维护和扩展。

> There is also the problem that if we have queries in progress on multiple agents at the same time—for instance, running in parallel on multiple threads—they may both try to take the same point, which we must somehow resolve. One way to do this is to return multiple results for each query, so there are other points to fall back to. As we will note in the Performance section, returning the full list of results would mean we cannot take advantage of some important optimizations—but one or two extra results will usually be sufficient and can be generated with only an incremental increase to the cost of the query.

在底层架构上还存在另一个并发冲突问题：如果同一时刻有多名智能体的选点查询都在进行中——例如在多线程上并行求值，或是分帧交错求值——它们很可能会同时看中并试图认领同一个掩体点，我们必须有办法妥善消解这种撞车。一种实用的工程解法是**让每条查询返回多个排名前列的结果点**，以便在首选点被队友抢先一步锁定时能立刻退而求其次选用备选点。正如我们稍后在“性能优化”一节将会指出的，如果要求返回完整的全量排序列表，我们将无法享受至关重要的惰性早停剪枝优化；但实战中**只需多返回 1 到 2 个额外备选点（即 Top-2 或 Top-3）**通常就已经绰绰有余，而这只会给查询带来非常微小的增量计算开销。

#### 26.6.3 Companions and Squadmates ｜ 26.6.3 玩家同伴与友军队友

> An NPC designed to interact closely with the player is one of the biggest challenges in game AI. When the NPC shares movement locations such as hidespots with the player, their movement choices must become like cogs in a machine, meshing closely with the unpredictable movements of the player if we are to avoid a painful clash of gears.

设计一名需要与玩家近距离紧密配合的同伴 NPC，历来是游戏 AI 领域最艰巨的挑战之一。当这名 NPC 需要与玩家共享同一片战场中的移动落脚点（如掩体）时，它的移动选点决策必须像精密机器里的齿轮一样，与玩家完全不可预测的自由走位严丝合缝地咬合运转，否则就会发生令人抓狂的“打齿卡壳”（挡路、抢点、穿帮）。

> In first-person and third-person games, the problem is especially acute as we face the conflicting demands of remaining in the player’s field of view to keep her aware of our movements and activity, while trying to avoid getting in the way or stealing a location from the player; in shooters, we also have to keep out of the player’s Line-of-Fire (LOF) … the list goes on. There are some specific criteria that can help us in finding solutions:

在第一人称和第三人称视角游戏中，这一矛盾尤为尖锐，因为我们同时面临着几项互相冲突的设计诉求：一方面，同伴应当尽量留在玩家的视野（field of view）之内，好让玩家时刻感知到战友的走位与助战表现；另一方面，同伴又绝不能挡住玩家的去路，更不能抢走玩家自己正打算躲进去的掩体；而在射击游戏里，同伴还必须时刻避开玩家的**射界/枪线（Line-of-Fire, LOF）**……诸如此类的禁忌不胜枚举。为此，我们可以专门提炼出几条特定准则来破局：

> `cameraCenter` returns a value indicating where this point is in the players’ view frustum. It interpolates from 1 for the dead center to 0 at the edges and negative values off-screen, allowing us the control to specify positions towards the edge of our view or just off-screen. Variations on this can specifically prefer positions to the left or right.

`cameraCenter`（屏幕视锥中心度）准则返回一个浮点值，用以标示候选点位于玩家摄像机视锥体（view frustum）内的哪个相对区域：位于玩家屏幕正中央死点时返回 `1`，向屏幕四周边缘平滑插值递减至 `0`，落到屏幕视野之外时则返回负值。这一连续映射赋予了我们极精细的控制力，既能指定靠近玩家视野边缘的位置，也能指定刚刚超出屏幕外一点点的位置。该准则的变体还可以进一步专门偏好玩家视野左侧或右侧的位置。

> `crossesLineOfFire` takes an object to specify whose LOF to consider, usually the local player. Our implementation uses a simple 2D line intersection test, comparing the line from the specified object to the candidate position against the forward vector of the player, although more complex implementations are certainly possible.

`crossesLineOfFire`（横穿枪线判定）准则接受一个作用对象（通常是本地玩家 `player`），用以指明需要避开谁的射界（LOF）。在我们的工程实现中，采用了一次非常轻量的 2D 线段相交测试（原文写为“comparing the line from the specified object to the candidate position against the forward vector of the player”，在实际几何判定中即检验“友军当前位置通往候选点的移动连线”或“对象与候选点连线”是否横截了玩家的正前向瞄准射线向量），当然如果有需要也完全可以实现更精细的三维扇区弹道检测。

> Using these two criteria we can form a simple squadmate query:

仅仅组合运用这两条新准则，我们就能写出一条干净利落的友军同伴选点查询：

```lua
-- 玩家友军同伴协同掩体查询：在玩家周围 15m 内寻找能防御当前交战目标的掩体
Generation = {hidespots_from_target_around_player = 15},
-- 硬过滤条件：1) 跑过去绝不能横穿玩家的枪线；2) 必须落在玩家屏幕视野之内（cameraCenter >= 0）
-- （注：原书排版在 false 后漏印了逗号分隔符，实际 Lua 表语法中两项之间需加逗号）
Conditions = {crossesLineOfFire_from_player = false
              min_cameraCenter = 0},
-- 打分权重：既希望离玩家尽量近，又对 cameraCenter 赋负权重（逼迫队友自觉贴向屏幕视野边缘站位，绝不挡准星中央！）
Weights    = {distance_from_player = -1.0,
              cameraCenter = -1.0}
```

> This query is for a context where we already have a target we are attacking and try to find a cover point from that target, insisting that it must not cross the player’s LOF to get there and that it must be on-screen, but as close to the edge of the player’s view as possible and balancing that against staying as close to the player as possible.

这条查询适用于“同伴已经锁定了正在交火的攻击目标，并试图寻找一个能防御该目标的掩体点”这一上下文：它硬性规定前往该点的路线绝不能横穿玩家的枪线（LOF），且该点必须处于玩家屏幕画面之内（`min_cameraCenter = 0`）；而在打分偏好上，它一边要求**尽可能贴近玩家视野的边缘**（`cameraCenter = -1.0`，避免挡在玩家准星正前方碍事），一边又与**尽可能紧跟在玩家身边**（`distance_from_player = -1.0`）保持动态平衡。

> Of course, this is just a starting point in a long process of design and development. For instance, the player’s view changes constantly as he looks around and our companions should not run back and forth to remain in view; nor does the player’s forward vector at any given moment always represent his likely line-of-fire. We can begin to address these by averaging these vectors over time, by considering a “golden path” representing likely movement flow through the level and by considering the targets the player is likely to fire at.

当然，这仅仅是漫长设计打磨过程中的一个起点。比方说，玩家在环顾四周时摄像机朝向会时刻剧烈晃动，我们的同伴显然不能为了强留画面内而像无头苍蝇一样跟着玩家镜头左右来回奔跑；同样，玩家某一瞬间的正前向向量也未必就代表他下一秒真正要开火的枪线方向。要着手解决这些深层问题，我们可以**对玩家的视线与朝向向量在时间窗口上做平滑平均（averaging over time）**，可以引入代表玩家在关卡中最可能行进动线的 **“黄金路径（golden path）”**，还可以结合场上敌情预判玩家最有可能朝哪些敌方目标开火。

> As we try these new ideas, we can add them as new criteria, exploiting the rapid prototyping capabilities of our query system to help us try out all their permutations quickly and effectively.

每当我们萌生出这类新点子时，都可以将它们封装为新的原子准则注册进系统中，充分利用查询语言快速原型迭代的优势，迅速、高效地尝试各种排列组合方案。

---

### 26.7 Performance ｜ 26.7 性能优化

> In developing a system of this kind, work on its performance must go hand-in-hand with the expansion of its capabilities and its use. The more efficient the system and the more sophisticated its handling of expensive criteria, the more freely we will be able to use the system and the more powerful criteria we will be able to add to our toolset. Tactical position selection is one of the most productive uses to which we may put our AI cycles, but unless we have performance under control, our ideas will not make it into a shipped product. Here, we discuss ways to reduce and manage the cost of our queries.

在开发这类空间查询系统时，性能优化工作必须与系统功能及使用广度的扩展齐头并进。系统底层越高效、对高开销准则的调度处理越精巧，我们在业务层调用它时就越自由无拘束，也越有底气往工具箱里添加更强大的高阶准则。把宝贵的 AI CPU 时钟周期投入到战术位置选择上，绝对是产出回报比最高的投资之一；但除非我们能把性能牢牢掌控在预算红线以内，否则再精妙的设计构想也绝无可能活着走进最终压盘发售的游戏里。本节我们将深入探讨降低与管控查询开销的核心技术手段。

#### 26.7.1 Collection and Generation Costs ｜ 26.7.1 收集与生成阶段的开销

> When collecting points from your database, an efficient lookup structure designed for cache coherency is essential on consoles. Without this, it is quite possible for the cost of collecting the points to exceed the cost of their evaluation. Crytek games have used various schemes for storing points and hidespots, including storing them in the navigation graph, using spatial hashes, and separating them by type. We could also maintain only the set of points relevant to this section of the game, swapping them out as we might an unused part of the navigation graph.

在从点数据库中检索收集候选点时，特别是在家用游戏主机（consoles）平台上，一套专为**缓存一致性（cache coherency）**设计的高效空间查找数据结构是必不可少的。倘若忽视了这一点，光是从内存各处收集候选点的耗时，就完全有可能反超后续评估所有准则的计算耗时！Crytek 旗下的多款游戏曾采用过多种存储位置点与隐蔽点的方案，包括：将它们直接内嵌存储在导航图（navigation graph）节点中、使用**空间哈希表（spatial hashes）**，以及按点的语义类型分桶独立存储。此外，我们还可以像流式卸载暂不使用的导航网格区块那样，在内存中仅驻留与当前游戏关卡区域相关的活跃点集，将远离玩家的区域点集动态换出。

> In generating points dynamically or verifying the cover of collected points, prefer to generate the candidates as cheaply as possible and defer any expensive tests—for instance, for occlusion from a target, for later in the evaluation process where we may be able to avoid their cost altogether.

而在动态生成采样点、或是校验收集来的掩体点有效性时，请务必遵循一条原则：**以尽可能低廉的代价先把候选点坐标生成出来，将任何昂贵的几何检测（例如对敌方目标的视线遮挡射线测试）统统推迟到后续的求值阶段再做**——因为在后续阶段中，我们往往有办法通过剪枝彻底省掉这笔开销。

#### 26.7.2 Minimizing Raycasts ｜ 26.7.2 最大限度减少物理射线检测（Raycasts）

> Raycasts are commonly used for a host of purposes, including establishing that you are hidden from a particular target, or establishing whether you could shoot at a particular target using a particular stance. In many games, they are the dominant cost of position selection or of the whole AI system, and as such deserve special consideration.

物理射线检测（raycasts）在战术选点中被广泛用于各种目的，包括确认某点是否能躲开特定目标的视线，或者确认智能体在该点采用某种射击姿态时能否射中特定目标。在许多游戏中，射线检测都是战术位置选择子系统、乃至整个游戏 AI 系统中**占比第一的性能开销大户**，因此值得我们单独拿出来重点剖析。

> A physics raycast operation is always expensive and will generally traverse a large number of memory locations. Should it be performed synchronously, this will be painful in terms of cache misses, cache trashing, and possibly synchronization costs with any physics thread; on consoles this is quite prohibitive. Asynchronous operations allow batching and smooth offloading of the work to other cores such as PS3’s SPUs. TPS systems thus should prefer an asynchronous API, even if only for the efficient handling of raycast-based criteria.

单次物理引擎射线投射操作向来都很昂贵，通常需要遍历物理空间加速结构中大量分散的内存地址。如果以**同步（synchronously）**方式立刻阻塞执行，将会引发惨重的缓存未命中（cache misses）、指令与数据缓存污染颠簸（cache trashing），甚至还可能伴随与物理线程之间的跨线程同步锁等待开销；在主机平台上，这种同步阻塞代价是完全不可接受的。相反，采用**异步（asynchronous）**射线操作不仅能将射线请求攒批处理（batching），还能平顺地将计算负载卸载到其他协处理核心上（例如 PS3 主机的 SPU 协处理器）。因此，即便仅仅是为了高效处理含射线检测的准则，TPS 系统在架构设计上也应当优先采用异步 API。

> We may be able to form points in our database such that we can assume occlusion from some directions and avoid raycasts completely. In a static environment we can use a very simple approach of implied direction for every hidespot, such as the “hide anchors” in *Crysis*. We can then simply test if a target falls within a cone from the hidespot’s direction. In a dynamic environment we may also need to periodically check that the cover object is still valid. Taking this a step further, *Crysis 2*’s cover generation system actually maps the silhouette of associated cover objects and is able to remap them upon destruction [Martins 11]. This allows us to test occlusion from a point against this nearby geometry without raycasts.

在很多情况下，我们可以通过在构建点数据库时预存几何信息，直接推断出某些方向上的遮挡关系，从而**彻底免除物理射线检测**。在静态场景环境中，我们可以为每个隐蔽点赋予一个隐含掩护朝向（例如《孤岛危机》中的“隐蔽锚点 hide anchors”），运行时只需用一次点积测试检查敌方目标是否落在该隐蔽点朝向的方向锥（cone）内即可。而在可破坏的动态环境中，我们还需周期性检查关联的掩体物件是否依然完好有效。更进一步，《孤岛危机 2》的自动掩体生成系统甚至直接**提取并映射了关联掩体物件的几何轮廓（silhouette）**，并且支持在掩体被炸毁破坏时动态重映射其轮廓 [Martins 11]。凭借这项技术，我们无需发射任何物理射线，仅靠与邻近掩体预存轮廓的几何比对就能极速完成遮挡判定！

> When minimizing an agent’s exposure from multiple targets we will need to be able to consider cover from a number of angles and also consider what other geometry might be blocking line-of-sight, which means that we are likely to require raycasts. However, in many games such attention to exposure is not required, and in many contexts, in terms of believability, digital acting, and gameplay, it can be more effective to focus on hiding well from the single opponent we are actively engaged with, rather than attempting to hide from several.

当然，如果我们追求的是“让智能体同时暴露在多名敌人火力下的综合暴露度最小”，那就必须考量来自四面八方多个角度的掩护情况，同时还得考虑场景远处其他几何体是否恰好帮忙挡住了视线——这意味着我们多半还是绕不开物理射线。不过在许多游戏的多数战斗情境下，其实根本没必要对多目标暴露度算得如此面面俱到；无论是从行为可信度、数字角色表演张力（digital acting）还是从玩家对战乐趣来看，**让 AI 专心致志地针对当前正在正面交火的那唯一一名对手做好隐蔽**，往往比试图同时躲开好几名敌人表现效果更好、战术意图也更清晰。

> One source of raycasts that is very hard to avoid is those which verify we can shoot at the target effectively from a location, usually by aiming over or around our cover geometry. After all, when we request a place to hide, what we usually really mean is a firing position with cover; we must verify that we can shoot at, or near, our target if gameplay is going to be interesting.

不过，有一类射线检测在实战中是极难省掉的：**验证智能体到达该位置后，能否越过掩体上方或从掩体侧边探头有效地射中目标。**毕竟，在射击游戏里当我们请求找一个“藏身点”时，我们心里真正想要的其实是一个 **“带掩体保护的优质开火阵位”**；要想让战斗玩法紧凑刺激，我们必须确认 AI 站过去之后确实能朝目标（或目标附近区域）倾泻火力，而不是缩在死角里干瞪眼。

> We need our system to handle the raycasts that we must perform as efficiently as possible. This means that we should leave raycast-based conditions until late in the position selection process, so that other conditions will screen out as many candidates as possible. We should also limit the number of raycasts that we initiate per frame, so as to avoid spikes, and allow the raycasts to run asynchronously. In many systems, raycast tests are treated specially for this reason—and this may be sufficient for your needs. In the Crytek system and in this discussion, we treat them as one example of a range of expensive and/or asynchronous operations we would like to support in our criteria.

因此，我们的系统必须以最高效的方式去调度那些避无可避的射线检测。这意味着：第一，应当把涉及射线的过滤条件尽量推迟到选点求值流程的最后阶段，让前面廉价的条件先替我们筛掉尽可能多的不合格候选点；第二，应当严格限制每帧允许发起的射线总条数以杜绝帧耗时尖峰（spikes），并让射线以异步方式在后台运行。正因如此，许多游戏的选点系统都会把射线检测当作一种硬编码的特例单独开小灶处理——对你的项目而言这或许已经够用了。但在 Crytek 的 TPS 系统以及接下来的讨论中，我们将射线检测统一抽象为**准则体系所支持的一整类“高开销及/或异步操作”中的一个代表实例**来通用化解决。

#### 26.7.3 Evaluation Order ｜ 26.7.3 求值顺序优化

> The simplest thing we can do that will make a big difference to performance in general is to pay attention to the order we evaluate our criteria. The rule of thumb for evaluation order is:
> - Cheap filters first, to discard points early
> - Weights, to allow us to sort into order
> - Expensive filters, evaluating from highest scoring down, until a point passes

放之四海而皆准、实现最简单却能给整体性能带来立竿见影提升的做法，就是精心安排各项准则的**求值顺序（evaluation order）**。关于求值顺序的黄金经验法则是：
- **第一步：先跑廉价过滤器（Cheap filters）**，尽早淘汰不合格候选点；
- **第二步：计算权重（Weights）**，以便将幸存点按得分高低排好名次；
- **第三步：最后跑昂贵过滤器（Expensive filters）**，严格按得分从高到低的顺序逐点检验，**一旦遇到第一个通过检验的点便立即终止求值并返回！**

> It is reasonable to class many criteria as simply “cheap,” because a great many criteria consist of simple Boolean or floating-point operations, with cache misses on data likely the dominant cost. These filters should be run first, as they can be used to quickly eliminate candidates, thus avoiding more expensive criteria. A few criteria, on the other hand, may be many orders of magnitude more costly (such as raycasts). We should defer these tests as long as possible, so as to minimize the number of candidates we have to run them for. By discarding points quickly with cheap filters, then evaluating weights, then performing expensive filters on the remainder in order from the highest-scoring to the lowest, as soon as a point passes we can stop evaluation, returning the correct result but often at much reduced cost.

把绝大多数常规准则统统归类为“廉价（cheap）”是非常合理的，因为大量准则内部仅仅是几次简单的布尔判断或基础浮点运算（此时访问内存数据时的缓存未命中往往才是主要耗时所在）。这类廉价过滤器应当最先批量跑完，用来快速砍掉大批候选点，从而免去后续更昂贵的计算。而另一方面，少数几项准则（例如物理射线检测）的耗时可能要比廉价准则高出好几个数量级！我们应当尽可能把这些昂贵测试往后推迟，最大限度压缩需要接受测试的候选点基数。先用廉价过滤器快速筛点，接着对留存点算分排序，最后按总分从高到低依次执行昂贵过滤器——**只要排在前面的某个高分点顺利通过了昂贵过滤，我们就可以当场停机收工**，在交付 100% 准确最优解的同时大幅削减实际算力开销。

> We note that there is little we can do about expensive weights in this approach (such as a relative exposure calculation or an accurate pathfinding distance); also, that in the worst case we will fully evaluate all of our points before a valid one, or none, is found.

但我们也注意到，上述朴素三段式策略面对 **“昂贵的权重（expensive weights）”**（例如对多敌人的相对暴露度评估，或是精确的导航网格寻路距离计算）时却束手无策——因为在第二步排序前必须把所有幸存点的权重全算一遍；此外在最坏情况下（高分点纷纷挂在昂贵过滤上，直至最后一个点才通过或全军覆没），系统依然不得不把所有点完整求值一遍。

#### 26.7.4 A Dynamic Evaluation Strategy ｜ 26.7.4 基于二叉堆的动态求值策略

> If we had the ability to skip expensive weights, as well as conditions, this would allow us a greater freedom in the development and use of such criteria. We might measure relative exposure to multiple targets, for example, or make use of accurate path lengths rather than straight-line distance. Of course, we would want to ensure that we return the same results as if full evaluation had been employed. Here, we present an approach that allows this.

如果我们不仅能跳过昂贵的过滤条件，还拥有**按需动态跳过昂贵权重**的能力，那么我们在研发和使用高阶空间准则时就会获得前所未有的自由度——比如我们可以放心地引入“对多目标的相对暴露度测量”，或者用“精确的寻路路径长度”取代粗略的欧氏直线距离。当然，前提是我们必须从数学上保证：**动态跳过部分计算后返回的最终胜出点，与老老实实做完全量求值所得到的结果 100% 一致。**下面我们就来展示一套能够精确实现这一目标的算法。

> We first note that in general we do not need to have the final score of a point to establish that it is better than any other may be. To illustrate this, consider two criteria that return floating-point values, normalized to the 0–1 range: A, assigned a weight of 2/3 in this query and B, assigned a weight of 1/3. If one point gains the full score on weight A, while the second scores less than half of that, then there is no reason to evaluate weight B on these two points; the highest score that B could provide would still not cause the second point to score more highly than the first.

我们首先敏锐地观察到一个事实：**通常情况下，我们并不需要算出某个点的最终精确总分，就已经足以断定它必然优于其他任何候选点可能达到的最高分了。**为了直观说明这一点，设想有两条返回值均已归一化到 `[0, 1]` 区间的浮点准则：准则 A 在查询中被赋予了 $2/3$ 的权重，准则 B 被赋予了 $1/3$ 的权重。假设在算完准则 A 后，一号点拿到了满分（得分为 $1.0 \times \frac{2}{3} = \frac{2}{3}$），而二号点在 A 上的得分还不到满分的一半（低于 $\frac{1}{3}$）；那么此时我们根本就没有任何必要再去为这两个点计算准则 B 了——因为哪怕二号点在 B 上拿到满分 $\frac{1}{3}$、一号点在 B 上拿 $0$ 分，二号点的理论最高总分也依然不可能反超一号点的保底得分！

> Based on this observation, we should focus our evaluations on the point which currently has the potential to score highest out of all those considered. In order to do this, we need to know how many criteria have been evaluated so far on each point, and the maximum score that each point might achieve. We can use a struct to hold this metadata and the point itself:

基于这一洞察，我们应当始终把宝贵的求值算力聚焦在**当前全场所有候选点中“潜在最高分上限（maximum potential score）”最高的那一个点**身上。为了做到这一点，我们需要为每个候选点记录它目前已经求值到了第几步准则，以及它最终可能达到的理论最低分与理论最高分。我们可以定义一个结构体来保存这份求值元数据以及候选点本身：

```cpp
// 用于二叉堆动态惰性求值的候选点元数据包装结构
struct PointMetadata
{
    TPSPoint point;            // 候选点本体（坐标、类型、掩体/实体 ID 等）
    int evalStep;              // 当前待执行的下一个昂贵准则步骤索引
    float minScore, maxScore;  // 该点在剩余权重全部求值完后可能落入的理论得分上下界区间
};
```

> We employ a binary heap [Cormen et al. 01] to maintain a partial sort of these structures as we proceed, based on the `maxScore` value. Often used for priority queues, heaps ensure that the maximal element is kept at the top of the heap with a minimum of overhead. In a binary heap, removing the top element (`pop_heap`) is an $O(\log n)$ operation and, usually implemented in a single block of memory such as an STL `vector`, they are also relatively cache friendly.

随着求值推进，我们采用一个**二叉堆（binary heap）**[Cormen et al. 01]，以 `maxScore`（理论最高分上限）作为排序键，动态维护这批结构体的偏序关系。二叉堆常用于实现优先队列，它能以极小的维护开销确保全场 `maxScore` 最大的元素时刻处于堆顶位置。在二叉堆中，移除堆顶元素（`pop_heap`）的时间复杂度仅为 $O(\log n)$；而且由于二叉堆通常直接构建在单块连续内存（如 C++ STL 的 `std::vector`）之上，它对 CPU 缓存也相当友好。

> Nonetheless, we noted earlier that many criteria are inexpensive to evaluate, and in these cases the overhead of heap maintenance would be comparable to the evaluations themselves. Hence, we deal with these “cheap” criteria before forming the heap in a straightforward manner similar to that discussed in the previous section: we evaluate all of the cheap conditions and discard any points that fail, then we score the remaining points based on the cheap weights—that is, summing the products of their normalized return values and the multipliers (weights) specified by the user.

话虽如此，前文我们已经指出许多常规准则本身的计算成本极其低廉；对于这些廉价准则而言，每次更新调整二叉堆的维护开销甚至跟直接算一遍准则本身差不多大，得不偿失。因此，**在正式建堆之前，我们先沿用上一小节那套简单直接的批处理方式一口气扫清所有“廉价”准则**：先对所有候选点跑完所有廉价过滤条件并直接丢弃不合格点，随后对留存下来的点算完所有廉价权重——即将它们的 `[0, 1]` 归一化返回值乘以用户指定的权重乘数并累加求和，作为每个点的初始基础分。

> This leaves us with a reduced set of points upon which to evaluate the more expensive conditions and weights. The next step is to establish the minimum and maximum possible score that each remaining point might achieve when all of the weights have been evaluated. Since all weights will be normalized to return values in the [0–1] range, we can do this just by reference to the user-defined multipliers. We sum the values of the negative user-defined multipliers (weights) in the query to find the greatest amount they could subtract from the overall score. We do the same for the positive user-defined multipliers to find the greatest amount they could add to the overall score. We then go through each point and add these amounts to the actual score that was computed when we evaluated the cheap weights, finding the lowest and highest potential scores for that point—the `minScore` and `maxScore` metadata described above.

经过这番初筛，留下来需要继续评估昂贵条件与昂贵权重的候选点集合已经大幅缩减。下一步，我们要为每个幸存点确立当后续所有昂贵权重都算完时，它理论上可能拿到的最低总分与最高总分。得益于“所有权重准则的返回值都会严格归一化到 `[0, 1]` 区间”这一优良设计，我们**仅凭查询里用户配置的正负权重乘数**就能瞬间算出上下界！具体做法是：将查询中尚未求值的所有**负向**用户乘数累加起来，得到剩余昂贵权重最多可能从总分中扣掉的最大减分值；同样地，将尚未求值的所有**正向**用户乘数累加起来，得到剩余昂贵权重最多可能向总分贡献的最大加分值。接着遍历每一个幸存点，把这两个极值分别加到刚才廉价权重阶段算出的实际基础分上，便立刻得到了该点的理论最低潜力分与理论最高潜力分——即上文结构体中的 `minScore` 与 `maxScore` 初始值。

> Having dealt efficiently with the cheap criteria and established potential scores, we create the heap from these structs, populated as described above, and all further evaluation is based on that data structure. We now look at the core evaluation loop in detail. The blocks of code in this section can be combined to describe the whole loop, but we have split it into parts so that we can explain each step in the process.

高效地处理完廉价准则并初始化好潜力分上下界后，我们就用填充完毕的这批 `PointMetadata` 结构体按 `maxScore` 构建最大二叉堆，后续的一切昂贵准则求值全都围绕该堆结构展开。下面我们来逐段拆解核心求值循环的代码细节。本小节给出的几段代码顺次拼接起来就是完整的求值主循环，为了便于逐步透彻讲解，我们将它拆分成了若干片段。

> Each iteration begins by checking if we have exhausted all candidates, in which case this query option has failed. Otherwise, we take the top point from the heap and check to see if it has been completely evaluated. If it has, we have a final result and either return immediately (as below) or remove that point from the heap and continue evaluation to find multiple results.

每次循环迭代开始时，首先检查二叉堆是否已经排空（若所有候选点均被淘汰耗尽，则说明当前这个查询 Option 已宣告失败）。若堆非空，我们查看位于堆顶的元素 `pointHeap[0]`（即当前全场 `maxScore` 理论上限最高的点），检查它的求值步骤索引是否已经跑完了所有准则。如果它已经完成了全部步骤的求值，说明我们已经找到了无可争议的最终冠军点！此时既可以像下方代码那样立即跳出循环返回该结果，也可以在需要返回 Top-K 多个备选结果时将该点弹出堆顶，继续循环寻找第二名、第三名。

```cpp
// 核心动态求值主循环：只要候选点最大堆非空就持续推进
while (!empty_heap(pointHeap))
{
    // 取出堆顶元素引用：它永远是当前全场理论最高分上限（maxScore）最大的点
    PointMetadata& best = pointHeap[0];
    // 若该堆顶点已顺利跑完最后一个昂贵求值步骤，则它必然是全局最优合法解，直接完成退出！
    if (best.evalStep > finalEvaluationStep)
        break;
```

> We then check what the next evaluation step is for this point. There is a single defined evaluation order, further discussed in the coming text, which may alternate between conditions and weights. If the next criterion is a condition, we perform that evaluation and then either remove the point from the heap (should the condition fail) or advance to the next evaluation step (should it pass).

接着，我们查看该堆顶点接下来需要执行的第 `best.evalStep` 步究竟是什么准则。系统预先为昂贵准则排定了一条统一的求值序列（下文还会进一步探讨排定策略），其中过滤条件与打分权重完全可以交替穿插排列。如果下一步准则是一条**过滤条件（condition）**，我们就对该点执行条件判定：一旦判定失败，直接调用 `pop_heap` 将该点从堆中永久移除淘汰；若判定通过，则将其求值进度 `evalStep` 推进到下一步，继续下一轮循环（注：过滤条件不改变分数区间 `[minScore, maxScore]`，因此该点依然稳居堆顶，无需调整堆序）。

```cpp
    // 情形 A：当前步骤是一条昂贵的硬过滤条件（例如异步射线遮挡/射界检验）
    if (isCondition(best.evalStep))
    {
        bool result = evaluateCondition(best);
        if (!result)
            pop_heap(pointHeap); // 条件不满足，将该点从最大堆顶永久淘汰弹出
        else
            best.evalStep++;     // 条件通过！maxScore 未变，仍居堆顶，直接推进步骤计数
        continue;
    }
```

> When the criterion is instead a weight, we make use of the “heap property.” In a binary heap this dictates that the second and third elements, which are the two child nodes of the first element, will each be maximal elements of their subtrees within the heap. Hence, by comparing with these two elements, we can check if the *minimum* potential score of the top element, `best`, is greater than the *maximum* potential score of any other point. If this is the case, we can skip this and any other weight evaluations on this point—based on our observation at the start of this section—but we must still check any remaining conditions.

而当下一步准则是一条**昂贵权重（weight）**时，我们就祭出二叉堆的 **“堆性质（heap property）”** 大杀器！在完全二叉堆的数组表示中，堆性质严格保证了：位于数组第 2 个和第 3 个位置的元素（即下标 `1` 和 `2`，它们恰好是根节点 `pointHeap[0]` 的左、右两个直接子节点），分别是各自整棵左子树与右子树中 `maxScore` 最大的元素！因此，**只需拿堆顶元素 `best` 与这两个子节点做两次比较**（注：实际工程编码时需顺带判断 `pointHeap.size() > 1` 及 `> 2` 以防堆中仅剩 1～2 个元素时越界），就能立刻确认堆顶元素 `best` 的**理论最低保底分（`minScore`）**是否已经严格大于场上任何其他候选点的**理论最高上限分（`maxScore`）**。一旦该条件成立——根据我们在本小节开头得出的推论——无论剩余权重怎么算，其他点都绝无可能反超 `best`，因此我们可以**直接跳过该点当前的昂贵权重（以及后续任何其他昂贵权重）**！当然，跳过权重归跳过权重，后续剩余的任何硬过滤条件（conditions）依然必须老老实实逐一检查通过才行。

```cpp
    // 情形 B：当前步骤是一条昂贵的打分权重（例如真实 NavMesh 寻路距离或多目标暴露度）
    if (isWeight(best.evalStep))
    {
        // 利用二叉最大堆性质：下标 1 和 2 分别是左右子树 maxScore 的最大值。
        // 若堆顶点的保底分 minScore 已经碾压全场所有其他点的理论上限 maxScore，
        // 则无需再浪费算力计算这个昂贵权重，直接跳过！（注：实际实现需注意堆元素个数边界检查）
        if (best.minScore > pointHeap[1].maxScore
            && best.minScore > pointHeap[2].maxScore)
        {
            best.evalStep++;
            continue;
        }
```

> If that is not yet the case, we must evaluate the weight criterion for the point, lookup and apply the defined range to normalize it to the [0, 1] range, and then fetch the user multiplier that will determine its final contribution to the score.

如果目前尚未达到上述碾压剪枝条件，那我们就必须老老实实为该点执行这项昂贵权重准则的计算，查找并套用该准则预定义的物理量程将其返回值归一化到 `[0, 1]` 区间，然后取出用户在查询脚本中配置的权重乘数，以确定它对总分的最终贡献。

```cpp
        // 尚不能提前确定稳赢，执行昂贵权重计算并归一化到 [0, 1]，获取用户权重乘数
        float value = evaluateWeight(best.point);
        float normalized = normalizeToRange(value, best.evalStep);
        float multiplier = getUserMultiplier(best.evalStep);
```

> We then need to adjust the minimum and maximum scores for this point. Performing a weight evaluation has narrowed the range of potential scores, in effect resolving some of the uncertainty about the score of this point. Where the user-defined multiplier for this criterion is positive, a weight that returns a high normalized value will raise the minimum score by a lot and lower the maximum score just a little; conversely, a weight returning a low normalized value will raise the minimum score by a little and lower the maximum score by a lot. Note that in both cases, `minScore` goes up and `maxScore` goes down.

算完这项权重后，我们需要相应收紧（更新）该点的理论最低分 `minScore` 与理论最高分 `maxScore`。每完成一项权重求值，实际上就消除了该点总分中的一部分不确定性，从而使潜在得分的上下界区间进一步收窄。当用户为该准则配置的乘数 `multiplier` 为正数时：如果准则返回了一个很高的归一化值（接近 `1`），就会把保底分 `minScore` 大幅抬高，同时只把上限分 `maxScore` 略微调低一点点；反之，如果返回了一个很低的归一化值（接近 `0`），则只会把 `minScore` 略微抬高一点点，却会把 `maxScore` 大幅拉低。同理，当乘数 `multiplier` 为负数时规律完全对称。请注意：**无论乘数是正是负、得分是高是低，`minScore` 永远单调上升（或不变），`maxScore` 永远单调下降（或不变）！**

```cpp
        // 消除当前权重项的不确定性，收紧 [minScore, maxScore] 区间
        if (multiplier > 0)
        {
            // A positive contribution to final score（正向加分项：原先预估下界加了 0，上界加了 1 * multiplier）
            best.minScore += normalized * multiplier;         // 兑现实际拿到的加分，下界上移
            best.maxScore -= (1 - normalized) * multiplier;   // 扣除没能拿满的差额，上界下移
        }
        else
        {
            // A negative contribution to final score（负向扣分项：注意此时 multiplier <= 0！）
            // 原先预估下界按最惨扣了 1 * |multiplier|，如今少扣的部分 -(1 - normalized) * multiplier >= 0 使下界上移；
            // 原先预估上界按最好扣了 0，如今实际扣掉的 normalized * multiplier <= 0 使上界下移！
            best.minScore -= (1 - normalized) * multiplier;
            best.maxScore += normalized * multiplier;
        }
```

> With the effect of that weight evaluation applied, we now reposition this point in the heap since it may no longer have the maximum potential score. This operation is equivalent to a `pop_heap` operation immediately followed by a `push_heap` operation, removing and then replacing the top element. We advance to the next evaluation step and begin the next iteration:

将该项权重的得分调整应用完毕后，由于 `best.maxScore` 有所下降，它可能不再是全场理论上限最高的点了，因此我们需要重新调整它在二叉堆中的位置。这一操作在逻辑上等价于先执行一次 `pop_heap` 紧接着再执行一次 `push_heap`（即将堆顶元素下沉归位，让新的 `maxScore` 最大者浮上堆顶）。同时我们将该点的求值步骤推进一位，进入下一轮循环迭代：

```cpp
        best.evalStep++;
        update_heap(pointVector); // maxScore 已下调，按新 maxScore 重新调整二叉堆（下沉归位）
    } // Matches if (isWeight(best.evalStep))
} // Matches while (!empty_heap(pointHeap))
```

> In deciding the evaluation order of criteria we are free to interleave weights and conditions. Ordering them by increasing expense is a reasonable strategy, but we might instead evaluate the largest weights earlier and likewise conditions that in practice usually fail. There is scope for considerable gains in performance based on profiling and feedback.

在决定昂贵准则的求值先后顺序时，我们现在可以自由地将打分权重与过滤条件交错混排了。按单次计算耗时从低到高排序是一种稳妥的基准策略；但我们也可以更进一步——**把权重乘数绝对值最大的权重排在前面先算**（能最快拉开分差触发剪枝），同样地**把实战中淘汰率最高（最容易失败）的过滤条件排在前面先检**。结合真实游戏局面的性能剖析（profiling）数据反馈来调优求值顺序，这里有着相当可观的性能压榨空间。

> This approach improves over the simpler approach in cases where we have expensive weights that we hope to avoid evaluating. Where we have no such weights, the evaluations it performs will be the same as the approach described in the previous section. In the worst case, when none of the points are valid, it may be able to perform better since the evaluation order can be more freely adjusted, as above. However, if we are to be sure of returning any valid point that exists, this worst case will of course require us to check at least enough conditions to discard every point regardless of the approach we take to do so.

当查询中包含我们希望尽量避免求值的昂贵权重时，这套二叉堆动态求值算法相比前一节的朴素三段式方案具有明显优势；而当查询中没有任何昂贵权重时，它实际执行的求值步骤与朴素方案完全一致。在全场没有任何一个点合法的最坏情况下，由于动态方案允许更灵活地交错编排条件与权重顺序，它的表现有时还会略好一些；不过话说回来，只要我们要求系统在“万一存在合法点时绝不漏掉它”，那么遇到全军覆没的最坏情况时，无论采用世上哪种算法，都注定至少要对每个点检查足够多的失败条件才能将它们逐一淘汰干净。

> When a query takes significant time to evaluate, due to expensive criteria or a worst-case evaluation on a large number of points, we must be able to spread evaluation over a number of frames. It may also be useful to share evaluation time between multiple agents, to avoid all active agents waiting upon a single slow query. The heap structure described is suitable to pause evaluation at any stage to continue later—as we will exploit in the next section.

当某条查询因为包含极其昂贵的准则、或是在大量候选点上不幸撞上最坏情况而需要耗费可观的计算时间时，我们必须有能力将求值过程分摊到多个连续帧中完成。此外，在多个智能体之间公平共享每帧的求值时间预算也很有价值，这能防止场上所有活跃 AI 都被某一条慢吞吞的重型查询卡住干等。**上文构建的这套二叉堆数据结构天然适合在任意步骤随时暂停挂起、并在稍后无缝恢复继续求值**——下一小节我们就将充分利用这一特性。

#### 26.7.5 Asynchronous Evaluation and Timeslicing ｜ 26.7.5 异步求值与时间切片（Timeslicing）

> A synchronous approach, returning results in a single function call, is the simplest execution model and the most convenient for the developer, but as we place greater load on our system and provide more powerful criteria, synchronous queries can easily lead to unacceptable spikes in processing time. Further, certain criteria may depend on asynchronous operations—for instance, efficient raycasts, as discussed. As a result, we will almost certainly need to support the ability for queries to be handled asynchronously.

在一次函数调用内立刻算出并返回结果的同步（synchronous）模式，无疑是最简单的执行模型，对上层业务逻辑开发者也最省心；然而，随着我们向系统施加越来越重的查询负载、提供越来越强大的复杂准则，同步查询极易引发不可接受的帧处理耗时尖峰（spikes）。更何况，正如前文所讨论的，某些核心准则（如高效的批量物理射线检测）本身就依赖于底层的异步操作。因此，我们的 TPS 系统几乎注定需要原生支持异步查询处理机制。

> In order to better handle asynchronous queries, we employ a scheduler, which will keep track of which requests are pending and which are currently being processed. *Crysis 2* employed a simple first-come-first-served scheduler working on a single query at any time—however, a scheduler that shared time between agents would be a useful improvement. With a scheduler in place, we can timeslice our evaluation, checking evaluation time periodically during execution and relinquishing control when our allocated budget for the frame has expired.

为了妥善管理异步查询，我们引入了一个**调度器（scheduler）**，专门负责追踪当前有哪些查询请求正在排队挂起、哪些正在执行求值。《孤岛危机 2》采用的是一个非常简洁的“先来先服务（first-come-first-served）”队列调度器，同一时刻专注推进一条查询；不过，升级为在多名智能体之间轮转共享时间片的调度器无疑会是一处很实用的改进。有了调度器坐镇，我们就可以对求值过程实施**时间切片（timeslicing）**：在执行求值期间周期性检查已消耗的 CPU 时间，一旦本帧分配给 TPS 系统的时间预算耗尽，立即主动让出执行控制权，留待下一帧继续。

> The Crytek system performs the entire generation phase and evaluates all of the cheap weights and conditions in one pass, before checking evaluation time. Since, by design, these stages are low cost, we do not expect to greatly overrun the budget by this point, and only synchronous operations are supported so we will not need to wait for any operations to complete. Once this is complete, the system forms the heap, which is compatible with timeslicing.

在 Crytek TPS 系统的具体实现中，系统会**先一口气跑完整个候选点生成阶段、以及全部廉价条件与廉价权重的批处理阶段**，然后才首次检查耗时预算。因为从设计源头上我们就严格保证了这些前置阶段的开销极低，所以跑完它们通常绝不会导致帧预算严重超支；而且这些廉价阶段只允许纯同步操作，因此也完全不存在等待外部异步结果的问题。这一趟初筛跑完后，系统便构建出完全兼容时间切片挂起机制的二叉堆。

> When we continue evaluation of the heap, we evaluate a single criterion—either a weight or a condition—on the point with the highest potential score, and then check the elapsed time before continuing with the next or putting aside the heap until next frame. Since by definition all of the criteria evaluated in this heap stage are of significant expense, the overheads of checking the CPU clock and heap manipulation are acceptable.

进入二叉堆动态求值阶段后，我们的步进粒度精细到了单步准则：每次只对堆顶那个潜力上限最高的点评估**一条准则**（无论它是昂贵权重还是昂贵条件），算完立刻看一眼当前已流逝的帧时间，再决定是继续算下一步，还是把当前二叉堆原封不动地暂存挂起留到下一帧再议。由于按照分类定义，能够进入二叉堆阶段求值的每一条准则本身都是重度耗时操作，相比之下每次读取一下 CPU 高精度时钟以及维护堆序的那点微不足道的开销是完全可以接受的。

> The same infrastructure provides the basis to handle criteria that use asynchronous operations such as raycasts. Whenever we reach one of these we start that deferred operation in motion before putting the heap aside much as if we had used up our timeslice. On the next frame we reevaluate the heap in much the same state as before—except this time we find our deferred operation is waiting for a result, which should now be available. We can then complete the results of that criterion on that point just the same as if it has been synchronous—and proceed to the next.

同一套堆挂起基础设施，还顺理成章地为处理包含异步操作（如异步物理射线）的准则提供了完美底座！每当堆顶点的下一步求值撞上一条异步准则时，我们只需向物理引擎提交启动该延迟异步请求（deferred operation），紧接着就像本帧时间片用完了一样直接把当前二叉堆挂起搁置。等到下一帧调度器重新唤醒该堆时，堆的状态与挂起前别无二致——唯一的区别是系统检测到当前步骤正处于“等待异步结果返回”状态，而此刻物理引擎的异步射线结果通常已经就绪可用了！于是我们直接取回结果完成该点在该准则上的判定更新，一切就跟同步调用一样丝滑自然，随后继续迈向下一步准则。

> The latencies resulting from criteria that employ asynchronous operations are significant and could limit their use in our queries. There are a number of ways we can address this. First, we should evaluate asynchronous criteria last for each candidate point, so that we will avoid them if we can. Second, if we have remaining time available we could continue evaluation on another query, increasing our throughput. Finally, we could speculatively start deferred criteria on a number of other points near the top of the heap at the same time as the first.

不过必须指出，使用异步操作的准则所引入的**跨帧结果延迟（latencies）**是不容忽视的（每测一个点就得等一帧），如果不加优化可能会限制这类准则在查询中的大规模运用。对此我们有三大应对锦囊：
1. **排序殿后**：将所有含异步操作的准则排在每个候选点求值序列的最后面，能靠前面的同步准则筛掉或剪枝避开就尽量避开；
2. **跨查询并发填充吞吐量**：当某条查询因为等待异步射线而被迫挂起时，如果本帧的时间切片预算还有富余，调度器应当立刻切去推进队列中另一名 AI 的查询，从而喂饱帧预算、大幅提升系统整体吞吐量（throughput）；
3. **推测性批量预投递（Speculative Execution）**：在为堆顶第一名候选点发起异步射线请求的同时，**顺手为二叉堆顶部紧随其后的前几名高潜力候选点也推测性地一并提前发起异步请求**——万一第一名在下一帧射线未通过被淘汰，第二名的异步射线结果在同一帧就已经现成可用了，彻底消除了串行跨帧等待！

---

### 26.8 Tools ｜ 26.8 可视化调试与开发工具

> As with all such systems, our TPS system is only as effective as the tools we build for it and the workflow we develop around it. The query language is one such tool, but we also need to be able to visualize the query results if we are to effectively develop and tune queries and track down problems.

与所有此类复杂 AI 子系统一样，我们的 TPS 系统最终能发挥出多大威力，完全取决于我们为它打造的工具链以及围绕它建立的工作流有多高效。前面介绍的声明式查询语言本身就是这样一件利器；但要想真正高效地编写、调优查询并快速定位疑难 Bug，我们还必须具备**将查询求值结果实时可视化**的能力。

> The Crytek system allows us to render query results for a specific agent in the world in real time. A sphere is drawn for every candidate point, with color indicating their status: white for the highest-scoring point, green for a point that passed all conditions, red for a point that failed a condition, and blue for a point that would have been only partially evaluated. The final score is displayed above each sphere. At the same time, a representation of the parsed query is output to the log, to confirm which query was used and also to allow us to double-check what criteria were used in the evaluation.

Crytek 的 TPS 系统允许我们在三维游戏世界中实时渲染指定智能体的查询求值结果。系统会在每一个候选点的坐标处绘制一颗调试球体，并用**四种鲜明的离散颜色**直观标识其求值状态：
- **白色（White）**：最终胜出的最高分点；
- **绿色（Green）**：通过了全部过滤条件的合法候选点；
- **红色（Red）**：在某项过滤条件上失败而被淘汰的点；
- **蓝色（Blue）**：由于前文所述的二叉堆动态早停优化，仅被部分求值（中途跳过）的点。

每颗球体的正上方都会直接悬浮显示其最终数字得分。与此同时，系统还会将解析后的查询字节码结构输出到控制台日志中，既方便我们确认当前行为究竟调用了哪条查询，也便于我们二次核对求值过程中实际生效的准则清单。

> While we did experiment with grading the colors by their relative score, we found that the differences in score were often small—though significant—and so very hard to judge visually.

顺带分享一个实战踩坑经验：我们最初也确实尝试过按相对得分高低给调试球体渲染连续渐变色，但很快就发现不同候选点之间的分差往往非常微小——尽管这一丁点分差对选点胜负至关重要——用颜色深浅渐变在游戏场景光照下凭肉眼根本无法分辨，远不如“离散状态色 + 头顶印数字分”来得清晰直接。

> Some criteria have custom debug rendering. For instance, criteria that include raycasts draw the corresponding line in the game world, and more complex dynamic generation criteria could draw indications of where and how they considered generating points.

此外，部分特定准则还配备了专属的自定义调试渲染。例如，包含物理射线检测的准则会在游戏世界中直接画出对应的三维检测线段；而逻辑较复杂的动态候选点生成准则，则可以在场景中绘制辅助线框，标示出它考虑过在哪些区域、按何种几何规则去采样生成点。

> *BulletStorm* used a similar visual debugging approach, but also annotated every invalid point with a short text string indicating the specific condition that failed [Zielinksi 13].

《子弹风暴》（*Bulletstorm*）也采用了非常相似的可视化调试方案，并且还贴心地在每一颗红色非法点旁边额外标注了一小段简短文本，直接指明该点究竟死在了哪一条具体过滤条件上 [Zielinski 13]。

---

### 26.9 Future Work ｜ 26.9 未来展望

> There are some avenues for future work that are particularly promising.

展望未来，有几个演进方向显得尤为前景广阔。

> As the industry standardizes on efficient navmesh solutions, a family of powerful new criteria become affordable in a TPS system. Accurate path distances for individual agents between locations would provide subtly improved movement choices across the board and a greater robustness to dividing obstacles such as walls and fences, compared to the Euclidean distances we take for granted. Generation of points could be done only in nav polys connected to our agent, ensuring that points generated in the open, such as the grid method described, are always reachable. Navigational raycasts could be very useful for maintaining line-of-sight within a group and might in some cases make a cheap approximation for full physics raycasts.

首先，随着整个游戏工业界全面普及标准化的高效**导航网格（NavMesh）**方案，一整族强力的新型导航准则在 TPS 系统中开始变得算力可承受。相比我们过去习以为常的欧氏直线距离，引入针对个体智能体的**精确寻路路径距离（accurate path distances）**将全面细腻地提升各类移动选点的品质，并在面对矮墙、铁丝网栅栏等一墙之隔却需绕远路的阻隔障碍物时展现出强得多的鲁棒性。在候选点生成阶段，我们可以限定只在与智能体所在多边形连通的导航网格多边形（nav polys）内部撒点，从而从根源上保证像前文矩形网格法那样在开阔地动态生成的点 100% 真实可达。此外，极度轻量的 **NavMesh 2D 导航射线（navigational raycasts）**不仅非常适合用来维持小队成员之间的队内通视，在某些场合下甚至可以作为昂贵完整 3D 物理射线的廉价近似替代品。

> Game environments continue to become richer, more dynamic, and increasingly they make use of procedural content generation. All these trends represent a scalability challenge to conventional search methods. There is increasing interest in the use of stochastic sampling, seen in games such as *Love* [Steenberg 11], which could scale better. This comes at a risk of missing obvious locations, with a cost in believability and immersion that is often unacceptable in current AAA titles, but such games might be tuned to make this very rare, or such points might be used to supplement a conventional database of points.

其次，现代游戏场景正变得越来越丰富、越来越高度动态化，并且越来越广泛地运用程序化内容生成（PCG）技术。所有这些趋势都对传统的静态点库搜索方法提出了严峻的可扩展性挑战。业界正对**随机采样（stochastic sampling）**技术产生越来越浓厚的兴趣——例如独立网游《*Love*》中所展示的做法 [Steenberg 11]，它在大规模动态环境中具备更好的伸缩性。当然，纯随机采样存在漏掉眼皮底下显而易见好掩体的风险，由此引发的行为穿帮与沉浸感破灭在当今的 3A 大作中往往是难以容忍的；但我们可以通过精细调优把漏检概率压到极低，或者将随机采样点作为传统静态点数据库的有益补充。

> Finally, when working on a squad-based game, there is currently a stark choice between individual position selection, offering decoupled interaction between members of a group in different roles; and centralized position selection that can coordinate the allocation of points to the advantage of the whole group, but at the cost of tightly coupled behavior code. Work towards coordination between decentralized queries would be an area of special interest to the author.

最后，在开发小队题材游戏时，目前的架构选型依然面临着非此即彼的尖锐取舍：要么采用**个体独立选点**——优势是小队内不同兵种角色的行为逻辑高度解耦、易于扩展；要么采用**中心化集中选点**——优势是能站在全队全局利益高度统筹分配最佳掩体，代价则是行为代码陷入严重紧耦合。如何探索出一套**在去中心化的独立查询之间实现轻量级协同（coordination between decentralized queries）**的中间路线，是作者本人尤为感兴趣的研究课题。

---

### 26.10 Conclusion ｜ 26.10 结语

> Tactical Position Selection is a keystone of shooter AI and a potential Swiss army knife of AI and gameplay programming. When we break out of rigid evaluation methods and provide an expressive query language, we can drive a wide variety of behavior with only small data changes. By creating a library of queries specific to the environment and desired behavior, and by considering best practices and making use of specific building blocks, we can keep queries simple and create them quickly. Feedback from our query results to our behavior and query selection allows our AI to adapt when circumstances change.

战术位置选择（TPS）既是射击游戏 AI 的核心基石，也是一把有潜力通吃众多 AI 与玩法编程难题的“瑞士军刀”。当我们跳出僵化写死的求值套路、提供一门富有表现力的声明式查询语言时，往往只需对查询数据做极小的改动，就能驱动千变万化的生动行为。通过针对具体环境与期望行为构建细粒度的上下文查询库，并遵循“重条件、轻权重”的最佳实践、善用 `directness` 等正交构建积木，我们就能够让查询保持极致简洁并实现极速开发。而将查询成败结果反向馈送给高层行为与查询选择框架，则赋予了 AI 在战场局势瞬息万变时灵活应变的适应力。

> We have discussed how we can architect such a system, from query specification to final result and how we can integrate it with our behaviors. We have considered performance and tools for debugging that help ensure we make the best use of the system in the final shipped product. In particular, we have referred to details of the system used in *Crysis 2*.

在本文中，我们完整剖析了如何从零架构这样一套系统——从前端查询语言的词法设计，一路讲到最终结果的返回机制，以及如何将它与高层行为决策框架无缝集成。我们还深入探讨了二叉堆动态剪枝、分帧时间切片与异步射线调度等性能优化方案，以及实时可视化调试工具，以确保这套系统能够在最终发售的商业产品中发挥出最大价值。特别是，我们结合《孤岛危机 2》中的真实工业级实现分享了大量一线实战细节。

---

### Acknowledgments ｜ 致谢

> The author would like to thank Crytek for their assistance with this article and AiGameDev.com for the valuable resources that they provide. Thanks also to the other developers involved, in particular, Kevin Kirst, Márcio Martins, Mario Silva, Jonas Johansson, Benito Rodriguez, and Francesco Roccucci.

作者谨向在本文撰写过程中给予大力协助的 Crytek 公司，以及提供宝贵行业技术资源的 AiGameDev.com 致以诚挚谢意。同时特别感谢参与相关系统研发的各位开发者同仁，尤其是 Kevin Kirst、Márcio Martins、Mario Silva、Jonas Johansson、Benito Rodriguez 以及 Francesco Roccucci。

---

### References ｜ 参考文献

> - **[Champandard et al. 11]** A. Champandard, M. Jack, and P. Dunstan. “Believable Tactics for Squad AI.” GDC, 2011. Available online (http://www.gdconf.com/).（GDC 2011 关于小队 AI 可信战术协同与小队中心凝聚力的经典演讲）
> - **[Cormen et al. 01]** T. H. Cormen, C. E. Leiserson, R. L. Rivest, and C. Stein. *Introduction to Algorithms*. MIT Press, 2001, pp. 127–144.（《算法导论》中关于二叉堆数据结构与堆排序性质的经典章节）
> - **[Crytek 11]** Crytek. “The Tactical Point System.” http://freesdk.crydev.net/display/SDKDOC4/Tactical+Point+System, Crytek, 2011.（CryEngine 官方开发文档中的 TPS 战术点系统详解）
> - **[Crytek 12]** Crytek. “Crydev.net.” http://www.crydev.net. 2012.（CryEngine 官方开发者社区与免费 SDK 获取门户）
> - **[Evans 11]** R. Evans et al. “Turing Tantrums: AI Developers Rant.” GDC 2011. Available online (http://www.gdcvault.com/play/1014586/Turing-Tantrums-AI-Developers-Rant).（GDC 2011 圆桌演讲，深入探讨了在游戏 AI 中构建领域特定语言 DSL 的价值）
> - **[Graham 13]** David “Rez” Graham. “An introduction to utility theory.” In *Game AI Pro*, edited by Steve Rabin. Boca Raton, FL: CRC Press, 2013.（本书《Game AI Pro》第 9 章：效用理论导论）
> - **[Mark 09]** D. Mark. *Behavioral Mathematics for Game AI*. Boston, MA: Course Technology PTR, 2009.（Dave Mark 关于游戏 AI 行为数学与效用评分曲线的专著）
> - **[Martins 11]** M. Martins. Paris Shooter Symposium 2011. Available online (https://aigamedev.com/store/recordings/paris-shooter-symposium-2011-content-access.html).（《孤岛危机 2》第一代行为树与掩体轮廓自动生成及破坏重映射技术分享）
> - **[Mononen 11]** M. Mononen. “Automatic Annotations in Killzone 3 and Beyond.” Paris Game/AI Conference. 2011. Available online (http://aigamedev.com). Slides available online (http://www.guerrilla-games.com/publications).（Recast/Detour 作者 Mikko Mononen 关于《杀戮地带 3》自动化掩体与导航标注的演讲）
> - **[Nelson 11]** J. Nelson. Paris Shooter Symposium 2011. Available online (https://aigamedev.com/store/recordings/paris-shooter-symposium-2011-content-access.html).（《边缘战士 Brink》全动态同心圆环掩体采样技术分享）
> - **[Steenberg 11]** E. Steenberg. “Stochastic Sampling and the AI in LOVE.” Paris Game/AI Conference. 2011. Available online (http://aigamedev.com).（关于在《LOVE》中使用随机采样感知动态程序化环境的演讲）
> - **[Sterren 01]** W. van der Sterren. “Terrain reasoning for 3D action games.” In *Game Programming Gems 2*, edited by Steven Rabin. Boston, MA: Charles River Media, 2002.（3D 动作游戏地形战术推理早期奠基文献）
> - **[Straatman et al. 06]** R. Straatman, A. Beij, and William van der Sterren. “Dynamic tactical position evaluation.” In *AI Game Programming Wisdom 3*, edited by Steve Rabin. Boston, MA: Charles River Media, 2006.（《杀戮地带》团队关于动态战术位置评估的经典前作文献）
> - **[Zielinski 13]** M. Zielinski. “Asking the environment smart questions.” In *Game AI Pro*, edited by Steve Rabin. Boca Raton, FL: CRC Press, 2013.（本书《Game AI Pro》第 27 章：《子弹风暴》与最终演化为 UE4 EQS 的环境查询系统姊妹篇）
