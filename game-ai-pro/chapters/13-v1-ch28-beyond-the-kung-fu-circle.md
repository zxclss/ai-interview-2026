# [Vol.1 Ch.28] 超越“功夫圈”：一套灵活的 NPC 群体攻击管理系统（Beyond the Kung-Fu Circle: A Flexible System for Managing NPC Attacks）

> **原书出处**：*Game AI Pro: Collected Wisdom of Game AI Professionals* (Volume 1, Chapter 28, pp. 369–375)  
> **作者**：Michael Dawe  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro/GameAIPro_Chapter28_Beyond_the_Kung-Fu_Circle_A_Flexible_System_for_Managing_NPC_Attacks.pdf)  
> **工程背景**：本章源自 3A 动作角色扮演游戏《阿玛拉王国：惩罚》（*Kingdoms of Amalur: Reckoning*）的核心群体近战协调架构（项目内部代号“比利时 AI / Belgian AI”），也是当今 ARPG 与动作游戏（如《战神》《巫师 3》《对马岛之魂》同类令牌/权重池架构）设计群战节奏与自适应难度缩放的经典工程范式。

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文原著，**只需读完本部分（约 6 分钟）**，即可 100% 掌握《阿玛拉王国：惩罚》“比利时 AI”群体战斗管理系统的核心架构、双层容量预算模型、内外双圈空间映射、动态槽位抢夺/锁定算法，以及高难度防崩坏的工程护栏。

### 1. 核心痛点与设计定位：打破“排队挨打”与“乱拳秒杀”的两难困境

在包含实时战斗（Real-time Combat）的动作游戏与 ARPG 中，群战遭遇战（Group Encounters）始终面临一个核心设计矛盾：
- **叙事与爽快感诉求**：为了拉满战斗时长、塑造以一敌百的英雄感并鼓励玩家释放大范围清场技能（AoE），关卡往往安排大批不同种类的怪物同时围攻玩家。
- **玩家认知负荷瓶颈**：如果放任所有敌人同时发起攻击，缺乏经验的玩家会在瞬间被满屏重叠的攻击判定淹没，毫无招架与闪避空间。

传统动作游戏普遍采用 **“功夫圈”（Kung-Fu Circle）**——源于经典武侠电影桥段，即几十名敌人将主角团团围住，但同一时刻严格限制**只有 1 名敌人**上前出招。然而，在主打高速流畅连招的动作 RPG（如《阿玛拉王国：惩罚》）中，严格单人轮流出招显得节奏拖沓，更会让玩家的广域范围技能（AoE）失去用武之地；反之，若朴素地将并发上限硬编码放宽为“允许 2～3 名敌人同时攻击”，又会因为忽略了**怪物个体威胁差异**（3 名普通步兵 vs 3 只巨魔同时贴脸）以及**招式威力差异**（轻挥剑 vs 霸体蓄力冲锋并发），导致伤害峰值彻底失控。

为此，作者提出了内部代号为 **“比利时 AI”（Belgian AI，因早期白板上画的 8 槽位井字格草图酷似比利时华夫饼而得名）** 的**中心化双层容量网格系统**：

| 对比维度 | 传统严格“功夫圈”（1-at-a-Time） | 朴素固定名额上限（Naive N-Cap） | 本章“比利时 AI”双层容量网格系统 |
| :--- | :--- | :--- | :--- |
| **并发站位控制** | 仅允许 1 名敌人贴身交战，其余原地干等 | 固定允许 $N$（如 2～3）名敌人贴身 | 基于 **网格容量（`Grid Capacity`）** 与怪物 **网格权重（`Grid Weight`）** 动态分配近身名额（如 1 巨魔 + 1 士兵，或 3 士兵） |
| **并发招式强度控制** | 无（单次仅 1 招） | ❌ 无区分，可能出现 3 只怪同时放重型必杀技秒杀玩家 | 基于 **攻击容量（`Attack Capacity`）** 与招式 **攻击权重（`Attack Weight`）** 实施二次预算审批，余量不足时自动迫使次要敌人降级使用轻招式 |
| **空间站位与包抄协调** | 易扎堆卡位，或需复杂的个体间避障通信 | 怪物各自寻路贴脸，极易互相挡路重叠 | **空间推理 100% 收归中心化 `Stage Manager`**，结合“内外双圈”与“空槽外围对位”，零个体通信涌现自然包抄与清晰威胁层级 |
| **全局难度动态缩放** | 难以平滑扩展节奏 | 只能粗暴改名额上限或改怪物血攻数值 | **一行不改单怪/单招平衡参数**，仅上调玩家身上的两个容量标量，即可同步放大围攻压迫感与招式凶猛度 |

---

### 2. 系统架构与运行闭环

整个系统的核心架构哲学是 **“个体去空间化，调度中心化”**：所有怪物个体内部**完全剥离空间站位推理**（甚至严禁怪物自己在本地记忆槽位编号），战场上既不需要怪物两两之间感知彼此，也不需要复杂的分布式协商，一切空间槽位分配、两级预算扣减与队列轮换全部交由全局唯一的 **舞台管理器（`Stage Manager`）** 统筹决策。

```mermaid
flowchart LR
    NPCs["群战怪物集合 (士兵 / 巨魔等)"] -- "1. 提交攻击请求 & 每帧查询槽位" --> SM["中心化舞台管理器 (Stage Manager)"]
    SM --> Gate1{"第一关：网格容量审批\nGridWeight <= 可用 GridCapacity?"}
    Gate1 -- "未通过 (容量不足)" --> OffGrid["圈外待命区 (Off-Grid)\n对准未占用空槽外侧 -> 涌现自然包抄"]
    Gate1 -- "通过 (扣减可用 GridCapacity)" --> Outer["外圈：接近圈 (Approach Circle)\n分配 8 槽位之一 -> 抵近备战威慑"]
    Outer --> Gate2{"第二关：攻击容量与三级冷却审批\nAttackWeight <= 可用 AttackCapacity?"}
    Gate2 -- "重招超预算" --> Downgrade["自动降级改选低权重轻招式"]
    Downgrade --> Gate2
    Gate2 -- "通过 (扣减 AttackCapacity + 锁定槽位 Lock)" --> Inner["内圈：攻击圈 (Attack Circle)\n踏入近战半径发动招式"]
    Inner -- "3. 出招完毕立即释放槽位 & 归还预算" --> Queue["等待队列轮换 (Queue Rotation)"]
    Queue --> SM
```

