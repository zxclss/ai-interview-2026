# [2021 Ch.12] 《往日不再》中的小队战术协同（Squad Coordination in Days Gone）

> **原书出处**：*Game AI Pro – Online Edition 2021* (Chapter 12, pp. 1–16)  
> **作者**：Tobias Karlsson（Bend Studio）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter12_Squad_Coordination_in_Days_Gone.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文原著，**只需花 8 分钟读完本部分**，即可 100% 掌握索尼 Bend Studio 在开放世界 3A 大作《往日不再》（*Days Gone*）中打造的**动态小队战术协同架构**——涵盖其核心双支柱（**信心系统 Confidence System** 与 **动态前线系统 Frontline System**）、完整士气数学模型、防抖空间推理几何学，以及 6 项极具实战价值的工程避坑巧思。

### 1. 核心痛点与设计定位：开放世界枪战为什么不能只靠“各自找掩体”？

在《往日不再》的末日开放世界中，人类幸存者分裂为多个彼此敌视的阵营，外加随时乱入的玩家与暴走者（Freakers）。与线性关卡不同，**开放世界无法预判敌人从哪个方向袭来**，依赖固定脚本划定掩体推进线完全行不通。若仅让每个 AI 独立找掩体各自为战，会立刻暴露三大顽疾：
1. **敌我混杂（Intermixing）与“级联掩体失效”（Cascading Cover Invalidation）**：缺乏阵线隔离导致双方穿插。AI 甲掩体暴露后换位，途中又破坏或挤占 AI 乙的掩体，如多米诺骨牌般触发全员无休止乱跑而不开火。
2. **战场可读性崩塌**：混战中玩家分不清阵营归属与优劣态势，更读不懂 AI 动作背后的战术意图。
3. **丧失战术纵深**：没有清晰的对峙朝向，“侧翼（Flank）”与“后方（Rear）”便无从谈起，剥夺了玩家绕侧包抄或突袭敌后的博弈乐趣。

为此，作者 Tobias Karlsson 提出了**极简双模型驱动复杂涌现协同**的方案：用 **信心系统（Confidence）** 决定“猛攻、固守还是撤退”，用 **前线系统（Frontline）** 回答“一切站位、分路与包抄的空间几何问题”。

| 对比维度 | 传统线性关卡脚本协同 | 无协同个体掩体 AI | 《往日不再》Confidence + Frontline 架构 |
| :--- | :--- | :--- | :--- |
| **360° 遭遇适应力** | ❌ 敌人绕出预设方向即穿帮 | ⭐⭐ 尚可，但毫无章法 | ⭐⭐⭐ **极强**，依实时敌我重心生成任意朝向阵线 |
| **敌我空间隔离度** | ⭐⭐⭐ 靠空气墙/脚本掩体组 | ❌ 极易混杂，频发级联掩体失效 | ⭐⭐⭐ **天然隔离**，由中立禁入区（Neutral Area）动态推拉 |
| **士气与进退节奏** | ⭐ 靠血量/人数死板触发 | ❌ 各自逃命或死战，无交替掩护 | ⭐⭐⭐ **高度拟真**，士气传染、恐慌崩盘、波次交替进退 |
| **新角色扩展成本** | ❌ 需在每个遭遇点重铺脚本 | ⭐⭐ 需改个体主行为树，耦合重 | ⭐⭐⭐ **零侵入插槽化**，小队角色作为独立子行为包挂载 |
| **关卡策划控制力** | ⭐⭐⭐ 强控但易写死锁 Bug | ⭐ 几乎无法体现领地/据点意图 | ⭐⭐⭐ **软约束引导**，化为信心衰减与前线偏置融入系统 |

---

### 2. 系统架构与运行闭环

**小队（Squad）本身是独立的高层 AI 实体**，统筹团队目标、分配角色（Role）与作战区域；**个体 AI** 在行为层级预设插槽中挂载小队下发的“角色子行为包（Sub-behavior Package）”——既让新增战术角色无需改动既有行为树，又允许个体在危急时刻用更高优先级保命行为随时接管。

```mermaid
flowchart TD
    subgraph SquadTopo["1. 动态小队拓扑 (单链连通图)"]
        ValidAI["合格 AI (排除脚本中 / 狙击手 / 冲锋怪 / 生效工事单位)"] --> MergeSplit["同阵营间距 <= 阈值自动合并 (Merge) / 断连自动分裂 (Split)"]
    end

    subgraph ConfSys["2. 信心决策引擎 (Confidence)"]
        Calc["实力商值 C(x): 主观阵营估值 + 装备/负伤乘数 + 士气传染 + 历史击杀与伤亡"]
        Modifiers["特殊修正: Panicked 队友倒戈计入敌方 + 玩家激进/龟缩反向调节 + 防守区越界扣减"]
        Calc --> SquadConf["个体五档信心 -> 小队均值 (向 Neutral 取整)"]
        Modifiers --> SquadConf
    end

    subgraph FrontSys["3. 动态前线引擎 (Frontline)"]
        Spatial["敌方聚类识包抄(限时忽略) + 己方包抄留幽灵(Ghost) + 掩体槽位锁死 + 大本营背向偏置"]
        Smooth["死区阈值过滤 + 自适应滑动窗口平滑 (微变防抖 / 剧变快转)"]
        Spatial --> Geom["前线基线 + 宽度 + 中立禁入区(Close/Far) + 敌控区 + 纵向通道(Lanes)"]
        Smooth --> Geom
    end

    SquadTopo --> ConfSys
    SquadTopo --> FrontSys
    SquadConf --> States["小队四大战术状态"]
    Geom --> States

    States --> S1["成员越界 -> Forming Up (在位架枪掩护，失位归列)"]
    States --> S2["Neutral -> Normal Combat (各居 Lane 随前线推拉)"]
    States --> S3["<= Worried -> Retreating (前排/无掩体半数先退，交替掩护)"]
    States --> S4[">= Confident -> Pressing Attack (后排交替前压 + 边缘队员两翼包抄)"]
```

- **单链连通动态组队**：每个合格 AI 必属某小队（含单人小队）。同阵营合格 AI 只要与队内**至少一名成员**在最大距离内即合并入队（允许一字长蛇排开而不散）；若小队可拆为两个彼此完全超距的子集，则自动分裂为两支小队。

---

### 3. 核心数学模型与空间几何算法精讲

#### （1）信心计算公式（Formula 1）与士气动力学
个体 $x$ 计算感知友方与敌方总实力的商值 $C(x)$，再按阈值映射为五档离散信心（**`panicked` 恐慌、`worried` 担忧、`neutral` 中立、`confident` 自信、`heroic` 英勇**），小队信心取成员均值并**向 `neutral` 舍入**：

$$C(x) = \frac{s_x + \sum_{f \in F} c_f s_f + \sum_{k \in K} s_k}{\sum_{e \in E} c_e s_e + \sum_{l \in L} s_l}$$

1. **防自指放大（$s_x$ 不乘 $c_x$）**：基础实力取决于**观察者阵营对目标阵营的主观估值**（若两阵营互轻视对方，开局双方均高信心），再乘护甲、武器致命度及负伤/被压制系数得 $s_i$。**自身 $s_x$ 不乘信心系数**，确保信心纯粹反映客观战局。
2. **士气传染与恐慌“倒戈惩罚”**：友军 $F$（含非本队盟友）与敌军 $E$ 均乘上各自的信心系数 $c_i$，实现高信心悍将振奋全队、敌军动摇助长我方威风的正反馈。一旦队友陷入最低档 `panicked`，**其实力不仅从分子移除，反而直接加进分母（敌方实力）！** 强者恐慌对全队的崩溃冲击尤为致命。
3. **战损记忆与长周期衰减**：本队击杀 $K$ 加分子，阵亡 $L$ 加分母；战后依然保留并按**远长于单场战斗的时间尺度缓慢衰减**——残兵败将短期内再遇同等敌人会未战先怯，若玩家脱离战斗很久再回来则小队已重整旗鼓。
4. **快速收敛与无超调保证**：虽然队友信心彼此依赖，但晋升 `heroic` 的阈值严格高于 `confident` 的信心乘数（全员刚达 `confident` 绝不会自激升入 `heroic`），且数学上无超调可能，即便敌队凭空突袭也能在数次迭代内稳定收敛（无敌人时不计算，无除零风险）。
5. **对玩家的“反向动态迎合”**：为奖励积极进攻的玩家，若玩家原地不动或龟缩掩体，AI 信心随时间持续飙升并主动压上；若玩家猛冲、近战，甚至**玩家辅助瞄准锁定了该 AI**，AI 信心即下降退让（如故意让玩家包抄得手以正反馈战术走位）。

#### （2）前线（Frontline）五大几何要素与四大战术状态
- **方向与宽度**：方向由合格友军重心指向合格敌军重心；宽度取 $\max(\text{最远两敌投影间距}+2\times\text{边距},\ \text{全员按最小间距并排总宽})$，敌散我散、敌聚我拢。
- **中立禁入区（Neutral Area）与敌控区**：从最近敌人逆战斗方向往回延伸出友军禁入带（近端边界即**前线基线**）。默认 **`Close` 模式**固定纵深，敌退我追、敌进我退；**`Far` 模式**拉长至最近友军脚下以锁死推进、原地固守。中立区远端至最远敌人身后固定距离的包围盒即为**敌控区**。
- **纵向战斗通道（Lanes）**：将前线宽度按人数均分并向后延伸至各成员最大允许交战射程，按**全员总移动距离最小化**指派。成员在各自 Lane 内找掩体，避免扎堆挡枪线。
- **波次进退与留缺口包抄**：越界先 `Forming Up` 集结；`neutral` 时 `Normal Combat` 维持射程；$\le$ `worried` 时**波次撤退**——离前线最近或无掩体的半数先作短距后撤，另半数架枪掩护（队伍拉散时会连续挑最前排后撤直至聚拢）；$\ge$ `confident` 时**压制推进**——最远后排先交替前压，压近后挑**离前线中心最远的外侧队员**就近绕向敌控区左/右侧包抄（可双翼齐包，但**铁律是永远留出敌军正后方缺口**允许其撤退以保持动态拉锯）。

---

### 4. 实战避坑指南与大师级工程巧思

