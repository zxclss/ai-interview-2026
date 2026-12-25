# [Vol.1 Ch.29] 《杀戮地带 3》多人模式 Bot 的分层 AI 架构（Hierarchical AI for Multiplayer Bots in Killzone 3）

> **原书出处**：*Game AI Pro: Collected Wisdom of Game AI Professionals* (Volume 1, Chapter 29, pp. 377–390)  
> **作者**：Remco Straatman, Tim Verweij, Alex Champandard, Robert Morcus, and Hylke Kleve（Guerrilla Games）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter29_Hierarchical_AI_for_Multiplayer_Bots_in_Killzone_3.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：本章是 3A 战术射击游戏多人模式 AI 架构的工业级典范。Guerrilla Games 将**即时战略游戏（RTS）的分层指挥链、战略聚类图与影响图（Influence Map）**同**第一人称射击（FPS）的 SHOP 风格分层任务网络（HTN）与路点掩体评估**无缝融合。读完本部分（约 10 分钟），即可完全掌握如何用同一套 HTN 内核驱动“单兵自主作战 + 小队走廊协同 + 全局多模式战略调配”的三层战术 AI 体系。

### 1. 核心痛点与架构选型：为什么需要三层分层 AI？

在《杀戮地带 3》（*Killzone 3*）的招牌多人模式 **Warzone（战区）** 中，ISA 与 Helghast 两大阵营最多支持 12 对 12 同场竞技。与传统单一规则的死斗模式不同，Warzone 对 Bot AI 提出了极为苛刻的复合挑战：
- **单局内 7 场多规则动态轮换**：在同一张地图的一整局比赛里，系统会按随机顺序连续切换 **5 类共 7 场子模式**——占领并坚守（Capture and hold）、杀敌计数（Body count）、搜寻并夺回（Search and retrieve，双方争夺同一物品送回基地）、暗杀（Assassination，攻守互换各打一场）、搜寻并摧毁（Search and destroy，攻守互换各打一场）。
- **5 大不对称职业与地图战术设施**：Bot 必须像老练的人类玩家一样掌握 5 种职业技能（如**工程兵**架设自动炮塔、维修固定重机枪/弹药箱/Exo 外骨骼机甲；**医疗兵**治疗与使用复苏枪救起倒地队友；**战术兵**抢占影响全队复活距离的**战术重生点 TSP** 并呼叫侦察/哨戒无人机；以及伪装成敌军、隐身、布雷等）。

如果试图用传统的单层扁平 AI（让每个 Bot 各自运行一棵庞大的行为树或状态机，同时兼顾全局比分策略、多路包抄路线与脚下手雷躲避），不仅会导致逻辑组合爆炸、团队毫无配合，还会让全图精细路点寻路吃光主机 CPU。为此，Guerrilla 设计了**“自顶向下下发目标指令、自底向上回传态势感知”的三层指挥链（Chain-of-Command）架构**：

| 架构层级 | 控制粒度与实体 | 核心决策机制 | 静态空间数据 | 动态态势信息 | 向下输出的指令 / 动作 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **战略层**<br>（Commander AI） | 阵营全局<br>（每队 1 个指挥官） | 模式专属 C++ 目标生成器 + 6 步兵力动态分配器（后期演进为 HTN + RL） | 手工关卡战术标注（集结点、狙击区、防守点、暗杀藏身点） | 比赛比分、据点/目标归属、阵营影响图、小队战损汇报 | 创建/裁撤小队，调配 Bot，下发 4 类带权重的 `Objectives`（推进/防守/进攻/护送） |
| **战术层**<br>（Squad AI） | 作战小队<br>（每支小队管若干 Bot） | **SHOP 风格 HTN 规划器**（由离线编译器转译为 C++） | **战略图（Strategic Graph）**：由底层路点自动聚类而成的区域（Area）连通图 | 组员上报的消息（到达/遇敌）、阵营**影响图（Influence Map）**、友军小队路径惩罚 | RTS 式 **指令队列（Command Queue）** 序列 + **战略区域走廊约束（Area Restrictions）** |
| **执行层**<br>（Individual Bot AI） | 单个具身 Bot<br>（及自动炮塔等实体） | **同一套 SHOP 风格 HTN 规划器** + 底层技能规划器（Skill Planner） | **路点图（Waypoint Graph）** + 离线烘焙的全向**掩体数据（Cover Data）** | 受限感官感知（视/听/触，受隐身与伪装影响）、队友广播、内部守护进程（Daemons） | 武器/技能任务 → 走/蹲/看/瞄准协调 → **虚拟控制器（Virtual Controller）** |

---

### 2. 三层架构运行闭环与单兵更新管线

```mermaid
flowchart TD
    subgraph CmdLayer["1. 战略层 (Commander AI - 阵营全局)"]
        ModeGen["模式目标生成器 (C++ Mission Classes)"] --> Assigner["6步小队与兵力分配器"]
        LvlAnn["关卡战术标注 (集结点/狙击点/藏身点)"] --> ModeGen
    end

    subgraph SquadLayer["2. 战术层 (Squad AI - 虚拟小队智能体)"]
        SquadWS["小队世界状态 (源自组员上报消息)"] --> SquadHTN["小队 SHOP-HTN 规划器"]
        StratPath["单源任意时间战略寻路器\n(战略图 Area + 阵营影响图 + 友军路径互斥)"] --> SquadHTN
        SquadHTN --> CmdQueue["下发 RTS 式指令队列 (!order)\n与战略走廊区域约束 (set_area_restrictions)"]
    end

    subgraph BotLayer["3. 单兵层 (Individual Bot AI - 高度自治执行)"]
        Sensors["受限感官系统 (视/听/触)\n+ 守护进程 (Daemons: 血量/武器)"] --> BotWS["单兵世界状态事实库 (Fact DB)"]
        TacSolver["路点战术求解器\n(Position Picking 选点 / Threat Prediction 威胁预测)"] --> BotHTN["单兵 SHOP-HTN 规划器\n(定频重规划 + 延续条件校验)"]
        BotWS --> BotHTN
        BotHTN --> Skill["底层技能规划器 (Skill Planner: 走/蹲/瞄准)"]
        Skill --> VC["虚拟控制器 (Virtual Controller: 与人类玩家同权接口)"]
    end

    Assigner -- "下发高层目标 (Attack/Defend/Escort/Advance)" --> SquadWS
    CmdQueue -- "压入单兵命令队列" --> BotWS
    BotLayer -- "回报指令完成 & 发现威胁 (!broadcast)" --> SquadWS
    BotLayer -- "交战/伤亡事件聚合更新" --> StratPath
    SquadLayer -- "汇报目标达成或减员溃败" --> Assigner
```

#### 单兵自治与“反作弊”硬件抽象层（Virtual Controller）
1. **数据收集三通道**：
   - **受限感知（Perception）**：区分视觉、听觉与接触刺激，受视锥角度与最大距离限制，且**会被敌方“隐身（Cloaking）”与“伪装（Disguise）”技能欺骗**。因此每个 Bot 脑海中的世界事实库（World Database）可能存在**“合情合理的错误认知（believably wrong）”**。
   - **通信与指令（Messages & Orders）**：接收小队压入指令队列的命令，以及附近队友发出的战术广播（如医疗兵喊话“我来救他”）。
   - **守护进程（Daemons）**：一组独立的轻量监控组件，专门负责把 Bot 自身生命值、武器状态、弹药余量等内部属性转化成结构化事实写入事实库，使感知系统保持纯粹。
2. **两级执行解耦（Skill Planner → Virtual Controller）**：
   - HTN 规划出的原子任务（如移动、换枪、开火）并不直接播动画或改坐标，而是驱动底层的**技能规划器（Skill Planner）**去协调看、瞄准、走、蹲等细粒度人体动作，最终输出给**虚拟控制器（Virtual Controller）**——这是人类玩家手柄与 AI 共享的唯一角色控制接口。**这一严格的防火墙彻底杜绝了 AI 直接操控动画或枪械作弊的可能，保证 Bot 的机动与射击能力边界与人类玩家 100% 对等。**

---

### 3. 核心算法与工程机制精讲

#### （1）编译型 SHOP 风格一阶谓词 HTN 规划器
不同于用固定枚举字节数组表达世界状态的简化版 HTN，《杀戮地带 3》实现了源自学术界经典 **SHOP（Simple Hierarchical Ordered Planner）** 的 Lisp 风格领域描述语言，并专门编写了 **HTN 离线编译器将其直接转译为原生 C++ 代码**：
- **语法与变量绑定回溯**：以 `?` 开头表示**局部变量**（如 `?threat`、`?dist`），以 `@` 开头表示**常量**（如 `@bullet_rng`），`call` 关键字用于直接内联调用 C++ 函数，以 `!` 开头的任务代表可直接执行的**原子任务（Primitive Task）**，不带 `!` 的则是需要继续匹配 `:method` 展开的**复合任务（Compound Task）**。规划器从根任务 `behave` 出发按书写顺序尝试 `:branch`（分支），不仅支持跨分支回溯，还支持对**前置条件中的多组变量绑定结果（如在事实库中匹配多个不同威胁实体）**进行深度优先回溯！
- **在前置条件中内嵌“惰性战术查询”**：在 `Listing 29.1`（自动炮塔选武器，与 Bot 共用同一套 HTN 规划器）中，前置条件先过滤低开销的距离区间 `(call le ?dist @bullet_rng)`，通过后再利用 `(call request_line_of_attack ?threat bullets)` 按需触发昂贵的弹道射界检测并将结果写入事实库，紧接着下一句 `(line_of_attack ?threat bullets)` 立即检验该事实。同样地，**战术选点（Position Picking）**和**隐蔽威胁位置预测（Threat Prediction）**都可以直接写在分支前置条件中，一旦查询成功就直接把最佳路点或路径绑定到局部变量供后续子任务使用——**将“通用逻辑规划器”与“专用高性能战术求解器”结合得天衣无缝**。

#### （2）高频战场下的定频重规划与 `Continuation Conditions`（延续条件）
在瞬息万变的 FPS 战场上，等到当前计划彻底失败再重规划黄花菜都凉了。因此《杀戮地带 3》采用了**“固定频率重跑规划器 + 分支序抢占 + 延续分支短路”**的三合一机制：
1. **高优分支抢占打断**：Bot 按固定时间间隔重新运行规划器；由于根任务 `behave` 下的分支严格按重要性从上往下排列（如 `branch_self_preservation` 自保逃离手雷排在 `branch_medic_revive` 医疗救人之前），只要重规划发现了**在分支列表中位置更靠前（优先级更高）**的可行计划，就立刻中止当前计划切换过去（救人途中脚下飞来手雷，立刻弃救逃生）。
2. **延续条件（Continuation Conditions）与 `continue` 任务**：如果当前正在跑着去救一名倒地队友，半路上该队友已经彻底阵亡，原计划虽然还没报错但也失去了意义；反过来，如果队友还活着且周围没手雷，每次定频重规划都把整棵救人武器切换子树重新展开一遍又纯属浪费。作者在复合任务（如 `do_medic_revive`）开头设计了固定的三段式分支模板：
   - 分支 1 `branch_..._abort`：检查强中止条件；
   - 分支 2 `branch_..._continue`：当该计划已处于激活状态且**延续条件（如待救目标仍存活可救）**满足时直接命中，其内部只包含一个特殊的 **`continue` 原子任务**——相当于告诉规划器：**“当前计划依然是当下最优解，立即短路停止后续分解，继续执行原计划！”**
   - 分支 3 `branch_...`：真正的首次计划构建分支（`!begin_plan ... !end_plan`）。

#### （3）小队 HTN 指令队列、战略图走廊约束与影响图寻路
小队层最令人拍案叫绝的设计在于：**它复用了与单兵完全相同的 SHOP-HTN 架构，并通过“战略区域走廊”实现了宏观协同与微观自主的完美平衡。**

```mermaid
flowchart LR
    WP["底层路点图\n(Waypoint Graph + 全向掩体)"] -- "导出期自动增量聚类" --> SG["小队战略图\n(Strategic Graph: Areas)"]
    IM["阵营影响图 (Influence Map)\n敌我兵力/炮塔/无人机 + 近期伤亡\n空间距离平滑 + 时间帧间平滑"] --> SPF["小队单源任意时间寻路器\n(Single-Source Anytime Pathfinder)"]
    Penalty["友军小队已选路径区域惩罚\n(自动分流多路包抄)"] --> SPF
    SG --> SPF
    SPF -- "输出避开敌占区的 Area 序列" --> Corridor["战略走廊约束\n(!order set_area_restrictions)"]
    Corridor -- "裁剪单兵路点图搜索空间" --> BotPick["单兵在走廊内自主找掩体/寻路"]
```

