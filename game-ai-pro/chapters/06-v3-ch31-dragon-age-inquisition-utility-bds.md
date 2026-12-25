# [Vol.3 Ch.31] 行为决策系统：《龙腾世纪：审判》的效用评分架构（Behavior Decision System: Dragon Age Inquisition’s Utility Scoring Architecture）

> **原书出处**：*Game AI Pro 3: Collected Wisdom of Game AI Professionals* (Volume 3, Chapter 31, pp. 371–379)  
> **作者**：Sebastian Hanlon and Cody Watts（BioWare，《龙腾世纪：审判》AI 工程师）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter31_Behavior_Decision_System_Dragon_Age_Inquisition%E2%80%99s_Utility_Scoring_Architecture.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段啃英文，**只需读完本部分（约 8 分钟）**，即可 100% 掌握 BioWare 在《龙腾世纪：审判》（*Dragon Age: Inquisition*）寒霜引擎（Frostbite）实战中打造 **BDS（行为决策系统）** 的完整架构设计、**评估树 + 执行树**双树解耦机制、**内嵌目标选择器（Target Selector）**状态机算法，以及放弃自动数学归一化而采用**策划显式分档公约**的大师级工程经验。

### 1. 核心痛点与设计定位：为什么小队 ARPG 必须重构行为决策层？

在《龙腾世纪：审判》（以下简称 *DA:I*）的实时小队战斗中，玩家操控的审判官身边始终有 3 名 AI 队友（如挥舞巨斧的铁牛、矮人射手瓦瑞克、法师多里安）与各类敌对阵营生物同场混战。这类重度 RPG 战斗给 AI 决策带来了三大棘手挑战：

1. **高维技能池与隐性机会成本（Opportunity Cost）**：全游戏有超过 60 种技能（Ability），单个战斗角色通常掌握 2～20 种技能。所有技能共享有限的可耗尽资源（法力 Mana 或耐力 Stamina）——此刻放掉一个技能，不仅消耗当前资源，更隐含了“剥夺未来释放其他关键技能机会”的机会成本。
2. **同一技能的多重战术意图（1 个 Ability ≠ 1 个 Action）**：底层同一个技能在不同战况下往往承载截然不同的战术动机。例如战士的 **“蛮牛冲撞（Charging Bull）”**：满血开团时，它是冲入敌阵撞飞并杀伤敌人的**进攻手段**；而残血被围时，它又是快速冲出包围圈保命的**撤退反应手段**。如果按技能粒度硬编码优先级，根本无法区分这两种完全相反的动机与选向逻辑。
3. **玩家自由换装与洗点带来的动态组合爆炸**：在 RPG 全流程中，玩家可以随时增删、替换 AI 队友的武器、护甲与技能树配点。若采用传统的单体巨型行为树（Monolithic Behavior Tree），每新增一件特殊武器或调整一个技能，都必须在角色的主行为树里到处打补丁调顺序，维护成本呈指数级失控。

为此，BioWare 研发了融合**效用理论（Utility Theory）**与**模块化行为树（Behavior Trees）**的混合架构——**行为决策系统（Behavior Decision System, BDS）**。它与传统方案的本质差异如下表所示：

| 对比维度 | 传统单体行为树（Monolithic BT） | 纯数学曲线效用系统（IAUS） | *DA:I* 行为决策系统（BDS） |
| :--- | :--- | :--- | :--- |
| **最小知识封装粒度** | 整棵角色树（技能与主树强耦合） | 动作项 + 多条连续数学响应曲线（Response Curves） | **行为片段（Behavior Snippet）** = 1 种特定战术意图下的「评估树 + 执行树」 |
| **运行期动态换装/洗点** | ❌ 极难，需在主树预留大量死分支 | ⭐⭐ 支持动态增删动作列表 | ⭐⭐⭐ **原生热插拔**：武器/技能资产自带 Snippet，穿戴即注册（Register），卸下即注销 |
| **动作评分与选敌关系** | 常拆为“先定技能、再找目标”两步，易选出无效技能 | 对 `(Action, Target)` 笛卡尔积逐对跑乘积曲线 | 在**评估树内嵌 `Target Selector` 节点**，一次遍历同时产出该片段的**最高效用分 + 最优目标** |
| **跨动作分数对齐方式** | 靠树节点的物理先后顺序硬编码优先级 | 靠 `0.0 ~ 1.0` 归一化乘积与补偿因子自动缩放 | **放弃自动归一化**，采用符合人类直觉的**策划显式分档公约（10 / 20–40 / 25–45 / 50–70）** |
| **策划可读性与复用率** | 树越大越难读，跨怪复用经常复制粘贴 | 策划调参时较难直观看出多条曲线相乘后的临界点 | 复用成熟的**行为树可视化编辑器**，评估树/执行树/评分逻辑子树均可独立成资产跨角色共享 |

---

### 2. 系统架构与运行闭环

BDS 建立在**四条基本假设**之上：① 任意时刻 AI 可执行的动作集合有限；② AI 同一时刻只能执行一个动作；③ 不同动作的效用值（有用程度）不同；④ 每个动作的效用均可被量化为数值。这四条假设自然导出了一套清晰的**每帧贪心优选闭环**：

```mermaid
flowchart TD
    subgraph Assets["模块化游戏资产层 (装备 / 武器 / 技能 / AI 原型)"]
        W["装备武器 / 习得技能"] -- "运行期挂载 register()" --> Pool["角色已注册片段池 (Registered Behavior Snippets: 10~50+ 个)"]
        U["卸下武器 / 移除技能"] -- "运行期移除 unregister()" --> Pool
    end

    Pool --> Loop["AI 更新周期: 评估步骤 (EvaluateSnippets)"]

    subgraph EvalStep["单个 Behavior Snippet 的上下文评估闭环"]
        Loop --> Ctx["初始化评估上下文 (Evaluation Context: Score = 0, 绑定自身角色信息)"]
        Ctx --> ETree["运行评估树 (Evaluation Tree)"]
        ETree --> TSel["Target Selector 节点: 遍历指定范围内候选目标 (重置初始分 → 逐个打分 → 选出最高分目标)"]
        ETree --> FNode["Filter 过滤节点与 Scoring 加分节点: 按情境条件累加分值"]
        TSel --> Out["输出 SnippetEvaluation (snippet / result / score / target)"]
        FNode --> Out
    end

    Out --> Table["汇总评分表 (Summary Table: 保留全量记录供 Debug 面板实时检视)"]
    Table --> Pick["按 Score 降序排列，选出最高分 (Best Snippet + Best Target)"]

    subgraph ExecStep["执行步骤与两阶段重评估控制"]
        Pick --> Prep["运行胜出片段的执行树 (Execution Tree: 注入上下文 Ability 与 Target)"]
        Prep --> Phase1["阶段 A - 走位与准备阶段 (如移动至近战距离): 每帧持续重跑评估步，允许高优新决策随时打断或替换失效目标"]
        Phase1 -- "条件就绪，触发 Execute Ability 节点" --> Phase2["阶段 B - 主动释放阶段 (Active Execution): 播放技能动画与结算逻辑，临时挂起 AI 评估更新直至释放完毕"]
    end
```

#### 核心原子抽象：行为片段（Behavior Snippet）
- **本质定义**：一个 `Behavior Snippet` 代表授予 AI 的**一片独立知识（Fragment of Knowledge）**——即“如何在**某一种特定战术意图**下评估并使用某个技能或行为”。
- **解决“一技多用”**：针对前面提到的“蛮牛冲撞”，策划只需创建**两个独立的 Behavior Snippet** 绑定到同一个底层冲撞技能上：一个是“进攻冲锋片段”（评估树检测敌群密集度，打分在 `20–40` 进攻档），另一个是“残血逃生片段”（评估树检测自身低血量与受围威胁，打分在 `50–70` 反应档，执行树朝远离敌人方向冲锋）。
- **规模指标**：在 *DA:I* 中，普通 AI 角色同时注册 **10～20 个**行为片段；最复杂的 AI 角色（满配队友或大型 Boss）会同时注册 **超过 50 个**行为片段。