1. **剔除异类兵种 + 掩体槽位坐标锁死**：高台死守的**狙击手（Snipers）**会拖死前线移动，无视敌我空间猛冲的**冲锋怪（Rushers）**会搅乱双方重心，二者一律不入队、不计入前线。掩体后 AI 探身开火迈出的一小步足以令前线微移、害边缘队友站位失效，故**掩体中 AI 一律锁定使用 `Cover Slot` 静态坐标**。
2. **死区阈值 + 自适应滑动窗口平滑**：位置或角度变化超阈值才更新，并用滑动窗口限制每秒最大变化率以滤除高频抖动；同时**插值速率随新旧偏差幅度动态放大**，确保敌军冲到背后时前线能瞬间 180° 翻转。
3. **“求好看而非最优”的限时被包抄 + 空间聚类识包抄**：若不忽略包抄者，前线实时退避会导致包抄永远无法成功。系统故意忽略敌我包抄者并给敌方包抄者打时间戳，**允许小队被包抄爽打一段时间**，超时后再纳入重心触发转阵。面对多敌队混战时，对所有敌人做**简单聚类**：最大簇 + 达最大簇一定比例的大簇 + 暂定前线后方的簇全部计入敌方重心，仅剩余侧翼孤立小簇标为 `Flanker`——既容许单兵/玩家绕侧，又绝不会漏防侧翼刷出的大批敌军援军。
4. **幽灵锚点（Ghosts）防己方包抄自旋**：己方边缘队员脱离前线去包抄时，若直接将其从重心剔除会导致友军重心骤偏、前线无故平移旋转（图 8）。解法是在其原位留一枚静态 **Ghost** 代为参与重心计算（图 9），直至其归队/阵亡/离队或前线发生超阈值偏移时清除。
5. **高速移动玩家“只射不追”特判**：玩家是唯一敌人时，玩家坐标即敌方重心。为防玩家高速跑动溜得 AI 不停换掩体挨打，检测到玩家移速超阈值时 **AI 冻结重定位、原地集火射击**（玩家跑射极难而 AI 打移动靶很准，瞬间逼玩家停步找掩体）。
6. **三大关卡软标记（把脚本意图化为信心与重心）**：
   - **防守区（`Defend Zones`）**：跨出领地后按绑定强度每秒扣 `Confidence`，信心跌至 `neutral` 停追、跌至 `worried` 偏置撤回领地；回区后**惩罚随时间缓慢消退而非秒清**，根治边界“溜溜球往复抽搐（Yo-yoing）”。
   - **大本营区（`Home Areas`）**：按距离权重将友军重心替换为大本营中心，使前线始终背靠大本营（旋转角严控 $< 90^\circ$）；若敌人插到大本营与小队之间，**前线反转指向大本营、禁绝撤退并允许 `neutral` 信心强攻突围**；退入大本营内同样死战不退。
   - **工事区（`Fortification Zones`）**：由**强制具方向性（严禁 360° 覆盖全图）**的 `Kill Zone` 与分离的 `Fortification Area` 组成；仅当目标落入杀伤区时脱离小队进驻工事，敌人贴近越过杀伤区即自动弃守，比硬写脚本安全可靠得多。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Squad** | 小队（战术协同实体） | 负责统筹群体战术目标、角色分配与前线空间计算的独立高层 AI 实体，由同阵营邻近有效个体动态合并或分裂而成 |
| **Role (Sub-behavior Package)** | 小队角色（子行为包） | 由小队指派给成员的一整套独立子行为模块，直接挂载于个体行为层级的预设插槽中，可被更高优先级个体行为随时接管 |
| **Confidence / Confidence System** | 信心值 / 信心系统 | 度量 AI 认为己方在当前遭遇战中获胜概率的核心指标，分 `panicked`、`worried`、`neutral`、`confident`、`heroic` 五档 |
| **Cascading Cover Invalidation** | 级联掩体失效 | 敌我混杂导致一名 AI 掩体失效换位时连带破坏他人掩体，引发多米诺骨牌式全员频繁换位乱跑的恶性现象 |
| **Frontline** | 前线（动态战术阵线） | 描述小队与敌军空间关系的几何结构，包含战斗方向、最近推进基线、宽度、中立禁入区与敌控区五大要素 |
| **Center of Gravity** | 重心（几何质心） | 所有合格友军位置均值（友方重心）或合格敌军位置均值（敌方重心），二者连线决定前线的基准朝向 |
| **Neutral Area (Close / Far Mode)** | 中立区（近距 / 远距模式） | 敌军前方严禁小队成员踏入的隔离缓冲带；`Close` 模式深度固定随敌进退，`Far` 模式延伸至最近友军以锁死推进 |
| **Enemy Controlled Area** | 敌控区（敌方控制区域） | 从中立区远端延伸至最远敌人身后固定距离的包围盒，主要用于确定侧翼包抄（Flanking）的目标搜寻区域 |
| **Lanes** | 战斗通道（纵向分路） | 将前线宽度按成员数均分并向后延伸至各自最大交战距离的矩形分区，防止队友扎堆互相遮挡射界 |
| **Forming Up** | 集结整队 | 当一名或多名非包抄成员处于前线前方（失位）时，在位队友架枪掩护、失位队友撤回前线后方列阵的状态 |
| **Flanker / Flanking** | 包抄者 / 侧翼包抄 | 高信心压制推进阶段，由前线最外侧成员绕向敌控区左/右侧打击敌军侧翼的战术行为（计算前线时限时忽略） |
| **Adaptive Update Rate** | 自适应更新速率 | 前线采用滑动窗口均值平滑微幅抖动，同时根据新旧状态偏差幅度动态加快大角度剧变（如敌军绕后）响应速度的机制 |
| **Ghost** | 幽灵锚点 | 己方包抄成员离开前线时在原位留下的静态虚拟坐标点，代替本体参与友军重心计算以防前线发生意外偏移和旋转 |
| **Defend Zone & Binding Strength** | 防守区与绑定强度 | 关卡设计师划定的 AI 作战领地；越界后按“绑定强度”持续扣减信心值以软性约束追击距离与停留时长 |
| **Home Area** | 大本营区 | 标识小队核心守护目标的区域；使前线始终背靠该区（撤退必向其靠拢），退路被断时反转前线死战突围 |
| **Fortification Zone (Kill Zone / Fortification Area)** | 工事区（杀伤区 / 工事驻守区） | 由具备方向性限制的“杀伤检测体（Kill Zone）”与“工事战位（Fortification Area）”组成的关卡战术强点标记 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 1–16 页，共 9 节、1 个核心数学公式、10 张原书插图）保持 **100% 逐段、逐公式、逐列表、逐图 1:1 严格对应**，零删减、零合并、零省略。英文原文置于引用块中，紧随其后为精准流畅的工业级中文译文。

---

### 1 Introduction ｜ 1 引言

> Coordinating groups of AI-controlled characters in combat is a hard problem, made harder still in an open-world game where the enemy can come from any direction at any time. Solving this problem requires solving several more fundamental problems: deciding what the group wants to achieve, identifying the best member for each required role, finding the best position for members relative to both enemies and friends, and creating directionality and focus for the engagement. All these decisions need to be taken in a timely manner, and the group and its members must be reactive to the swiftly changing dynamics of combat. This chapter explores the solution used in Sony’s *Days Gone* and how two comparatively simple ideas, modelling a frontline and modelling the confidence of the individual group members, were used to solve the problem of group coordination.

在战斗中协调成群的 AI 角色本就是一道难题，而在敌人随时可能从任意方向袭来的开放世界游戏中，这一难题更是难上加难。要解决它，必须先攻克几个更基础的子问题：决定团队当前想要达成什么战术目标、为每个所需角色挑出最合适的成员、为每名成员找到相对于敌友双方的最佳站位，以及为整场交战建立清晰的方向感与焦点。所有这些决策都必须及时做出，且团队及其成员必须对瞬息万变的战场态势保持高度响应。本章将深入剖析索尼旗下《往日不再》（*Days Gone*）所采用的解决方案，探讨我们如何运用两个相对简洁的核心理念——**对“前线（Frontline）”进行建模**，以及**对“团队成员个体信心（Confidence）”进行建模**——来圆满解决群体战术协同难题。

---

### 2 Overview and High-Level Organization ｜ 2 概览与高层组织架构

> The world of *Days Gone* is a brutal one, where a virus has turned the majority of the world’s population into rabid creatures called “Freakers”. Society has broken down and the few remaining survivors have split into various factions, hostile to each other and the player. These survivors take no chances and will attack on sight when they encounter any strangers, which results in desperate struggles. When this happens, multiple AIs must coordinate and fight as a unit to create convincing gun battles.

《往日不再》的世界残酷无情：一场病毒危机将世上绝大多数人口变成了名为“暴走者（Freakers）”的狂暴生物。人类社会彻底崩塌，仅存的少数幸存者分裂成形形色色的派系，彼此敌视，也同样敌视玩家。这些幸存者绝不心存侥幸，一旦撞见任何陌生人就会格杀勿论，由此引发生死搏杀。每当交火爆发时，多名 AI 必须作为一个整体协同作战，才能呈现出令人信服的激烈枪战。

#### 2.1 Decision Making and Responsibility ｜ 2.1 决策制定与职责划分

> In *Days Gone*, the responsibility for taking decisions regarding coordination is divided between the individual characters and the group, which is referred to as a “Squad”. Squads are themselves full AI entities whose primary purpose is coordination. A Squad decides what its members collectively are trying to achieve at any given moment, which role each member will be assigned, and the general location where those roles are to be executed. While at the individual level, each member is responsible for executing its assigned role, they also have the freedom to choose not to perform the role if they decide that the current situation warrants a higher priority behavior instead.

在《往日不再》中，战术协同的决策职责由角色个体与团队共同分担，这个团队在系统中被称为**“小队（Squad）”**。小队本身就是完整的 AI 实体，其首要职责便是统筹协同。小队负责决定其成员在任意时刻想要集体达成的目标、每名成员将被分配何种角色（role），以及执行这些角色的大致空间区域。而在个体层面上，每名成员虽然负责具体执行分派给自己的角色，但如果个体判断当前局势需要优先执行更高优先级的行为，它们也拥有暂时放弃执行小队角色的自由。

> A Squad-assigned role in *Days Gone* is a package containing an entire sub-behavior that is slotted in at a predetermined point in the normal behavior hierarchy of the individual AI. This means that higher priority behaviors naturally take precedence over the role. It also means that when creating a new role, there is no need to modify our existing behaviors, we just create the behavior needed for the new role.

在《往日不再》里，小队指派的角色是一个封装了完整子行为的模块包（package），它会被直接挂载到个体 AI 常规行为层级树中的预设插槽位置上。这种设计意味着个体更高优先级的行为会天然优先于小队角色执行；同时也意味着，当我们需要新增一种小队角色时，完全不需要修改任何现有的个体行为逻辑，只需为这个新角色编写对应的独立子行为即可。

> The Squad’s decisions are driven by how likely its Squad members feel that their side is winning the current encounter. This value is called Confidence, and when it goes up, the Squad will take to the offensive, and when it drops, the Squad will be put on the defensive. The decisions of the individual AIs are also frequently affected by their Confidence values.

小队层面的决策由“小队成员认为己方在当前遭遇战中获胜的可能性有多大”所驱动。这一数值被称为**信心值（Confidence）**：当信心值上升时，小队会转入攻势；当信心值下跌时，小队则会转入守势。与此同时，个体 AI 的诸多行为决策也同样频繁受到各自信心值的影响。

#### 2.2 Squad Creation and Assignment ｜ 2.2 小队的动态创建与成员指派

> Squads in *Days Gone* are dynamically created. Every individual AI that is valid as a Squad member, is assigned to a Squad, even if that results in a Squad of one. To be a valid Squad member, the unit needs to be of a type that uses Squads, and it cannot be performing a scripted behavior or otherwise be unable to act freely. Two valid AIs of the same faction, within a maximum distance of each other, are on the same Squad. If those units belonged to different Squads, those two Squads are merged into one. Note that the AI does not need to be within distance of all its Squad’s members, just one. This allows Squads to be strung out in a line without breaking up. If two subgroups can be created from a Squad in which no member of one subgroup is within the maximum distance of any member of the other subgroup, that Squad will be split in two.