与此同时，针对高速动作游戏中玩家频繁翻滚位移（Dodge Roll）带来的战场几何剧变，`Stage Manager` 在每帧更新时还会执行动态槽位维护与生命周期状态流转：

```mermaid
flowchart TD
    S0["发现玩家：提交攻击入格申请"] --> S1["圈外待命 (Off-Grid)：对准空槽外侧站位包抄"]
    S1 -- "可用 GridCapacity 充足 / 玩家滚向自身触发抢夺 (Steal)" --> S2["外圈备战 (Approach Circle)：每帧查询槽位并动态平移 (Shift)"]
    S2 -- "自身落出网格且圈内有新怪：权限被剥夺，全速撤出外圈" --> S1
    S2 -- "招式通过 AttackCapacity 与三级冷却审批" --> S3["内圈出招 (Attack Circle)：锁定当前槽位 (Locked) 防止被抢"]
    S3 -- "攻击发动完毕：立即解锁并交还槽位，进入队列轮换" --> S1
```

---

### 3. 核心数据结构、双层容量预算模型与空间几何精讲

#### （1）世界空间对齐的 8 槽位网格与“内外双圈”几何映射
- **逻辑井字格（Tic-Tac-Toe Battle Grid）**：游戏中每个生物（NPC 与玩家）都随身携带一个以自身为中心、包含周围 **8 个攻击槽位** 的战斗网格（实战中最核心的关注对象是玩家网格）。**关键工程细节**：该网格是 **与世界坐标系对齐（World-Space Aligned）** 的——它只随玩家的平移而平移，**绝不随玩家角色朝向旋转**（否则玩家一转身，全场 8 个槽位跟着天旋地转，所有怪物都会陷入疯狂绕圈跑位）。
- **内外双圈空间细分（Inner & Outer Circles）**：在物理距离执行层，8 个网格槽位自然映射为围绕玩家的 8 个等距环形扇区，并进一步按半径切分为两层同心圆：
  1. **内圈 —— 攻击圈（`Attack Circle`）**：半径由近战攻击的最小与最大有效距离定义。**唯有获准发动具体攻击招式**的怪物才被允许踏入此圈。
  2. **外圈 —— 接近圈（`Approach Circle`）**：紧贴攻击圈外侧的环形备战区。通过了第一层 `Grid Capacity` 检查、获配网格槽位但尚未出招的怪物驻留在此圈内。
  3. **外圈之外 —— 网格外（`Off-Grid`）**：未通过 `Grid Capacity` 检查的怪物必须严格停留在接近圈以外等候。
  - **视觉可读性收益**：三层空间分区让玩家仅凭怪物与自己的距离圈层，就能在电光火石间直觉分辨出“谁只是在外围观望”、“谁已经构成了近战威慑”、“谁正要贴脸出刀”。

#### （2）双层容量预算不等式与完整算例推演
每个目标的战斗网格维护两个容量上限属性，而每种怪物与每项招式则分别配置对应的静态权重代价：

1. **第一层：网格站位预算（控制“同时有几只、什么体量的怪能围上来”）**
   设目标总网格容量为 $C_{\text{grid}}$，当前已获配槽位的生物集合为 $\mathcal{A}_{\text{grid}}$，单个生物 $i$ 的网格权重为 $W_{\text{grid}}(i)$，则当前剩余可用网格容量 $C_{\text{grid}}^{\text{avail}}$ 必须满足：
   $$C_{\text{grid}}^{\text{avail}} = C_{\text{grid}} - \sum_{i \in \mathcal{A}_{\text{grid}}} W_{\text{grid}}(i) \ge 0$$
   *(注：原书正文口头表述虽写为“总权重小于容量 must be less than”，但在紧随其后的官方数值算例中 $12 - 4 - 8 = 0$ 判定为合法准入，即工程代码中的精确准入判定式为 $W_{\text{grid}}(\text{candidate}) \le C_{\text{grid}}^{\text{avail}}$。)*

2. **第二层：并发攻击预算（控制“已围上来的怪同一瞬间能打出多猛的招式组合”）**
   设目标总攻击容量为 $C_{\text{atk}}$，当前同一时刻正在对其施放的攻击动作集合为 $\mathcal{A}_{\text{atk}}$，单次攻击招式 $j$ 的攻击权重为 $W_{\text{atk}}(j)$，则当前剩余可用攻击容量 $C_{\text{atk}}^{\text{avail}}$ 必须满足：
   $$C_{\text{atk}}^{\text{avail}} = C_{\text{atk}} - \sum_{j \in \mathcal{A}_{\text{atk}}} W_{\text{atk}}(j) \ge 0$$

用原书经典遭遇战算例（设玩家初始 $C_{\text{grid}} = 12$，$C_{\text{atk}} = 10$）即可一眼看透两层预算的协同威力：

| 时序步骤 | 战场事件与请求内容 | 权重代价 | 审批前可用余量 | 审批结果与余量变化 | 涌现出的战术表现 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Step 1** | **士兵 A** 发现玩家，申请网格槽位 | $W_{\text{grid}} = 4$ | $C_{\text{grid}}^{\text{avail}} = 12$ | ✅ **获批**（分配最近槽位），$C_{\text{grid}}^{\text{avail}} \to 8$ | 士兵 A 步入外圈（接近圈）备战 |
| **Step 2** | **巨魔**（体型庞大）加入，申请网格槽位 | $W_{\text{grid}} = 8$ | $C_{\text{grid}}^{\text{avail}} = 8$ | ✅ **获批**（分配空槽），$C_{\text{grid}}^{\text{avail}} \to 0$ | 巨魔步入外圈；1 巨魔顶 2 名士兵名额 |
| **Step 3** | **士兵 B** 赶到，申请网格槽位 | $W_{\text{grid}} = 4$ | $C_{\text{grid}}^{\text{avail}} = 0$ | ❌ **拒绝**（$4 > 0$），保持 `Off-Grid` | 士兵 B 被挡在外圈之外，对准空槽外围包抄 |
| **Step 4** | **巨魔** 挑招：重冲锋（`6`）vs 轻木棒（`4`） | $W_{\text{atk}} = 6$ | $C_{\text{atk}}^{\text{avail}} = 10$ | ✅ **重冲锋获批**，$C_{\text{atk}}^{\text{avail}} \to 4$ | 巨魔锁定槽位，冲入内圈（攻击圈）发起猛冲 |
| **Step 5** | **士兵 A** 挑招：突刺（`5`）vs 挥剑（`3`） | 突刺 `5` / 挥剑 `3` | $C_{\text{atk}}^{\text{avail}} = 4$ | ⚠️ **突刺被拒（$5 > 4$），自动降级选挥剑（`3`）**，$C_{\text{atk}}^{\text{avail}} \to 1$ | **无需硬编码连携脚本，预算余量自动抑制双高伤重招同帧糊脸！** |