1. **RTS 式指令队列与职业多态响应**：小队没有肉身，它的原子任务就是通过 `!start_command_sequence` → 若干 `!order` → `!end_command_sequence` 向组员的**指令队列（Command Queue）**批量压入有序命令（单条新命令会覆盖旧命令，序列命令则依次排队）。当单兵收到最后一条 `defend_marker`（防守标记点）命令时，单兵自己的 HTN 会按职业分支展开：**工程兵**走专属分支“抵近 → 在附近架设自动炮塔”，架完后下一轮自然落入末尾永远可用的通用分支“抵近 → 巡视扫描”；**战术兵**走专属分支“抵近 → 呼叫哨戒无人机”再转入巡视；普通兵种直接巡视警戒。**上级只管下达“防守此地”，下级自动打出百花齐放的职业战术配合！**
2. **两级连通性严格等价的战略图（Strategic Graph）**：地图导出时，工具从“每个路点一个区域”出发，按连接属性、路点数量与面积增量聚类出高层**区域（Area）**。只要两个区域间存在底层路点连接，战略图上就建立连接——**从数学上保证了战略图有路等价于底层路点图必有路**。
3. **融合影响图与友军互斥的单源寻路**：每个阵营各自维护一张基于 Area 的浮点**影响图（Influence Map）**，统计区域内敌我玩家/Bot、自动炮塔、无人机数量及近期敌我死亡事件，并做空间距离平滑与时间平滑。每个小队以自身位置为源点，用**任意时间（Anytime）增量算法**维护一棵通往全图所有区域的最小代价生成树（既绕开敌军重兵控制的阴影高危区，又对**其他友军小队已选为路径的区域施加额外代价惩罚**，使多支小队协同进攻时天然分散成多路钳形攻势，也让同一小队的多次进攻路线富有变化）。
4. **一举两得的战略走廊（Corridor）**：小队在 `Listing 29.3` 中先通过 `set_area_restrictions` 把战略寻路算出的 Area 序列设为单兵的**移动走廊限制**，到达后再收缩限制为目标所在的防守 Area。这既防止了单兵在冲锋途中乱跑脱离大部队战术意图，又**把单兵底层高开销的路点寻路与选点搜索空间硬性裁剪到了走廊内部，显著提升了运行期性能**！

#### （4）指挥官 6 步动态兵力调配算法
指挥官为当前游戏模式实时维护一组带**重要性权重（Weight）**与**理想兵力数（Optimal Bots）**的目标（如夺旗模式中：旗帜未归属时生成“推进夺旗”；己方拿到旗帜立刻切换为“护送旗手 + 进攻己方基地清场 + 防守敌方交旗点拦截”；占点模式若已占 3 点中的 2 点且比分领先，则主动撤掉第 3 点的进攻目标，全员转为稳守已占 2 点！）。每当目标或兵力变化时，运行以下 **6 步贪心重分配算法**：
1. 根据所有活跃目标的权重与理想人数，计算出**理想小队数量及各小队规模**；
2. 若当前小队总数不足，按需创建新小队；
3. 若此前某个目标分配了过多小队，裁撤多余小队；
4. 为每支小队分配最佳目标（**优先保持小队原有的目标以避免频繁折返摇摆**，否则按小队到目标的距离就近分配）；
5. 改派新目标的小队可能出现人数超编，将超编的多余 Bot 解绑移出小队；
6. 将所有无归属的自由 Bot 就近补入最缺人的小队（待重生的阵亡 Bot 也会在此刻被编入小队，随后结合**影响图旅行代价**挑选最安全且离小队最近的已占领 TSP 重生点复活，并通过固定启发式规则保证队伍中始终有一定比例的工程兵与战术兵）。

---

### 4. 大师级实战工程启示与避坑指南

1. **用局部广播（`!broadcast`）低成本消除多智能体“扎堆抢活”**：在 `Listing 29.2` 中，医疗兵决定去救倒地队友 `TimV` 的第一步，就是执行 `(!broadcast 30 10 medic_revives [Soldier:TimV])` 向周围 30 米广播这一意图。无需复杂的中央锁机制，周围其他医疗兵的事实库收到该消息后就会自动跳过同一名伤员，避免三个医疗兵同时蹲在一个人面前掏复苏枪的穿帮场面。
2. **绝不盲目迷信“全自动地形分析”，善用手工关卡标注（Level Annotations）**：虽然路点图、全向掩体与战略聚类图都是离线自动生成的，但对于“进攻前最适合整队的集结点（Regroup locations）”、“视野能封锁关键要道的狙击区（Sniping locations）”、“暗杀模式易于固守的室内藏身点（Assassination hiding locations）”，自动几何推理极难算准，而策划或测试员看几局试玩就能一眼标出。**把自动生成的基础战术图与少量高质量人工标注相结合，才是 3A 项目的性价比最优解。**
3. **跨代演进的真实教训：当兵力紧缺而目标繁多时，统一到 HTN + 强化学习**：作者坦诚复盘，相比《杀戮地带 2》，《杀戮地带 3》新增了更多场景目标但单队 Bot 数量反而更少，导致手写 C++ 的指挥官小队分配器极难调平。在游戏发售后的后续研究（Huizinga 2011）中，团队干脆把指挥官也改造成了运行同一套 SHOP-HTN 的智能体，并利用 **Bot 对战 Bot 的强化学习（Reinforcement Learning）** 自动优化指挥官 HTN 分支的先后排序与前置条件阈值，解决了“写出几十种策略很容易，但决定何时切哪种策略极难”的痛点。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Warzone** | 战区模式 | 《杀戮地带 3》核心多人模式，单局内随机连续轮换 7 场不同规则的团队对抗子模式 |
| **Tactical Spawn Point (TSP)** | 战术重生点 | 地图上可由战术兵（Tactician）占领的关键点位，占领后队友可在此就近复活投送前线 |
| **Chain-of-Command / Three-Layered Hierarchy** | 指挥链 / 三层分层架构 | 由指挥官（战略层）、小队（战术层）、单兵（执行层）组成的下行指令与上行情报闭环 |
| **Daemons** | 守护进程（状态注入组件） | 单兵更新循环中独立于感官之外、专门将自身血量与武器状态转化为事实写入数据库的组件 |
| **Skill Planner** | 技能规划器 | 位于单兵 HTN 任务执行层之下，负责协调移动、蹲伏、朝向、瞄准等细粒度身体动作的底层模块 |
| **Virtual Controller** | 虚拟控制器 | 人类玩家与 AI Bot 共享的角色操控硬件抽象接口，强制隔离 AI 与引擎底层以保证绝对公平 |
| **SHOP (Simple Hierarchical Ordered Planner)** | 简单分层有序规划器 | Nau 等人提出的经典前向全序分解 HTN 规划器，本章自定义 Lisp 风格 HTN 语法的直接原型 |
| **Continuation Conditions / `continue` task** | 延续条件 / 延续任务 | 定频重规划时用于验证当前激活计划是否依然有效且最优的快速短路分支机制 |
| **Waypoint Graph & Cover Data** | 路点图与掩体数据 | 单兵战术推理的基础空间结构，离线自动生成连通导航点及每个点位在各个方向上的掩体属性 |
| **Position Picking & Threat Prediction** | 战术选点与威胁预测 | 基于路点图与掩体属性对候选攻击点打分择优，以及推算丢失视野的隐藏敌人最可能藏匿的路点 |
| **Command Queue** | 指令队列 | 小队与单兵均持有的类 RTS 命令缓冲区，单发指令直接覆盖，成组序列指令按序排队执行 |
| **Strategic Graph & Area** | 战略图与区域 | 将底层路点增量聚类为高层区域（Area）的分层摘要图，供小队进行高效的大范围地形与路径推理 |
| **Area Restrictions (Corridor)** | 区域限制（战略走廊） | 小队将战略路径上的区域列表下发给组员作为活动边界，兼顾战术意图贯彻与单兵寻路剪枝提速 |
| **Influence Map** | 影响图（势力图） | 各阵营独立维护的区域控制权动态浮点图，融合敌我兵力、炮塔无人机与近期伤亡并经时空平滑 |
| **Single-Source Anytime Pathfinder** | 单源任意时间寻路器 | 以小队位置为源点、分帧增量更新通往全图所有区域最小代价生成树的战略寻路器 |
| **Level Annotations** | 关卡战术标注 | 由设计人员在地图上手工放置的高层战术标记点（如进攻集结点、狙击区、防守点、暗杀藏身处） |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下译文与原书 PDF（Chapter 29, pp. 377–390）保持 **100% 逐段、逐表、逐代码块、逐图、逐条参考文献 1:1 严格对应**，零删减、零缩写。原书跨页排版的断句已完整还原合并，代码清单均补充了详尽的中文逐行注释。

---

### 29.1 Introduction ｜ 29.1 引言

> First-person shooter (FPS) games often consist of a single-player campaign and a large competitive multiplayer component. In multiplayer games, some players’ slots can be taken by bots, AI controlled players that mimic human players for training purposes. This section describes the AI techniques used to create the bots for Killzone®3, a tactical FPS released on the Playstation®3.

第一人称射击（FPS）游戏通常由单人战役模式和体量庞大的竞技多人模式两部分组成。在多人游戏对局中，部分玩家席位可以由 **Bot**（即出于训练目的而模仿人类玩家行为的 AI 控制角色）来填补。本章将详细介绍我们在 PlayStation®3 平台发售的战术 FPS 游戏《杀戮地带 3》（*Killzone®3*）中，用于打造多人模式 Bot 的各项 AI 核心技术。

> Killzone bots have been used both in an offline training mode with only one or two human players in the game and in multiplayer games with any number of human and bot players. Killzone’s main multiplayer mode, Warzone, has a number of features, such as multiple team-based game modes being played on the same map in succession and class-based player abilities, which lead to specific requirements for the AI. The chosen approach is inspired by AI techniques from strategy games (hierarchical chain-of-command AI, use of influence maps) and leans heavily on planning and position picking techniques developed for our single-player campaigns.

《杀戮地带》的 Bot 既被用于仅有一两名人类玩家参与的离线训练模式，也被广泛用于包含任意数量人类玩家与 Bot 混战的联机多人对局中。《杀戮地带》最核心的多人玩法模式 **Warzone（战区）** 拥有诸多鲜明特性——例如在同一张地图上连续轮换游玩多种基于团队配合的游戏模式，以及基于不同职业（class-based）的角色专属技能——这些特性对 AI 提出了非常具体的设计要求。我们最终选定的技术路线汲取了策略类游戏（RTS）的 AI 技术灵感（如分层指挥链 AI、影响图的使用），同时也深度依托了我们在单人战役研发过程中积累的任务规划（planning）与战术选点（position picking）技术。

> In this article we describe the scope of the system, the chosen architecture, and the three layers of the architecture. We provide details on the techniques that make up the various layers and describe how we model behaviors. We conclude by describing our experiences, experiments, and future directions.

在本文中，我们将依次阐述该 AI 系统的需求范畴、所选用的整体架构以及该架构下的三个核心层级。我们将深入剖析构成各个层级的具体实现技术，并说明我们是如何对角色行为进行建模的。最后，我们将分享项目实战经验、所做的相关实验以及未来的演进方向。

---

### 29.2 Scope ｜ 29.2 需求范畴与玩法背景

> Warzone pits two teams (called ISA and Helghast) of up to 12 players against each other. During one round on a single map, seven different game modes play out in random order and the team that wins the most game modes wins the round. The game modes are:
> - Capture and hold (teams gain points by controlling objects on the map)
> - Body count (teams compete for the most kills)
> - Search and retrieve (both teams try to return an object to their respective return point)
> - Assassination (attacking team tries to eliminate one specific player on the other team)
> - Search and destroy (attacking team tries to destroy an object of the defending team)
>
> The last two game modes are played twice, with each team playing the defending role once.

Warzone（战区）模式让两支各最多容纳 12 名玩家的阵营队伍（分别称为 **ISA** 与 **Helghast**）展开正面对抗。在同一张地图进行的一整局（round）比赛期间，系统会以随机顺序依次运行 7 场子游戏模式，赢得子模式场数最多的一方获胜。这些子游戏模式包括：
- **占领并坚守（Capture and hold）**：双方通过控制地图上的目标据点来持续获取分数；
- **杀敌计数（Body count）**：双方比拼谁能拿到最多的击杀数；
- **搜寻并夺回（Search and retrieve）**：双方争夺地图上的同一个目标物品，并设法将其送回各自的交付点；
- **暗杀（Assassination）**：进攻方设法击杀防守方阵营中被指定的那名特定玩家；
- **搜寻并摧毁（Search and destroy）**：进攻方设法摧毁防守方保护的目标设施。

其中最后两种模式在一局内会各进行两次，由两支队伍轮流担任一次防守方角色（因此共计 3 + 2×2 = 7 场子模式）。

> Players and bots can pick one of five classes which give them access to specific weapons and abilities. For example, the engineer class can place automated turrets, while the medic class can heal teammates. Other abilities include calling in flying drones, disguising as an enemy, cloaking, placing mines, etc.

人类玩家与 Bot 都可以从 **5 种职业（classes）** 中任选其一，从而获得特定的专属武器与职业技能。例如，**工程兵（engineer）** 职业可以架设自动炮塔，而**医疗兵（medic）** 职业可以治疗队友。其他职业技能还包括呼叫飞行无人机、伪装成敌军士兵、光学隐身、布置地雷等等。