---

### 3. 核心数据结构、分档评分体系与选敌算法精讲

#### （1）评估树（Evaluation Tree）：基于上下文的累加式算分器
评估树是一种经过改造的行为树，它的职责不是驱动角色做动作，而是**在当前上下文（In Context，可读取评估者自身血量、法力、战场态势等）下为关联的行为片段产出一个整数效用分（Score）和一个目标（Target）**：
- 每次从根节点开始执行时，上下文初始总分 `Score = 0`。
- 树中嵌有两类核心节点：**`Filter`（条件过滤节点）**负责校验门槛条件（不满足则该分支返回 `false`）；**`Scoring`（评分节点）**在经过它时将自身配置的分值**累加**到当前评估树的总分上。
- 例如：`[Filter: 我的血量低于 50% 吗？] ──> [Scoring: +5 分]`，半血以下返回 `5` 分，否则返回 `0` 分。

#### （2）策划显式分档公约（Designer-Facing Scoring Convention）
BioWare 在构建评分体系时，曾评估过多种“自动归一化（Automatic Normalization）或自动数值缩放”方案，但**最终果断放弃，并强烈推荐采用面向策划的显式分档公约**（这些规则是给内容创作者的指导规范，在底层代码数据中没有任何硬编码强制限制）。结合第 31.4.1 节（表 31.1）与第 31.6 节的移动/拴绳扩展，*DA:I* 的完整效用刻度尺如下：

| 优先级梯队 | 动作类别（Action Type） | 分值区间（Point Values） | 战术定位与动态范围设计巧思 |
| :--- | :--- | :--- | :--- |
| **T0（最高压制级）** | **越界强制归位（Tethered Return）** | **`> 70`（高于一切战斗技能）** | 仅当受驻地限制（Tethered）的怪物离开指定防区时触发；一旦触发立即碾压所有战斗技能，强制脱战跑回驻地中心，严防被玩家无限风筝拉走。 |
| **T1（紧急反应级）** | **反应动作（Reaction）** | **`50–70`** | 响应迫在眉睫的直接生存威胁（如濒死喝血瓶、被贴脸时的紧急保命技）；只要前置条件满足，无条件优先于一切常规支援与进攻动作。 |
| **T2（战术支援级）** | **支援动作（Support）** | **`25–45`**（基线 `25` + 情境加分至 `45`） | **精妙的 `+5` 分同级偏置**：在同等紧迫度下永远比进攻动作高 5 分！确保开战前先拍增益 Buff（准备型），或在战局恶化时优先套盾加血（应对型）。 |
| **T3（主力输出级）** | **进攻动作（Offensive）** | **`20–40`**（`20` 分紧迫度动态范围） | 永远优于基础普攻；内部预留 **20 分的“紧迫度动态范围（Urgency Dynamic Range）”**，供距离、属性克制、连携等情境因素拉开差距。 |
| **T4（保底攻击级）** | **基础动作（Basic）** | **`10`（固定值）** | 如不耗蓝的基础武器平砍；优于发呆不做事，若有多个基础动作可用则彼此等价。 |
| **T5（日常/走位兜底级）** | **被动跟随与战斗走位（Passive / Movement）** | **`0` ～ `< 10`**（非战斗跟随固定为 `0`） | 低于一切主动动作；无仗可打时 `0` 分的“跟随领队”自动胜出接管；战斗态走位或玩家“原地驻守”指令可给略高于 `0` 但低于 `10` 的条件分，既压过普通跟随，又随时让位于任何有效攻击。 |

#### （3）目标选择器（`Target Selector` Node）的 4 步回溯打分算法
在 *DA:I* 中，绝大多数学技能都需要指定目标（如“对某个敌人施放献祭 Immolate”），且**目标的优劣直接决定该技能本身的效用值**（砸在怕火怪身上收益极高，砸在火免怪身上则是纯浪费法力的负收益）。因此选敌绝不能滞后到执行期，必须在评估树内部一步完成！

`Target Selector` 节点内部维护一份临时评估状态与记录表，严格按以下 **4 步算法**执行：
1. **快照基准分**：将进入该节点前评估上下文的当前分数保存为 **`initialScore`（初始分）**（保留上游节点已经累加的自身状态分）。
2. **遍历候选目标集**（如“10 米内的所有敌人”），对每个候选目标 `targetable` 独立执行：
   - **a. 重置分数**：将上下文当前分数重置回 `initialScore`（防止上一个目标加的分污染下一个目标！）；
   - **b. 绑定迭代槽位**：将上下文的 `behavior target iterator` 槽位设为当前候选目标；
   - **c. 评估子树**：运行子节点（例如：`[Filter: 目标非火免？]` → 先 `+5` 分，若同时通过子分支 `[Filter: 目标弱火易伤？]` → 再额外 `+5` 分）；
   - **d. 记录有效得分**：**仅当子节点返回 `true` 时**，才将该候选目标及其累加后的上下文总分记入临时记录表（若目标火免导致 `Filter` 返回 `false`，则该目标直接出局，不予记录）。
3. **择优回写上下文**：若记录表中**至少有 1 个**有效目标：
   - 将最高分目标写入上下文的正式 **`Behavior Target` 槽位**；
   - 将上下文总分设为该最优目标对应的最高分；
   - 节点返回 `true`。
4. **全灭熔断**：若没有任何候选目标获得有效记录（例如周围 10 米没怪，或怪全都是火免），节点直接返回 **`false`**，整棵评估树宣告失败，该技能片段在本轮竞争中直接淘汰！

#### （4）去参数化的通用执行树（Execution Tree）与两阶段中断契约
选出全表最高分的 `SnippetEvaluation`（含 `snippet`、`score`、`target`）后，系统进入执行步骤：
- **上下文注入实现极高复用**：BDS 把关联的 `Ability` 和刚选出的 `Target` 存入执行上下文，并提供一个极简原子任务节点 **`Execute Ability`**（直接对上下文目标释放上下文技能）。因为执行树内部**完全不硬编码具体技能 ID 或具体目标引用**，一棵标准的 `[Task: 向目标移动] -> [Filter: 目标已在近战范围内？] -> [Execute Ability: 释放技能]` 执行树，可以直接被拳击、匕首刺击、野兽撕咬等所有近战行为片段直接复用！
- **评估与执行的契约（Contract）**：
  1. **走位准备期（未触发 `Execute Ability` 前）—— 每帧持续重评估**：即使角色已经在跑向目标的路上，BDS 每轮 AI 更新依然照常重跑所有片段的评估树！评估树必须守住所有前置合法性边界：一旦途中目标被队友提前打死，或者战场上突然出现需要 `50–70` 分紧急闪避的危机，重评估会立刻用新的有效高分片段平滑替换掉已经失效或次优的旧片段。
  2. **主动释放期（触发 `Execute Ability` 后）—— 挂起 AI 更新**：一旦角色真正开始出招播动画（Active Execution），即可暂停该角色的 BDS 评估更新直至技能释放完毕，避免在角色身体被技能占用的硬直期内做无法兑现的无效算力消耗。

---

### 4. 实战避坑指南与大师级工程巧思