《往日不再》中的小队是动态创建的。每一个具备小队成员资格的个体 AI 都会被指派到一个小队中——哪怕这会形成一支只有 1 名成员的单人小队。要成为合格的小队成员，该单位首先必须属于使用小队机制的 AI 类型，其次它当前不能正在执行脚本化行为（scripted behavior），也不能处于其他无法自由行动的状态。属于同一阵营、且彼此间距不超过最大距离阈值的两名合格 AI 会被归入同一支小队；如果这两个单位原本分属不同的小队，那么这两支小队就会合并（merge）为一支。请注意，一名 AI **并不需要**与队内的所有成员都保持在最大距离阈值之内，只需与其中**至少一名成员**在距离阈值内即可。这使得小队成员即便沿战线一字排开拉得很长，也不会导致队伍解散。反之，如果一支小队能够被划分为两个子群组，且其中一个子群组的任何成员与另一个子群组的所有成员之间的距离都超过了最大阈值，那么该小队就会一分为二（split）。

![Figure 1: Squad creation, merging, and splitting](../images/14-fig1.png)
*图 1：(a) 中的所有单位彼此都在有效距离阈值之内，因此同属一支小队。在 (b) 中，白色小队的一名单位进入了黑色小队一名单位的有效距离范围内，两支小队随即合并。在 (c) 中，黑色单位偏离小队其余成员（白色单位）太远，原小队将被拆分为两支新小队。（虚线圆圈表示单链连通的最大距离半径。）*

> During the game, Squads will often merge as AIs spawned apart are drawn into the same battle, or occasionally be broken up by the terrain or the actions of enemies. Scripting can also interfere with the makeup of Squad by spawning new AIs, starting scripted behaviors, or otherwise making an AI ineligible to remain with its Squad.

在游戏运行过程中，刷新在不同位置的 AI 常常会因卷入同一场战斗而使各自的小队合流，有时也会因地形阻隔或敌人的穿插行动而被迫拆散。此外，关卡脚本也会影响小队的构成——例如刷出新的 AI、启动一段脚本演出行为，或是以其他方式令某名 AI 失去继续留在原小队中的资格。

---

### 3 The Confidence System ｜ 3 信心系统

> The Confidence System of *Days Gone* is central to its AI, and most decisions made by the Squad, and many made by individual Squad members, are directly driven by Confidence. Confidence expresses how confident a given AI is that its side will prevail in the current encounter. Confidence is dynamically calculated, and is affected by several different factors which changes with the fortunes of the AI and its allies. There are five levels of Confidence: *panicked*, *worried*, *neutral*, *confident*, and *heroic*.

信心系统（Confidence System）是《往日不再》AI 架构的核心中枢：小队做出的绝大多数战术决策，以及小队成员个体做出的许多行为决策，都直接由信心值驱动。信心值表达了一名特定 AI 对己方在当前遭遇战中取胜有多大把握。它是动态实时计算的，受多种不同因素共同影响，并随该 AI 及其盟友的战场境遇起伏而动态变化。信心值共划分为五个离散等级：**恐慌（`panicked`）**、**担忧（`worried`）**、**中立（`neutral`）**、**自信（`confident`）**以及**英勇（`heroic`）**。

> Squads do not have their own Confidence value, but instead rely on those of their members. The Squad’s Confidence is calculated as the average Confidence of its members, rounded towards neutral. For the Squad, the most important choices driven by Confidence are when to press the attack, hold its ground, or retreat, though it also affects how the Squad deals with other situations, like losing contact with the enemy.

小队自身并不维护独立的信心值，而是依托于其成员的信心值。**小队的整体信心值由其所有成员信心值的平均值计算得出，并向“中立（`neutral`）”方向取整。** 对于小队而言，由信心值驱动的最核心抉择是何时压制猛攻（press the attack）、何时固守阵地（hold its ground）以及何时撤退（retreat）；此外，它还会影响小队处理其他战术局面的方式，例如与敌人失去接触后的应对策略。

#### 3.1 Calculating Confidence ｜ 3.1 信心值的计算

> To calculate Confidence of an AI, first the quotient between the perceived strength of the friendly side and that of the enemy side is calculated. The quotient is then compared against predetermined thresholds to determine the effective Confidence of the AI.

要计算某名 AI 的信心值，首先要算出其**感知到的友方实力**与**感知到的敌方实力**之间的商值（quotient）。随后将该商值与一组预设阈值进行比较，从而确定该 AI 当前实际生效的信心等级。

> Formula 1

**公式 1（个体信心商值计算公式）**：

$$C(x) = \frac{s_x + \sum_{f \in F} c_f s_f + \sum_{k \in K} s_k}{\sum_{e \in E} c_e s_e + \sum_{l \in L} s_l}$$

> Formula 1 is a simplified outline of how Confidence is calculated for AI $x$. $E$ is the enemies of which $x$ is aware, $F$ is the friendlies (this can include allied units who are not part of $x$’s Squad), $K$ is the enemies killed by $x$’s Squad, $L$ are the friends lost, $s_i$ is the modified strength of unit $i$, and $c_i$ is the Confidence-based modifier. Note that there is no Confidence modifier for the character $x$, whose Confidence is being calculated. This is so that the character is not influenced by its own Confidence, but rather its Confidence is a reflection of how it sees its current situation.

公式 1 展示了计算 AI 个体 $x$ 信心值的简化框架。其中，$E$ 是 $x$ 当前感知到的所有敌人集合，$F$ 是感知到的友军集合（可以包含不属于 $x$ 所在小队的其他友方盟军单位），$K$ 是被 $x$ 所在小队击杀的敌人集合，$L$ 是己方折损阵亡的同伴集合，$s_i$ 是单位 $i$ 经状态修正后的实力值，而 $c_i$ 则是基于单位 $i$ 当前信心等级的修正系数。**请特别注意：正在被计算信心值的角色 $x$ 本身（即分子第一项 $s_x$）并没有乘以信心修正系数。** 这样设计的目的是防止角色受到自身既有信心值的循环干扰，确保计算出的信心值纯粹反映它对当前客观战局态势的评估。

> A unit’s base strength is determined by how the faction of the AI viewing it values that unit’s faction. This means that two factions can have different evaluations of the same character’s strength. For instance, two factions could consider the other to be inferior to themselves, resulting in both sides having high Confidence. Multipliers modify the base strength based on the character’s armor, how deadly a weapon the character carries, and whether the character is wounded or suppressed. When an AI is evaluating the strength of its friends and enemies, their Confidence is also taken into consideration. A confident ally boosts your own Confidence more than a worried one, and their strength is modified based on their Confidence. This has a self-reinforcing effect allowing a few confident characters to rally their Squad, while a few characters losing Confidence has the opposite effect, causing their allies to lose Confidence as well. Conversely, seeing your enemy falter will boost your own Confidence, while enemies that are confident in their imminent victory will make you think twice.

一个单位的基础实力（base strength），取决于**观察者所属阵营对目标所属阵营的主观实力评估**。这意味着，两个不同的阵营对同一个角色实力的评估完全可以不同。举例来说，交战双方阵营可能都认为对方比自己低劣，从而导致开战时双方都拥有很高的初始信心。在此基础上，系统会根据角色穿戴的护甲、所持武器的致命程度，以及该角色是否受伤或正遭到火力压制，通过乘数对基础实力进行修正（得出 $s_i$）。当一名 AI 评估友军与敌军的实力时，对方的信心等级同样会被纳入考量（即乘以 $c_i$）：一名充满自信的盟友比一名忧心忡忡的盟友更能提振你的信心，因为他们的实力会根据其信心等级得到加成或折减。这会产生一种**自我强化的正反馈效应（self-reinforcing effect）**：少数几名信心高昂的角色足以振奋并带动整支小队；反之，几名丧失信心的角色也会产生负向传染，拖累盟友跟着丧失信心。同理，看到敌人动摇退缩会大幅提振己方信心，而面对一群坚信胜利在望、气势汹汹的敌人，则会让你方在进攻前三思而后行。

> A *panic* Confidence level is particularly infectious and will often spread to the entire Squad, causing it to break, unless the rest of the Squad has very high Confidence to counteract the penalty from their panicked comrade. To achieve this, a panicked character’s strength is not added to their own side’s strength, but rather to their enemy’s. This further boosts the enemy’s Confidence advantage, with stronger units having a correspondingly more severe impact.

**“恐慌（`panic`）”级别的信心具有极强的传染性**，往往会迅速蔓延至整支小队并导致全队溃散——除非队内其余成员拥有极高的信心，才足以抵消这名恐慌同伴带来的负面惩罚。为了在数学上实现这一效果，**陷入恐慌的角色的实力不仅不会被计入己方总实力（分子），反而会被直接加到敌方总实力（分母）一侧！** 这一机制进一步放大了敌方的信心优势，而且陷入恐慌的单位自身实力越强，对己方阵营造成的士气冲击就越惨重。

> In addition to the individual strengths of the member, the strength of the enemies killed by the Squad is added to the friendly strength, while the Squad’s casualties are added to the enemy’s strength. If both sides trade blow for blow, these numbers will cancel each other out, while lopsided casualties will reinforce the winning side, and undermine the losing side. The kills and casualties also stay with the Squad after combat, so for example, if a Squad encounters an enemy soon after it has been dealt serious casualties, the members of that Squad may have a low Confidence even if they are evenly matched with the new enemy. Both the effects of kills and casualties wane over time to prevent Squads from being permanently suppressed, but on a timescale much longer than a normal combat encounter. This allows Squads to recover if, for instance, they fight the player and the player breaks off the encounter, only to return later.

除了现存成员的个体实力外，被小队击杀的敌人实力总和（$\sum s_k$）会被累加到友方实力中，而小队遭受的伤亡实力总和（$\sum s_l$）则会被累加到敌方实力中。如果交战双方你来我往、战损相当，这两项数值就会相互抵消；而一边倒的伤亡则会进一步强化占优方的气势、瓦解劣势方的斗志。此外，**击杀与伤亡记录在战斗结束后仍会继续保留在小队身上**——例如，一支刚刚遭受惨重伤亡的小队如果在不久后又撞见了新敌人，即便双方账面实力旗鼓相当，这支残部小队的成员从一开始就可能士气低落。为了防止受挫小队永远处于被压制的萎靡状态，击杀与伤亡的影响都会随时间推移而逐渐消退（wane over time），但其衰减的时间尺度远长于一场常规战斗的持续时间。这样一来，假如小队与玩家交火后玩家主动脱离了战斗、隔了一段较长时间才杀回马枪，小队就能在这段空档期里重整旗鼓、恢复信心。

#### 3.2 Characteristics of the Confidence Calculation ｜ 3.2 信心计算的数学特性

> The formula for Confidence might initially appear unstable as the value of an individual AI’s Confidence is dependent on the Confidence of all its Squad mates, which in turn are dependent on that individual’s Confidence. This is not the case, and even in situations where an enemy Squad appears out of nowhere, Confidence converges quickly to a final, stable value after only a few updates.

初看之下，信心计算公式似乎存在不稳定的风险——因为每名个体 AI 的信心值都依赖于其所有队友的信心值，而队友们的信心值反过来又依赖于该个体的信心值。但实际情况并非如此：哪怕遇到整支敌军小队凭空突然现身的极端情况，全员的信心值也能在**仅仅几次迭代更新之后，迅速收敛到一个最终的稳定值**。