> Each map contains a number of tactical spawn points (TSPs) that can be captured by the tactician class. Team members can spawn at captured TSPs. Mounted guns, ammo boxes, and vehicles (exoskeletons called Exos) are placed at fixed spots on the maps; these can be destroyed or repaired by engineers so that they are usable by the team. For a new player joining Warzone, there are many things to learn. To assist in the players’ learning process, the bots should mimic experienced human players, master the maps, use the abilities, and work together to win each specific game mode. They should show high level strategies, tactics, and appropriate use of abilities.

每张地图都包含若干个可由**战术兵（tactician）** 职业占领的**战术重生点（Tactical Spawn Points，简称 TSP）**，本方队员可以在已占领的 TSP 处复活重生。此外，地图上的固定位置还部署有固定重机枪、弹药补给箱以及载具（被称为 **Exo** 的外骨骼机甲）；工程兵可以将它们摧毁或修复，以便己方团队加以利用。对于初入 Warzone 模式的新手玩家而言，需要学习掌握的机制非常多。为了辅助新手玩家的成长学习过程，Bot 应当模仿真枪实弹的老练人类玩家——吃透每张地图的构造、娴熟运用各类职业技能，并通过团队协同去赢下每一种特定的游戏模式。它们必须展现出高水准的宏观战略、中观小队战术以及恰到好处的技能施放时机。

---

### 29.3 Architecture ｜ 29.3 系统总体架构

> The multiplayer AI system is set up as a three-layered hierarchy, where each layer controls the layer below it and information flows back from the lower layers to the higher one. Figure 29.1 illustrates the architecture. Each team has a hierarchy responsible for its bot players. The strategy layer is responsible for playing the current game mode, and contains the commander AI. The commander monitors the state of the game mode, assigns bots to squads, and issues objectives. The squad layer contains the AI for each of the squads. The Squad AI is responsible for translating objectives into orders for its members, group movement, and monitoring objective progress. At the lowest level, the individual layer consists of the individual AI of the bots. The bot AI follows squad orders, but has freedom in how to execute those orders. Bot AI mainly deals with combat and using its class abilities.

这套多人模式 AI 系统被构建为一个**三层分层架构（three-layered hierarchy）**：每一层负责控制其紧邻的下一层，而战场态势信息则从下层逐级向上层回流。图 29.1 展示了这一整体架构。交战双方各自拥有一套独立的分层体系来接管本阵营的所有 Bot 玩家：
- **战略层（strategy layer）** 负责应对当前正在运行的游戏模式规则，内部包含**指挥官 AI（Commander AI）**。指挥官持续监控当前游戏模式的局势状态，将旗下的 Bot 编入各个小队，并向小队签发高层目标（objectives）。
- **小队层（squad layer）** 包含各个作战小队的 **小队 AI（Squad AI）**，负责将指挥官下达的目标转化为分配给队内成员的具体命令（orders）、组织小队群体机动，并监控目标的推进进度。
- 位于最底层的**单兵层（individual layer）** 由每个 Bot 各自的**单兵 AI（Individual Bot AI）** 组成。单兵 AI 服从小队下达的命令，但在“如何具体执行这些命令”上拥有高度自主权。单兵 AI 主要负责处理正面交火战斗以及施放自身的职业技能。

![Figure 29.1: Hierarchical layered AI for both teams.](../images/03-fig29-1.png)
*图 29.1：交战双方阵营（ISA 与 Helghast）各自独立运行的三层分层 AI 架构（指挥官 Commander ↔ 小队 Squad ↔ 单兵 Individual，双向箭头代表下行命令流与上行情报流）。*

> The communication between the layers consists of orders moving downward and information moving up. The commander can order squads to Attack area, Defend area, Escort player, or Advance to regroup point. Squads will report to the commander on successful completion of orders or imminent failure—for instance, when the squad has been decimated during an attack. Squads will order their members to move to an area, attack a target, use a specific object, or restrict bots to specific areas. Bots will report back completion of orders and send information on observed threats.

各层级之间的通信由**自顶向下传递的命令（orders moving downward）**与**自底向上传递的情报（information moving up）**共同构成。指挥官可以命令各个小队去“进攻区域（Attack area）”、“防守区域（Defend area）”、“护送玩家（Escort player）”或“推进至集结点（Advance to regroup point）”。小队则会向指挥官汇报命令的顺利完成，或是即将发生的任务失败——例如小队在发起进攻途中遭遇重创减员（decimated）时。往下，小队会命令麾下队员前往某个区域、攻击特定目标、交互使用某个场景物件，或是将队员的活动范围限制在特定区域内；而底层的单兵 Bot 则会向小队回报命令执行完毕，并上传它们所观测到的敌情威胁信息。

> The previous sections have shown the scope and overall architecture. The following sections describe the individual, squad, and commander AI layers in more detail.

以上各节概述了系统的业务范畴与总体架构。接下来的几个章节将自底向上依次对单兵 AI 层、小队 AI 层以及指挥官 AI 层展开深入剖析。

---

### 29.4 Individual Bot AI ｜ 29.4 单兵 Bot AI

> At the lowest level in the hierarchy we find the individual AI for each bot. Even though the bots get orders from their squad, they are still highly autonomous agents. The squad does not micromanage each bot; bots gather information and decide how to fulfill their role. For example, bots can select their own attack target, the position to attack from, the weapon to use, and so forth. They can also decide to temporarily ignore orders in order to survive. Bots have the same weapons and abilities as human players.

处于整个分层体系最底层的，是挂载在每个 Bot 身上的单兵 AI。尽管单兵 Bot 会接收来自所属小队的命令，但它们依然是**高度自治的智能体（highly autonomous agents）**。小队绝不会对每个 Bot 进行事无巨细的微操（micromanage）；相反，Bot 会自行收集周围环境信息，并自主决定如何履行好自己的职责角色。举例来说，Bot 可以自行挑选攻击目标、自行决定发起射击的战术站位、自行选择手头使用的武器等等。甚至为了保命求生，它们还可以自主决定暂时搁置上级的命令。所有 Bot 拥有的武器装备与职业技能均与人类玩家完全一致。

#### 29.4.1 Individual Update Loop ｜ 29.4.1 单兵更新循环

> The bot AI takes a typical agent-based approach, as shown in Figure 29.2. First, the NPC gathers information about the current world state, either through perception or by messages from other team members. Agents perceive stimuli in the game world through various sensors. There are different sensors for seeing, hearing, and feeling, and different types of stimuli (visual, sounds, and contact). The sensors have limitations such as view cones and maximum distance. See [Puig 08] for general information on perception systems. Abilities such as cloaking and disguise further influence perception and make the AI react believably. The information on threats derived from perception is placed in each individual’s world database. Because of the limitations in perception, the bot’s idea of the world may be believably wrong. Besides perception and messages from other agents, a number of daemons fill the agent’s database with other data. A daemon is a component that adds facts about a specific type of information such as the state of the bot’s weapons and health.

单兵 Bot AI 采用了经典的基于智能体（agent-based）的运行架构，如图 29.2 所示。首先，NPC 会通过自身感知系统（perception）或接收自其他队友的消息（messages）来收集有关当前世界状态的信息。智能体借助多种传感器（sensors）来感知游戏世界中的外部刺激（stimuli）：系统中设有分别对应视觉、听觉与触觉的不同传感器，以及不同类型的刺激源（视觉画面、声响与身体接触）。这些传感器带有一系列拟真限制，例如视锥范围（view cones）与最大感知距离等（关于通用感知系统的设计可参阅 [Puig 08]）。诸如光学隐身（cloaking）和敌军伪装（disguise）等玩家技能会进一步干扰这些感知过程，从而使 AI 表现出令人信服的拟真反应。由感知系统提炼出的威胁情报会被存入每个单兵各自独立的**世界数据库（world database）**中。正因为感知存在局限性，Bot 脑海中对当前世界局势的认知**完全可能是“合情合理地搞错了”（believably wrong）**。除了外部感知和来自其他智能体的消息及上级命令外，还有若干个被称为 **守护进程（daemons）** 的组件负责向智能体的数据库中填充其他内部数据。所谓守护进程，就是专门负责周期性写入某一特定类别事实（facts）的独立组件，例如写入该 Bot 当前的武器装备状态以及自身生命值等事实。

![Figure 29.2: Individual update loop.](../images/03-fig29-2.png)
*图 29.2：单兵更新循环数据流（外部刺激 Stimuli 经感知系统 Perception 转化为威胁信息 Threat Info，连同上级命令 Orders 与队友消息 Messages 一并经由守护进程 Daemons 汇总写入世界状态 World State；随后规划器 Planner 生成计划 Plan，交由任务执行器 Task Execution 驱动底层的虚拟控制器 Virtual Controller）。*

> In the next step, the planner either generates a plan or continues execution of the current plan. A plan consists of a sequence of tasks. The set of tasks available to the bots is typical for a shooter (such as move to destination, select weapon, reload weapon, etc.).

在接下来的第二步中，规划器（planner）要么生成一个新计划，要么继续执行手头现有的计划。一个计划由一连串有序的任务（tasks）组成。可供 Bot 调用的任务集合涵盖了射击游戏的典型动作（例如移动到目的地、选择武器、给武器换弹等等）。

> Each update, the current task of the plan gets executed. Completion of the task advances the plan to the next task, while failure will invalidate the whole plan. Executing a task updates the lower level skill planner that takes care of coordinating lower granularity actions such as looking, aiming, walking, crouching, etc. The skills finally update the bots’ virtual controller, the interface both bots and players share to control their humanoid game avatar. The virtual controller enforces a strict separation between AI and the game engine, so that AI code does not directly control animations or guns, and thus ensures that the bots’ capabilities are identical to those of the player.

在每一次逻辑更新（update）中，系统都会执行当前计划里的当前任务。该任务顺利完成后，计划指针便推进到下一个任务；而一旦该任务执行失败，整份计划就会宣告失效。执行任务时会向下更新更底层的**技能规划器（skill planner）**，由它负责协调诸如转头观察、举枪瞄准、行走、蹲伏等更细粒度的身体动作。这些底层技能最终会更新 Bot 的**虚拟控制器（virtual controller）**——这是 Bot 与人类玩家用来操控各自人形游戏角色（avatar）所共享的同一套输入接口。虚拟控制器在 AI 逻辑与游戏引擎底层之间建立了一道严格的隔离屏障，使得 AI 代码绝不能越权去直接操控动画系统或枪械开火逻辑，从而从根本上确保了 Bot 的各项能力上限与人类玩家完全一致。

#### 29.4.2 Individual Planner ｜ 29.4.2 单兵规划器

> We use a custom planner that is based on the Hierarchical Task Network (HTN) planner architecture [Nau 00]. This planner was chosen because it provides good control over what plans can be generated and a clear definition of priorities between plans.

我们使用了一套基于**分层任务网络（Hierarchical Task Network，简称 HTN）**规划器架构 [Nau 00] 自研定制的规划器。之所以选择这种规划器，是因为它既能让开发者对“哪些计划允许被生成”拥有极佳的控制力，又能清晰明确地定义不同计划之间的优先级顺序。

> The individuals’ behavior is defined in HTN by a domain, which consists of constants and methods. A method defines one or more ways to achieve a task by defining a list of branches. Each branch has a precondition and a decomposition consisting of a list of tasks. A task can be primitive, meaning it can be executed by the agent, or compound, meaning it needs to be further decomposed using a method.

在 HTN 中，单兵的行为逻辑由一个**域（domain）**来定义，域由一系列**常量（constants）**与**方法（methods）**构成。一个方法通过定义一张有序的**分支列表（list of branches）**，给出达成某项任务的一种或多种途径。每个分支都包含一个**前置条件（precondition）**以及一个由子任务列表组成的**分解式（decomposition）**。列表中的每个任务既可以是**原子任务（primitive task）**——意味着智能体可以直接落地执行它；也可以是**复合任务（compound task）**——意味着它还需要调用对应的另一个方法继续向下拆解。

> Planning begins by instantiating a plan for a top-level task. The branches of the method for this task are attempted in listed order. When a branch’s precondition matches, the planner recursively tries to create plans for all compound tasks in the branch’s plan. The planner will backtrack over branches, variable bindings of preconditions, and plan instantiations for compound tasks. The resulting plan is the first one fully consisting of primitive tasks.

规划过程始于为一个顶层根任务实例化一份计划。规划器会严格按照书写排列顺序，依次尝试该顶层任务对应方法下的各个分支。当某个分支的前置条件匹配成功时，规划器便会递归地尝试为该分支子任务列表中的所有复合任务构建计划。如果在后续展开过程中受阻，规划器会在**各个备选分支之间**、**前置条件的不同变量绑定（variable bindings）组合之间**，以及**复合任务的不同计划实例化方案之间**自动执行深度优先回溯（backtrack）。最终输出的计划，就是搜索找到的第一个完全由原子任务组成的完整序列。