1. **为什么“人工分档公约 + 抽离评分逻辑子树”完胜“自动数学归一化”？**
   - 初学者做效用 AI 常执迷于把所有分数自动归一化到 `[0, 1]`。但在允许玩家自由换装、随意组合技能池的 RPG 中，自动归一化/动态缩放会导致每多装一个技能或改变分母，原有技能之间的相对阈值就会漂移。
   - BioWare 的解法是：**用人类一眼能懂的固定刻度分档（10 / 20–40 / 25–45 / 50–70）定死跨类别的契约**，再把每个档位内部常用的加分判定抽离成**独立的子树资产（Standalone Subtree Assets）**供不同评估树引用。绝大多数 Snippet 只需拼装极少数高频复用的评估树/执行树资产池即可完成，改一处评分标准即可全局生效，维护成本极低。
2. **绝不在效用系统外另起炉灶写“移动/脱战状态机”**
   - 很多团队会用 FSM 管大状态（巡逻 / 跟随 / 战斗 / 脱战归位），只在“战斗状态”内部调效用 AI，结果状态切换边界到处是鬼畜和死锁。
   - *DA:I* 直接用 **极低分（`0` 分跟随、`<10` 分驻守/战斗走位）** 和 **极高分（`>70` 分越界归位）** 把持续性被动行为（Passive Behaviors）全部统一成标准 Behavior Snippet！没有任何特殊分支代码，全靠同一套 `EvaluateSnippets()` 排序自然涌现出“无事跟人走、遇敌打最优技能、拉太远无脑扭头回老家”的丝滑体验。
3. **千万别为了省几十字节内存丢掉落选片段的评估结果表**
   - 从纯运行逻辑看，`EvaluateSnippets()` 只需要一个求最大值的局部变量就能找到榜首片段，根本不需要分配 `list<SnippetEvaluation>` 并排序（Listing 31.1）。
   - 但作者特别强调：**实战中强烈建议把所有片段的评估结果保留在一张可视化调试表（Debug-viewable Summary Table）中**！当一个挂载了 50 个片段的队友做出诡异行为（比如该喝药却去砍人）时，打开调试表一眼就能看到“喝药片段到底是 `result == false` 被某个 Filter 卡住了，还是只评出了 38 分输给了 40 分的重击”，排障效率提升十倍以上。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Behavior Decision System (BDS)** | 行为决策系统 | BioWare 为《龙腾世纪：审判》打造的基于效用评分与双行为树的模块化 AI 决策框架 |
| **Ability** | 技能 / 能力 | 游戏战斗驱动的核心机制（如普攻、火雨、蛮牛冲撞），通常消耗法力（Mana）或耐力（Stamina） |
| **Opportunity Cost** | 机会成本 | 因资源（法力/耐力）有限，当前释放某一技能而导致未来无法释放其他技能的隐性代价 |
| **Behavior Snippet** | 行为片段 | BDS 运作的最小知识与操作单元，封装了“以某种特定战术意图评估并执行一个动作”所需的评估树与执行树 |
| **Evaluation Tree** | 评估树 | 经改造的行为树，在上下文中运行以量化行为片段的效用，同时输出一个效用分数（Score）与一个目标（Target） |
| **Execution Tree** | 执行树 | 标准行为树，负责处理执行动作前的走位与准备逻辑，并最终触发技能的主动释放 |
| **Scoring Node** | 评分节点 | 嵌在评估树中的特殊节点，评估流经该节点时将其预设分值累加到当前评估树的总分中 |
| **Filter Node** | 过滤节点（条件节点） | 行为树中的条件检查节点（如“血量低于 50%？”“目标非火免？”），不满足时阻断后续分支 |
| **Evaluation Context** | 评估上下文 | 评估/执行期间供树节点读写的环境数据容器，存储评估者角色引用、当前累加分、迭代目标槽位及最终选定目标等 |
| **Urgency Dynamic Range** | 紧迫度动态范围 | 同一动作大类内部（如进攻类 `20–40` 分之间的 20 分跨度）用于根据战场态势区分相对优先级的加分浮动空间 |
| **Target Selector** | 目标选择器（节点） | 评估树中负责遍历候选目标集、独立回溯打分并挑选出能使该技能产生最高效用值的最优目标的专用节点 |
| **Active Execution** | 主动执行（实际释放阶段） | 执行树完成前置走位准备后，真正触发 `Execute Ability` 播放技能动画并结算游戏逻辑的阶段（期间可挂起 AI 更新） |
| **Passive Behaviors** | 被动行为（持续性行为） | 非离散技能类的持续日常行为（如跟随领队、原地驻守、战斗机动），通过赋予极低或特定区间效用分纳入 BDS 统一调度 |
| **Tethered Area** | 拴绳区域（驻地防区） | 限制特定 AI 角色活动范围的区域；一旦越界，极高优先级的归位片段将压制一切战斗动作强制其脱战返回中心 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 371–379 页）保持 **100% 逐段、逐列表、逐表、逐代码块、逐图 1:1 严格对应**，零删减、零合并、零缩写。英文原文置于引用块中（已修复原书跨行/跨页排版断词连字符），紧随其后为精准地道的中文译文与工程注释。

---

### 31.1 Introduction ｜ 31.1 引言

> The real-time combat sequences of *Dragon Age: Inquisition* (*DA:I*) pit the player-controlled Inquisitor in a fight to the death against shambling undead, fearsome demons, and—of course—towering dragons. It is a tough job, but the Inquisitor is not alone; fighting alongside his or her are three AI-controlled allies—fellow members of the Inquisition such as The Iron Bull, a towering, axe-swinging mercenary, Varric Tethras, a smooth-talking dwarf, and Dorian Pavus, a charming and quick-witted mage.

《龙腾世纪：审判》（*Dragon Age: Inquisition*，以下简称 *DA:I*）的实时战斗演出，将玩家操控的“审判官（Inquisitor）”置于一场场殊死搏杀之中——对手包括蹒跚学步的亡灵、狰狞可怖的恶魔，当然，还有遮天蔽日的巨龙。这是一份艰巨的差事，但审判官并非孤军奋战；与他（或她）并肩作战的还有三名由 AI 控制的盟友——同样身为审判庭成员的伙伴们，例如身材魁梧、挥舞巨斧的雇佣兵“铁牛（The Iron Bull）”，能言善辩的矮人“瓦瑞克·泰斯拉斯（Varric Tethras）”，以及魅力十足又机智敏锐的法师“多里安·帕武斯（Dorian Pavus）”。

> In *Dragon Age*, combat is driven by “abilities.” A typical combatant will have anywhere from 2 to 20 abilities at their disposal, ranging from the simple (“hit your foe with the weapon you are holding”) to the elaborate (“call down a rain of fire upon your enemies”). Each ability has an associated cost expressed in terms of a depletable resource called “mana” or “stamina.” Because mana/stamina is limited, abilities also have an implicit opportunity cost—the mana/stamina consumed by one ability will inevitably preclude the use of future abilities. This creates a challenging problem for human players and AI characters alike: When faced with limited resources, a plurality of choices, and a constantly changing game state, how can a combatant quickly identify the course of action which will yield the greatest possible benefit? For *DA:I*, we created a utility-based AI system called the Behavior Decision System (BDS) to answer this question and to handle the complex decision-making which combatants must perform. In this chapter, we will describe the principles and architecture of the BDS, providing you with the necessary information to implement a similar system and extend it to meet the needs of your own game.