> For an AI to move from *confident* to *heroic* Confidence, the result from the Confidence calculation needs to exceed a corresponding threshold. This threshold is set higher than the Confidence-based multiplier for *confident*, meaning that even if all Squad members just barely reaches *confident*, they will not automatically become *heroic*. Also, Confidence cannot overshoot the Confidence an AI will eventually reach, assuming all inputs stay the same. The only way for Confidence to overshoot would be if the calculation resulted in a value that is higher than the final value, and that could only happen if some other Squad member’s Confidence has already overshot.

要让一名 AI 从“自信（`confident`）”跃升至“英勇（`heroic`）”，信心公式算出的商值必须超过对应的晋升阈值。而我们在设计参数时，将该阈值设定得**严格高于**“自信”等级所对应的信心乘数（$c_{\text{confident}}$）——这意味着，即便小队所有成员都刚好勉强达到“自信”等级，他们也绝不会因为彼此的信心加成而自动滚雪球晋升为“英勇”。此外，在所有外部输入保持不变的前提下，计算过程中的信心值**绝不会超调（overshoot）**越过该 AI 最终收敛达到的稳态信心等级。因为某名 AI 发生超调的唯一前提是计算出了一个高于最终稳态的值，而这只有在队内其他某名成员已经率先发生超调时才可能出现（既然无人能率先超调，全队就绝无超调可能）。

> Confidence is never calculated if there is no enemy present, so there is no risk for a division by zero. There is no upper limit to how large the value the calculation produces can become, nor how close to zero it can get. Since the value is translated into Confidence, the result will top out at *heroic*, or bottom out at *panicked* regardless of how far the value exceeds the threshold.

当周围没有任何敌人存在时，系统根本不会执行信心计算，因此完全不存在除以零的风险。公式算出的原始商值在数值上没有上限，也可以无限趋近于零；但由于该商值最终会被映射转换为离散的信心等级，因此无论原始数值超出阈值多远，最终结果最高只会封顶于“英勇（`heroic`）”，最低也只会触底于“恐慌（`panicked`）”。

#### 3.3 The Player and Confidence ｜ 3.3 玩家行为对信心值的影响

> Using the above calculations, the AI’s initial Confidence in an encounter is usually a good indication of how it will end. Sometimes, a lucky grenade, or beneficial terrain can turn the tide, but more often than not, the side with lower Confidence will be losing and consequently see its Confidence erode further, while the opposing side will see its Confidence increase as a result of their success. Generally, this plays out well, and is the desired effect in *Days Gone*. When the AI engages the player, however, a more dynamic system is desired, and thus the player has additional factors that affect the AI’s Confidence.

采用上述计算机制时，AI 在一场遭遇战开局时的初始信心通常就能很好地预示战局的最终走向。固然有时候一颗走运的手雷或有利地形能够扭转乾坤，但十有八九，初始信心较低的一方会落入下风，进而因战损导致信心进一步瓦解；而占优的一方则会随着战果扩大愈战愈勇。在 AI 与 AI 之间的阵营混战中，这种表现非常出色，也正是《往日不再》所期望呈现的真实感。然而，**当 AI 的交战对象变成玩家时，我们需要一套更具动态博弈感的系统**，因此玩家身上带有一系列额外影响 AI 信心值的专属修正因子。

> When the player interacts with the AI, the desire is for the AI to act more passively against an aggressive player, and likewise more aggressively against a passive player. Allowing the player to take the initiative rewards an active playstyle that interacts more with the game and gives the player’s actions greater impact. For instance, if the player attempts to flank the AI, the AI will often let that happen to give the player a small win, and therefore encourage tactical movement on the player’s side. On the other hand, if the player remains passive, the AI will try to pressure the player into action. The differences in playstyle affect the AI’s Confidence in addition to the normal calculation. A stationary player will cause the AI’s Confidence to build over time, and even faster if the player is hunkering down in cover. If the player is charging the AI, using melee attacks, or if the AI is the player’s aim assist target, the AI’s Confidence will instead drop.

当玩家与 AI 交锋时，我们的核心设计诉求是：**面对打法激进的玩家，AI 表现得更加被动退让；而面对打法消极保守的玩家，AI 则表现得更加激进压迫。** 把战场主动权让渡给积极进攻的玩家，能够有效奖励高频互动的活跃玩法，让玩家的每一次战术操作都能收获更强烈的反馈与影响力。举例来说，如果玩家尝试包抄 AI 的侧翼，AI 往往会故意“放水”让包抄得手，给玩家一次战术上的小胜利，以此鼓励玩家多做战术走位；反过来，如果玩家一直消极龟缩，AI 就会主动上前施压，逼迫玩家动起来。这种基于玩家打法风格的动态调节会叠加在常规信心计算之上：原地不动的玩家会让 AI 的信心值随时间推移不断累积，如果玩家一直缩在掩体里不出头，AI 信心飙升的速度还会更快；相反，如果玩家正朝着 AI 猛冲、挥舞近战武器攻击，甚至当该 AI 成为玩家辅助瞄准（aim assist）锁定的目标时，该 AI 的信心值就会随之下降。

---

### 4 The Frontline ｜ 4 前线（Frontline）设计

> Positioning individual members of a Squad, as well as deciding which member is the most suitable for a given role, requires some degree of spatial reasoning. As *Days Gone* is an open-world game, it is generally not possible to make a priori assumptions as to the direction from which an enemy attack will come. This leads to a more general, and hence difficult, problem compared to linear games, where scripting is a more tractable option given the limited decision space.

如何为小队中的每名成员安排站位，以及判断哪名成员最适合担纲某个特定角色，都需要一定程度的空间推理能力。由于《往日不再》是一款开放世界游戏，我们通常根本无法先验地假设敌人会从哪个方向发起进攻。与决策空间有限、可以通过铺设关卡脚本轻松应付的线性游戏相比，开放世界面临的是一个更加普适、因而也棘手得多的空间规划难题。

> For a combat scenario to present well, it is crucial that every character not only try to defeat the enemy, but also respect and avoid their enemies’ space unless a behavior specifically requires them to violate it. The key is to keep a distance to not only the enemy unit directly engaged, but to all enemies, while also not straying too far from your allies to maintain the integrity of friendly space. Having two sides intermixed also dramatically increases the risk of an AI’s cover being invalidated, which can lead to cascading cover invalidation if the first AI invalidates someone else’s cover while moving to a new cover, forcing that second AI out of cover, which continues the cycle.

要让一场枪战具备出色的观赏性与体验感，至关重要的是：每名角色不仅要努力击败敌人，还必须**尊重并避开敌方所占据的空间**（除非某个特殊战术行为明确要求它突入敌阵）。其中的关键在于，AI 不仅要与自己正在直接交火的那名敌人保持距离，还要与**所有敌人**保持距离，同时又不能偏离盟友太远，以此维护友方阵营空间的完整性。一旦任由敌我双方穿插混杂（intermixed），AI 掩体失效的风险就会急剧飙升，甚至引发灾难性的**“级联掩体失效（cascading cover invalidation）”**——第一名掩体失效的 AI 在跑向新掩体的途中破坏了另一名角色原本有效的掩体，迫使第二个 AI 也被迫离开掩体去抢新位置，如此恶性循环、没完没了。

> Additionally, intermixing makes it much harder to differentiate the units and their factions, or to discern who is winning and who is losing. This makes it difficult for the player to assess the situation and in particular assign meaning and intent to the AI’s actions, which will erode the player’s impression of the AI. More ordered combat also provides the player with more tactical options. Unlike in a general melee, clearly separated opposing sides allows for concepts like “flank” and “rear” to be readily identified. That gives the player the opportunity to, for instance, help shore up a weak flank, or attack the enemy in the rear.

此外，敌我混杂还会让玩家极难分辨场上单位及其所属阵营，也看不出究竟谁占上风、谁处劣势。这会导致玩家难以评估战场局势，尤其难以理解 AI 各种动作背后的意图与逻辑，进而严重损害玩家对游戏 AI 智能水准的评价。更有秩序的战斗同样能为玩家提供更丰富的战术选择：与乱成一锅粥的大混战不同，壁垒分明的对峙双方能让“侧翼（flank）”和“后方（rear）”这类战术空间概念一眼可辨，从而赋予玩家诸如“帮友军巩固薄弱侧翼”或“绕后突袭敌军背身”等高阶战术机会。

> To solve these problems, *Days Gone* uses a special construct called a “Frontline”. The Frontline describes the spatial relationship between a Squad and its enemies and is used to answer all spatial questions needed to coordinate the Squad.

为了彻底解决上述所有问题，《往日不再》引入了一种名为**“前线（Frontline）”**的专用空间构造。前线精确描述了一支小队与其敌人之间的空间拓扑关系，并被用来回答协调小队行动所需的一切空间几何问题。

---

### 5 Calculating the Frontline ｜ 5 前线的几何计算

> The information contained in the Frontline is used by the Squad to assign roles, and by the individual AI’s to perform their behaviors. Specifically, this information includes:
> 1. The identified direction of combat.
> 2. A line representing the closest the Squad members can be to the enemy (this creates and preserves separation between the two sides).
> 3. The width of the Frontline.
> 4. A Neutral Area that defines a space that is off-limits to the Squad, and it exists as a buffer in front of the area controlled by the enemy.
> 5. The area controlled by the enemy.
>
> Figure 2 shows an example of a Frontline with many of the above concepts illustrated.

前线中所包含的空间信息，既供小队实体用于分配战术角色，也供个体 AI 用于执行各自的具体行为。具体而言，前线包含以下五项核心信息：
1. **已识别的战斗方向（direction of combat）**。
2. **一条代表小队成员允许推进到离敌人最近极限位置的基线**（用以建立并维持交战双方的空间隔离）。
3. **前线的宽度（width of the Frontline）**。
4. **中立区（Neutral Area）**：定义了一块严禁小队成员踏入的禁区，作为横亘在敌控区前方的隔离缓冲带。
5. **敌控区（area controlled by the enemy，即敌方控制区域）**。

图 2 展示了一个典型的前线实例，直观呈现了上述多项核心几何概念。

![Figure 2: The anatomy of the Frontline](../images/14-fig2.png)
*图 2：前线的几何解剖结构。圆圈代表友军单位，方块代表敌军单位。粗黑线即为小队成员向敌方推进时允许抵达的最前缘基线（箭头指示战斗方向，粗黑线前方深色带为禁入的“中立区 Neutral Area”，再向前浅色框为“敌控区 Enemy controlled area”）。*

> The direction of the Frontline is determined by the direction between the Squad’s center of gravity to the enemy’s center of gravity. The centers of gravity are calculated as the average of the position of all eligible Squad members and enemies respectively (see below for what eligible means in this context).

前线的朝向，由**小队重心（center of gravity）指向敌军重心的方向向量**所决定。敌我双方的重心，分别通过对所有符合资格（eligible）的小队成员位置与敌军单位位置求算术平均值计算得出（关于此处“符合资格”的具体判定标准，详见后文第 7 节）。

> The width of the Frontline is used to determine how wide the Squad members may spread. This is calculated as the maximum of the distance between the two furthest enemies projected on the Frontline plus a fixed margin on either side, and the distance that you would get if you lined up all Squad members abreast separated by a minimum distance. This means that if the enemy is spread out, the Squad can spread out to meet them, but if the enemy is concentrated, the Squad will close ranks, while still ensuring that every member has enough room to maneuver (see Figure 3).