#### （3）支撑网格运转的三大通用近战行为契约
为了让所有近战生物高度复用同一套移动与攻击逻辑，《阿玛拉王国》强制所有近战怪物遵守三条底层行为准则：
1. **越界无权者强制清退**：任何身处外圈（接近圈）半径以内、但当前**未持有攻击许可**的怪物，必须以最快速度撤出外圈。这既帮玩家瞬间看清谁是真正的攻击者，又彻底杜绝了闲杂怪物堵在路上卡住真正攻击者冲锋路线的问题。
2. **圈外待命者对位空槽（零通信自然包抄）**：被挡在圈外的怪物虽然拿不到进圈许可，但 `Stage Manager` 会把网格上某个**当前未被占用的空槽位坐标**发给它，让它主动走到该空槽正前方的外围位置站定。神奇的效果出现了：**没有任何一只怪物需要知道其他同伴在哪，群怪却能自动均匀散开，在玩家四周形成极其自然的合围包抄（Flanking）阵型！**
3. **出招即释与队列公平轮换**：怪物一旦完成攻击发动，**立即将网格槽位控制权交还给 `Stage Manager`**。管理器得以按请求队列不断轮换圈外替补进场，让战场呈现出充满活力的“切入—出招—撤出轮换”呼吸感，防止单只怪物垄断攻击机会；而在只有一两只怪的小型战斗中，刚交出槽位的怪物因队列无他人竞争，可立即重新获配槽位继续压制，绝不会呆站发愣。

---

### 4. 实战避坑指南与大师级工程巧思

#### 巧思 1：参数解耦带来的“一键全局难度缩放”
传统动作游戏调多档难度往往只能粗暴增减血攻数值（易沦为“刮痧肉盾”）或大改 AI 脚本。而在“比利时 AI”架构下，策划调平的全游戏单怪 `Grid Weight` 与单招 `Attack Weight` **一行不改**！只需随难度档位成比例上调玩家身上的 **`Grid Capacity`**（允许更多敌人围入接近圈）与 **`Attack Capacity`**（提高并发出招数并解锁更多高权重猛招），即可立即获得极具动作压迫感的动态难度曲线。

#### 避坑 1：玩家翻滚导致“槽位错位交叉跑” —— 怪物端无状态 + 每帧全局平移重排（Shifting）
- **痛点**：网格随玩家在世界空间平移，玩家翻滚躲向另一侧后，怪物原获配槽位可能瞬间变成最远的背面槽位，导致绕半圈跑位。
- **解法**：规定 **怪物绝不在本地记忆槽位**，必须**每帧**向 `Stage Manager` 查询最新分配；`Stage Manager` 握有每帧全局重排（Shifting）控制权，动态平移在场怪物槽位以**最小化全员总移动耗时（Total Travel Time）**。

#### 避坑 2：玩家主动滚向圈外待命怪时的“槽位抢夺（Slot Stealing）”与防鬼畜准则
- **痛点**：巨魔与士兵 A 占满容量，士兵 B 在圈外等待；此时玩家突然滚到士兵 B 脸上——若死守先来后到，贴脸的士兵 B 不敢出刀，远处的士兵 A 却要长途追击，错失战机。
- **解法与防抖动调优**：允许 `Stage Manager` **抢夺槽位（Steal）** 移交权限，但**绝不能每帧无脑按距离抢夺**（否则临界距离上的两只怪会陷入“刚进圈就被撤权退回”的高频抽搐）！实战调优出的**保守抢夺铁律**：**默认不打扰已获许可的怪物；唯有当原获配怪物已落到攻击网格空间之外，且另一只无许可怪物恰好处于网格空间之内时，才触发槽位抢夺！**

#### 避坑 3：出招中途被抢槽引发“攻击容量超载” —— 攻击期槽位锁定（Slot Locking）
- **致命隐患**：若某怪**正在挥刀/冲锋半途**被抢走槽位分给新怪，原攻击动作已发出无法撤回，新怪又紧接着发起新攻击，玩家瞬间承受的总攻击权重将直接击穿 `Attack Capacity` 上限！
- **解法**：**正在积极发动攻击（Actively Launching an Attack）** 的怪物必须在 `Stage Manager` 中将槽位标记为 **锁定（`Locked`）**；每帧最近槽位重分配循环遇到 `locked` 槽位直接跳过（`continue`），确保出招期容量账本绝对安全。（工程实现 28.6.1 节伪代码时，被顶替移出原槽位的旧怪可在当帧后续迭代回退分配次近空槽，避免意外丢失资格。）