> The primitive tasks modify their agent’s memory, make the bot do things in the world, and add information for debugging. Table 29.1 shows some of the primitive tasks.

原子任务主要负责三类操作：修改智能体自身的记忆数据库（事实库）、驱动 Bot 在游戏世界中做出实际动作，以及写入用于开发调试的日志信息。表 29.1 列出了单兵 Bot 常用的一部分原子任务示例。

**Table 29.1 Example of primitive tasks (prefixed with !) for individual bots ｜ 表 29.1：单兵 Bot 的原子任务示例（均以感叹号 `!` 作为前缀）**

| Primitive task（原子任务） | Description（英文原述） | 中文功能说明 |
| :--- | :--- | :--- |
| `!remember` | Add a (temporary) fact to agent database. | 向智能体的事实数据库中添加一条（临时）事实。 |
| `!forget` | Remove fact(s) from agent database. | 从智能体的事实数据库中移除一条或多条匹配事实。 |
| `!fire_weapon_at_entity` | Fire current weapon at specified entity. | 使用当前装备的武器向指定目标实体开火。 |
| `!reload_weapon` | Reload current weapon. | 为当前装备的武器更换弹匣。 |
| `!use_item_on_entity` | Use current inventory item on other entity. | 对另一个目标实体使用当前持有的背包道具（如复苏枪）。 |
| `!broadcast` | Send a message to nearby bots. | 向周围一定半径内的友军 Bot 广播发送一条战术消息。 |
| `!log_color` | Add text to the debug log of an agent. | 向该智能体的专属调试日志中写入带颜色高亮的文本。 |

> Listing 29.1 shows the method that turrets (which use the same planner as the bots) use for selecting a weapon to fire at some threat (represented by the variable `?threat`). Variables are prefixed by a question mark, constants by an `@` sign, and the keyword `call` precedes C++ function calls. Each of the weapons of the turret has its own branch, with preconditions matching against facts in the agent’s world database (e.g., `distance_to_threat`), resulting in the instantiation of local variables (e.g., `?dist`). The plan of both branches contains a number of primitive tasks and one compound task (`select_weapon`). To form an instantiated plan that compound method needs to be decomposed further by another method.

代码清单 29.1 展示了自动炮塔（它与人形 Bot 共用完全相同的这套 HTN 规划器）在针对某个威胁目标（由变量 `?threat` 表示）选择开火武器时所使用的方法定义。在语法约定上：**变量**以问号 `?` 作为前缀，**常量**以 `@` 符号作为前缀，而关键字 `call` 则置于底层 C++ 函数调用之前。炮塔挂载的每一种武器都对应各自独立的一个分支（`:branch`），其前置条件会与智能体世界数据库中的已知事实（例如 `distance_to_threat`，即到威胁目标的距离）进行模式匹配，并在匹配成功时完成局部变量（例如距离值 `?dist`）的绑定实例化。这两个武器分支各自给出的子计划列表中，都包含若干个带 `!` 的原子任务以及一个不带 `!` 的复合任务（`select_weapon`）。为了生成最终可执行的实例化计划，这个复合任务还需要通过另一个同名方法继续向下分解。

**Listing 29.1. Example methods for selecting a weapon to fire. The syntax is based on the SHOP HTN planner, which was written in Lisp. Our HTN compiler converts this domain description into C++ code. ｜ 代码清单 29.1：选择开火武器的方法示例。其语法基于用 Lisp 编写的经典 SHOP HTN 规划器；我们的自研 HTN 编译器会将这套域描述脚本直接离线编译转换为 C++ 代码。**

```lisp
(:method (attack ?threat) ; 定义复合任务 attack 的分解方法，接收目标变量 ?threat
    (:branch "use bullets" ; 分支 1（高优先级）：近距离优先使用机枪子弹
        (and (distance_to_threat ?threat ?dist)          ; 从事实库查询目标距离并绑定到局部变量 ?dist
             (call le ?dist @bullet_rng)                 ; 调用 C++ 函数检查：?dist <= 机枪射程常量 @bullet_rng
             (call request_line_of_attack ?threat bullets) ; 按需调用 C++ 弹道射界检测，将结果写入事实库
             (line_of_attack ?threat bullets) )          ; 在事实库中检验机枪射界事实是否成立
        (    (!begin_plan attack_using_bullets)          ; [原子任务] 标记“使用子弹攻击”计划段开始
             (select_weapon bullets)                     ; [复合任务] 切换至机枪武器（需进一步递归分解）
             (!fire_weapon ?threat)                      ; [原子任务] 向目标 ?threat 开火
             (!end_plan) )                               ; [原子任务] 标记计划段结束
    )
    (:branch "use missiles" ; 分支 2（次优先级）：中远距离使用导弹攻击
        (and (distance_to_threat ?threat ?dist)          ; 从事实库匹配目标距离并绑定到 ?dist
             (call ge ?dist @bullet_rng)                 ; 调用 C++ 检查：?dist >= 机枪射程 @bullet_rng
             (call le ?dist @missile_rng)                ; 调用 C++ 检查：?dist <= 导弹最大射程 @missile_rng
             (call request_line_of_attack ?threat missiles) ; 按需触发导弹弹道射界检测并写入事实库
             (line_of_attack ?threat missiles) )         ; 检验导弹射界事实是否成立
        (    (!begin_plan attack_using_missiles)         ; [原子任务] 标记“使用导弹攻击”计划段开始
             (select_weapon missiles)                    ; [复合任务] 切换至导弹武器（需进一步递归分解）
             (!fire_weapon ?threat)                      ; [原子任务] 向目标 ?threat 发射导弹
             (!end_plan) )                               ; [原子任务] 标记计划段结束
    )
)
```

> The example in Listing 29.1 also shows how a request for information (`request_line_of_attack`) can be part of the precondition; the result will be placed in the database and is tested in the next condition (`line_of_attack`).

代码清单 29.1 的示例还展示了一个非常实用的工程技巧：**可以将“按需发起的信息查询请求”（如 `request_line_of_attack` 请求射界检测）直接写进分支的前置条件里**；C++ 函数计算出的结果会被当场写入智能体事实数据库，并紧接着在下一条判断条件（`line_of_attack`）中完成检验（从而避免了在所有威胁目标上每帧无差别预计算昂贵的弹道射线检测）。

> For bots, plan generation always starts with a root task (called `behave`). The methods in the domain determine the plans that can be generated and in which order they are tried. Listing 29.2 shows the final decomposition that led to a medic bot’s plan to use the revive tool on a teammate. The decomposition illustrates the way the HTN planner solves a plan, but also illustrates the way the domain is structured.

对于人形 Bot 而言，计划生成永远从一个名为 `behave`（行为表现）的顶层根任务开始。域中定义的各个方法决定了系统能够生成哪些合法计划，以及规划器按怎样的优先级顺序去尝试它们。代码清单 29.2 展示了一名医疗兵 Bot 最终生成“使用复苏枪救起倒地队友”这一计划时的完整任务分解树（decomposition tree）。这棵分解树不仅直观呈现了 HTN 规划器求解计划的回溯匹配轨迹，也清晰揭示了整个多人 Bot 任务域的顶层组织结构。

**Listing 29.2. An example decomposition tree for the HTN domain. “+” denotes a successful branch choice, “-” a branch that was considered but failed. Variable bindings are in italics. Not all successful decompositions are shown expanded. ｜ 代码清单 29.2：HTN 域的一棵任务分解树运行实例。“`+`”表示匹配成功的分支选择，“`-`”表示曾按序尝试但条件未满足而失败跳过的分支。原书以斜体标示变量绑定（如 `(?wp = wp_online_mp_bot_revive_gun)`）。为简洁起见，并非所有成功分解的子复合任务都在下方完全展开。**

```text
behave                                                      ; 顶层根任务
+ branch_mp_behave                                          ; [+] 进入多人模式行为主分支
    - (do_behave_in_vehicle_mp)                             ; [-] 尝试载具/机甲内行为（当前未驾驶载具，失败跳过）
    + (do_behave_on_foot_mp)                                ; [+] 进入徒步作战行为复合任务
        - branch_self_preservation                          ; [-] 优先检查自保分支（如躲避脚下手雷，当前无危险，跳过）
        + branch_medic_revive                               ; [+] 命中医疗兵职业专属救人分支
            + (do_medic_revive)                             ; [+] 展开医疗救人复合任务
                - branch_medic_revive_abort                 ; [-] 检查救人中止条件（未触发中止）
                - branch_medic_revive_continue              ; [-] 检查救人延续条件（当前并非正在执行该计划，跳过）
                + branch_medic_revive                       ; [+] 进入首次构建医疗救人计划的分支
                    (!begin_plan medic_revive [Soldier:TimV])               ; [原子] 开始针对队友 TimV 的救人计划
                    (!log_color magenta "Medic reviving nearby entity.")    ; [原子] 输出品红色调试日志
                    (!broadcast 30 10 medic_revives [Soldier:TimV])         ; [原子] 向周围30米广播“我正在救TimV”防止撞车
                    (!select_target [Soldier:TimV])                         ; [原子] 将目标锁定为倒地队友 TimV
                    + (walk_to_attack 5416 crouching auto)                  ; [+] 复合任务：蹲姿走位抵近路点 5416（内部展开略）
                    + (wield_weapon wp_online_mp_bot_revive_gun)            ; [+] 复合任务：装备多人模式Bot复苏枪
                        - branch_dont_switch_weapon                         ; [-] 检查是否已在手无需切枪（当前不是，跳过）
                        + branch_switch_weapon                              ; [+] 命中切换武器分支
                            (?wp = wp_online_mp_bot_revive_gun)             ; [变量绑定] 将局部变量 ?wp 绑定为复苏枪
                            + (wield_weapon_internal wp_mp_bot_revive_gun)  ; [+] 展开底层内部切枪复合任务（内部展开略）
                    (!use_item_on_entity [Soldier:TimV] crouching)          ; [原子] 保持蹲姿对队友 TimV 使用复苏枪施救
                    (!end_plan)                                             ; [原子] 救人计划序列结束
```

> The final plan consists of all the primitive tasks in the decomposition. Starting at `behave`, the first branches decide between behavior in a vehicle or on foot, followed by a choice between self-preservation behavior (such as fleeing a grenade) and doing one of its class abilities, `revive`.

最终交付执行的计划，由这棵分解树上按序排列的所有叶子节点——即全部**原子任务**共同组成。从根任务 `behave` 出发，第一层分支先在“驾驶载具时行为”与“徒步作战时行为”之间做出抉择；进入徒步分支后，紧接着又在“自保求生行为（例如逃离手雷爆炸范围）”与“施放自身职业技能——救人（`revive`）”之间按优先级先后做出选择。

> As described above, planning starts at the root node, generating a plan for `behave`. It does this by going through `behave`’s branches in the order specified, so that branches pertaining to self-preservation are considered before those for healing friendlies for instance. If it selects a branch that contains composite tasks, the planner recursively generates a plan for that branch.

如前所述，规划从根节点起步，致力于为 `behave` 生成一份完整计划。它通过严格按照指定顺序遍历 `behave` 下的各个分支来实现优先级控制——举例来说，关乎自身性命安危的“自保分支”总是排在“治疗友军分支”之前优先接受评估。一旦选中的分支内部包含复合任务（composite/compound tasks），规划器就会递归地为该分支中的复合任务继续生成子计划。

> Once the planner has finished, the agent can execute the plan. Each update the current task in the plan is executed. The current task can continue running for multiple updates before succeeding and moving to the next task in the plan, or fail. If the plan has reached the end or a task has failed the agent needs to generate a new plan.

一旦规划器求解完毕，智能体便开始按序执行这份计划。每次帧更新时执行计划中的当前任务；当前任务可能会持续运行多个更新周期，直至最终宣告成功并推进至计划中的下一个任务，或者在中途宣告失败。当整份计划已经执行到末尾，或者其中某一步任务宣告失败时，智能体就需要重新生成一份新计划。

> In practice, making sure the agents’ plan is still the best one given the ever-changing situation is more complicated. Because of this, the agent reruns the planner at a fixed rate and replaces the current plan if it finds one which is better (that is, one that traverses branches that are farther up the list than those in the current plan). For example, if the AI is in the process of healing a buddy when it replans, and it discovers that there is a grenade nearby, it will abort the heal in favor of a self-preservation branch (such as fleeing from the grenade).

在实战环境中，面对瞬息万变的战场局势，如何确保智能体手头正在执行的计划依然是当下最优解，要复杂得多。为此，智能体会**以固定的时间频率周期性地重新运行规划器（reruns the planner at a fixed rate）**；一旦发现了一份“更优”的计划——所谓更优，是指**新计划在分解树上所走过的分支在列表中的排位比当前计划所走的分支更靠前（优先级更高）**——智能体就会立刻用新计划替换掉当前计划。举例来说，如果医疗兵 AI 正在治疗战友的过程中触发了定频重规划，此时恰巧发现脚下不远处有一颗手雷，它就会立即中止治疗动作，转而抢占切换到排位更靠前的自保分支（例如起身逃离手雷）。