前线的宽度用于决定小队成员横向展开的最大跨度。它取以下两个数值中的**较大值（maximum）**：其一是**相距最远的两名敌人在前线方向垂直轴上的投影间距，再加上左右两侧各一段固定边距（margin）**；其二是**假设将所有小队成员按最小安全间隔并排站成一列所需的总宽度**。这意味着：如果敌军阵型分散，小队也会随之横向铺开迎敌；如果敌军抱团集中，小队则会收拢队形（close ranks），但依然能保证每名成员都留有充足的机动腾挪空间（见图 3）。

![Figure 3: Frontline width calculation in spread vs. concentrated enemy formations](../images/14-fig3.png)
*图 3：(a) 中由于敌军横向散得很开，前线宽度由敌军分布跨度决定；(b) 中由于敌军紧紧抱成一团，前线宽度则采用由小队成员人数决定的最小保底宽度。*

> The Neutral Area is the primary mechanism for separating the Squad from its enemies during combat. It extends from the closest enemy to the Squad against the direction of the Frontline and defines an area that no Squad member should ever enter. When a Squad member repositions, they may go up to the edge of the Neutral Area, but no further.

**中立区（Neutral Area）**是在战斗期间将小队与其敌人隔离开来的核心机制。它从距离小队最近的那名敌人所在位置起，逆着前线战斗方向往回延伸，划定出一片任何小队成员在常规情况下都绝不应踏足的禁区。当小队成员重新调整站位时，最多只能推进到中立区的边缘（即粗黑线），绝不允许越雷池一步。

> The Frontline can be operated in either “close” or “far” mode. In close mode, which is the standard, the depth of the Neutral Area is fixed. The depth is chosen so that a Squad member fighting an enemy over this distance does not look to be unreasonably close. In this mode, if the enemy moves away from the Squad, the Frontline and the Squad will be pulled along, and likewise if the enemy moves closer, the Squad will be pushed back.

前线可以在**“近距模式（close mode）”**或**“远距模式（far mode）”**下运行。在作为标准默认模式的**近距模式**下，中立区的纵深长度是固定的。这一纵深数值经过精心调校，以确保隔着这段距离与敌人交火的小队成员在视觉上不会显得离敌人近得离谱。在该模式下，如果敌人向后撤离，前线与小队就会像被牵引一样跟着向前推进；同理，如果敌人向前逼近，小队也会被前线推着向后退却。

> Far mode, on the other hand, is used to keep the Squad members in a specific place by extending the Neutral Area to prevent the Squad from advancing towards the enemy. This is used in situations when the Squad only wants to defend itself, or the area it occupies and is not interested in pursuing or attacking the enemy.

而另一方面，**远距模式**则用于将小队成员固定在特定区域内——它通过大幅拉长中立区的纵深，阻止小队向敌人方向推进。该模式适用于小队只想自卫或固守当前所占领地、而无意追击或主动进攻敌人的战术场景。

![Figure 4: Close (a) versus far (b) mode of the Frontline](../images/14-fig4.png)
*图 4：近距模式 (a) 与远距模式 (b) 的对比。在近距模式下，中立区从最近敌人处向回延伸一段固定距离；而在远距模式下，中立区一路延伸至距离敌人最近的那名友军脚下，从而阻止小队向敌人拉近距离。*

> The area controlled by the enemy is simply computed by creating a box starting from the far side of the Neutral Area and extending it a fixed distance past the enemy furthest from the Frontline. This area is primarily used during flanking (see below).

**敌控区（area controlled by the enemy）**的计算非常直观：从中立区靠近敌人的远端边界开始创建一个矩形包围盒，一直延伸到距离前线最远的那名敌人身后一段固定距离处即可。这片区域主要在执行侧翼包抄（flanking）时使用（详见下文）。

#### 5.1 Lanes ｜ 5.1 战斗通道（Lanes）

> In combat, Squad members need to avoid bunching up so that they do not get in each other’s line of fire. To achieve this, the Frontline is divided in to rectangular segments called “Lanes”, one for each Squad member. The Lanes are created by dividing the width of the Frontline with the number of Squad members, and then extending them backwards from the Frontline (see Figure 5). Squad members are each assigned a Lane in a manner that minimizes the overall distance the Squad members will have to move to get into their respective Lanes. The assigned Squad member also determines how far back its Lane will extend from the Frontline, as each individual has a maximum distance that they are allowed to be from the enemy they are engaging. Once assigned, an AI will try to find a good spot to fight from within its Lane if possible. Using the Lanes together with the Frontline causes the AI to naturally distribute along the front, and because they must stay behind the Frontline, the direction of combat is easy to read for the player.

在战斗中，小队成员必须避免扎堆拥挤，以免互相挡住队友的射界（line of fire）。为了实现这一点，前线被等分为若干条称为**“战斗通道（Lanes）”**的矩形分段，每名小队成员各占一条。生成通道的方法是：用前线总宽度除以小队成员人数，然后将每段从前线基线向正后方延伸出去（见图 5）。系统按照**“使全体小队成员进入各自通道所需移动的总距离最小化”**的原则，为每名成员指派专属通道。与此同时，被指派到某条通道的小队成员也决定了该通道从前线向后延伸的最大深度——因为不同个体（根据武器类型等配置）对所交战敌人都有各自允许的最大交战距离上限。指派完成后，只要条件允许，每名 AI 都会优先尝试在自己的专属通道内部寻找理想掩体与战斗点位。将战斗通道与前线结合使用，不仅能让 AI 沿着阵线正面自然均匀地铺开，而且由于全员都必须待在前线基线后方，整场战斗的对峙方向对玩家而言一目了然、极易判读。

![Figure 5: Lanes extending backwards from the Frontline](../images/14-fig5.png)
*图 5：从前线基线向后方延伸的多条纵向战斗通道（Lanes），每名小队成员各据一路，互不遮挡射界。*

---

### 6 Using the Frontline ｜ 6 基于前线的战术行为运用

> The purpose of creating the Frontline is to facilitate combat behaviors, to simplify their implementations, and to improve their observable quality. In *Days Gone*, Squads in combat are in one of four states with corresponding behaviors:
> 1. Forming up along the Frontline when one or more Squad members are out of position.
> 2. Engaged in normal combat, which means they try to maintain their desired distance to their enemy, but otherwise will not try to alter their position relative to the enemy. This is the default, and is used when Confidence is *neutral*.
> 3. Trying to disengage from the enemy and retreat. This is used when Confidence is *worried* or lower.
> 4. Trying to press the enemy by attacking aggressively. This is used when Confidence is *confident* or higher.

构建前线的根本目的，是为了支撑上层战斗行为、简化这些战术行为的代码实现，并显著提升它们在玩家眼中的表现品质。在《往日不再》中，处于战斗中的小队始终运行在以下四种状态之一，并执行相对应的群体战术行为：
1. **沿前线集结整队（Forming up）**：当一名或多名小队成员脱离既定阵位（越过前线）时触发。
2. **常规交战（Normal combat）**：成员各自努力与目标敌人维持理想的交战距离，但除此之外不会主动改变相对于敌军的推进或后撤态势。这是默认状态，在信心等级为**中立（`neutral`）**时采用。
3. **尝试脱离接触并撤退（Retreating）**：在信心等级处于**担忧（`worried`）或更低**时采用。
4. **激进猛攻、压制敌军（Pressing attack）**：在信心等级处于**自信（`confident`）或更高**时采用。

> For all these behaviors, finding the right place to position the Squad members is crucial. The Frontline is used to identify the best space for various behaviors, while other systems that evaluate positioning and covers are used to find the exact position for each Squad member.

对于上述每一种行为而言，为小队成员找到恰当的站位都至关重要。系统实行清晰的职责解耦：**前线系统负责划定各类战术行为的最佳宏观候选空间**，而底层的站位与掩体评估系统则负责在该空间内为每名小队成员选出精确的落脚点。

#### 6.1 Forming Up ｜ 6.1 集结整队（Forming Up）

> If one or more members of the Squad are not in position behind the Frontline (flankers are an exception, see below), the Squad must first form up. Squad members can be out of position when a Squad has just spotted an enemy and enters combat, but also frequently during combat. For example, members may find themselves out of position if new enemies or allies appear, if an AI has finished a role that moved it out of position, or if the enemy moves far enough triggering the Frontline to move accordingly.

只要小队中有一名或多名成员没有处于前线后方的有效阵位内（侧翼包抄者除外，详见下文），小队就必须优先执行集结整队（form up）。成员失位既可能发生在小队刚发现敌人、初入战斗的瞬间，在战斗进行过程中也同样屡见不鲜——例如，场上突然出现新的敌军或友军、某名 AI 刚刚结束了一项曾使其离开原阵位的特殊角色任务，又或者敌军移动了足够远的距离并触发前线随之大幅移动，都会导致部分成员发现自己身处阵线之外。

> While the Squad forms up on the Frontline, any member that is already in a good position will attack the enemy, trying to provide cover fire for the other members of the Squad and hold their positions. Members not in position will move to join the rest of the Squad by running straight towards the Frontline when safe, while otherwise moving from cover to cover and potentially firing at the enemy between moves.

在小队沿前线集结期间，所有已经处于前线后方良好阵位上的成员都会原地向敌军开火，坚守自身位置并尽力为其他归队队友提供火力掩护（cover fire）。而尚未归位的成员则会向大部队靠拢：在周边环境安全时直接快跑冲向前线后方；若面临敌方火力威胁，则在掩体之间交替跃进（moving from cover to cover），并视情况在转移间隙向敌人开火还击。

#### 6.2 Normal Combat ｜ 6.2 常规交战（Normal Combat）

> In normal combat, the Squad tries to maintain a good fighting distance to the enemy. The Squad’s members will take up positions behind the Frontline and the Squad will only move if the Frontline moves, which results in the Squad countering its enemy’s movements.

在常规交战状态下，小队致力于与敌军保持良好的交火距离。小队成员各自占据前线后方的战斗位置，只有当前线本身发生移动时，小队才会跟着调整站位——这在宏观表现上就形成了小队随敌军进退而相应反制拉锯的效果。

#### 6.3 Retreating ｜ 6.3 交替掩护撤退（Retreating）

> At times, the AI will be overwhelmed by their opponents and will try to retreat. When retreating, the AI uses the Frontline for deciding both the direction of retreat as well as which Squad members should retreat first and which should provide cover fire.

有时，AI 小队会被强大的对手打得招架不住，进而尝试撤退。撤退时，AI 同样利用前线来同时决定两件事：**往哪个方向撤退**，以及**安排哪些小队成员先行后撤、哪些成员留守提供掩护火力**。

> Determining the direction to retreat in is trivial with the Frontline. The Squad wants to retreat away from the enemy, which is the negative direction of combat. Each AI attempting to retreat searches for a new position to fight from that is directly away from the Frontline. Since a retreating AI is vulnerable, the distance they move is relatively short to reduce their exposure to enemy fire. AIs retreat in waves, with half of them moving back to a new cover, while the other half provides cover fire. The AIs that are closest to the Frontline, or who do not have valid cover, are chosen to move. Once a group of retreating members have moved, the process is repeated. As a result, a Squad that is grouped together will have its members retreating in alternating waves. A Squad whose members are spread out, however, may repeatedly pick the same members to retreat until the Squad coalesce.