#### 避坑 4：高难度下“同类 AoE 齐射洗地” —— 三级冷却护栏（3-Tier Cooldowns）
- **痛点**：`Attack Capacity` 只限制并发**总权重**，不限制**招式同质化**。高难度上调攻击容量后，遭遇多只同种怪物时预算足以支撑它们同帧齐射同一种大范围 AoE 技能。
- **解法**：叠加 **个体级（Individual）**、**同类生物级（Creature-Wide）** 与 **全局级（Global）** 三层技能冷却窗口（Cooldowns），禁止短时间窗内爆发过多相同招式，稳住最高难度下的战斗平衡底线。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Kung-Fu Circle** | 功夫圈 | 源于功夫电影桥段的经典群战限制策略：众多敌人围住玩家，但同一时刻只允许一名敌人发起攻击 |
| **Belgian AI** | 比利时 AI | 《阿玛拉王国：惩罚》内部对该套网格群战管理系统的代号（因算法讲解草图中的井字格形似比利时华夫饼） |
| **Stage Manager** | 舞台管理器 | 统一接管所有参战生物的空间站位计算、容量审批与槽位动态重排的中心化协调 AI |
| **World-Space Aligned Grid** | 世界空间对齐网格 | 以目标（玩家）为中心、包含 8 个槽位且朝向固定对齐世界坐标轴（不随角色转身旋转）的井字格 |
| **Grid Capacity** | 网格容量 | 目标角色同一时刻允许接纳进入接近圈（占用网格槽位）的所有攻击者网格权重总和上限 |
| **Grid Weight** | 网格权重 | 每种生物占用目标战斗网格一个槽位所需消耗的容量代价（体型越大、实力越强的怪物权重越高） |
| **Attack Capacity** | 攻击容量 | 目标角色在任意时刻允许同时承受的所有并发攻击招式的攻击权重总和上限 |
| **Attack Weight** | 攻击权重 | 每一项具体攻击招式在发动时所需占用的攻击容量代价（威力越强、压迫感越高的招式权重越高） |
| **Outer Circle / Approach Circle** | 外圈 / 接近圈 | 战斗网格细分出的外层环形区域；通过网格容量检查获配槽位、正在等待或准备出招的生物驻留于此 |
| **Inner Circle / Attack Circle** | 内圈 / 攻击圈 | 战斗网格细分出的最内层环形区域（半径由近战攻击最小/最大距离界定）；仅允许正在发动攻击的生物踏入 |
| **Off-Grid** | 网格外（圈外待命） | 因可用网格容量不足而未获配槽位、必须停留在接近圈之外对准空槽外围等待轮换的状态 |
| **Slot Stealing / Shifting** | 槽位抢夺 / 槽位平移重排 | 舞台管理器随玩家位移剥夺旧攻击者权限转授更近生物（抢夺），或调整各生物槽位以减少总移动耗时（平移） |
| **Slot Locking** | 槽位锁定 | 生物正在积极发动攻击期间锁定其网格槽位，防止中途丢失槽位导致玩家攻击容量被意外超载 |
| **Individual / Creature-Wide / Global Cooldowns** | 个体级 / 同类生物级 / 全局级冷却 | 在单怪自身、同种怪物共享、全场所有敌人共享三个层级施加的招式冷却限制，防止同类招式（如 AoE）集中齐射 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 369–375 页）保持 **100% 逐段、逐伪代码、逐图 1:1 严格对应**，零删减、零缩写。英文原文置于引用块中，紧随其后为中文精译与工程注释。

---

### 28.1 Introduction ｜ 28.1 引言

> Action games featuring real-time combat have an interesting balance to strike when approaching difficulty and player challenge. Frequently, such games may have encounters featuring several adversaries in a group attacking the player, often with differing types of attacks. This can be desirable from a game design standpoint, for reasons ranging from total combat duration to narrative requests. However, inexperienced players may become overwhelmed by the sheer number of enemies attacking simultaneously, and so these games typically restrict opponents to attacking one at a time.

主打实时战斗的动作游戏在处理游戏难度与玩家挑战性时，需要拿捏一种微妙而有趣的平衡。这类游戏中常常会出现成群敌人围攻玩家的遭遇战，而且敌人们往往拥有各不相同的攻击方式。从游戏设计的角度来看，无论是出于控制单场战斗总时长，还是为了满足叙事演出需求，这种群战设计都是非常理想的。然而，缺乏经验的新手玩家很容易因为同时攻过来的敌人数量过多而手忙脚乱、无力招架；因此，这类游戏通常会限制敌人每次只能有一个上前攻击玩家。

> For *Kingdoms of Amalur: Reckoning*, the game design called for an authentic action game inside a traditional RPG setting, complete with a large number of enemies taking on the player at once. After evaluating several approaches of restricting attackers within a combat encounter, we used a technique capable of changing the number of attackers and even the types of attacks allowed against the player dynamically based on the attackers themselves and the player’s chosen difficulty level.

在开发《阿玛拉王国：惩罚》（*Kingdoms of Amalur: Reckoning*）时，游戏设计目标是在传统角色扮演游戏（RPG）的世界观设定下打造出纯正硬核的动作游戏体验，其中自然少不了大批敌人同时围攻玩家的场面。在评估了多种限制遭遇战中并发攻击者数量的方案之后，我们最终采用了一套灵活的技术：它能够根据参战敌人自身的特性以及玩家所选的难度级别，动态调整允许同时围攻玩家的敌人数量，乃至允许对玩家施放的攻击招式类型。

---

### 28.2 The Kung-Fu Circle ｜ 28.2 “功夫圈”

> Requiring that opponents attack the player one at a time is a technique known as the Kung-Fu Circle, named after classic scenes from martial arts movies in which the protagonist faces off against dozens of foes who launch their attacks one at a time. This is a simple algorithm to write and employ, and can make sense in games where focusing on a single opponent is desirable. However, this restriction may be too strict for a game with quick-flowing combat. To allow for a faster pace of combat and to give the player opportunities to use wider-affecting area attacks, it is advantageous to ease these restrictions and allow more than one enemy to attack at a time. A naïve approach might be to simply allow two or three enemies to attack simultaneously, but this will not account for different enemy types or the relative strength of their attacks. For *Reckoning*, we employed an approach known internally as the “Belgian AI” system (so-called for the iconic sketches of waffles used to describe the algorithm) to allow the combat team to design encounters utilizing a variety of creatures while always employing the same underlying rules to determine the number and types of creatures allowed to attack at the same time.

强制要求敌人每次只能一个接一个轮流攻击玩家的技术，在业内被称为**“功夫圈”（Kung-Fu Circle）**——这个名字源自经典功夫电影里的常见桥段：主角独自面对几十名敌人的包围，但敌人们却总是排着队一个接一个地上前出招。这种算法编写和使用起来都非常简单，在那些鼓励玩家专注锁定单一对手的游戏中也确实合情合理。然而，对于一款节奏明快、行云流水的动作战斗游戏而言，这种限制就显得过于死板严苛了。为了加快战斗节奏，并给玩家创造施展大范围群体攻击技能（AoE）的机会，放宽上述限制、允许一名以上的敌人同时发起攻击显然大有裨益。一种天真朴素的做法是直接放开上限，简单地允许两到三名敌人同时攻击，但这种一刀切的做法既无法区分不同种类的敌人，也无法衡量不同攻击招式的相对强弱。在《阿玛拉王国：惩罚》中，我们采用了一套内部代号为**“比利时 AI”（Belgian AI）**的系统（之所以叫这个名字，是因为当初用来讲解该算法的标志性手绘网格草图看上去酷似比利时华夫饼），使战斗策划团队能够自由搭配各式各样的生物来设计遭遇战，同时始终依靠同一套底层规则，自动决定同一时刻允许发动攻击的生物数量与种类。