在《龙腾世纪》系列中，战斗是由“技能（abilities）”驱动的。一名典型的战斗角色手头通常掌握着 2 到 20 种不等的技能，从最简单的操作（“用手里握着的武器敲击敌人”）到华丽繁复的大招（“向敌群降下一场火雨”）应有尽有。每一项技能都有其对应的资源消耗，表现为扣减一种名为“法力（mana）”或“耐力（stamina）”的可耗尽资源。由于法力/耐力是有限的，技能因此还带有一层隐性的**机会成本（opportunity cost）**——某一项技能所消耗掉的法力/耐力，不可避免地会导致后续无法使用其他技能。这给人类玩家和 AI 角色共同出了一道棘手的难题：面对有限的资源、繁多的选择以及瞬息万变的游戏状态，战斗角色究竟该如何迅速识别出能带来最大潜在收益的行动方案？为了回答这个问题，并处理战斗角色必须执行的复杂决策，我们在 *DA:I* 中创建了一套基于效用（utility-based）的 AI 系统，称为**行为决策系统（Behavior Decision System，简称 BDS）**。在本章中，我们将阐述 BDS 的设计原理与架构，为你提供实现类似系统并根据自身游戏需求加以扩展所需的全部核心信息。

---

### 31.2 The Behavior Decision System ｜ 31.2 行为决策系统

> The architecture of the BDS is based upon the following assumptions:
> 1. At any given time, there is a finite set of actions which an AI character can perform.
> 2. An AI character can only perform one action at a time.
> 3. Actions have differing utility values; some actions are more useful than others.
> 4. It is possible to quantify the utility of every action.

BDS 的整体架构建立在以下四条基本假设之上：
1. 在任意给定时刻，AI 角色能够执行的动作构成一个有限集合。
2. AI 角色在同一时刻只能执行一个动作。
3. 不同动作具有不同的效用值（utility values）；有些动作比其他动作更有用。
4. 每一个动作的效用都是可以被量化计算的。

> When taken together, these assumptions naturally suggest a simple greedy algorithm to determine an AI character’s best course of action: Start by identifying the set of actions which it can legally take. Then, evaluate each action and assign it a score based on its utility. After each action has been evaluated, the action with the highest score is the action which should be taken (Graham 2014).

将这四条假设结合在一起，自然而然就会导出一个简单的贪心算法（greedy algorithm）来确定 AI 角色的最佳行动方案：首先找出角色当前能够合法执行的动作集合；接着，评估每一个动作并根据其效用赋予一个分数；当所有动作都评估完毕后，得分最高的那个动作就是当下应当采取的动作（Graham 2014）。

> There are two major challenges to this approach. First, how can an AI character enumerate all the actions which it can perform? Second, how can an AI character qualify the utility of an action? Before an AI character can answer these questions, we must first impart it with knowledge—knowledge about itself and the world in which it lives.

这一思路面临着两大主要挑战。第一，AI 角色如何枚举出它所能执行的全部动作？第二，AI 角色又该如何衡量一个动作的效用？在 AI 角色能够回答这两个问题之前，我们必须先向它赋予**知识（knowledge）**——关于它自身，以及关于它所处游戏世界的知识。

> Consider, for example, a simple action such as “drinking a health potion.” Most human players know that it is useful to drink a health potion when their health is low. Unfortunately, AI characters do not intuitively understand concepts like life, death, health, and healing potions. They do not know that being alive is “good” and being dead is “bad.” They do not understand that drinking a health potion at low health is good, but drinking a health potion at full health is wasteful. And they do not understand that health potions are consumable objects, and that one cannot drink a health potion unless one owns a health potion.

不妨思考一个像“喝生命药水”这样简单的动作。大多数人类玩家都知道，在生命值较低时喝下一瓶生命药水是很有用的。遗憾的是，AI 角色并不能凭直觉理解生、死、生命值与治疗药水这类概念。它们不知道活着是“好的”、死掉是“坏的”；它们不明白残血时喝生命药水是明智之举，而满血时喝生命药水则是纯粹的浪费；它们同样也不明白生命药水属于消耗品，除非自己身上确实拥有一瓶生命药水，否则根本无从饮用。

> At its most basic level, the BDS is a framework which allows gameplay designers to impart knowledge to AI characters. Specifically, the BDS exists to provider answers to the following questions: Which actions can an AI character perform? Under what circumstances can they perform those actions? How should those actions be prioritized relative to each other? And finally: How can those actions actually be performed?

从最根本的层面上讲，BDS 就是一个允许玩法策划向 AI 角色传授知识的框架。具体而言，BDS 的存在正是为了回答以下四个问题：AI 角色可以执行哪些动作？它们在什么情境下才能执行这些动作？这些动作彼此之间的相对优先级应当如何排列？以及最后一个问题：这些动作具体该如何被实际执行出来？

---

### 31.3 Enumerating Potential Actions ｜ 31.3 枚举潜在动作

> There are more than 60 abilities in *DA:I*, but many of these abilities can be used in different ways to achieve different purposes. For example the “Charging Bull” ability allows a warrior to charge directly into combat, damaging and knocking-aside any enemy who stands in his or her way. This is its intended, obvious purpose. However, this same ability can also be used as a way for an injured warrior to quickly retreat from combat. Though the underlying ability is the same, the motivation for the ability is completely different. Therefore, when enumerating potential actions, it is not sufficient to simply count the number of abilities at a character’s disposal—we must also include the various ways in which those abilities can be performed. In order to distinguish between the various ways an ability can be used, we defined a data structure called a “behavior snippet.”

*DA:I* 中有超过 60 种技能，但其中许多技能都可以用截然不同的方式施放，以达成不同的战术目的。例如，“蛮牛冲撞（Charging Bull）”技能允许一名战士直接发起冲锋切入战场，对沿途挡路的任何敌人造成伤害并将其撞飞。这是该技能原本设计的、显而易见的用途。然而，完全相同的这一个技能，也可以被一名负伤的战士用来迅速脱离战斗撤退。尽管底层调用的技能完全相同，但使用该技能的**动机（motivation）**却天差地别。因此，在枚举潜在动作时，仅仅清点角色手头拥有的技能数量是远远不够的——我们还必须把这些技能可被施展的不同方式也一并纳入考量。为了区分同一技能的不同运用方式，我们定义了一种名为**“行为片段（behavior snippet）”**的数据结构。

> Behavior snippets are the fundamental unit on which the BDS operates. Each snippet contains the information an AI character requires to evaluate and execute an ability in a particular way. In a sense, a snippet represents a fragment of knowledge—and throughout the game knowledge can be granted to characters by “registering” a snippet with to a character via the BDS. For example, a piece of weaponry may have one or more behavior snippets attached which tell AI characters how to use the weapon. When an AI character equips the weapon, these snippets will be registered to the character through the BDS. Similarly, when the weapon is unequipped, the snippets will be unregistered from that character.

行为片段是 BDS 运作的基本单元。每一个片段都封装了 AI 角色“以某种特定方式去评估并执行某项技能”所需的全部信息。从某种意义上说，一个行为片段就代表了一片知识碎片——而在整个游戏流程中，都可以通过经由 BDS 将某个行为片段“注册（registering）”到角色身上的方式，把这片知识授予该角色。举例来说，一件武器上可能挂载了一个或多个行为片段，用来告诉 AI 角色该如何使用这把武器。当某名 AI 角色装备该武器时，这些行为片段就会通过 BDS 注册到该角色身上；同理，当该武器被卸下时，这些片段也会随之从该角色身上注销（unregistered）。

> Behavior snippets make it simple for the BDS to enumerate the list of actions available to a character; one merely needs to look at the set of registered snippets. The most complex AI characters in *DA:I* have over 50 behavior snippets registered simultaneously, though an average AI character will have 10–20 registered snippets.

有了行为片段，BDS 想要枚举角色当前可用的动作列表就变得轻而易举：只需查看当前已注册的行为片段集合即可。在 *DA:I* 中，最复杂的 AI 角色会同时注册超过 50 个行为片段，而一名普通 AI 角色通常拥有 10 到 20 个已注册片段。

---

### 31.4 Evaluating Behaviors ｜ 31.4 评估行为