有了前线之后，确定撤退方向变得轻而易举：小队想要远离敌人，自然就是沿着**战斗方向的反方向**撤退。每名准备后撤的 AI 都会沿着垂直背离前线的方向搜索新的战斗掩体。由于撤退途中的 AI 极易挨打，它们单次后撤的移动距离被控制得相对较短，以最大限度缩短暴露在敌方火力下的时间。**AI 采用分波次（in waves）撤退机制：每次安排一半成员后撤至新掩体，另一半成员原地架枪提供火力掩护。** 系统会优先挑选**当前距离前线最近**、或者**眼下没有有效掩体保护**的 AI 先行后撤。当这一批撤退成员到位后，上述挑选过程便会循环重复。其涌现出的精妙结果是：一支原本站位紧凑的小队，其成员会呈现出标准的“前后两组交替掩护后撤”；而一支纵深拉得很散的小队，则会连续多次挑出冲在最前面的那几名成员不断后撤，直到全队重新聚拢汇合（coalesce）为止。

> A Squad will retreat until an obstacle prevents it from moving any further, it regains its Confidence, or it loses contact with the enemy.

小队会持续按此规律后撤，直到遇到地形障碍退无可退、重新恢复了信心，或是彻底与敌人脱离接触为止。

![Figure 6: Squad retreating in waves with cover fire](../images/14-fig6.png)
*图 6：波次交替撤退示意图。更靠近前线的白色圆圈成员被选中先行向远离前线的后方候选区（灰色矩形）撤退，而位置靠后的深灰色圆圈成员则原地架枪（扇形射界）提供掩护火力。*

#### 6.4 Pressing Attack ｜ 6.4 压制推进与侧翼包抄（Pressing Attack）

> When a Squad is confident that it can beat its enemy, it will go on the offensive. First, the Squad will try to close the distance to the enemy. The process for advancing towards the enemy is much like the process for retreating but in reverse. Squad members that are farthest from the Frontline are chosen to advance, while the remaining AIs provide cover fire.

当小队确信自己能够击败敌人（信心达到 `confident` 或更高）时，便会主动发起攻势。第一步，小队会先设法拉近与敌人的距离。向敌军推进的流程与上述撤退流程高度相似，只是方向恰好反转：**系统优先挑选距离前线最远的后排成员向前跃进，而其余前排 AI 则原地提供掩护火力。**

> Once all Squad members are close enough to the enemy, some are selected to flank. The AIs furthest away from the center of the Frontline are the first chosen to flank in order to minimize movement. Flanking is done by finding a position either to the left or the right of the area controlled by the enemy, and the choice depends on which is the closest to the selected AI.

一旦全体小队成员都推进到了离敌人足够近的位置，系统就会从中选出部分成员去执行**侧翼包抄（flank）**。为了使包抄跑动距离最短，**距离前线横向中心最远的最外侧 AI 会被优先选中担当包抄手**。包抄的具体执行方式是：在“敌控区（enemy controlled area）”的左侧或右侧外部搜索一个理想的射击阵位，具体选左翼还是右翼取决于哪一侧离被选中的包抄 AI 更近。

> In *Days Gone*, there is nothing preventing flanking attempts on both sides of the enemy at the same time, but flankers always leave an opening at the rear to allow their enemies an opportunity to retreat, which allows for more dynamic combat.

在《往日不再》中，系统完全允许小队同时从敌军的左右两翼发起双侧钳形包抄；但**包抄者永远会在敌军正后方留出一个缺口**，给敌人留出撤退的生路，从而让整场战斗保持富有张力的动态进退节奏，而不是死板地围死。

![Figure 7: Flanking maneuver off the nearest side of the enemy controlled area](../images/14-fig7.png)
*图 7：侧翼包抄示意图。最外侧的白色圆圈成员被选为包抄手，它将前往距离自己最近的“敌控区”外侧区域（上方粗框 Area to find flanking position in）搜寻包抄战位，而正面的深灰色圆圈成员则留在前线后方正面牵制压制敌军。*

---

### 7 Frontline Intricacies ｜ 7 前线系统的工程细节与防抖巧思

> Since such a large portion of *Days Gone*’s AI’s behavior is driven by the Frontline, the quality of the Frontline greatly impacts the quality of the AI’s behavior. The basic concept of the Frontline is deceptively simple, but when put into practice, great care has to be taken with the calculation to get the best results.

由于《往日不再》中绝大部分的 AI 战斗行为都由前线直接驱动，前线计算的质量极大地决定了 AI 最终行为表现的优劣。前线的基础概念看似简单得令人掉以轻心（deceptively simple），但在真正投入实战落地时，必须在计算细节上倾注极高的工程匠心，才能打磨出最自然稳定的效果。

#### 7.1 The Problem with Change ｜ 7.1 频繁变动引发的稳定性难题

> AIs in *Days Gone* use the Frontline to determine the validity of their positions. Every time a position is invalidated, the AI is forced to find and move to a new position. A quickly and frequently changing Frontline can disrupt the AI, causing a lot of unnecessary movement, which in turn makes the AI not only look indecisive but spend all its time moving instead of fighting. Similarly, a Frontline that does not react to the enemy’s movement may leave the Squad in a vulnerable position, or cause it to lose contact with a retreating enemy. Thus, a large part of the code for updating the Frontline is devoted to ensuring that the Frontline updates in a way that creates realistic looking behavior.

《往日不再》中的 AI 依赖前线来判定自身当前站位是否合法有效。每当当前位置被判定为失效（invalidated）时，AI 就被迫重新搜索并跑向新位置。**一条快速且频繁抖动变化的前线会严重干扰 AI，引发大量毫无必要的折返跑动**——这不仅会让 AI 看起来犹豫不决、像无头苍蝇，更会让它们把所有时间都浪费在跑路上而不是开枪战斗。反之，一条对敌军移动反应迟钝的前线，又会让小队暴露在危险境地，或是跟丢正在撤退的敌人。因此，前线更新模块中相当大比例的代码，都是专门用来确保前线能以一种催生逼真战术行为的节奏平稳更新。

> *Days Gone* contains several different types of AIs, a number of which have unique behaviors that are not well-suited to be part of the Frontline. These includes snipers who, under normal circumstances, are confined to small sniper perches and are only expected to engage in very long-range combat. If they were added to the Frontline, their lack of mobility would prevent the Frontline from moving when needed. Other AI’s, called “rushers”, are armed with either melee- or short-range weapons, and try to rush their opponents to get close to them. If rushers were added to the Frontline, they would cause significant disruption both to their own Frontline, as well as those of their enemies due to their fast movement and disregard for their enemy’s space. Thus, these types of AIs are not added to Squads, and are ignored when the Frontline is calculated.

《往日不再》中包含多种不同类型的 AI 兵种，其中一些拥有特殊的行为模式，根本不适合纳入前线体系。例如**狙击手（snipers）**：正常情况下他们被限制在狭小的高处狙击点（sniper perches）内，设计预期是只在超远距离上交火；如果把狙击手算进前线，他们几乎为零的机动性就会像锚一样拖住友军重心，导致前线在需要推进或后撤时无法移动。另一类被称为**“冲锋者（rushers）”**的 AI 则装备着近战武器或短程枪械，一心只想猛冲贴脸肉搏；如果把冲锋者算进前线，他们极快的移动速度以及对敌方空间的完全无视，会对己方前线和敌方前线同时造成剧烈的破坏与拉扯。因此，**这两类特殊 AI 均不会被编入小队，在计算前线时也会被彻底忽略**。

> Another important technique that significantly reduces unnecessary movement is to prevent the Frontline from updating and moving in response to every little change in Squad member and enemy position. Instead, the Frontline only updates if the difference between either its current and new position or current and new direction is over a threshold value.

另一项能显著减少无谓跑动的重要技术，是阻止前线对小队成员及敌人位置的每一丝风吹草动都做出实时响应。取而代之的是设置死区阈值：**只有当前线的当前位置与新计算位置之差、或者当前朝向与新计算朝向之差超过预设阈值时，前线才会真正执行更新。**

> AI’s fighting from cover can also introduce small movements. The position used when attacking from cover often differs somewhat from the position used when hunkered down. For instance, an AI attacking from a high cover may need to take a step to the side to get a clear line of sight to its target. It may seem like a small change, but it could be enough to shift the Frontline so that an AI that was just on the edge ends up in an invalid position. For this reason, AI’s in cover are always considered to be in the position of their cover slot, regardless of their current action and position.

依托掩体作战的 AI 也会引入细微的坐标位移：从掩体探身射击时的实际骨骼位置，往往与缩在掩体后隐蔽时的位置略有偏差。举个例子，躲在高掩体后面的 AI 在开火时，可能需要向侧面迈出一步才能获得通向目标的清晰视线（line of sight）。这看似只是微不足道的一小步，却足以让重心带动前线发生微妙偏移，进而导致另一名原本刚好踩在合法边界边缘的队友瞬间落入非法区域而被迫换掩体！出于这一原因，**凡是处于掩体中的 AI，无论其当前正在做什么动作、实际物理坐标在哪，在计算前线时一律视为固定在其“掩体槽位（cover slot）”的静态坐标上。**

#### 7.2 Dealing with Flankers ｜ 7.2 包抄者的特殊处理与聚类识别

> Not only can certain types of AIs be disruptive to the Frontline, but AIs that would normally be good candidates to include in the Frontline calculation sometimes become poor candidates due to their current actions. In *Days Gone*, the only such action is flanking. When calculating the Frontline, both friendly and enemy flanking AIs are ignored. If enemy flankers were not ignored, the Squad’s Frontline would just shift away from the flankers, causing the Squad to retreat and never be flanked. While this might sound like the proper response to being flanked, the goal is to create “good-looking combat” rather than the “most effective behavior”. Allowing the Squad to be flanked for a while as the result of a successful flanking maneuver is rewarding to the player when the player is the flanker, and makes the AI look intelligent and dangerous if it successfully flanks its enemy. Hence, the AI let the enemy flank their Squad for a set amount of time, before reacting to the situation.

不仅特定兵种会破坏前线稳定，就连平时非常适合纳入前线计算的常规 AI，有时也会因为当前正在执行的特殊动作而变成糟糕的计算样本。在《往日不再》中，唯一属于此类情况的动作就是**侧翼包抄（flanking）**。**在计算前线时，无论是友方的包抄 AI 还是敌方的包抄 AI，都会被暂时忽略。** 试想：如果不忽略敌方的包抄者，那么一旦有人绕侧，小队的前线就会立刻顺着敌方重心的偏移而转向退避，导致小队后撤化解角度，永远都不可能真正被包抄到！从纯军事效率上看，这听起来似乎是应对包抄的“最正确反应”；**但游戏 AI 的终极目标是打造“好看且好玩的战斗（good-looking combat）”，而非追求“绝对最优的战术效率（most effective behavior）”。** 让一次成功的侧翼机动能够实打实地形成一段时间的侧翼火力打击——当包抄者是玩家时，能让玩家收获满满的战术成就感；当包抄者是 AI 时，也能让玩家直观感受到 AI 的聪明与致命威胁。因此，AI 小队会故意允许敌方包抄者在一段设定的持续时间内成功偷袭自己的侧翼，等时限到了之后再对被包抄的局势做出反应。

> Once the time limit on an enemy flanker has expired, they will be considered once again when the Frontline is calculated. This will cause the Frontline to move, which in turn will make the Squad reposition away from the flanked position, causing the flanker to lose its status as a flanker. When that happens, the flanking Squad may still want to press the attack, which will trigger a new flanking attempt, causing the behavior to repeat.