---

### 28.3 Belgian AI ｜ 28.3 比利时 AI

> At a high level, the Belgian AI algorithm is built around the idea of a grid carried around with every creature in the game. While every NPC had a grid for itself, in practice the player is the game entity we are most concerned about, so we will use the player as our example throughout this article. The grid is world-space aligned and centered on the player with eight empty slots for attacking creatures, much like a tic-tac-toe board with the player at the center. In addition to the physical location of those slots, the grid stores two variables: *grid capacity* and *attack capacity*. Grid capacity will work to place a limit on the number of creatures that can attack the player at once, while attack capacity will limit the number and types of attacks that they can use.

从高层架构来看，“比利时 AI”算法围绕着这样一个核心构想建立：游戏中的每一个生物都随身携带一个虚拟的网格（grid）。尽管每个 NPC 自身也都拥有一个网格，但在实际游戏体验中，玩家才是我们最关心的游戏实体，因此本文接下来将全程以玩家为例展开说明。该网格与**世界空间对齐（world-space aligned）**，并以玩家为中心，周围环绕着 8 个供攻击生物占用的空槽位（slots），看起来就像一张玩家站在正中央的井字棋棋盘（tic-tac-toe board）。除了记录这 8 个槽位的物理空间位置外，网格还存储着两个核心变量：**网格容量（`grid capacity`）**与**攻击容量（`attack capacity`）**。网格容量用于限制同一时刻能够上前围攻玩家的生物数量，而攻击容量则用于限制这些生物所能使用的攻击次数与招式类型。

> Every creature in the game is assigned a *grid weight*, which is the cost for that creature to be assigned a spot on someone’s grid. The total grid weight of the creatures attacking a character must be less than that character’s grid capacity. Similarly, every attack has an *attack weight*, and the total weight of all attacks being used against a character at any point in time must be less than that character’s attack capacity.

游戏中的每一种生物都被赋予了一个**网格权重（`grid weight`）**，代表该生物在某人的战斗网格上占用一个槽位所需付出的容量代价。正在围攻某个角色的所有生物的网格权重总和，不得超过该角色的网格容量（原文直译为“必须小于”，但在下文的实际预算扣减中允许可用容量刚好扣减至 `0`）。同理，每一项攻击招式也都拥有一个**攻击权重（`attack weight`）**，在任意时刻针对某个角色正在施放的所有攻击招式的总权重，也不得超过该角色的攻击容量。

> The easiest way to show the impact of these variables is to describe an example of them in action. Let’s look at a situation where an enemy soldier has become aware of the player and decides to launch an attack. Before doing so, the soldier needs to request a spot from which he can attack the player. For *Reckoning*, we kept all spatial reasoning out of the individual creatures and had a centralized AI responsible for handling the positioning of creatures in battle called the *stage manager*. Our soldier will therefore register a request to attack the player with the stage manager and wait to be assigned a spot. On its next update, the stage manager will process the request and compare the soldier’s grid weight against the player’s current grid capacity. For our example, we’ll say that the soldier’s grid weight is 4 and the player’s grid capacity is 12. Since the grid weight of the soldier is less than the available grid capacity, the stage manager will assign the soldier the closest available grid position and reduce the player’s available grid capacity to 8. The soldier now has permission to approach the player and launch an attack. Figure 28.1 shows an example of what the grid might look like at this point.

展示这些变量实际作用的最直观方式，莫过于推演一个具体的实战例子。让我们来看这样一个场景：一名敌方士兵发现了玩家，并决定发起攻击。在真正动手之前，这名士兵需要先申请一个能够攻击玩家的站位点。在《阿玛拉王国：惩罚》中，我们将所有空间推理逻辑从生物个体中彻底剥离出来，交由一个名为**舞台管理器（`stage manager`）**的中心化 AI 统一负责所有生物在战斗中的空间站位调度。因此，这名士兵会向舞台管理器注册一条攻击玩家的请求，并等待获配槽位。在下一次更新时，舞台管理器会处理该请求，并将士兵的网格权重与玩家当前的可用网格容量进行比较。在本例中，假设士兵的网格权重为 `4`，玩家的初始网格容量为 `12`。由于士兵的网格权重小于当前可用的网格容量，舞台管理器便会将距离该士兵最近的可用网格槽位分配给他，同时将玩家的可用网格容量扣减至 `8`。至此，这名士兵便获得了接近玩家并发起攻击的许可。图 28.1 展示了此时战斗网格的一个状态示例。

![Figure 28.1: A soldier is granted permission to attack the player and takes up position on the grid, reducing the player’s available grid capacity.](../images/13-fig28-1.png)
*图 28.1：一名士兵获准攻击玩家并在井字格上占据左上槽位，使玩家的可用网格容量由 `12` 扣减为 `12 - 4 = 8`。*

> Next, suppose a troll notices the player. Similarly to the soldier, the troll must request of the stage manager a position on the grid, but since trolls are larger and more powerful than mere humans a troll’s grid weight is 8, double that of our ordinary soldier. Since that’s still within the player’s available grid capacity, the stage manager can assign a slot to the troll and reduce the player’s available grid capacity to 0. Now when another soldier comes along (Figure 28.2), he can request a spot to attack the player, but the stage manager will not assign him a slot, since his grid weight is larger than the player’s available grid capacity. This second soldier cannot approach the player and must wait outside the grid area.

接下来，假设一只巨魔（troll）也注意到了玩家。与士兵一样，巨魔也必须向舞台管理器申请网格上的一个位置；但由于巨魔比普通人类体型更庞大、实力更强悍，一只巨魔的网格权重高达 `8`，足足是普通士兵的两倍。由于 `8` 仍然在玩家当前可用的网格容量范围之内，舞台管理器可以将一个空槽位分配给这只巨魔，并将玩家的可用网格容量扣减至 `0`。此时，当第二名士兵赶来时（如图 28.2 所示），他虽然也能提交攻击玩家的站位请求，但舞台管理器不会给他分配任何槽位——因为他的网格权重（`4`）已经大于玩家当前剩余的可用网格容量（`0`）了。这第二名士兵无法接近玩家，只能停留在网格区域之外等待时机。