> A behavior snippet contains the information an AI character requires to evaluate and execute an ability in a particular way—but what exactly does this mean? As stated previously, the BDS is based upon the assumption that it is possible to quantify the utility of every action. In order for this assumption to hold, each behavior snippet must contain within it a method to quantify the utility of the action it represents. There are many possible ways to quantify utility, but for *DA:I*, we chose to represent utility using a modified behavior tree which we call an “evaluation tree.”

前面提到，一个行为片段包含了 AI 角色以特定方式评估并执行某项技能所需的信息——但这具体意味着什么呢？如前所述，BDS 建立在“每个动作的效用均可被量化”这一假设之上。为了使该假设成立，每个行为片段内部都必须包含一种用于量化其所代表动作效用的方法。量化效用的可行途径有很多，而在 *DA:I* 中，我们选择使用一种经过改造的行为树来表征效用，并将其称为**“评估树（evaluation tree）”**。

#### 31.4.1 Calculating Utility ｜ 31.4.1 计算效用

> In the broadest possible terms, the purpose of an evaluation tree is simply to produce a score value for its associated behavior snippet. These scores can then be used as a basis for comparing two behavior snippets against each other in order to rank their relative utility. Score values are assigned via “scoring nodes” embedded within the evaluation tree itself. When the tree begins executing from its root node, it starts with a score of zero. As the tree progresses from one node to the next, any scoring nodes it executes will add their value to the tree’s total score.

用最通俗的话来说，评估树的目的仅仅是为其关联的行为片段产出一个分数值（score value）。随后，这些分数就可以作为两两比较不同行为片段的依据，从而对它们的相对效用进行排名。分数值是通过嵌在评估树内部的**“评分节点（scoring nodes）”**来赋予的。当评估树从根节点开始执行时，它的初始分数为零；随着执行流在树中从一个节点推进到下一个节点，沿途所执行的任何评分节点都会将其预设分值累加到该评估树的总分之中。

> Evaluation trees are evaluated “in context”—that is to say, the nodes within the tree have access to information such as the AI character who is performing the evaluation. This allows for the creation of evaluation trees which produce different scores depending on the context in which they are evaluated (Merrill 2014). For example, Figure 31.1 shows an evaluation tree which will return a score of 5 if the evaluating character’s health is less than 50%, and a score of 0 otherwise.

评估树是在**“上下文中（in context）”**进行求值评估的——也就是说，树中的各个节点都可以访问诸如“当前正在执行评估的 AI 角色是谁”之类的环境信息。这使得我们能够构建出根据评估时所处上下文的不同而产出不同分数的评估树（Merrill 2014）。例如，图 31.1 展示了一棵评估树：如果执行评估的角色生命值低于 50%，它将返回 5 分；否则返回 0 分。

![Figure 31.1: This evaluation tree returns different scores based on the health of the evaluating character.](../images/06-fig31-1.png)
*图 31.1：这棵评估树会根据执行评估角色的当前生命值返回不同的分数（先经由 `Filter` 过滤节点判断“我的生命值是否低于 50%？”，若通过则进入 `Scoring` 评分节点累加 `Score: 5`）。*

> When constructing our scoring system, we considered various schemes for automatic normalization or scaling of scoring values. Ultimately, we chose to use (and recommend using) a designer-facing scoring convention to provide a framework for how actions should be scored relative to each other. Note that these rules are guidance for content creators and have no explicit representation in game data. Table 31.1 shows an example of a scoring convention.

在构建评分体系的过程中，我们曾考虑过多种对分数值进行自动归一化（automatic normalization）或动态缩放（scaling）的方案。但最终，我们选择采用（并且也推荐大家采用）一套**面向策划的评分公约（designer-facing scoring convention）**，为各类动作彼此之间应当如何相对打分提供统一的基准框架。请注意，这些规则是面向内容创作者的指导规范，在游戏底层数据中并没有任何显式的硬编码表示。表 31.1 展示了这套评分公约的一个实例。

**Table 31.1 Scoring Framework Used in *Dragon Age: Inquisition* ｜ 表 31.1 《龙腾世纪：审判》中使用的评分框架**

| Action Type（动作类型） | Point Values（分值区间） | Description（英文原述与中文精译） |
| :--- | :---: | :--- |
| **Basic**<br>（基础动作） | `10` | Preferable to doing nothing, and if multiple options are available, they are equivalent to each other.<br>优于无所事事（发呆）；如果有多个基础动作同时可用，它们彼此等价。 |
| **Offensive**<br>（进攻动作） | `20–40` | As a class, always preferable to basic actions, and compared against each other with 20 points of “urgency dynamic range” for prioritizing based on situational influences.<br>作为一个大类，永远优先于基础动作；且同类内部拥有 20 分的“紧迫度动态范围（urgency dynamic range）”，用于根据战场态势影响排列先后优先级。 |
| **Support**<br>（支援动作） | `25–45` | As a class, preferable to offensive actions with the same level of “urgency,” as they are either preparatory and should be used before engaging offensively, or used in reaction to emerging bad situations.<br>作为一个大类，优先于处于相同“紧迫度”水平的进攻动作——因为支援动作要么属于准备性质（应当在发起进攻前先行施放），要么用于应对正在恶化的不利战局。 |
| **Reaction**<br>（反应动作） | `50–70` | All actions in this class have evaluation trees that respond to specific and immediate execution criteria (typically responding to an imminent threat to the AI character); if these criteria are present these actions should be executed in priority over any other (and otherwise valid) choices.<br>该大类下的所有动作，其评估树均用于响应特定且紧迫的执行条件（通常是应对针对该 AI 角色迫在眉睫的威胁）；一旦这些条件成立，此类动作应当优先于任何其他（原本也合法的）备选动作被立即执行。 |

> It is the responsibility of the designer constructing the evaluation trees for each snippet to conditionally allocate score so that the tree will produce a value within the appropriate dynamic range. In *DA:I*, each class of action uses a different set of scoring logic assets, built to return score values within the appropriate range. For example, the evaluation tree for a “Support” action starts by granting a baseline 25 points and conditionally adds contextual score up to a maximum of 45.

为每个行为片段搭建评估树的策划，有责任按条件合理分配加分，确保评估树最终产出的分值落在恰当的动态范围之内。在 *DA:I* 中，每一个动作大类都使用一套专门定制的评分逻辑资产（scoring logic assets），以确保返回的分数值处于对应的目标区间内。举例来说，一个“支援（Support）”动作的评估树在起步时会先直接赋予 25 分的基础分（baseline），随后再根据上下文条件按需叠加情境分，最高累计至 45 分封顶。

#### 31.4.2 Target Selection ｜ 31.4.2 目标选择

> Most abilities in *DA:I* require a target to function. For example, an AI character cannot simply “cast Immolate”—they must cast Immolate on a specific foe. The chosen target of an ability can greatly affect the outcome (i.e., the utility value) of executing that ability. Consider: Casting Immolate on a target who is weak against fire will deal significant damage, whereas casting it on a target who is fire-immune will do nothing but waste mana. For that reason, target selection is a necessary part of the evaluation step; to accurately represent the value of an action, we must consider all the potential targets of that action, and then select the target which provides the greatest utility value. Therefore, in the BDS framework, evaluation trees return not only a score, but a target too.

在 *DA:I* 中，绝大多数技能都需要指定一个目标才能生效。例如，一名 AI 角色不能凭空“施放献祭（Immolate）”——他必须对某一个具体的敌人施放献祭。而技能所选定的目标，会极大地影响执行该技能的最终结果（亦即其效用值）。试想：对一个惧怕火焰（火系弱点）的目标施放献祭将造成巨额伤害，而对一个火焰免疫（火免）的目标施放献祭则除了白白浪费法力之外毫无作用。正因如此，**目标选择是评估步骤中不可或缺的一环**：为了准确表征一个动作的价值，我们必须通盘考察该动作的所有潜在目标，并从中挑选出能够提供最大效用值的那个目标。因此，在 BDS 框架中，评估树不仅返回一个分数（score），还会同时返回一个目标（target）。