一旦敌方包抄者身上的豁免时限到期，它就会在计算前线时重新被纳入敌方重心统计。这会立即引起前线转向与移动，进而驱动受袭小队重新调整阵位、撤离被侧击的暴露位置；随着阵线重整完成，原先那名包抄者相对于新前线也就失去了“侧翼包抄者”的身份。此时，如果进攻方小队依然士气高涨、想要继续压制猛攻，就会再次触发新一轮的侧翼包抄尝试，如此形成充满活力的动态战术循环。

> A friendly flanker is either a character that has been assigned a flanking role, or one that is in a position flanking the enemy-controlled area. Identifying enemy flankers, is a bit more complicated as the AI could be fighting the player, or multiple enemy Squads at once and there is no guarantee that the Squad’s Frontline aligns with those of their enemies. To classify an enemy as either a flanker or normal enemy contributing to the enemy center of gravity, a simple clustering algorithm is run on all enemy characters. The cluster with the most members is selected, and all its members are added to the enemy center of gravity, along with any clusters that have at least a certain fraction of the largest cluster’s number of members. Using this center of gravity, we calculate a tentative direction and closest enemy. Any cluster that is not yet added, but is behind this tentative front, is also added to the center of gravity. Members of the remaining clusters are marked as flankers, if they are not so already, and given a time stamp. Finally, any enemy already marked as a flanker will have their time stamp checked, if they have been a flanker for too long, they are also added to the enemy center of gravity.

识别**友方包抄者**很容易：要么是当前被小队显式分配了包抄角色（flanking role）的成员，要么是当前实际站位正处于敌控区侧翼的成员。但识别**敌方包抄者**就要复杂一些了——因为小队可能正在单挑玩家，也可能正同时与多支敌军小队混战，根本无法保证己方前线与敌军各小队的前线相互对齐。为了将每一名敌人准确归类为“应计入敌方重心的正面常规敌人”或是“敌方包抄者”，系统会对所有感知到的敌方角色运行一次**简单的空间聚类算法（clustering algorithm）**：
1. 首先选出**包含成员数量最多的最大簇（cluster）**，将其全部成员加入敌方重心计算；同时，任何**成员数达到该最大簇人数一定比例阈值以上**的其他较大簇，也一并加入敌方重心。
2. 利用这一初步敌方重心，我们先算出一个**暂定战斗方向（tentative direction）**与暂定最近敌人（即暂定前线）。
3. 接着检查所有尚未加入重心的剩余小簇：凡是空间位置**处于这条暂定前线正面后方（即敌方纵深一侧）**的簇，也全部并入敌方重心。
4. 经过筛选后依然剩下的外围孤立小簇，其成员若此前尚未被标记，此刻就会被正式打上**“包抄者（flanker）”**标签，并记录当前**时间戳（time stamp）**。
5. 最后，检查所有此前已被标记为包抄者的敌人身上的时间戳——如果某人当包抄者的持续时间已经超时，则同样将其重新并入敌方重心计算。

> This approach allows the Squad not only to let itself be flanked, but also to react to movement of a significant subset of the enemy or to large new groups of enemies appearing as large enough clusters are always added to the center of gravity of the enemy, and never marked as flankers.

这套聚类判别法一举两得：既能让小队在面对小股侧翼奇兵或玩家单兵绕侧时“配合演出”允许自己被包抄，又能在敌军主力大部队整体机动、或是侧翼突然刷出大批新敌军增援时迅速做出正面迎敌反应——因为规模足够大的敌军簇永远会被直接纳入敌方重心，绝不会被误判为包抄者而遭到延迟忽略。

#### 7.3 Adaptive Update Rate ｜ 7.3 自适应更新速率

> Another technique employed in *Days Gone* to further reduce fluctuation in the Frontline is to use a sliding window average to update values. In other words, the Frontline can gain only a maximum percentage of its new value per second. This results in smoother movement of the Frontline as well as limiting short-term oscillations. The drawback of this approach is that the Frontline becomes sluggish and unresponsive when significant changes occur. For instance, if the enemy were to run past the Frontline, and stop on the other side of the Squad, the Frontline should be inverted. To solve problems like this, the Frontline measures how much the new values differ from the old, and the larger the difference, the quicker the move to the new values become.

《往日不再》为进一步抑制前线波动所采用的另一项技术，是使用**滑动窗口均值（sliding window average）**来平滑更新前线参数——换言之，前线每秒最多只能向新目标值插值靠拢一个最大百分比上限。这使得前线的推进与旋转更加丝滑平顺，并能有效滤除短周期的往复震荡。然而，纯固定限速平滑的固有缺陷是：一旦战场发生剧变，前线就会显得迟钝呆滞、反应不及。举个典型例子：假如敌人一口气冲过前线、直接穿插到小队正背后的另一侧停下，前线理应立即完成 180 度翻转（inverted）。为了攻克这一矛盾，**前线引入了自适应更新速率：实时度量新目标值与当前旧值之间的偏差幅度，新旧差值越大，向新值过渡的插值速度就越快。**

#### 7.4 Ghosts ｜ 7.4 幽灵锚点（Ghosts）

> As mentioned above, AIs that are identified as flanking are not counted when the Frontline is computed. Though this has the desired effect of preventing the large movement of the flanking character from affecting the Frontline, the removal of that character from the calculation can also affect the Frontline in undesired ways (see Figure 8a and b).

如前文所述，被识别为正在执行侧翼包抄的 AI 在计算前线时是不予计入的。尽管这确实达成了我们期望的效果——防止包抄角色大跨度的绕行移动拉歪前线——但**将该角色直接从友军重心计算名单里抹除的这一瞬间，本身就会对前线造成意想不到的负面扰动**（见图 8a 与 8b）。

![Figure 8: Undesired Frontline shift and rotation when a flanking AI is removed from calculation](../images/14-fig8.png)
*图 8：(a) 展示了上方白色圆圈 AI 出发包抄敌军之前的平稳阵线；(b) 展示了一旦将这名白色角色从计算中剔除后会发生什么——由于剩余友军（下方两个深灰圆圈）的重心骤然下移，整条前线在包抄手刚出发时就发生了不合理的平移与倾斜旋转。*

> To counter this problem, each AI that is flanking leaves a ghost behind in the Frontline. When the Frontline is updated, that ghost’s position is used in the Squad’s center of gravity calculation instead of the AI’s actual position. This provides stability to the Frontline (see Figure 9).

为了消除这一副作用，**每一名出发执行包抄的 AI 都会在原本的前线阵位上留下一枚“幽灵（ghost）”替身。** 当前线更新时，系统会用这枚幽灵的静态位置代替该包抄 AI 的真实物理位置来参与小队重心计算，从而赋予前线极佳的稳定性（见图 9）。

![Figure 9: A ghost is left behind to stabilize the Frontline](../images/14-fig9.png)
*图 9：当白色圆圈 AI 绕往侧翼包抄时，其原位留下一枚虚线圆圈“幽灵坐标（Ghost position）”继续充当重心配重，使前线完美保持原有的位置与朝向。*

> Ghosts cannot move once they have been added, which can cause strange looking artifacts if the combat moves on. For this reason, ghosts are cleared whenever the corresponding AI rejoins the Frontline, dies, or leaves the Squad for some other reason. Ghosts are also removed if the Frontline’s position or rotation shifts over a threshold value compared to what they were when the ghost was placed.

幽灵一经生成便固定在原地不可移动；因此如果整场战斗已经推进转移到了别处，留在老地方的幽灵反而会造成怪异的计算瑕疵（artifacts）。为此，每当对应的包抄 AI 重新回归前线、阵亡，或是因其他原因脱离小队时，其幽灵都会被立即清除；此外，**一旦前线的位置或旋转角度相较于当初放置该幽灵时的状态发生了超过阈值的显著偏移，该幽灵也会被自动移除。**

#### 7.5 Player Movement ｜ 7.5 应对玩家高速移动的特判机制

> Frequently in *Days Gone*, the sole enemy facing a Squad is the player. Unlike the AI, the player cannot be made to respect the Neutral Area or the Frontline and is also able to move very quickly compared to the AI. If the player is the AI’s lone enemy, the player’s position is always the enemy center of gravity. Thus, an aggressive player can quickly and repeatedly trigger drastic changes to the Frontline, causing the AI to constantly reposition rather than attack their enemy. To mitigate this, the player is treated as a special case: if the AI detects that the player is moving at more than a certain speed, the AI simply fires at the player while waiting until the player stops moving before repositioning if needed. This works in *Days Gone*, as shooting on the move is very difficult for the player while shooting at a moving target is not that difficult for the AI, forcing the player to either take cover or close to melee range.

在《往日不再》的绝大多数遭遇战中，一支 AI 小队面对的唯一敌人就是玩家本人。与受系统规则约束的 AI 不同，我们不可能强迫玩家去遵守中立区或前线规则，而且玩家的移动速度也比 AI 快得多。当玩家是小队唯一的敌人时，玩家的实时坐标就是百分之百的“敌方重心”。因此，一名走位激进的玩家能够快速、反复地触发前线剧烈摆动，导致 AI 把所有精力都耗在不停换掩体找位置上，反而顾不上开枪攻击玩家。为了化解这种“遛怪”窘境，系统对玩家做了专门的特判处理：**一旦 AI 检测到玩家的移动速度超过某一阈值，AI 就不再尝试重新走位，而是直接原地站定全力向玩家开火射击，一直等到玩家停下脚步之后，再按需执行阵位调整。** 这一招在《往日不再》中效果极佳——因为在游戏手感设定下，玩家在高速跑动中边跑边射极难打准，而 AI 射击移动靶却并不困难，这会自然而然地逼迫玩家要么停下来找掩体对射，要么硬着头皮贴近打近战。

---

### 8 Designer Direction ｜ 8 关卡设计师引导与场景标记

> Although having a powerful AI that acts well in most circumstances greatly reduces the need for scripting, there is often context that the level designers have created that is hard to automatically detect. To this end, there are several types of markup available to the designers.

尽管拥有一套能在绝大多数环境下自主表现出色的强大 AI 系统已经大幅削减了编写关卡脚本的工作量，但关卡设计师在搭建场景时往往赋予了特定战斗更深层的叙事或战术语境（context），而这些语义单靠几何算法是很难自动识别出来的。为此，我们向关卡设计师提供了三种与核心系统深度融合的场景标记工具（markup）。

#### 8.1 Defend Zones ｜ 8.1 防守区（Defend Zones）

> Defend Zones are used to mark up the AI’s area of operation. This is where the AI prefer to be during combat, and can be thought of as the AI’s territory. AIs assigned to a Defend Zone ignore the normal rules for Squad assignment and are automatically placed in a special Squad for the AIs assigned to that Defend Zone. Thus, designers can use Defend Zones as a way to group specific AIs together in the same Squad.

**防守区（Defend Zones）**用于标定 AI 的核心作战区域。这是 AI 在交战期间最倾向于待着的地方，可以直观理解为这群 AI 的“领地（territory）”。被绑定到某个防守区的 AI 会无视常规的基于距离连通的小队划分规则，自动编入专为该防守区创建的特设小队中。因此，关卡设计师也可以利用防守区作为一种将特定几名 AI 强制编入同一支小队的便捷手段。