![Figure 28.2: A troll is also granted permission to attack, bringing the grid capacity down to 0. The second soldier is not allowed to approach the player to attack.](../images/13-fig28-2.png)
*图 28.2：一只权重为 `8` 的巨魔同样获准攻击并占据右上槽位，将玩家的可用网格容量扣减至 `12 - 4 - 8 = 0`。随后赶到的第二名士兵（右下角 `Soldier off-grid`）因容量耗尽不被允许接近玩家发起攻击。*

> Attack capacity and weight work similarly, but for individual attacks. So far in our example, both a troll and a soldier have been granted permission to attack the player, but they haven’t picked out an attack to use yet. Suppose the player’s attack capacity is 10. The troll may have two attacks to pick from: a strong charge attack with an attack weight of 6, and a weaker club attack with a weight of 4. Since the player’s attack capacity is 10, the troll can pick the charge attack and inform the stage manager, which reduces the player’s attack capacity to 4. Now the soldier picks from his attacks: a lunge with cost 5 or a sword swing with cost 3. Since the player’s current attack capacity is 4, he’s unable to use the lunge attack, so he’ll have to settle for the sword swing this time.

攻击容量与攻击权重的工作机制与此类似，只不过作用对象变成了具体的单次攻击招式。在我们的例子里，到目前为止，巨魔和第一名士兵都已经拿到了围攻玩家的站位许可，但他们还没有选定具体要使出哪一招。假设玩家的攻击容量为 `10`。巨魔手头有两种攻击招式可选：威力强劲、攻击权重为 `6` 的冲锋攻击（charge attack），以及威力较弱、攻击权重为 `4` 的木棒挥击（club attack）。由于玩家当前的可用攻击容量为 `10`，巨魔可以顺利选中冲锋攻击并通知舞台管理器，使玩家的可用攻击容量扣减至 `4`。轮到那名士兵从自己的招式库中挑选攻击动作了：他拥有代价为 `5` 的突刺攻击（lunge），以及代价为 `3` 的普通挥剑（sword swing）。由于玩家此时剩余的攻击容量只有 `4`，士兵无法使用代价为 `5` 的突刺攻击，因此这一次他只能退而求其次，改用代价为 `3` 的普通挥剑。

#### 28.3.1 Grid Sectors, Inner Circles, and Outer Circles ｜ 28.3.1 网格扇区、内圈与外圈

> Though the algorithm often refers to grid positions, it is more natural to think of the grid slots as defining positions equidistant from the player, forming a circle some arbitrary distance away. For *Reckoning*, we further subdivided the grid into inner and outer circles, which we called the “attack” and “approach” circles. The radius of the attack circle is defined by the minimum and maximum distances for melee attacks. When a creature first passes the grid capacity check and is granted permission to approach the player, it will move to stand inside the approach circle. When it is granted permission to perform a particular attack (such as the troll’s charge or the soldier’s sword swing), it will move into the attack circle to do so. Meanwhile, characters that have not yet passed the grid capacity check (such as the second soldier in our previous example) will stand outside the approach circle, awaiting their chance to step in. This helps the player to determine which creatures are immediate melee threats. Figure 28.3 shows what it might look like.

尽管在描述算法时我们经常使用“网格位置”这一说法，但更自然的理解方式，是将这 8 个网格槽位看作距离玩家等距的一组方位点，它们共同在距离玩家一定半径处围成一个圆环。在《阿玛拉王国：惩罚》中，我们进一步将这个环形网格细分为内圈（inner circle）和外圈（outer circle），分别称之为**“攻击圈”（attack circle）**与**“接近圈”（approach circle）**。攻击圈的半径由近战攻击的最小与最大有效距离所界定。当某个生物刚刚通过网格容量检查、获准接近玩家时，它会移动并站进外层的“接近圈”内。而当它进一步获准执行某项具体攻击招式（例如巨魔的冲锋或士兵的挥剑）时，才会踏入内层的“攻击圈”实施攻击。与此同时，那些尚未通过网格容量检查的角色（例如前文例子中的第二名士兵）则会停留在“接近圈”之外，等待替补进场的机会。这种空间分层极大地帮助了玩家一眼判断出哪些生物构成了迫在眉睫的近战威胁。图 28.3 展示了这种内外双圈布局的实际效果。

![Figure 28.3: The inner- and outer-circle approach. Creatures assigned a grid slot move to their assigned section on the outer circle, but only creatures launching attacks are allowed inside the innermost circle. Any creature not assigned a slot must wait outside the outer circle.](../images/13-fig28-3.png)
*图 28.3：内外双圈空间分区机制。获配网格槽位的生物会移动到外圈（接近圈）上各自对应的扇区待命（如左上角 `Soldier waiting to attack`），但唯有正在发动具体攻击的生物才被允许进入最内层的攻击圈（如内圈右侧正在冲锋的 `Troll charging`）。任何未获配槽位的生物都必须在外圈之外等候（如右下角 `Soldier off-grid`）。*

---

### 28.4 Behavior Integration ｜ 28.4 行为集成

> To fully take advantage of the grid system, creatures in *Reckoning* had a series of specific common behaviors to enforce positioning and attack rules. This also increased behavior reuse, as any creature that could use melee attacks would share these common behavior sets.

为了充分发挥这套网格系统的优势，《阿玛拉王国：惩罚》中的生物配备了一系列特定的通用行为逻辑，用以严格执行空间站位与攻击规则。这同样大幅提升了行为逻辑的复用率，因为任何具备近战攻击能力的生物都可以共享这组通用行为集。

> First, any creature that was within the distance defined by the outer circle but without permission to attack had to leave the circle as quickly as possible. This helped make it clear to the player which creatures were attacking. Additionally, it prevented monsters from getting in the way of each other when making their actual attacks.

首先，任何身处外圈（接近圈）所界定的距离范围以内、但却没有获得攻击许可的生物，都必须以最快速度撤出该圆圈。这不仅有助于让玩家清晰地分辨出究竟是哪些生物正在发起攻击，还能防止怪物们在真正出招时互相挡路卡位。

> Creatures waiting on the outside of the grid but not assigned grid slots were not given permission to approach, but would instead be given the location of a slot on the grid that was not currently occupied. The creatures would attempt to stand in front of their given slots, even if they did not have permission to attack, which made for natural flanking behavior without any creature explicitly needing to know about any other creature in combat.