> The contextual nature of evaluation trees allows us to add target selection logic by introducing a “target selector” node. This node iterates over a list of designer-specified targets, and evaluates and assigns a score to each of them separately. Figure 31.2 shows an evaluation tree which makes use of the target selector node.

评估树基于上下文求值的特性，使我们能够通过引入一个**“目标选择器（target selector）”**节点来无缝嵌入目标选择逻辑。该节点会遍历一份由策划指定的候选目标列表，并分别对其中每一个目标进行独立评估与打分。图 31.2 展示了一棵使用了目标选择器节点的评估树。

![Figure 31.2: This evaluation tree specifically targets hostiles who are not immune to fire. Targets who are vulnerable to fire are scored higher than those who are not.](../images/06-fig31-2.png)
*图 31.2：这棵评估树专门筛选对火焰不免疫的敌对目标，且对火焰易伤（弱火）的目标会获得比普通非火免目标更高的分数。（读图说明：`Target Selector` 遍历自身周围 10 米内的每名敌人 → `Filter` 检查“目标是否非火免？” → 若不免疫，上方分支先经 `Scoring` 基础加 `5` 分，下方分支再经 `Filter` 检查“目标是否对火焰易伤？”，若易伤则再额外加 `5` 分，总计 `10` 分；若目标火免，则首个 `Filter` 失败，该目标不会被记录。）*

> The target selector node maintains its own temporary evaluation state and record table, and executes according to the following algorithm:
> 1. Record the evaluation context’s current score value as the “initial score.”
> 2. For each targetable specified by the iterator data:
>    a. Reset the context’s score value to the initial score.
>    b. Set the context’s “behavior target iterator” slot to the current targetable.
>    c. Evaluate the child node.
>    d. If the child node returns true, record the context’s current score value for the iterator’s current targetable.
> 3. If at least one targetable has been recorded with an evaluation score:
>    a. Set the context’s Behavior Target slot to the targetable with the highest score.
>    b. Set the context’s score value to the score associated with that targetable.
>    c. Return true.
> 4. If no targetables were recorded with an evaluation score, return false.

目标选择器节点在内部维护着它自己的临时评估状态与记录表，并严格按照以下算法执行：
1. 将评估上下文（evaluation context）当前的分数值记录为**“初始分数（initial score）”**。
2. 对于迭代器数据所指定的每一个可选目标（targetable）：
   - **a.** 将上下文的分数值重置回刚才记录的“初始分数”。
   - **b.** 将上下文中的“行为目标迭代器（`behavior target iterator`）”槽位设为当前正在考察的可选目标。
   - **c.** 对子节点求值评估。
   - **d.** 如果子节点返回 `true`，则将上下文当前的分数值作为该迭代目标对应的得分记录下来。
3. 如果至少有一个可选目标被成功记录了评估分数：
   - **a.** 将上下文中的正式“行为目标（`Behavior Target`）”槽位设为得分最高的那个可选目标。
   - **b.** 将上下文的分数值设为与该最优目标相关联的最高分数。
   - **c.** 返回 `true`。
4. 如果没有任何可选目标被记录下有效的评估分数，则返回 `false`。

> In this way, multiple targets are compared and only the target that generates the highest score for each snippet is associated with that snippet in the main BDS evaluation table.

通过这种方式，系统完成了对多个候选目标的横向对比，并且在 BDS 主评估汇总表中，每个行为片段只会与那个能为它带来最高分数的最优目标关联绑定。

#### 31.4.3 Comparing Snippets ｜ 31.4.3 比较行为片段

> As part of the AI character’s update, the evaluation tree for each registered behavior snippet is run, and the score & target produced by that tree is stored along with the snippet in a summary table. When all of the evaluation trees have been run, the snippet with the highest recorded score is selected to be executed. This cycle is typically repeated on every AI update pass, but can be performed as often as appropriate. Listing 31.1 contains a pseudocode implementation of this evaluation step.

作为 AI 角色更新循环的一部分，系统会逐一运行每一个已注册行为片段的评估树，并将每棵树产出的“分数与目标”连同该行为片段一起存入一张汇总表（summary table）中。当所有评估树都运行完毕后，记录得分最高的那个行为片段就会被选中投入执行。这一评估循环通常在每一轮 AI 更新周期（AI update pass）都会重复执行，但也可以根据实际需要调整为任何合适的执行频率。代码清单 31.1 给出了这一评估步骤的伪代码实现。

**Listing 31.1. Pseudocode for evaluating registered behavior snippets. ｜ 代码清单 31.1：评估已注册行为片段的伪代码。**

```cpp
// 单个行为片段的评估结果结构体
struct SnippetEvaluation
{
    BehaviorSnippet snippet; // 被评估的行为片段引用
    Boolean result;          // 评估树是否成功通过（例如：前置条件满足且找到了有效目标）
    Integer score;           // 评估树累计得出的效用总分
    Character target;        // 评估期间（由 Target Selector）选出的最优目标角色
};

// This function evaluates registered behaviors
// and returns the one with the highest utility.
// 该函数遍历并评估角色当前已注册的全部行为片段，
// 返回其中效用得分最高的一项评估结果（若无任何合法动作则返回 None）。
Optional<SnippetEvaluation> EvaluateSnippets()
{
    list<SnippetEvaluation> evaluatedSnippets; // 汇总表：保留所有有效片段的评估结果（便于调试检视）
    for (BehaviorSnippet snippet: registeredBehaviors)
    {
        SnippetEvaluation evaluation = snippet.evaluate(); // 在上下文中运行该片段的评估树
        if (evaluation.result == true)                     // 仅收集评估树返回成功（合法可用）的片段
            evaluatedSnippets.push(evaluation);
    }

    sortByDescendingScore(evaluatedSnippets); // 按效用分数从高到低降序排列
    if (evaluatedSnippets.empty() == false)
        return evaluatedSnippets.first();     // 返回得分最高的榜首片段（携带其选定的最优目标）
    else
        return None;                          // 没有任何可执行片段时返回空
}
```

> It is not strictly necessary to retain any of the per-snippet evaluation results beyond the scope of the evaluation step; the execution step requires only a reference to the highest priority snippet and the selected targetable. In practice, though, we found that retaining the evaluation results in a debug-viewable table provides great insights when debugging and iterating on AI behavior.

严格来说，在评估步骤的作用域之外，其实并没有必要保留每一个行为片段各自的评估结果；后续的执行步骤只需要拿到优先级最高的那个行为片段引用以及所选定的目标即可。然而在工程实践中我们发现，将这些全量评估结果保留在一张可在调试器中查看的表格（debug-viewable table）里，能在调试和迭代调优 AI 行为时提供极具价值的洞察视角。

---

### 31.5 Execution Step ｜ 31.5 执行步骤

> Having identified the highest scoring snippet, and a target for its associated ability, the final step is to execute that snippet. Just as each snippet contains an evaluation tree to show how the behavior should be evaluated, it also contains a behavior tree (termed the “execution tree”) to show how the behavior should be executed. The execution tree is responsible for including any preparation or positioning required before performing the animation and game logic for the effective part of the action: the “active execution” of the action.

在确定了得分最高的行为片段、以及其关联技能的目标之后，最后一步就是去执行该片段。正如每个行为片段都包含一棵用于指明“该如何评估该行为”的评估树一样，它内部也包含了一棵用于指明“该如何执行该行为”的行为树——我们称之为**“执行树（execution tree）”**。在真正播放技能动画并结算动作生效部分的游戏逻辑——即动作的**“主动执行（active execution）”**——之前，所需的一切准备动作或走位移动，均由执行树负责完成。