> Each Defend Zone has a binding strength that determines how uncomfortable the AI is leaving their Defend Zone. Apart from the strongest binding, all binding strengths allow the AI to exit their Defend Zone but limit how far they can go and for how long they can stay outside. These softer edges avoid many behavioral problems and artifacts that can occur at the borders when the AI is prevented from moving across an arbitrary, invisible line.

每个防守区都配有一个**绑定强度（binding strength）**参数，用以决定 AI 在离开自己的防守区后会有多“浑身不自在”。除了最高一档的绝对死守绑定外，其余所有档位的绑定强度都**允许 AI 跨出防守区边界**，但会软性限制它们最多能追出去多远、以及能在外面逗留多久。这种**柔性边界（softer edges）**设计极其关键——它彻底规避了传统硬空气墙（生硬禁止 AI 跨过某条无形边界线）在交界处极易引发的卡顿、原地踏步等种种怪异行为瑕疵。

> The mechanic used to control the AI’s movement outside the Defend Zone is Confidence. As soon as the AI leaves its Defend Zone, its Confidence starts ticking down at a rate determined by the Defend Zone’s binding strength. At first, a confident AI will advance out of its Defend Zone in pursuit of its enemy, but over time, the Confidence penalty will grow, and the AI’s confidence will drop to neutral, which will prevent it from advancing further. Eventually, its confidence will become low enough that it will trigger a retreat. The direction of this retreat is biased so that it will always take the AI back to its Defend Zone. Once back, the confidence penalty will decrease and eventually the AI will go on the offensive again if still engaged. Clearing the Confidence penalty over time prevents the AI from immediately leaving their Defend Zone after they have retreated to it, stopping them from yo-yoing back and forth.

用来精妙控制 AI 在防守区外活动范围的底层抓手，正是前文的**信心系统（Confidence）**！只要一名 AI 迈出其所属防守区一步，它的信心值就会按照该防守区绑定强度所决定的速率开始按秒持续扣减（ticking down）：
1. 起初，一名信心高昂的 AI 会冲出防守区追击敌人；
2. 但随着时间推移，越界信心惩罚不断累积，该 AI 的信心会先跌落至“中立（`neutral`）”，从而自动刹住脚步不再继续深入追击；
3. 若继续留在区外，最终它的信心会跌破阈值（进入 `worried`）并自然触发撤退状态！此时系统会对撤退方向施加偏置引导，确保这次撤退总能把 AI 准确带回自己的防守区内部；
4. 一旦回到防守区内，越界信心惩罚便开始逐步消减；如果此时仍在交火中，待惩罚消退后 AI 最终又会恢复信心重新发起攻势。

**注意：让信心惩罚随时间渐进消退（而非一踏入边界就瞬间清零），完美防止了 AI 刚一退回防守区边缘就立刻满信心再次冲出去的毛病，彻底杜绝了边界处的“溜溜球往复抽搐（yo-yoing back and forth）”现象！**

#### 8.2 Home Areas ｜ 8.2 大本营区（Home Areas）

> As described above, a retreating Squad will normally move directly away from the Frontline. Though this pattern of retreat is reasonable in many cases, there is frequently more context to why the AI is fighting in a given location. The AIs may be trying to defend their base or prevent their enemy from capturing a resource that they are guarding. In these cases, retreating from the enemy and leaving what the AI is fighting for behind makes less sense. To help the AI understand circumstances like these, the level designer can add a Home Area.

如前文所述，一支撤退中的小队在默认情况下会沿着垂直背离前线的方向后撤。虽然这种撤退路线在野外遭遇战中合情合理，但在许多关卡点位中，AI 之所以在那里战斗往往有着更明确的守护背景——比如它们正在保卫自己的营地基地，或是阻止敌人夺取它们看守的关键物资。在这类情境下，如果一撤退就顺着敌人推过来的方向一路逃跑、把誓死守护的目标丢在脑后不管，显然违背常理。为了帮助 AI 理解这类阵地保卫语境，关卡设计师可以在场景中放置一个**大本营区（Home Area）**。

> A Squad with a Home Area always tries to orient their Frontline so that the Home Area is at their backs. Exactly how much of an influence the Home Area has depends on the distance, and the closer the Squad is to its Home Area, the stronger the influence. If close to the Home Area, the friendly center of gravity is ignored and completely replaced by the center of the Home Area. Further away, the Frontline is allowed to deviate more towards the friendly center of gravity. The Frontline is never allowed to rotate 90 degrees or more away from the Home Area, however, so that the AI will always get closer to it when retreating.

拥有大本营区的小队，总是尽力调整自身前线的朝向，**使大本营区始终处于自己的正后方（背靠大本营迎敌）**。大本营区对前线朝向施加的影响力权重取决于距离：小队离大本营区越近，牵引约束力就越强。当小队紧挨着大本营区时，常规的“友军重心”会被直接忽略，完全替换为**大本营区的几何中心**来计算前线朝向；当小队离大本营区较远时，则允许前线更多地向实际友军重心偏转。**但无论多远，系统永远禁止前线背离大本营区旋转达到或超过 90 度**——这一几何硬约束确保了无论敌人从什么刁钻角度进攻，AI 在执行撤退时永远都在向大本营区靠拢！

> In case the enemy is ever between the Squad and its Home Area, the same computation applies, but the direction of the Frontline is inverted so that it points towards the Home Area. When this happens, the AI is no longer allowed to retreat, and is allowed to press the attack even at *neutral* Confidence.

万一敌人穿插抄了后路、卡在了小队与其大本营区之间，上述重心替换计算依然照常适用，但**前线的正方向会直接反转（inverted）为指向大本营区**。一旦陷入这种退路被断的境地，**系统将禁止 AI 撤退，并且允许小队即便在“中立（`neutral`）”信心下也直接发起压制强攻**（全力杀回大本营）。

> If the Squad is pushed all the way into its Home Area, it is also no longer allowed to retreat, effectively making the AI take a stand in their Home Area.

而如果小队已经被敌人一路逼退到了大本营区内部，系统同样会禁止它们继续撤退，从而让 AI 在自己的大本营里背水一战、死守到底（take a stand）。

> Home Areas are complimentary to Defend Zones, and most Home Areas in *Days Gone* are placed inside a Defend Zone.

大本营区与防守区相辅相成、互为补充；在《往日不再》的实际关卡制作中，绝大多数大本营区都是嵌套放置在某个防守区内部使用的。

#### 8.3 Fortification Zones ｜ 8.3 工事区（Fortification Zones）

> Sometimes, levels have strong points or choke points which are particularly advantageous to fight from if the enemy is attacking from a given direction. The level designers can inform the AI about these areas using Fortification Zones, which consists of a volume called a “Kill Zone” and an area called a “Fortification Area”. The target of an AI assigned to the Fortification Zone is tested against the Kill Zone. If the target is inside the Kill Zone, then the AI will move to the Fortification Area and fight from there (see Figure 10).

有时，关卡地形中存在着极具战术价值的制高强点（strong points）或咽喉要道（choke points）——当敌人恰好从特定方向进攻时，据守这些点位开火会占尽地利。关卡设计师可以使用**工事区（Fortification Zones）**将这些战术要点告知 AI。每个工事区由两部分组成：一个名为**“杀伤区（Kill Zone）”**的空间检测盒体（volume），以及一片名为**“工事驻守区（Fortification Area）”**的战位区域。被关联到该工事区的 AI 会持续检测自己的当前攻击目标是否落入了“杀伤区”之内：只要目标踏入杀伤区，该 AI 就会立刻机动进入“工事驻守区”并依托该工事向目标倾泻火力（见图 10）。

![Figure 10: Fortification Zone consisting of a Kill Zone and a Fortification Area](../images/14-fig10.png)
*图 10：工事区激活判定示意图。当白色圆圈 AI 的交战目标是位于左侧梯形“杀伤区（Kill Zone）”内部的白色方块敌人时，该工事区生效，AI 进驻右侧“工事驻守区（Fortification Area）”作战；如果交战目标换成了上方的灰色方块敌人（不在杀伤区内），则该工事区不生效。请注意，杀伤区与工事驻守区在空间上并不是直接贴连在一起的——通常一旦敌人冲得太近、越过了杀伤区前缘，AI 就应当果断弃守该工事。*

> While Fortification Zones more directly control the AI than any other method described in this chapter, they also have a number of constraints to make them safer and less likely to cause scripting bugs than direct scripting commands. The most important factor is how the Kill Zone can be placed. The Kill Zone, and hence the Fortification Zone, is directional, meaning it is impossible to place a single Fortification Zone that blankets an entire level, or is applicable 360 degrees around a given position. This simple restriction forces the designer placing the Fortification Zone to consider the circumstances in which it is valid.

虽然在本章介绍的所有引导手段中，工事区对 AI 的控制最为直接，但它同时也内置了若干严格的几何约束，使其比传统的硬编码脚本指令安全得多、极难引发脚本死锁 Bug。其中最核心的一条限制在于杀伤区的摆放方式：**杀伤区（乃至整个工事区）强制具备方向性（directional）**——这意味着设计师在编辑器里根本不可能画出单个覆盖整张关卡地图的巨型工事区，也不可能围绕某个点位画出 360 度全向生效的杀伤区。正是这一看似简单的几何限制，倒逼关卡设计师在摆放每一个工事区时，都必须深思熟虑它究竟在哪个受敌方向与战术条件下才应当生效。

> An AI can be assigned to multiple Fortification Zones at the same time and will pick the closest one available. An AI assigned to a Fortification Zone can also be assigned to a Defend Zones, in which case if the Fortification Zone is valid, it will override the Defend Zone and allow the AI to exit the Defend Zone if the Fortification Area is outside of it. Finally, an AI that has a valid Fortification Zone is no longer a valid Squad member.

一名 AI 可以同时关联多个工事区，并在多个工事区同时满足激活条件时自动挑选距离自己最近的一个进驻。关联了工事区的 AI 也可以同时隶属于某个防守区（Defend Zone）；在这种情况下，一旦某个工事区激活生效，其优先级将覆盖防守区限制——哪怕该工事的驻守点位于防守区边界之外，也允许该 AI 离开防守区前去进驻工事。最后，**任何当前拥有已激活生效工事区的 AI，在驻守工事期间将暂时不再具备常规小队成员资格**（脱离小队与前线计算，直至工事失效后重新归队）。

---

### 9 Conclusion ｜ 9 结语

> Coordinating groups of AIs in an open, dynamic world is a complex and difficult task. Using the comparatively simple concepts of Confidence and the Frontline, a dynamic and capable AI was created that can handle the complexities of *Days Gone*’s rich, dangerous, and ever-changing world. In addition, the ability to use world markup that integrates and complements the system allows for an AI capable of being employed in a wide variety of situations to create exciting and convincing combat scenarios for the player to enjoy.

在一个开放、动态的游戏世界中协调成群的 AI 协同作战，是一项复杂而艰巨的工程挑战。通过提炼并结合**“信心（Confidence）”**与**“前线（Frontline）”**这两个相对简洁的核心概念，我们打造出了一套兼具高动态响应力与强悍战术素养的群体 AI 系统，从容应对了《往日不再》那丰富、凶险且瞬息万变的末日世界。不仅如此，能够与底层涌现系统无缝融合、优势互补的场景标记工具（world markup），更让这套 AI 得以灵活适配千变万化的关卡情境，为玩家奉献出一场场扣人心弦又令人信服的精彩战斗体验。