> Plans will also be interrupted if they are no longer relevant. For example, if the AI is running toward a buddy that it wants to heal, but that buddy has since died, then it is time to select a different plan. This is implemented by adding extra branches to the domain that contains the “continuation conditions.” These branches are selected when a plan is active and the plan’s continuation conditions are met. They contain a single `continue` task, which lets the planner know that further planning is unnecessary, and the current plan is still the best.

此外，如果当前正在执行的计划已经不再合时宜（no longer relevant），也同样会被打断。例如，AI 正一路小跑奔向它想要救治的倒地队友，但半路上那名队友已经彻底阵亡，此时显然就该换一套别的计划了。这一机制是通过在任务域中额外添加包含**“延续条件”（continuation conditions）**的专用分支（如代码清单 29.2 中的 `branch_medic_revive_continue`）来实现的：只有当某份特定计划正处于激活执行状态、且该计划的所有延续条件依然成立时，这个延续分支才会被选中。延续分支内部仅包含一个单独的 `continue`（继续）任务——它会直接通知规划器：**无需再往下继续耗时展开规划了，当前正在跑的这份计划依然是最佳选择**（反之，若队友已死导致延续条件不满足，且重新发起救人的前置条件也不再满足，规划器就会自然滑向后续其他作战分支，从而干净利落地打断已失效的救人计划）。

> Within this general planning and reasoning framework the domains need specific information to make good tactical decisions. The next section briefly describes the types of information that are available, and how they are used.

在这套通用的任务规划与逻辑推理框架之内，各个任务域还需要依赖专门的空间战术信息才能做出高水平的战术决策。下一小节将简要介绍单兵层可调用的战术信息类型及其具体用法。

#### 29.4.2 Individual Tactical Reasoning—Waypoint Graph and Cover Data ｜ 29.4.2 单兵战术推理——路点图与掩体数据

*(译注：原书第 383 页排版时将本节标题编号误印为第二个 `29.4.2`，按层级逻辑实为 `29.4.3`，此处保留原书印记以便与原版 PDF 严格对照。)*

> The basis for the combat reasoning of our single and multiplayer bots is a combination of waypoints and cover data. The waypoint graph defines waypoints, positions for which tactical data is available, and links between them that allow the AI to plan paths and navigate. This waypoint graph is generated by our automated tools (described in [Mononen 11]). For each waypoint, cover data is stored that describes the cover available in each direction. The cover data is automatically created in an offline process.

无论是单人战役 NPC 还是多人模式 Bot，我们整套战斗战术推理的基石都是**路点（waypoints）**与**掩体数据（cover data）**的结合体。**路点图（waypoint graph）**定义了遍布场景的各个路点（即存有可用战术数据的离散采样位置）以及路点之间的连通边（links），供 AI 进行路径规划与导航移动。这张路点图由我们的自动化工具链自动生成（详见 [Mononen 11]）。针对每一个路点，系统都存储了对应的掩体数据，用以描述站在该路点上朝各个方向分别拥有怎样的掩体遮蔽效果。这些全向掩体数据同样是在离线烘焙流程中全自动计算生成的。

> This data, in combination with dynamic information on threats, is used for various tactical decisions. For instance, selecting a suitable position to attack a threat is done by position picking, where the waypoint graph is used to generate nearby potential waypoints and score these candidates based on a number of properties. Properties can include cover from known threats, distance from threats or friendlies, line of fire to threats, travel distance to reach the position, etc. The properties that are used and how they influence the score can be specified differently for different behaviors. Another use of this data is threat prediction, where the most likely hiding waypoints for a hidden threat are calculated. Our agents’ tactical reasoning has been discussed in more details in our previous work [Straatman 06, Van der Leeuw 09].

这套静态路点掩体数据与战场上关于敌情威胁的动态情报相结合，支撑起了各式各样的单兵战术决策。举例而言，挑选一个合适的位置去攻击某个威胁目标，是通过**战术选点（position picking）**来完成的：系统利用路点图搜集周边的候选路点，并综合多项战术属性对这些候选点进行打分评估。参与打分的属性可以包括：针对已知威胁的掩体防护情况、与威胁目标或友军之间的距离、对威胁目标的射界（line of fire）通畅度、从当前位置跑到该候选点的移动路程等等。针对不同的行为模式，开发者可以灵活配置选用哪些评分属性以及各项属性对总分的影响权重曲线。这套数据的另一项重要用途是**威胁预测（threat prediction）**——即当某个威胁目标躲入暗处丢失视野时，推算出它最可能藏匿的一组路点位置。关于我们智能体单兵战术推理的更多底层细节，已在团队此前的公开文献 [Straatman 06, Van der Leeuw 09] 中做过详尽探讨。

> These tactical services are available to the domains in a number of ways. Position picking or path planning queries can be used in preconditions of branches and will instantiate variables with the best position or path (if any). Predicted positions of threats can be queried in preconditions of branches and plans can use the resulting lists of hiding waypoints in a variety of ways—for example, to search or scan for the threat. In this way we combine a more specific, optimized tactical problem solver with the general HTN planner to generate tactical behavior.

这些底层战术服务通过多种方式直接向 HTN 任务域开放调用。战术选点或路径规划查询可以直接写在分支的**前置条件（preconditions）**当中，一旦找到可行解，便会直接将最优站位或最优路径实例化绑定到局部变量上（若无解则前置条件自然失败并回溯）。同理，对敌方预测藏身位置的查询也可以放在分支前置条件中执行，生成的计划随后可以用多种方式去消费返回的疑似藏身路点列表——例如派 Bot 逐点推进搜寻，或是朝这些可疑路点依次架枪扫视（scan）。通过这种架构设计，我们将**高度专用且经过极致性能优化的战术问题求解器**与**通用的高层 HTN 规划器**有机结合在一起，协同催生出聪明细腻的单兵战术行为。

---

### 29.5 Squad AI ｜ 29.5 小队 AI

> The previous section described how our autonomous bots make decisions on combat and ability use. We now turn to squads, which will make these bots work together as a group to achieve a goal. A squad is an agent that controls a collection of bots. The squad AI structure is similar to an individual’s: it collects information into a world state, generates and monitors a plan using the HTN planner, and executes the tasks in that plan. The difference lies in the data collected, domains, and primitive actions.

上一节阐述了高度自治的单兵 Bot 是如何就正面交战与职业技能施放做出决策的。现在我们将目光转向**小队（squads）**——正是小队层让散兵游勇般的 Bot 凝聚成一支协同作战的团队，共同去达成战术目标。在架构上，**一支小队本身也是一个控制着一组 Bot 集合的虚拟智能体（agent）**。小队 AI 的内部结构与单兵 AI 高度同构：它同样将各方信息汇总收集到一份世界状态数据库中，同样使用那套 HTN 规划器来生成并监控计划，也同样按序执行计划中的各项任务。两者的差异仅在于：所收集的数据来源不同、所加载的 HTN 任务域不同，以及最终落地的原子动作不同。

#### 29.5.1 The Squad Update Loop and Planning Domain ｜ 29.5.1 小队更新循环与规划域

> During data collection, the squad AI gathers information on the state of its members. Instead of using perception to collect this information, however the squad bases its world state on messages received from its members. Based on this state and the orders given to it by the commander AI, the squad planner generates a plan. The squad does not act directly, but through its members. As a result, most of its primitive tasks simply send an order to a member’s command queue. Table 29.2 shows some of these primitive tasks.

在数据收集阶段，小队 AI 会汇总有关麾下全体队员当前状态的信息。不过，小队并不会像单兵那样使用感官感知系统去直接观察世界，而是完全基于**从旗下队员那里接收到的汇报消息（messages）**来构建自己的世界状态。结合这份世界状态以及上层指挥官 AI 下达给它的目标指令，小队规划器便会生成一份小队级战术计划。由于小队在物理世界中没有实体肉身，它不会直接做出具体动作，而是通过驱使旗下队员来间接行动。因此，小队的大多数原子任务其实只是简单地向某名队员的**指令队列（command queue）**发送一条命令。表 29.2 列出了小队常用的几个核心原子任务。

**Table 29.2 Primitive tasks (prefixed with !) for squads ｜ 表 29.2：小队级原子任务（均以 `!` 作为前缀）**

| Primitive task（原子任务） | Description（英文原述） | 中文功能说明 |
| :--- | :--- | :--- |
| `!start_command_sequence` | Start a sequence of commands to send to an agent | 开启一组准备批量发送给下属智能体的指令序列（使后续指令排队而不互相覆盖） |
| `!order` | Send command to agent’s queue | 向目标下属智能体的指令队列发送压入一条具体命令 |
| `!end_command_sequence` | End a command sequence | 结束当前批量指令序列的封装与发送 |
| `!clear_order` | Pop current command from own command queue | 从小队自身的指令队列中弹出（清除）当前已完成的上级命令 |

> Each squad and individual has a command queue (similar to RTS units). Newly arriving orders overwrite existing orders, unless they are part of a sequence, in which case they are queued. The individual’s domain will try to handle the current command and removes it from the queue when the order is completed.

无论是每支小队还是每个单兵，都各自持有一个**指令队列**（其运作机制与即时战略游戏 RTS 中的作战单位如出一辙）。默认情况下，新送达的单条命令会直接覆盖掉队列里现有的旧命令；除非这些新命令从属于同一个**指令序列（sequence）**——在这种情况下，它们会被依次排入队列尾部按序执行。单兵的 HTN 任务域会设法响应并处理位于队首的当前命令，并在该命令执行完毕后将其从指令队列中移除。

> Listing 29.3 shows a part of the squad method for making one member defend an area. The branch `advance` takes care of the case where the squad needs to move to the area that must be defended. The plan starts by resetting the squad’s bookkeeping on what the member is doing, and then commands the member to stay within the areas the squad pathfinder defines (discussed below), orders the member to move to defend, orders the member to send a message to the squad (so the squad knows it arrived), and on arrival orders the member to stay within the defending area.

代码清单 29.3 展示了小队用于指派单名队员去防守某片区域的方法片段。其中的 `advance`（推进前往）分支专门负责处理“该队员需要先长途机动推进至待防守区域”的情形。这份子计划首先会重置小队自身账本（事实库）中关于该队员当前正在干什么的记录；随后开启一组指令序列：先命令该队员在行军途中严格待在由小队战略寻路器划定的区域走廊之内（下文将详细探讨），接着命令该队员向防守点机动推进，再命令该队员在抵达后向小队回传一条通知消息（以便小队知晓该队员已就位），最后在抵达目的地后将该队员的活动限制收缩至该防守区域内部，并正式下达驻守标记点的命令。

**Listing 29.3. Part of a squad method showing one branch for defending an area. ｜ 代码清单 29.3：展示如何指派队员推进并防守某片区域的小队方法片段。**

```lisp
(:method (order_member_defend ?inp_mbr ?inp_id ?inp_level ?inp_marker ?inp_context_hint)
    ... ; 前序更高优先级分支（如队员已在防守区域内的分支）此处略
    (:branch "advance" ; 分支：队员尚未就位，需先沿战略走廊推进至防守区域
        ()//no preconditions ; 无额外前置条件（作为推进保底分支）
        (   (!forget member_status ?mbr **)                             ; [原子] 清除小队事实库中关于队员状态的旧账本记录
            (!remember - member_status ?inp_mbr go_defend ?inp_id)      ; [原子] 在小队事实库登记：队员 ?inp_mbr 正前往执行防守任务 ?inp_id
            (!start_command_sequence ?inp_mbr ?inp_level 1)             ; [原子] 开启发往队员 ?inp_mbr 的成组指令序列（后续指令按序排队）
            (do_announce_destination_waypoint_to_member ?inp_mbr)       ; [复合] 向队员通告目的地路点信息
            (!order ?inp_mbr clear_area_filter)                         ; [指令1] 清除队员身上原有的区域活动限制过滤器
            (!order ?inp_mbr set_area_restrictions                      ; [指令2] 将队员行军活动范围限制在小队寻路器算出的“战略区域走廊”内
                (call find_areas_to_wp ?inp_mbr                         ;   └─ 调用小队寻路器计算从队员当前位置到目标路点的 Area 区域序列
                (call get_entity_wp ?inp_marker)))                      ;   └─ 获取防守标记实体 ?inp_marker 对应的底层路点
            (!order ?inp_mbr move_to_defend ?inp_marker)                ; [指令3] 命令队员沿走廊机动推进至防守标记点 ?inp_marker
            (!order ?inp_mbr send_message completed_advance ?inp_id)    ; [指令4] 命令队员抵达后立刻向小队发送 completed_advance 到达回执消息
            (set_defend_area_restriction ?inp_mbr                       ; [复合] 抵达后将队员的区域限制收缩锁定在目标所在的防守区域 Area 内
                (call get_entity_area ?inp_marker))
            (!order ?inp_mbr defend_marker ?inp_marker)                 ; [指令5] 命令队员围绕标记点 ?inp_marker 展开自主驻守行动
            (!end_command_sequence ?inp_mbr)                            ; [原子] 结束并提交整套指令序列
        )
    )
)
```