> Like evaluation trees, execution trees have access to contextual information when being executed. Specifically, the BDS exposes information about the target which was selected during the evaluation step and the ability that the snippet is associated with. In order to simplify our execution trees, we defined a task node called “Execute Ability” which simply triggers the AI character to use the contextually-specified ability against the contextually-specified target. Figure 31.3 shows a typical “move-into-range-and-strike” execution tree.

与评估树一样，执行树在运行期间也可以访问上下文信息。具体而言，BDS 会向执行上下文暴露在评估步骤中选定的那个目标，以及该行为片段所关联的技能信息。为了简化执行树的编写，我们专门定义了一个名为**“执行技能（Execute Ability）”**的任务节点（task node），它的作用仅仅是触发 AI 角色对上下文中指定的目标施放上下文中指定的技能。图 31.3 展示了一棵典型的“移动到攻击距离内并出招（move-into-range-and-strike）”的执行树。

![Figure 31.3: This execution tree handles moving to achieve range and line-of-sight before executing a ranged attack and stopping movement.](../images/06-fig31-3.png)
*图 31.3：原书图注直译——“这棵执行树负责处理移动以达成射程与视线要求，随后执行远程攻击并停止移动。”（**译者勘误与读图提示**：原书排版时图注文字误留了另一张远程攻击树的描述，请以图内节点及上下文正文为准——图中实际展示的是正文所述的典型**近战**执行树：`Task` 将移动行为设为朝目标移动 → `Filter` 判断“目标是否已在近战范围内（within melee range）？” → 满足后触发 `Execute ability` 节点，对目标释放存储在上下文中的技能。）*

> Storing information about the ability and the target in the context (rather than explicitly referencing them in the execution tree) allows execution trees to remain generic, thus enabling their reuse across several different snippets. For example, the execution tree shown in Figure 31.3 could be applied to a punching attack, a stabbing attack, or a biting attack—just as long as the behavior occurs at melee range.

将技能与目标的信息存储在上下文中（而不是在执行树内部显式硬编码引用它们），使得执行树得以保持高度通用性（generic），从而能够跨越多个不同的行为片段进行复用。举例来说，图 31.3 所示的那棵执行树，可以同时应用于挥拳攻击、匕首刺击或是野兽撕咬攻击——只要该行为是在近战距离下施展的即可。

> The execution tree belonging to the behavior snippet selected during the previous BDS evaluation pass will be executed once every AI update pass until the “Execute Ability” node is fired, signaling that the execution of the behavior is complete. However, even while an AI character is executing a particular snippet, it is still desirable for the BDS to continue performing the evaluation step. Reevaluating in this way allows AI characters to execute new snippets in response to changing circumstances rather than mindlessly carrying out a previously selected snippet which has since become suboptimal. In fact, the contract between evaluation and execution logic is that the evaluation tree is responsible for identifying and guarding against any conditions which would make it impossible to fulfill the directives contained within the execution tree. In circumstances where an execution tree has become impossible to complete (e.g., if the target of the execution dies before the ability can be used) then reevaluation ensures that the now-invalid snippet will be replaced with a valid one. Having said that, once an AI character triggers the “Execute Ability” node, it is reasonable to suspend AI updates until the ability finishes executing; this minimizes wasted AI decisions that cannot be fulfilled while the character is occupied.

在上一轮 BDS 评估周期中被选中的行为片段，其所属的执行树会在后续每一轮 AI 更新周期中被执行一次，直到“Execute Ability（执行技能）”节点被成功触发——这标志着该行为的执行流程宣告完成。不过，即便当 AI 角色正在执行某一个特定行为片段的途中（即走位准备阶段），让 BDS 继续照常运行评估步骤依然是非常有必要的。通过这种持续重评估（reevaluating）机制，AI 角色能够及时响应战场局势的变化并切换执行新的行为片段，而不是死板盲目地把一个早已被选出、但如今已沦为次优解的旧片段一路执行到底。事实上，**评估逻辑与执行逻辑之间的契约（contract）**正是：由评估树全权负责识别并拦截任何会导致执行树中的指令无法达成的异常条件。一旦遇到执行树已经不可能完成的情况（例如在走过去放出技能之前，目标就已经死了），持续重评估就能确保这个现已失效的片段被另一个合法有效的新片段即时替换掉。话虽如此，一旦 AI 角色真正触发了“Execute Ability”节点，在技能彻底释放完毕之前暂时挂起（suspend）该角色的 AI 更新则是非常合理的做法；这样可以最大限度地减少在角色身体被技能动画占用、根本无法兑现新指令期间所浪费的无谓 AI 决策开销。

---

### 31.6 Movement and Passive Behaviors ｜ 31.6 移动与被动行为

> Although the BDS was originally designed to prioritize, prepare, and execute discrete actions, in the course of developing *DA:I*, we discovered that the BDS evaluation-execution framework is also useful for regulating ongoing or “passive” behaviors.

尽管 BDS 最初是为了对离散动作（discrete actions）进行优先级排序、前置准备与触发执行而设计的，但在开发 *DA:I* 的过程中我们发现，BDS 的这套“评估—执行”框架同样非常适合用来调度持续性的（ongoing）或**“被动的（passive）”**行为。

> For example, in *DA:I* if the player’s AI-controlled allies have nothing else to do, they will simply follow the player, wherever he or she goes. This was incorporated into the BDS by registering a snippet whose evaluation tree simply returned a constant score lower than any action (e.g., a score of 0 in the context of the scoring system in Table 31.1) and whose execution tree does nothing but trigger the “follow the leader” movement behavior. This snippet is automatically invoked by the BDS when it becomes the character’s highest priority (i.e., when no other snippets with scores of greater than 0 are viable.)

举例来说，在 *DA:I* 中，如果玩家的 AI 队友当前没有其他任何事情可做，他们就会单纯地跟随玩家，无论玩家走到哪里都亦步亦趋。我们将这一机制直接融入了 BDS：只需为队友注册一个特殊的行为片段，其评估树永远返回一个低于任何主动动作的常数分数（例如在表 31.1 的评分体系下固定返回 `0` 分），而其执行树除了触发“跟随领队（follow the leader）”的移动行为之外什么也不做。当该片段成为角色当前最高优先级的选项时（亦即没有任何其他得分大于 `0` 的行为片段合法可用时），BDS 就会自动选中并调用它。

> Further application of this approach allows us to use the BDS to choose between contextually appropriate movement behaviors by conditionalizing scoring logic just as we do for combat abilities. *DA:I* uses this approach to apply variations on the follower behavior if the party is in combat, or if the player has commanded a party member to remain at a certain location; these evaluate conditionally to higher priorities than the basic party movement while still yielding to active actions.

将这一思路做进一步延伸，我们就能像处理战斗技能一样，通过为移动片段附加条件化的评分逻辑，让 BDS 根据上下文自动挑选最恰当的移动行为。*DA:I* 正是利用这种方法，在小队处于战斗状态时、或者当玩家下令让某名队友原地驻守在特定位置时，应用不同变体的跟随/站位行为：这些变体片段在满足条件时会评出高于基础小队跟随移动的优先级，但同时依然低于主动动作（从而随时让位于有效的战斗技能）。

> It can also be useful to create behavior snippets which conditionally exhibit extremely high priorities, as this will suppress the execution of any other actions that might otherwise be viable. *DA:I* uses this method on characters who are expected to remain within a certain “tethered” area. For these characters, we created a behavior snippet whose execution tree simply forces the AI character to return to the center of their assigned area. The corresponding evaluation tree returns a score higher than any other combat ability—but only when the character is positioned outside their assigned area. In this way, we ensure that if an AI character strays too far from their assigned position, they will always disengage from their current target and return home rather than allowing themselves to be drawn further and further away.