在网格外围等待、尚未获配网格槽位的生物虽然不会拿到接近玩家的许可，但舞台管理器会向它们提供一个当前网格上尚未被占用的空槽位坐标。即便没有攻击许可，这些生物也会主动移动到该指定空槽位正前方的外围位置站定——如此一来，战场上没有任何一个生物需要显式知晓其他同伴的存在，就能水到渠成地涌现出极其自然的侧翼包抄（flanking）行为。

> Finally, creatures would relinquish control of their grid slot back to the stage manager immediately after launching an attack. Thus, the stage manager could queue requests for attack slots and rotate the creatures allowed to attack throughout a combat encounter. This kept creatures moving into and out of immediate melee range of the player and ensured no single creature could monopolize attack opportunities. In the case of encounters with a small number of creatures, any creature that gave up its position after making an attack could immediately be assigned a slot again.

最后，生物一旦完成攻击动作的施放，便会立即将自己所持网格槽位的控制权交还给舞台管理器。借此，舞台管理器能够将所有申请攻击槽位的请求排入队列，并在整场遭遇战期间不断轮换获准上前攻击的生物。这一机制使得怪物们持续不断地切入和撤出玩家的贴身近战范围，同时确保没有任何单一生物能够垄断攻击机会。而在敌人数量较少的遭遇战中，任何在完成攻击后交出槽位的生物，只要容量允许，依然可以立刻重新获配槽位继续发起进攻。

---

### 28.5 Scaling Difficulty ｜ 28.5 难度动态缩放

> Grid capacity and attack capacity work together to limit both the number and types of creatures and attacks that can be thrown at the player at any given time. One advantage of this system is the immediate difficulty scaling that can come out of changing the player’s grid capacity and attack capacity, all without changing the carefully balanced individual grid and attack weight set for each creature. As the player increased the difficulty in *Reckoning*, we scaled up the grid and attack capacities accordingly. The change to grid capacity allowed more creatures to surround the player during combat, while the change to attack capacity allowed more of those creatures to attack simultaneously and to use more powerful attacks as well.

网格容量与攻击容量相辅相成，共同限制了任意时刻能够投向玩家的生物数量与类型，以及并发攻击招式的数量与类型。这套系统的一大突出优势在于：完全无需改动策划为每种生物精心调平的个体网格权重与攻击权重，仅需调整玩家身上的网格容量与攻击容量，就能立竿见影地实现全局难度缩放。在《阿玛拉王国：惩罚》中，当玩家调高游戏难度时，我们便相应地上调玩家的网格容量与攻击容量：网格容量的提升允许更多生物在战斗中同时围拢到玩家身边，而攻击容量的提升则允许其中更多的生物同时出招，并且更频繁地使出威力更强悍的高权重招式。

---

### 28.6 Additional Concerns ｜ 28.6 其他实战考量

> While the Belgian AI is straightforward enough, care needs to be taken to ensure that it works well with a fast-paced action combat game. Additionally, there may be other design goals concerning creatures and their attacks that the system can be adapted to.

尽管“比利时 AI”的核心原理足够简洁直观，但要确保它在快节奏的动作战斗游戏中运转顺滑，仍需在诸多工程细节上格外留心。此外，围绕生物及其攻击行为往往还存在其他的设计诉求，这套系统也可以灵活地加以适配扩展。

#### 28.6.1 Maintaining Grid Assignments in the World ｜ 28.6.1 在动态世界中维护网格槽位分配

> As mentioned previously the grid is world-oriented, so slots on the grid move around with the player. Sometimes, this would lend itself to situations where the slot that creatures had been assigned would no longer be the closest slot to them. This would frequently occur when the player rolled out of the way of an attack towards other creatures.

如前所述，战斗网格的朝向是与世界坐标系对齐的（world-oriented），因此网格上的各个槽位会随着玩家的移动而在场景中同步平移。有时这会导致一种尴尬的局面：生物先前获配的那个槽位，转眼间就不再是距离它最近的槽位了。当玩家为了翻滚躲避攻击而滚向其他生物所在方向时，这种情况尤为常见。

> To solve this, we gave the stage manager full control over the assignment of the slots on the grid. On any given frame, it could decide which creatures to assign to slots in order to make the best use of the player’s grid capacity. In the case of an empty grid, creatures could be assigned the slot closest to their current position. If creatures were already on the grid, the stage manager could assign a slot that was not the closest, or perhaps shift assignments of creatures already granted slots to make room for the newcomers. Creatures would never remember their grid slot assignments and were responsible for checking with the stage manager to get their current slot assignments every frame.

为了解决这一问题，我们将网格槽位分配的绝对控制权完全交给了舞台管理器。在任意一帧中，舞台管理器都可以自主决定将哪些生物分配到哪些槽位上，以便最充分地利用玩家的网格容量。如果当前网格为空，生物可以直接获配距离其当前位置最近的槽位；如果网格上已经有其他生物占了位置，舞台管理器则可以为新来者分配一个并非最近的空槽位，或者干脆平移重排（shift）已获配生物的槽位，为新加入的攻击者腾出空间。生物个体**绝不在本地记忆自己的网格槽位分配结果**，而是负责在**每一帧**主动向舞台管理器查询自己当前的最新槽位分配。

> Creatures that had previously been determined to be in the best position to attack could also suddenly not be the best choice to attack the player. For a concrete example, suppose the player had encountered the troll and soldier as before, with a second soldier waiting to attack on the outside of the grid. If the player suddenly moves towards the second soldier who is currently without permission to attack, it would be best if the stage manager could move permission from the first soldier to the second to take advantage of the second soldier’s new position.

不仅如此，先前被判定为处于最佳攻击位置的生物，也可能在转瞬之间不再是攻击玩家的最佳人选。举个具体的例子：假设玩家依然遭遇了前文提到的那只巨魔和第一名士兵，而第二名士兵正守在网格外围等待攻击机会；此时如果玩家突然主动朝着当前没有攻击许可的第二名士兵移动过去，那么最合理的处理方式，显然是由舞台管理器将攻击许可从第一名士兵身上转移给第二名士兵，从而充分利用第二名士兵眼下的位置优势。