> As stated before, when the individual bot AI has `DefendMarker` as its current order its planner can make different plans to achieve this. The branches of the method that deals with this order specify both character class specific plans and generally applicable plans. The engineer specific branch specifies: “move there, place a turret nearby,” the tactician specific branch specifies “move there, call in a sentry drone,” and the generic branch just specifies “move there, scan around.” The generic branch is always available, so after an engineer placed his turret he can generate a plan to scan around.

正如前文所述，当底层的单兵 Bot AI 从自己的指令队列中拿到 `DefendMarker`（即 `defend_marker`，防守标记点）作为当前待办命令时，单兵自己的 HTN 规划器可以制定出多种截然不同的具体计划来落实这道命令。在单兵任务域中，负责响应该命令的方法内部同时编排了**特定角色职业专属的分支**与**全职业通用的保底分支**：
- **工程兵专属分支**规定：“移动到那里，在附近架设一座自动炮塔”；
- **战术兵专属分支**规定：“移动到那里，呼叫一架哨戒无人机助战”；
- 而排在最后的**通用分支**则只规定：“移动到那里，在四周巡视警戒（scan around）”。

由于末尾的通用分支永远处于可用状态，因此当一名工程兵架设完他的自动炮塔（导致工程兵专属分支的技能冷却或数量前置条件不再满足）之后，他在下一轮重规划时就能顺理成章地落入通用分支，生成一份在附近持枪巡视警戒的新计划。

> Similar to the individual bots, the squad planner needs information about static and dynamic aspects of the world to make tactical plans. The next section will describe the tactical reasoning available to squads.

与单兵 Bot 类似，小队规划器同样需要掌握关于战场静态地形与动态局势这两方面的信息，才能制定出高明的小队战术计划。下一小节将详细介绍专门供小队层调用的战术推理机制。

#### 29.5.2 Squad Tactical Reasoning—Strategic Graph and Influence Map ｜ 29.5.2 小队战术推理——战略图与影响图

> The squad AI reasons about the terrain using the strategic graph. This is a hierarchical summary of the waypoint graph and consists of areas (groups of waypoints) and connections between areas. A connection between two areas exists when there is a link between the waypoints of the two areas in the waypoint graph. This ensures that when a path exists between areas in the strategic graph, it also exists in the waypoint graph, and vice versa. The abstraction of detail the strategic graph provides makes squad reasoning more efficient. This is necessary because the squad’s plans typically cover larger areas, and sometimes even the entire map, which would be prohibitively expensive if done on the waypoint graph. Since we do not want to micromanage the individual bots, reasoning at the area level also leaves choices for individual bots, when doing their tactical reasoning at the waypoint level.

小队 AI 使用**战略图（strategic graph）**来对战场地形进行空间推理。战略图是对底层路点图的一层分层抽象摘要（hierarchical summary），它由一个个**区域（areas，即成组的路点集合）**以及区域之间的连通边所构成。只要两个区域各自包含的底层路点之间在路点图上存在连通边，这两个区域之间在战略图上就会建立连接。这一构造准则从根本上保证了：**当战略图上的两个区域之间存在连通路径时，底层路点图上也必然存在实际可行路径，反之亦然。** 战略图对繁琐几何细节的抽象大幅提升了小队空间推理的计算效率——这一点至关重要，因为小队的行动计划往往横跨大片街区，有时甚至贯穿整张地图；如果直接在高密度的底层路点图上为每支小队做全图搜索，其计算开销将是无法承受的。此外，既然我们本就不希望去微操每个单兵 Bot，在宏观的“区域（Area）”粒度上进行推理，恰好也为单兵在底层“路点（Waypoint）”粒度上开展自主战术选点留出了充裕的决策自由度。

> The strategic graph is automatically generated from the waypoint graph at export time. The clustering algorithm incrementally groups areas together, starting at one area per waypoint. Clustering is done based on connection properties, number of waypoints in an area, and area surface. This process leads to logical areas that have good pathfinding properties. Similar clustering algorithms have been described elsewhere [van der Sterren 08].

战略图是在关卡导出阶段（export time）由底层路点图全自动生成出来的。聚类算法以“每个路点各自作为一个独立初始区域”为起点，增量式地将相邻区域逐步合并成更大的区域。聚类合并的评判依据综合了路点间的连接拓扑属性、单个区域内已包含的路点数量以及区域的表面积大小。这一聚类流程最终会划分出空间结构合理且具备优良寻路特性的逻辑区域（有关此类地形自动聚类算法的深入讨论可参阅 [van der Sterren 08]）。

> An influence map provides dynamic information to complement the strategic graph. Each of the factions updates its own influence map. The map assigns an influence float value to each area expressing whether the area is under enemy or friendly control. Influence maps are a standard technique in strategy games and have been documented in detail [Tozour 01]. The influence map is calculated by counting the number of friendly and enemy bots and players in an area as well as automated turrets and drones. Recent enemy and friendly deaths also change the influence values. Next the values are smoothed based on distance and combined with the previous values in the influence map for temporal smoothing.

为了弥补静态战略图的不足，系统引入了**影响图（influence map，亦译势力图）**来提供实时动态战场态势信息。交战双方阵营各自独立维护并更新属于本方的影响图。影响图为战略图上的每一个区域（Area）赋予一个影响力浮点数，用以表征该区域当前究竟是处于敌方控制之下还是友军控制之下。影响图是策略类游戏（RTS）中的一项经典标准技术，已有文献对其做过详尽记载 [Tozour 01]。在我们的实现中，影响图的计算方式如下：首先统计每个区域内友军与敌方的 Bot 及人类玩家数量，同时将区域内的自动炮塔与飞行无人机也计入在内；近期在该区域内发生的敌我阵亡事件同样会改变影响力数值；接着，这些原始数值会基于区域间的空间距离进行一次**空间平滑传播（smoothed based on distance）**，最后再与影响图中上一周期的历史旧值进行混合插值，以实现**时间维度上的平滑过渡（temporal smoothing）**。

> Each squad has a strategic pathfinder. Using the influence values in strategic pathfinding allows the squads to avoid enemy controlled areas. Another use is the selection of regroup markers, which are safe locations near the objective where squads will gather an attack. Choosing between regroup markers is done by taking the influence map values of the area containing each marker into account. Additionally a penalty is given to areas chosen by any friendly squad as part of their paths, which provides variation for repeated attacks and spreads out simultaneous attacks.

每一支小队都配备有一个专属的**战略寻路器（strategic pathfinder）**。在战略寻路过程中引入影响图数值作为额外通行代价，能够让小队聪明地主动绕开敌军重兵把守的高危区域。影响图的另一项妙用是挑选**集结标记点（regroup markers）**——这是位于进攻目标附近相对安全的战术整备位置，小队在正式发起总攻前会先在此集结整队。在多个候选集结点之间做权衡挑选时，系统会把每个标记点所在区域的影响图控制权数值纳入评分考量。不仅如此，**对于已经被其他任何友军小队选作行军路径组成部分的区域，寻路器还会额外施加一项通行代价惩罚（penalty）**——这一巧思不仅让同一支小队在多次反复进攻同一据点时能走出富于变化的路线，还能让同时发起进攻的多支友军小队自动分流展开，形成多路包抄之势！

> The pathfinder is implemented as a single source pathfinder which calculates the cost towards all areas in the level using the position of the squad as source. Figure 29.3 illustrates the results of this pathfinder.

在底层算法上，该战略寻路器被实现为一个**单源寻路器（single source pathfinder，类似单源最短路径生成树算法）**：它以小队当前所处的位置作为源点（source），一次性计算出通往关卡内所有区域的最小累积代价树。图 29.3 直观展示了该寻路器的实际计算结果。

![Figure 29.3: The spanning tree of the squad pathfinder in a section of the Salamun Market map. The ultimate destination of the squad is the double circle. The left section of the figure shows a spanning tree that follows the shortest Euclidean path. The shaded dotted zone in the middle right is marked as high cost for the squad, so the dotted nodes on the right avoid that area due to the pathfinder taking into account the costs from the influence map.](../images/03-fig29-3.png)
*图 29.3：小队战略寻路器在“萨拉蒙集市（Salamun Market）”地图局部区域计算出的路径生成树。图中央的**双层同心圆**代表小队最终要去往的目的地（寻路反向回溯汇聚点）。图左半部分的实线节点生成树基本遵循最短欧氏几何路径直奔目标；而图中偏右处的**灰色阴影区域**因敌情在影响图中被标记为高代价危险区，因此右侧的虚线区域节点在融合了影响图代价后，自动绕行避开了这片灰色敌占区，从上方和下方迂回汇入目标双圆节点。*

> The approach allows the squad HTN planner to do many position and path queries as it plans. The squad pathfinder returns a strategic path (a sequence of areas) which is then used as a corridor for the squad members by restricting them to these areas. These restrictions constrain the portion of the waypoint graph available for individual path planning and position picking, which allows the individual bots to make their own decisions while still taking the more global tactical decisions of the squad into account. Furthermore the corridor restricts the search space of individual path planning, thus improving performance.

这种单源预计算生成树的方案，使得小队 HTN 规划器在规划推演期间能够以极低开销高频发起大量位置与路径查询。小队寻路器返回一条**战略路径（即一串有序的 Area 区域序列）**，随后小队通过将旗下队员的活动范围限制在这些区域内（如代码清单 29.3 中的 `set_area_restrictions`），把这条战略路径转化为一条约束全队行军的**“战略走廊”（corridor）**。这些区域限制裁剪了单兵在进行底层路径规划与战术选点时允许访问的路点图子集——如此一来，既允许单兵 Bot 在走廊内部因地制宜地自主做战术决策，又确保它们的行动始终服从于小队更宏观的迂回避险战术意图。更妙的是，这条战略走廊大幅缩小了单兵底层路点寻路的图搜索空间，从而顺带显著提升了运行期寻路性能！

> The strategic path planners are updated incrementally using an anytime algorithm to minimize performance impact [Champandard 02]. The incremental nature is less of an issue at the squad level as updates are less frequently needed.

为了将对帧率的性能冲击降至最低，各个小队的战略路径规划器均采用一种**任意时间算法（anytime algorithm）**进行分帧增量式更新 [Champandard 02]。由于宏观小队层面本身就不需要像微观单兵那样极其频繁地刷新路径，因此增量式更新带来的微小延迟在小队层级完全不是问题。

---

### 29.6 Commander AI ｜ 29.6 指挥官 AI

> The highest layer in our AI system is the commander AI for each of the two factions (Helghast and ISA). The commander understands how to play the game modes, and will assign objectives and bots to squads as appropriate for the particular mode being played. Because of the varying number of bots in a faction, the multiple objectives in the game modes, and aspects such as tactical spawn points (TSPs) and vehicles, the commander must be able to create new variants of strategies; a fixed policy for a game mode will not do.

位于我们整套 AI 系统最顶层的，是分别为两大交战阵营（Helghast 与 ISA）统帅全局的**指挥官 AI（Commander AI）**。指挥官深谙每一种游戏模式的获胜法则，并会根据当前正在进行的具体子模式，恰如其分地向各个小队分配战术目标与 Bot 兵力。由于阵营内的 Bot 总人数随时可能因人类玩家进出而动态增减，加之每种游戏模式往往并存多个争夺目标，同时还要兼顾战术重生点（TSP）和外骨骼机甲载具等变数，指挥官必须具备动态组合衍生出各种新策略变体的能力——靠一套针对某模式的死板固定套路（fixed policy）是绝对行不通的。

#### 29.6.1 Commander Objectives and Assignment ｜ 29.6.1 指挥官目标生成与兵力分配

> The commander consists of three parts:
> 1. A game mode specific part that generates objectives
> 2. A system for assigning objectives and bots to squads
> 3. A system for monitoring the objectives assigned to squads

指挥官 AI 内部由三大核心模块组成：
1. 一个**与具体游戏模式绑定的目标生成模块**，负责根据赛况实时生成和增删战略目标；
2. 一套**将战略目标与 Bot 兵力动态调配给各个小队的分配系统**；
3. 一套**持续跟踪监控各小队已领受目标进展情况的监控系统**。

> The commander can create squads, delete squads, reuse previous squads, assign a bot to a squad, reassign a bot, and assign objectives to squads and to individual bots. There are four types of objectives: `AdvanceToWaypoint`, `DefendMarker`, `AttackEntity`, and `EscortEntity`. Each objective has a weight, which expresses its importance relative to the other objectives, and an optimal number of bots.