反过来，创建在特定条件下呈现出**极高优先级**的行为片段也同样大有用处，因为这能强行压制任何其他原本合法可用的动作。*DA:I* 在那些需要被限制在特定**“拴绳防区（tethered area）”**内活动的角色身上就采用了这一技巧。针对这类角色，我们创建了一个行为片段，其执行树只是强制令 AI 角色返回其所属防区的中心位置；而与之对应的评估树，则**仅当角色身处其指定防区范围之外时**，才返回一个高于任何其他战斗技能的极高分数。通过这种方式，我们确保了只要 AI 角色偏离驻地太远，它就一定会立即脱离当前交战目标并返回老家，而绝不会任由自己被玩家越引越远。

---

### 31.7 Modularity and Opportunities for Reuse ｜ 31.7 模块化与复用契机

> Through its use of behavior snippets, the BDS emphasizes a modular approach to AI design. A modular approach offers several benefits. When debugging, it allows developers to easily isolate the evaluation logic for a specific behavior, or to compare an AI character’s relative priorities by examining the results of the evaluation step.

借助行为片段这一核心设计，BDS 贯彻了高度模块化的 AI 设计理念。模块化方法带来了诸多显著收益：在调试排障时，它允许开发者轻而易举地将某一个特定行为的评估逻辑单独隔离出来排查，或是通过检视评估步骤输出的汇总表来直观比对 AI 角色各项行为之间的相对优先级。

> The modular design also allows behaviors to easily be shared or moved between AI characters and archetypes. *DA:I* leverages this functionality to allow human players to customize their AI-controlled party members. Throughout the game, the player can add, remove and modify AI characters’ equipment and abilities. By tying behavior snippets to equipment and ability assets, and by following a consistent scoring system (as described in Section 31.4.1) we can ensure that AI characters will be able to make effective use of the equipment and abilities at their command—regardless of what those may be.

模块化设计还使得各种行为能够极其轻松地在不同的 AI 角色与角色原型（archetypes）之间共享或迁移。*DA:I* 充分利用了这一特性，支持人类玩家深度自定义受 AI 控制的小队成员。在整场游戏旅途中，玩家可以随时为 AI 角色添加、移除与修改装备和技能。通过将行为片段直接绑定到装备资产与技能资产上，并严格遵循一套前后一致的评分体系（如第 31.4.1 节所述），我们便能确保无论玩家给 AI 角色配出了什么样的装备与技能组合，它们都能够聪明且高效地加以运用。

> Although the desire for modularity was initially driven by the requirements of our AI-controlled allies, the benefits extend to hostile AI characters too. During the development of our hostile creature factions, we found that an ability or behavior which was developed for a specific AI character type could be easily shared with others, assuming that the relevant assets (e.g., animations and visual effects) also available for the new characters.

尽管对模块化的诉求最初是由 AI 队友的定制化需求所驱动的，但它的红利同样惠及了敌对 AI 角色。在开发敌对生物阵营的过程中我们发现，原本为某一种特定 AI 角色类型开发的技能或行为，只要新角色也具备相应的配套表现资产（例如动画和视觉特效），就可以毫不费力地直接共享给其他类型的敌人使用。

> In order to support the modular design of the BDS, it is important to implement the evaluation and execution tree data structures so that they can be authored once and reused across multiple behavior snippets. In developing *DA:I*, we found that most behavior snippets could be implemented using a small pool of frequently-reused tree assets, whereas only a small number of complex actions required specific evaluation or execution logic. Modular decomposition and content-reuse can be promoted even further by separating commonly-recurring subtrees into standalone tree assets which can then be referenced from other trees. Consolidating scoring logic in this fashion can help reduce the ongoing maintenance cost of implementing a standardized scoring system.

为了支撑 BDS 的模块化设计，在底层实现评估树与执行树的数据结构时，务必确保它们能够支持**“一次编写，跨多个行为片段重复引用”**。在开发 *DA:I* 时我们发现，绝大多数行为片段其实都可以直接复用一小批高频共享的树资产池来实现，只有极少数复杂动作才需要编写专属定制的评估逻辑或执行逻辑。不仅如此，如果将频繁重复出现的公共子树进一步拆离为独立的树资产（standalone tree assets），供其他评估树或执行树直接嵌套引用，还能把模块化拆解与内容复用推向更高的层次。以这种方式收拢统一评分逻辑，能够显著降低推行标准化评分体系的长期维护成本。

---

### 31.8 Conclusion ｜ 31.8 结语

> In this chapter, we have presented the Behavior Decision System: a simple but powerful framework developed to support AI decision-making. At the core of the BDS are “behavior snippets”—data structures which encapsulate the information required to both evaluate and execute a discrete action. Snippets are both evaluated and executed using behavior trees; “evaluation trees” are modified behavior trees, which return both a utility score and a target, whereas execution trees contain the necessary instructions to carry out the action.

在本章中，我们介绍了**行为决策系统（Behavior Decision System, BDS）**——一套为支撑 AI 复杂决策而研发的简洁却强大的架构框架。BDS 的核心是**“行为片段（behavior snippets）”**——这种数据结构完整封装了评估与执行一个离散动作所需的全部信息。行为片段的评估和执行均由行为树驱动：其中**“评估树（evaluation trees）”**是经过改造的行为树，负责同时返回一个效用分数与一个选定目标；而**“执行树（execution trees）”**则包含了将该动作实际落地执行所需的完整指令。

> At runtime, behavior snippets can be registered to AI characters via the BDS, with each registered snippet representing a single action that the character can perform. By evaluating these snippets as part of the character’s update loop and regularly executing the snippet which yields the greatest utility score, the BDS produces patterns of behavior which are directed, purposeful, and reactive.

在运行期，行为片段可通过 BDS 动态注册到 AI 角色身上，每一个已注册的片段都代表着该角色当前可执行的一项具体动作。通过将这些片段的评估纳入角色的常规更新循环，并持续执行产出最高效用分数的那个行为片段，BDS 最终塑造出了目标明确、富有战术意图且反应灵敏的 AI 行为表现。

---

### Acknowledgments ｜ 致谢

> The authors would like to thank Darren Ward who implemented the behavior tree system on which the BDS is based, along with Jenny Lee and Chris Dalton who adapted Darren’s system to the Frostbite engine.

作者谨在此感谢实现了 BDS 底层所依赖的行为树系统的 Darren Ward，以及将 Darren 的系统移植适配到寒霜引擎（Frostbite engine）上的 Jenny Lee 与 Chris Dalton。

---

### References ｜ 参考文献

> Graham, D. 2014. An introduction to utility theory. In *Game AI Pro: Collected Wisdom of Game AI Professionals*, ed. S. Rabin. Boca Raton, FL: CRC Press, pp. 113–126.

Graham, D. 2014. 效用理论导论（An introduction to utility theory）. 收录于 *Game AI Pro: Collected Wisdom of Game AI Professionals*（《游戏 AI 专业指南》第 1 卷，第 9 章）, S. Rabin 主编. Boca Raton, FL: CRC Press, 第 113–126 页.

> Merrill, B. 2014. Building utility decisions into your existing behavior tree. In *Game AI Pro: Collected Wisdom of Game AI Professionals*, ed. S. Rabin. Boca Raton, FL: CRC Press, pp. 127–136.

Merrill, B. 2014. 将效用决策构建到现有行为树中（Building utility decisions into your existing behavior tree）. 收录于 *Game AI Pro: Collected Wisdom of Game AI Professionals*（《游戏 AI 专业指南》第 1 卷，第 10 章）, S. Rabin 主编. Boca Raton, FL: CRC Press, 第 127–136 页.