> To solve this, the stage manager could “steal” slot assignments from one creature to give to another or otherwise reassign creatures as it saw fit. In practice, this was tweaked such that it tended to leave creatures with permission to attack alone, unless the assigned creature was outside of the attack grid while some other creature was within the space of the grid, in which case the creature assignment would shift. Shifting could also occur in order to move attacking creatures to different positions on the grid. This shifting would attempt to reduce the total travel time for all creatures to their assigned places in combat. Further, creatures that were actively launching an attack would “lock” their assignment with the stage manager, so they wouldn’t lose their slot during an attack and accidentally overload the player’s attack capacity. Such an algorithm might look like the following:

为此，舞台管理器可以从一个生物手中“抢夺”（steal）槽位分配并转交给另一个生物，或是按照其全局判断对各生物重新洗牌分配。在实际项目调优中，我们将策略微调得相对克制：系统默认倾向于不去打扰那些已经拿到攻击许可的生物——**除非原获配生物已经落到了攻击网格外部，而与此同时有另一个生物恰好处于网格空间内部**，此时才会触发生物间的攻击资格转移。同样地，为了将正在围攻的生物调整到网格上的更优方位，系统也会执行槽位平移重排（shifting），力求最小化战场上所有生物抵达各自指定站位所需的总移动耗时（total travel time）。此外，**正在积极发动攻击动作的生物会在舞台管理器中“锁定”（lock）自己的槽位分配**，以免在出招半途痛失槽位，进而导致新顶替上来的生物继续出招、意外超载玩家的攻击容量。该重分配算法的核心伪代码如下所示：

```text
// 待处理攻击列表 = 当前所有获准攻击的生物集合
Attacking list = all attacking creatures
For each creature in Attacking list
    // 查找距离当前生物最近的网格槽位
    Find closest slot for creature
    // 若该最近槽位已被正在出招的生物锁定，则跳过本次重分配
    If closest slot is locked, continue
    // 将该最近槽位分配给当前生物，并将其移出待处理列表
    Assign closest slot to creature
    Remove creature from Attacking list
    // 若该最近槽位此前已经分配给了另一只生物，则剥夺原生物的槽位分配
    If closest slot was already assigned,
        Remove assignment from that creature
```

*（伪代码工程注记：上述逻辑展示了单轮按最近距离抢占未锁定槽位的核心骨架；在实际每帧循环中，被剥夺原槽位但仍保有攻击资格的生物可在后续迭代中继续匹配剩余次近空闲槽位，而正在挥刀/冲锋的生物因提前将槽位标记为 `locked`，全程免疫被抢占。）*

#### 28.6.2 Further Restrictions on Enemy Attacks ｜ 28.6.2 对敌人攻击的进一步限制

> While the attack capacity restricts the total number of attacks that can be launched at the same time, it doesn’t prevent many creatures from launching the same type of attack simultaneously, especially at higher difficulty levels where the attack capacity is increased, and especially in encounters with many of the same type of creature. In order to help ensure that a variety of attacks occur in a given combat encounter, *Reckoning* also imposed cooldowns on individual, creature-wide, and global bases to prevent creatures from launching too many of the same attacks within a certain window of each other. This helped tremendously in preserving game balance at the most difficult setting, as even with an increased attack capacity, particular enemies could be prevented from using too many area-of-effect type attacks at once.

尽管攻击容量限制了同一时刻能够同时发动的攻击总数，但它并不能阻止多个生物在同一瞬间齐射**同一种类型**的攻击——尤其是在攻击容量大幅提高的高难度级别下，以及在包含大量同种类生物的遭遇战中，这一问题尤为突出。为了确保每场战斗都能呈现出丰富多样的攻击招式组合，《阿玛拉王国：惩罚》还在**个体级（individual）**、**同类生物级（creature-wide）**以及**全局级（global）**三个层面上施加了技能冷却时间（cooldowns），防止怪物们在彼此相隔极短的时间窗口内扎堆施放过多相同的攻击招式。这一机制对于维持最高难度设定下的游戏平衡性起到了莫大的帮助：即便玩家的攻击容量上限被调高，系统依然能够有效遏制特定敌人同时轰出过多的大范围（AoE）类型攻击。

---

### 28.7 Conclusion ｜ 28.7 结语

> Managing game difficulty is an area worthy of serious consideration and research. While it’s important to not overwhelm a player learning the game, flexible systems are imperative in order to provide challenging gameplay for more experienced players. Simple approaches, like the grid-based one presented here, can help empower game designers to create different and interesting encounters that can scale for a multitude of difficulty levels simply by adjusting a small set of initial values.

游戏难度的动态管理是一个值得深入思考与研究的课题。一方面，保护尚在熟悉游戏的新手玩家不被瞬间淹没至关重要；另一方面，为了给经验丰富的老玩家提供富有挑战性的战斗体验，构建灵活弹性的底层系统同样势在必行。像本文所介绍的这套基于网格的简洁方案，能够有力地赋能游戏策划，让他们得以自由创造出丰富多变且趣味十足的战斗遭遇，并且仅仅通过调整一小部分初始容量参数，就能让同一场遭遇战平滑适配多种不同的难度级别。

> While the implementation of this algorithm is simple enough, its real strength lies in how the positioning logic is centralized to the stage manager. Simply having behaviors to move characters out from slots they aren’t assigned to can work to get characters to flank and avoid each other, but it’s easy to see how this algorithm could easily be paired with an influence map technique to help characters avoid each other and move around the battlefield more naturally. Other techniques could similarly be combined with the idea of a battle grid to tailor the technique to the needs of an individual game while maintaining the flexibility of adaptive difficulty levels.

虽然该算法本身的实现十分简洁，但它真正的威力在于**将所有空间站位逻辑中心化地收拢到了舞台管理器（`stage manager`）之中**。单靠“让未获配某槽位的角色主动撤离、对准外围空槽”这几条基础行为规则，就已经足以驱动角色们实现侧翼包抄与彼此避让；而且不难想象，这套算法还可以轻而易举地与**势力图（influence map）**技术结合起来，帮助角色在战场上更自然地避开同伴、灵活走位。其他战术 AI 技术也完全可以按照同样的思路与“战斗网格”理念相融合，在保留自适应难度级别高度灵活性的同时，为具体游戏量身定制出最契合自身战斗风格的群战管理系统。

*（注：原书本章正文至此结束，未附参考文献列表。）*