指挥官拥有丰富的组织调度权限：它可以新建小队、解散小队、复用此前已有的小队、将某名 Bot 编入小队、将某名 Bot 改派至其他小队，以及将战略目标指派给小队或单独某名 Bot。系统中一共定义了**四种基础目标类型**：`AdvanceToWaypoint`（推进至路点）、`DefendMarker`（防守标记点）、`AttackEntity`（攻击目标实体）以及 `EscortEntity`（护送目标实体）。每一个生成的目标实例都带有两项关键属性：一是**权重（weight）**，用以表达它相对于场上其他活跃目标的重要程度；二是完成该目标所需的**最理想 Bot 人数（optimal number of bots）**。

> The mission specific AI consists of C++ classes, one for each mission type. These classes use the current information from the game state to add and remove objectives. For example, the class for the Capture and Hold mode needs objectives for attacking or defending the three conquerable areas. Initial objectives will be created to capture all three areas, but if a faction is ahead in score and owns two of the three areas, it can decide to only generate defend objectives for the areas it has already captured.

模式专属 AI 由一组专门的 C++ 类实现，每种任务模式各对应一个类。这些 C++ 类会读取当前比赛状态中的实时赛况信息，动态地添加新目标或撤除旧目标。举例来说，“占领并坚守（Capture and Hold）”模式对应的指挥官类需要围绕地图上三个可占领据点生成进攻或防守目标：开局之初，它会为全部三个据点都创建抢占目标；但如果本方阵营当前比分处于领先优势，且已经拿下了三个据点中的两个，指挥官就可以果断决定撤掉对第三个据点的进攻，**只为已经占领的两个据点生成重兵防守目标**，稳健锁死胜局！

> For Search and Destroy, objectives are added for each of the two destructible targets. The type of objective depends on whether the commander’s faction is the defending or attacking side.

在“搜寻并摧毁（Search and Destroy）”模式下，指挥官会针对地图上的两个可摧毁设施分别添加目标；至于生成的目标是进攻炸毁还是驻守拆弹，则取决于指挥官所属阵营当前轮次扮演的是进攻方还是防守方。

> In Search and Retrieve there is one object that both factions want to return to their base. When the object has not been claimed, an objective will be generated to advance on the location of the object. If it is claimed, the holding faction will create an escort objective for the carrier, and the other faction will create an objective to attack the carrier to reclaim the object. Both factions may decide to add objectives to defend the enemy’s base to prevent returning the object, or to attack their own base to make it easier for the (future) carrier to return.

在“搜寻并夺回（Search and Retrieve）”模式下，场上只有一个双方阵营都想抢到手并送回各自基地的目标物品（类似夺旗）：
- 当该物品尚无人拾取时，指挥官会生成一个“向物品所在位置全速推进”的目标；
- 一旦物品被某一方拾取，持有物品一方的指挥官会立刻为携带者创建一个**护送目标（escort objective）**，而另一方的指挥官则会同步创建一个**攻击拦截携带者以夺回物品的目标**；
- 与此同时，双方指挥官还可以审时度势，决定是否额外追加战术目标——例如派分队去**驻守封锁敌方基地交付点**以半路截杀阻止敌方交旗，或是派分队提前去**进攻清剿己方基地交付点**周边的敌人，为己方（当前或未来的）携带者扫清归途障碍！

> Some objectives are relevant for all game modes. The tactical spawn points are important because of the shorter travel distances to objectives for re-spawning team members, so capturing or defending them is also a lower priority objective. Furthermore, one level contains vehicles (called Exo’s), so there is a Harass with vehicle objective that will make a bot in a vehicle attack enemies near the most important objective.

此外，还有一些通用战术目标在所有游戏模式下都具有重要价值。战术重生点（TSP）之所以关键，是因为拿下它们能大幅缩短阵亡队友复活后赶赴核心任务目标的跑图路程，因此“夺取或防守 TSP”始终会作为一个次高优先级（lower priority）的常驻目标存在。另外，有一张地图中投放了外骨骼机甲载具（Exo），因此针对该图还设有一个名为“**驾驶载具骚扰（Harass with vehicle）**”的特殊目标，它会指派一名驾驶机甲的 Bot 前往当前全场权重最高的核心目标周边，对附近的敌军展开火力压制与游走骚扰。

> The commanders are custom coded based on input from the multiplayer designers and QA testers. By specifying a list of current objectives, one can make the commanders for a game mode as simple or subtle as needed while the code for the commander stays small.

各模式的指挥官逻辑是根据多人关卡策划与 QA 测试人员提供的实战反馈专门编写定制的。得益于“指挥官只需输出并维护一张当前目标列表”的清晰解耦设计，我们可以按需把某个模式的指挥官策略打磨得既可以非常直白简洁，也可以极其老辣微妙，而指挥官自身的 C++ 代码量却始终保持得非常短小精悍。

> The algorithm for assigning bots and squads to objectives is as follows:
> 1. Calculate the ideal distribution of bots, then squads.
> 2. Create new squads if necessary.
> 3. If the previous assignments had too many squads assigned to any one objective then remove the excess squads.
> 4. Assign the best objective to each squad.
> 5. If too many bots are assigned to a particular squad or objective then unassign them.
> 6. Assign each free bot to the best squad.

将麾下 Bot 与作战小队动态分配给各个战略目标的 **6 步调配算法**流程如下：
1. 先计算出各目标所需的理想 Bot 兵力分布，进而推算出理想的小队数量与规模分布；
2. 如有必要（当前小队总数不足），创建新的小队；
3. 如果上一轮分配方案中给某单个目标指派了过多的小队，则裁撤移除多余的小队；
4. 为每一支存续的小队指派最匹配的目标；
5. 如果某支特定小队或某个目标名下挂载了超出理想人数的过多 Bot，则将多余的 Bot 从小队中解绑（unassign）释放出来；
6. 将每一名无小队归属的自由 Bot 逐一分配给最需要补充兵力的最佳小队。

> In step 1, all active objectives’ weights and desired number of bots are used to calculate the desired number of squads and their sizes. Step 2 and 3 ensure that the actual number of squads matches the desired number as closely as possible. Step 4 prefers to keep squads assigned to previously assigned objectives and otherwise assigns them based on the distance between the squad and the objective. Squads reassigned to new objectives may have too many bots, so step 5 makes these extra bots leave their squad. Step 6 takes care of assigning all bots without a squad to the closest squad in need of more bots. Bots can be assigned to a squad when they are about to re-spawn and then will select the spawn point with the best travel cost (including influence map cost) to their squad. Class selection on spawning by bots is done by a fixed heuristic. This ensures that there are some tacticians and engineers because of their importance for achieving objectives, and randomly assigns a class to the rest of the bots.

下面对上述 6 个步骤做具体拆解说明：
- 在**第 1 步**中，系统综合所有活跃目标的权重（weights）及其期望 Bot 人数，按比例折算出当前期望的小队总数量以及每支小队的目标编制规模。
- **第 2 步与第 3 步**确保场上实际存在的小队数量尽可能贴近第 1 步算出的期望小队数。
- **第 4 步**在指派目标时，**优先保持各小队继续执行其此前已经在负责的原有目标**（防止小队在战场上朝令夕改、来回折返）；对于没有原目标或原目标已消失的小队，则依据小队与各候选目标之间的空间距离就近指派。
- 被改派去执行新目标的小队，其现有成员数可能会超出新目标的编制上限，因此**第 5 步**会让这些超编的多余 Bot 脱离原小队变回自由身。
- **第 6 步**负责收拢所有尚未编入小队的自由 Bot，将它们逐一就近补入距离最近且尚未满编的缺人小队中。阵亡后即将复活重生的 Bot 也会在此时被编入小队，随后该 Bot 会**综合评估包含影响图危险代价在内的旅行成本（travel cost），挑选出通往所属小队综合代价最优的那个已占领重生点（TSP）降生**！至于 Bot 在复活时选择什么角色职业，则是通过一套固定的启发式规则（fixed heuristic）来决定的：该规则优先确保队伍中始终配备有一定数量的**战术兵（tacticians）**与**工程兵（engineers）**——因为这两个职业对攻防目标的达成至关重要——随后再将其余 Bot 的职业随机分配为其他兵种。

#### 29.6.2 Commander Strategic Data ｜ 29.6.2 指挥官战略数据

> The Commander AI uses a number of level annotations to make better map-specific strategic decisions. We chose to manually place these, because they would require complex terrain reasoning to generate automatically but can be identified easily for each map by observing play tests. Some of the annotations are also used by the squad and individual AI at the lower layers when formulating their plans.

指挥官 AI 会借助一系列**关卡战术标注（level annotations）**，来做出更贴合每张地图独特构造的战略级决策。我们刻意选择了**由人工在地图上手工放置**这些标注点——原因在于，要想靠纯算法自动生成这些高层战术点位，需要极其繁复脆弱的三维地形几何推理；相反，开发人员只需观察几局真人试玩测试（play tests），就能在每张地图上轻而易举地肉眼识别出这些黄金点位。其中一部分关卡标注也会被下层的小队 AI 与单兵 AI 在制定具体行动计划时直接读取使用。

> Generic level annotations include:
> - Regroup locations, which are strategic locations that are good to control. Squads are sent here to form up before attacks.
> - Sniping locations, which specify areas that have good visibility over key locations. Squads are sent here to help defend or attack objectives.

**全模式通用的关卡标注**包括：
- **集结位置（Regroup locations）**：指地图上易于控制且便于展开攻势的战略要冲。小队在向目标正式发起冲锋之前，会先被派往此处整队集结。
- **狙击位置（Sniping locations）**：指对关键交战要道拥有极佳视野制高点或射界的区域。指挥官会派小队进驻这些位置，以远程火力协助防守或掩护进攻核心目标。

> Mission specific annotations include:
> - Assassination hiding locations. These are markers that specify good locations for the target bot to hide during Assassination missions. Good locations are typically inside defensible buildings. The commander for the defending team initially picks one of these locations, and may decide to move the target to another one based on distance and the influence map later.
> - Defend locations. Missions with static objectives, such as Capture and Hold, use these locations to define where the defenders should stand or patrol.

**特定任务模式专属的关卡标注**包括：
- **暗杀模式藏身位置（Assassination hiding locations）**：这类标记点专门指明了在“暗杀”子模式期间，被列为刺杀目标的那名防守方 VIP Bot 最适合躲藏固守的位置（优质藏身点通常位于易守难攻的建筑物室内）。防守方指挥官在暗杀局开场时会先从中挑选一个藏身点派目标前往，后续还可根据敌我距离以及影响图态势的变化，审时度势地决定是否安排刺杀目标转移阵地、换到另一个更安全的藏身点去。
- **防守站位/巡逻位置（Defend locations）**：带有静态固定目标的模式（例如“占领并坚守”模式）会利用这些标记点，明确界定防守队员应当在据点周边的哪些具体卡点位置驻守或往返巡逻。

> Our previous work includes more details on the use of annotations [Straatman 09], as well as on the architecture itself [Verweij 06].

在我们团队此前发表的技术文献中，可以找到关于关卡标注用法的更多细节探讨 [Straatman 09]，以及关于这套分层架构早期原型的完整论述 [Verweij 06]。

---

### 29.7 The AI in Action ｜ 29.7 AI 实战协同全景演示

> As an example, in a Capture and Hold mission the ISA commander might send a squad to defend a capture point, another squad to take the nearby Tactical Spawn point (TSP), and a third squad (which consists of a bot manning an Exo vehicle) to harass any enemies in the areas near the capture point. The squad attacking the TSP plans a path from the base, avoiding another capture point that is owned by the Helghast. Once it has arrived, the tactician captures the TSP and the engineer places a turret on a defend marker near the TSP. After capturing the TSP, the tactician and engineer will patrol and scan the area to defend it. Meanwhile, the squad defending the capture location has come under attack. In response, the tactician calls in drones to help with the defense. Individual bots use the cover data to find cover and attack locations. ISA medics use their revive tool to revive wounded comrades. Engineers repair the supporting Exo when needed. ISA defenders that did not survive will spawn at the nearby TSP to get back to defending the capture point. The overall result is that, by using the architecture described in the sections above, the bots master all gameplay aspects of the Warzone mode.

让我们通过一幕真实的战局片段，看看整套分层 AI 跑起来究竟是怎样协同运作的：在一场“占领并坚守（Capture and Hold）”任务中，ISA 阵营指挥官可能会做出如下战略部署——派遣**第一小队**去驻守一处已占领的核心据点，派遣**第二小队**去夺取据点附近的战术重生点（TSP），同时指派**第三小队**（由一名驾驶 Exo 外骨骼机甲载具的 Bot 单兵组成）去核心据点周边的街区游走，骚扰压制任何靠近的敌军。受命进攻 TSP 的第二小队利用战略寻路器从基地出发规划出一条迂回走廊，主动绕开了另一处已被 Helghast 敌军重兵占领的据点区域。一旦顺利抵达 TSP，小队内的**战术兵**立刻上前占领激活该 TSP，而随队的**工程兵**则在 TSP 旁的防守标记点上架起一座自动炮塔；完成占领与布防后，这名战术兵与工程兵便自动转入通用防守分支，在附近巡逻扫视以巩固防线。与此同时，驻守核心据点的第一小队遭到了敌军猛烈进攻——作为应对，队内的战术兵果断呼叫飞行无人机助战协防；各个单兵 Bot 纷纷利用离线全向掩体数据寻找掩体并挑选最佳射击站位；ISA **医疗兵**穿梭于火线之间，掏出复苏枪救起倒地重伤的战友；**工程兵**则在支援战场的己方 Exo 机甲受损时及时上前抢修；而那些不幸阵亡的 ISA 防守队员，在复活时会自动选中刚刚被第二小队拿下的那个近处 TSP 降生，以最短路线迅速重返核心据点防线！最终呈现出的整体效果是：凭借前文所阐述的这套三层架构，Bot 们彻头彻尾地精通了 Warzone 模式下的所有核心玩法维度。

---

### 29.8 Future Work ｜ 29.8 未来改进方向

> The process of shipping a title always brings new lessons and ideas. Based on what we learned creating Killzone 3 we are considering the following improvements:
> - The squad assignment component of the Commander AI was much harder to get working than it was for Killzone 2. This was probably because in Killzone 3 there are more objectives to consider, but fewer bots to accomplish them with. Therefore we created an agent-based Commander AI that uses the same HTN planner. We expressed our current capture and hold commander and squad assignment in an HTN-based commander and would consider using this approach in future titles.
> - It is relatively easy to express different strategies for a game mode using either the objective system or the HTN commander described above. Interviews with our internal testers, game designers, and watching games in public beta will lead to many possible strategies. However, deciding between strategies is harder. We have used reinforcement learning to adapt branch ordering and preconditions in the commanders’ HTN domain based on the outcomes of bot versus bot games.
>
> Both these changes are described in more detail in a paper by Folkert Huizinga [Huizinga 11].

完整打磨并发售一款商业大作的过程，总能带来新的经验教训与灵感火花。基于我们在研发《杀戮地带 3》过程中总结的心得，我们正在评估并推进以下两项重要改进：
- **将指挥官 AI 也统一重构为基于同一套 HTN 规划器的智能体**：在《杀戮地带 3》中，把指挥官 AI 里的小队与兵力分配组件调顺，要比当年在《杀戮地带 2》里困难得多。这很可能是因为在《杀戮地带 3》中，场上需要兼顾的战术目标变得更多了（新增了机甲、更多场景设施等），而单局内可供调遣的 Bot 人数上限反而变少了（从 KZ2 的 16v16 缩减为 KZ3 的 12v12）。为此，我们随后研发了一个基于智能体架构的新版指挥官 AI，让它直接复用与小队、单兵完全相同的那套 SHOP-HTN 规划器。我们已经成功用基于 HTN 的指挥官重新完整表达了现有的“占领并坚守”模式策略与小队兵力调配逻辑，并考虑在未来的新作中全面采用这一统一架构。
- **利用强化学习（Reinforcement Learning）通过自博弈自动优化高层策略选择**：无论是使用现有的目标权重系统，还是使用上述基于 HTN 的新版指挥官，把某一种游戏模式下的各式备选策略“写出来”其实相对容易——通过访谈内部测试员、请教游戏策划以及回看公开测试（public beta）中的玩家录像，我们能轻松提炼出大把可行的战术套路。然而，真正棘手的是**“在什么局势下究竟该拍板切换哪套策略”**。为此，我们引入了强化学习技术，基于大量 **Bot 对战 Bot（bot versus bot）** 的模拟对局胜负结果，自动调整并优化指挥官 HTN 任务域中的分支优先级排序（branch ordering）与前置条件参数阈值。

上述这两项演进探索，均已在 Folkert Huizinga 撰写的学术论文 [Huizinga 11] 中做了更为详尽的披露与分析。

---

### 29.9 Conclusion ｜ 29.9 结语

> This article described the AI systems we use for our multiplayer bots. We have shown the architecture, algorithms, the way we structure the planning domains, and the extra data (both static and dynamic) involved in making decisions. This approach divides the responsibility for decisions in a hierarchical manner that reduces complexity and maximizes opportunities for adding interesting dynamic behavior.

本文全面阐述了我们为《杀戮地带 3》多人模式 Bot 所打造的整套 AI 系统。我们依次展示了系统的三层总体架构、核心算法、组织构建 HTN 规划域的结构范式，以及参与各级决策的静态与动态辅助空间数据。这种架构设计以层次化的方式将庞杂的决策职责逐级解耦拆分，从而大幅降低了系统复杂度，并最大限度地拓宽了注入丰富动态战术行为的空间。

> The use of hierarchical layers is one way we reduce complexity and maximize reuse. Within one agent we often combine static terrain data, a generic problem solver, and dynamic game state data to achieve a nice combination of predictability and reactiveness. Between hierarchical layers the translation from commands to behavior introduces choice and character-specific ways of achieving a goal.

采用分层架构是我们降低工程复杂度并最大化代码复用的核心手段之一。在**单个智能体内部**，我们往往将静态地形数据（路点掩体图 / 战略图）、通用的逻辑问题求解器（HTN 规划器）以及动态游戏状态数据（威胁感知 / 影响图）三者融为一体，从而在“行为可预测性（可控性）”与“临场反应敏捷度”之间取得了绝佳平衡。而在**不同分层之间**，将上层抽象命令（如“防守此标记点”）翻译转化为下层具体行为的过程，又自然引入了丰富的战术自主选择以及极具角色职业特色的多态达成途径。

> We use various existing techniques in a complementary way. In some places we automatically generate tactical data whereas in others we rely on designer-provided input. We use a generic domain-independent HTN planner to define most of our behavior, but use specific problem solvers for position picking, squad path planning, and lower level humanoid skill planning.

我们以优势互补的务实态度综合运用了多种成熟技术：在某些环节（如路点图、全向掩体、战略聚类图）我们依靠离线工具全自动生成战术数据，而在另一些高层语义环节（如集结点、狙击区、暗杀藏身处）我们则果断借力关卡策划手工布置的标注输入；我们使用一套通用的、与具体领域无关（domain-independent）的 HTN 规划器来定义绝大部分高层行为逻辑，同时又专门搭配了高度定制优化的专用求解器，去分别攻克战术选点、小队战略寻路以及底层人形角色技能动作协调等专项难题。

> We believe this section shows a way in which various established techniques can be used for combined effect, and that the architecture described here can be applied to many AI engines.

我们相信，本章清晰示范了如何将游戏 AI 领域诸多久经考验的经典技术捏合成拳、发挥出一加一大于二的协同威力；同时也相信，本文所阐述的这套分层规划架构完全可以广泛迁移并应用于众多其他类型的游戏 AI 引擎之中。

---

### Acknowledgments ｜ 致谢

> The work described here is the result of development over a number of projects and collaboration with numerous other developers. We want to thank the developers at Guerrilla, especially Arjen Beij and the multiplayer design team, for their contributions, feedback, and support. Furthermore, we thank Guerrilla and Sony Computer Entertainment for providing us with the environment that led to the development of the techniques described above.

本文所介绍的成果是历经多个项目持续迭代演进、并与众多其他开发者通力协作的结晶。我们要向 Guerrilla 工作室的全体同仁——尤其是 Arjen Beij 以及多人游戏策划团队——致以诚挚谢意，感谢他们做出的卓越贡献、宝贵反馈与大力支持。此外，我们还要感谢 Guerrilla Games 与索尼电脑娱乐（Sony Computer Entertainment）为我们提供了如此优秀的研发环境，使上述各项 AI 技术的孕育与落地成为可能。

---

### References ｜ 参考文献

> [Champandard 02] A. J. Champandard. “Realistic Autonomous Navigation in Dynamic Environments.” Masters Research Thesis, University of Edinburgh, 2002.

- **[Champandard 02]** A. J. Champandard，《动态环境中的拟真自主导航》，爱丁堡大学硕士研究学位论文，2002 年。（本章小队层分帧增量式任意时间 Anytime 战略寻路器的理论基础。）

> [Huizinga 11] F. Huizinga. “Machine Learning Strategic Game Play for a First-Person Shooter Video Game.” Masters Research Thesis, Universiteit van Amsterdam, 2011. Available online: (http://www.guerrilla-games.com/publications/index.html#huizinga1106).

- **[Huizinga 11]** F. Huizinga，《面向第一人称射击电子游戏的战略玩法机器学习》，阿姆斯特丹大学硕士研究学位论文，2011 年。（详述了将《杀戮地带 3》指挥官统一改造为 SHOP-HTN 智能体并用强化学习自博弈优化分支顺序的后续研究。）

> [Mononen 11] M. Mononen. “Automatic Annotations in Killzone 3 and Beyond.” Paris Game/AI Conference 2011, Paris, June 2011. Available online: (http://www.guerrilla-games.com/publications/index.html#mononen1106).

- **[Mononen 11]** M. Mononen（著名开源导航网格库 Recast & Detour 作者，时任 Guerrilla 高级 AI 工程师），《〈杀戮地带 3〉及未来的自动化地形标注技术》，2011 年巴黎游戏/AI 大会演讲，2011 年 6 月。

> [Nau 00] D. S. Nau, Y. Cao, A. Lotem, and H. Muñoz-Avila. “SHOP and M-SHOP: Planning with Ordered Task Decomposition.” Tech. Report CS TR 4157, University of Maryland, College Park, MD, June, 2000.

- **[Nau 00]** D. S. Nau 等，《SHOP 与 M-SHOP：基于有序任务分解的规划系统》，马里兰大学帕克分校计算机科学系技术报告 CS TR 4157，2000 年 6 月。（本章单兵与小队 Lisp 风格前向分解 HTN 规划器的直接学术蓝本。）

> [Puig 08] F. Puig Placeres. “Generic perception system.” In *AI Game Programming Wisdom 4*, edited by Steve Rabin. Hingham, MA: Charles River Media, 2008, pp. 285–294.

- **[Puig 08]** F. Puig Placeres，《通用感知系统》，收录于 Steve Rabin 主编《游戏人工智能编程精粹 4》（*AI Game Programming Wisdom 4*），Charles River Media 出版社，2008 年，第 285–294 页。

> [Straatman 06] R. Straatman, A. Beij, and W. van der Sterren. “Dynamic tactical position evaluation.” In *AI Game Programming Wisdom 3*, edited by Steve Rabin. Hingham, MA: Charles River Media, 2006, pp. 389–403.

- **[Straatman 06]** R. Straatman, A. Beij, W. van der Sterren，《动态战术位置评估》，收录于 Steve Rabin 主编《游戏人工智能编程精粹 3》（*AI Game Programming Wisdom 3*），Charles River Media 出版社，2006 年，第 389–403 页。（详述了 Guerrilla 基于路点与掩体属性的动态选点打分体系。）

> [Straatman 09] R. Straatman, T. J. Verweij, and A. Champandard. “Killzone 2 multiplayer bots.” Paris Game/AI Conference 2011, Paris, June 2011. Available online (http://www.guerrilla-games.com/publications/index.html#straatman0906).

- **[Straatman 09]** R. Straatman, T. J. Verweij, A. Champandard，《〈杀戮地带 2〉多人模式 Bot AI》，巴黎游戏/AI 大会报告，在线公开文献。

> [Tozour 01] P. Tozour. “Influence mapping.” In *Game Programming Gems 2*, edited by Mark Deloura. Hingham, MA: Charles River Media, 2001, pp. 287–297.

- **[Tozour 01]** P. Tozour，《影响图（势力图）技术》，收录于 Mark Deloura 主编《游戏编程精粹 2》（*Game Programming Gems 2*），Charles River Media 出版社，2001 年，第 287–297 页。

> [Van der Leeuw 09] M. van der Leeuw. “The PlayStation®3’s SPUs in the Real World: A KILLZONE 2 Case Study” Presentation GDC 2009, San Francisco, March 2009. Available online (http://www.guerrilla-games.com/publications/index.html#vanderleeuw0903).

- **[Van der Leeuw 09]** M. van der Leeuw，《PlayStation®3 SPU 协处理器实战：〈杀戮地带 2〉案例研究》，2009 年旧金山游戏开发者大会（GDC 2009）演讲，2009 年 3 月。

> [van der Sterren 08] W. van der Sterren. “Automated Terrain Analysis and Area Generation Algorithms.” http://aigamedev.com/premium/masterclass/automated-terrain-analysis/

- **[van der Sterren 08]** W. van der Sterren，《自动化地形分析与区域生成算法》，AiGameDev 大师课技术专题，2008 年。

> [Verweij 06] T. J. Verweij. “A Hierarchically-Layered Multiplayer Bot System for a First-Person Shooter.” Masters Research Thesis, Vrije Universiteit Amsterdam, 2006. Available online: (http://www.guerrilla-games.com/publications/index.html#verweij0708).

- **[Verweij 06]** T. J. Verweij，《面向第一人称射击游戏的分层架构多人模式 Bot 系统》，阿姆斯特丹自由大学硕士研究学位论文，2006 年。（奠定《杀戮地带 2/3》三层多人 Bot AI 体系的开创性硕士论文。）
