# [Vol.2 Ch.34] 《最后生还者》中的人类敌人 AI（Human Enemy AI in The Last of Us）

> **原书出处**：*Game AI Pro 2: Collected Wisdom of Game AI Professionals* (Volume 2, Chapter 34, pp. 419–429)  
> **作者**：Travis McIntosh（Naughty Dog）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter34_Human_Enemy_AI_in_The_Last_of_Us.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段啃英文，**只需读完本部分（约 8 分钟）**，即可 100% 掌握顽皮狗（Naughty Dog）在《最后生还者》（*The Last of Us*）中塑造高拟真人类敌人 AI 的底层空间图谱算法、PS3 SPU 异步驻点评分架构、群体战术协调机制，以及通过大量玩家焦点测试（Focus Testing）打磨出的 **5 大实战避坑巧思**。

### 1. 核心痛点与设计定位：如何让玩家对杀戮心生愧疚？

顽皮狗在开启《最后生还者》人类敌人 AI 原型设计时，用唯一一个灵魂拷问驱动了整套架构的演进：**“我们该如何让玩家相信眼前的敌人真实到一定程度，以至于在杀死他们时会感到难受？”**

顶级配音、建模与动作捕捉只是外皮；一旦某个 NPC 躲在门框错误的一侧，或者大摇大摆走进同伴的枪线里，玩家的沉浸幻觉就会瞬间崩塌。与此同时，《最后生还者》的关卡采用了**完全动态的沙盒遭遇战设计**——战斗可能在任意地点爆发，玩家也能随时脱战绕后把战局拉入全新方位，手写固定脚本根本无法招架。为此，本章架构与传统线性动作射击游戏（如早期《神秘海域》式的廊道战）走了截然不同的技术路线：

| 设计维度 | 传统动作射击游戏（炮灰/廊道脚本流） | 《最后生还者》人类幸存者 AI（本章架构） |
| :--- | :--- | :--- |
| **威胁感构建方式** | 堆叠敌人数量（人海战术）或堆高敌人血量（违和的“防弹衣血牛”） | **少而精的高致命性（Lethality）**：单枪高伤 + **全身受击硬直剥夺玩家控制权** + 动画中途强行打断秒开枪 |
| **空间理解与走位** | 依赖关卡策划预埋触发器与固定战壕推进脚本，只管去哪不管怎么走 | **实时动态空间分析**：用暴露图（Exposure Map）、完整寻路轨迹审查与战斗向量代价场确保“不仅选点准，而且沿途不送死” |
| **感知与潜行反馈** | 固定夹角视锥 + 全身多骨骼射线（贴脸易漏检，掩体安全边界模糊难猜） | **距离反比“球茎状”视锥 + 潜行/战斗双态单点射线**（潜行测胸口偏袒玩家，战斗测头顶保持压迫） |
| **群体协同机制** | 个体各自独立跑行为逻辑，易出现多人同时莽脸或集体缩头不输出 | **全局战斗协调器（Combat Coordinator）**：统一管控机会射手、唯一最优包抄者、调查员等互斥战术角色 |
| **情感投射与外显** | 被当作无脑自杀式冲锋的数字靶子，玩家杀戮毫无心理负担 | 珍惜自身性命（受威胁会恐慌逃匿）、关注同伴生死、通过战术语音向玩家外显思考过程 |

---

### 2. 系统全景架构与运行闭环

《最后生还者》的人类 AI 并非由单一庞大的行为树包办，而是拆解为**“异步空间感知与数据采集 → LISP 驻点选择器持续预评分 → 全局角色协调 → 个体三层状态与行为栈执行”**的高吞吐流水线（充分利用了 PS3 的 SPU 并行算力）：

```mermaid
flowchart TD
    subgraph SpatialLayer["1. 底层导航与空间图谱层 (PS3 SPU 异步并行)"]
        Nav["双层导航系统\n粗粒度三角 NavMesh (每帧 20-40 次, ~4ms SPU)\n+ 角色局部 2D 栅格 Navigation Map (全局每帧限 1 次)"]
        ExpMap["暴露图 (Exposure Map)\n内嵌 8-bit 高度图 + 360度整数射线\n跨帧生成玩家/NPC视野 2D 二值位图 (~2-3ms SPU)"]
        SearchMap["搜索图 (Search Map)\n丢失目标后概率向邻格渗流扩散\n每帧用 NPC 暴露图擦除当前可见格"]
        Percept["动态感知系统 (AI Perception)\n距离反比视锥 + 胸口/头顶双态单点射线\n+ 感知累积计时器 + 5米脱战快进检测"]
    end

    subgraph PostLayer["2. 空间驻点双流水线评估层 (Posts & Post Selectors)"]
        Gather["系统 A：跨帧数据采集器\n最近 20 个 Cover Posts (每帧上限 160 条射击射线, 4 条/点)\n+ 玩家周边 Open Posts + 轮询寻路缓存 (每帧限 20 次, 0.5s 刷新)"]
        Eval["系统 B：17 个 LISP 驻点选择器 (SPU 零延迟持续重算)\n基于上一帧缓存数据对所有候选点计算 [0,1] 准则连乘总分\n确保状态切换瞬间最佳目标点 (Ideal Post) 立即可用"]
    end

    subgraph CoordLayer["3. 群体战术角色协调层 (Combat Coordinator)"]
        CC["全局战斗协调器 RequestRole() / AcknowledgeRole()\n先到先得角色: OpportunisticShooter / Investigator / Approacher\n全局择优唯一角色: Flanker (结合战斗向量代价场选最佳包抄手)"]
    end

    subgraph IndivLayer["4. 个体三层行为控制层 (Skills -> FSM -> Behavior Stack)"]
        Skills["顶层技能优先级 FSM (Skills)\npanic / advance / melee / gun combat / hide / investigate / scripted / flank"]
        SubFSM["技能内部子状态机\n例如 gun combat 下的 advance 或 back away 状态"]
        BStack["底层行为栈 (Behavior Stack)\n驱动动画与寻路: MoveToLocation / StandAndShoot / TakeCover"]
    end

    SpatialLayer -- "提供路径/视线/搜索分布" --> Gather
    Gather -- "上一帧就绪数据" --> Eval
    Percept -- "更新最后已知位置实体" --> Skills
    CC -- "批准/拒绝战术角色" --> Skills
    Eval -- "零延迟提供当前最高分驻点" --> SubFSM
    Skills --> SubFSM
    SubFSM -- "压入原子行为对象" --> BStack
```

---

### 3. 核心数据结构、评分公式与算法流程精讲

#### （1）双层导航与三大空间图谱（NavMesh / Exposure Map / Search Map）
1. **宏观 + 微观双层寻路**：
   - **高层三角化导航网格（NavMesh）**：网格较粗，负责远距离宏观路线；在 PS3 SPU 上每帧可执行 **20～40 次**寻路，仅耗约 **4 ms** SPU 时间。
   - **底层局部导航图（Navigation Map）**：围绕每个角色的固定尺寸 2D 栅格，实时光栅化所有静态与动态障碍物以生成高质量短路径；因开销昂贵，**全局限每帧只算 1 次**，所有 NPC 轮流排队。
2. **暴露图（Exposure Map）—— 整数空间 SPU 视野位图**：
   - **设计动机**：早期在路径采样点向玩家打射线既慢又无法主动挑选“避开视线”的替代路线。
   - **高速实现**：在每块 NavMesh 内嵌 **8-bit 整数**高度图，在 SPU **纯整数空间**从原点向 360° 投射高度射线并跨多帧分摊完成。仅耗 **2～3 ms SPU 时间**即可持续刷新“玩家视野”与“全体 NPC 联合视野”的 2D 二值位图（`1` = 可见，`0` = 遮挡）。
   - **路径代价积分**：寻路时将边上穿过该位图的积分乘以缩放系数叠加到移动代价中，自动求出最小化视线暴露的隐蔽路线。
3. **搜索图（Search Map）—— 概率渗流扩散与视线擦除**：
   - 地图划分为网格单元：已知玩家位置时仅当前格激活；丢失目标后激活格随时间向邻格**渗流扩散（bleed）**，同时**每帧用 NPC 暴露图清空当前可见格**，剩余网格即代表玩家潜在藏匿盲区，指引 NPC 分区智能搜捕。

#### （2）贴合人类直觉的感知模型（AI Perception）
1. **距离反比视锥（球茎状视野）**：为解决传统圆锥视锥“贴身盲区、远处千里眼”的缺陷，设定 **NPC 视角宽度与距离成反比**（近处极宽余光，远处收束窄视束，见图 34.3）。
2. **感知累积计时器**：可见帧递增、不可见帧递减，达阈值才算发现（常规 **1～2 秒**；从未发现过玩家的**纯潜行期**阈值极高；**已入战期**阈值极低）。
3. **潜行/战斗双态单点射线**：放弃复杂的全身关节加权射线（60% 阈值令玩家难以预判掩体安全性），改为**只测乔尔身上唯一动态点**：**潜行态**置于**胸口中央**（偏袒玩家，蹲伏矮掩体绝对安全易预判）；**战斗态**上移至**头顶**（保证交火探头可见性）。

#### （3）驻点（Posts）采集与 LISP 选择器连乘评分模型
1. **两类驻点与分帧预算**：
   - **掩体驻点（Cover Posts）**：离线碰撞网格预计算；运行时取每个 NPC 周围最近 **20 个背向威胁的掩体**打包提交，每帧最多打 **160 条射线**（每点 **4 条**验证射击视线），4 条全被挡则剔除。
   - **开阔驻点（Open Posts）**：围绕玩家最后已知位置生成，供前压核查选位，同样做视线射线剔除。
   - **轮询寻路缓存**：每帧限 **20 次寻路**，轮询刷新每个 NPC 到各有效驻点的路径（约 **0.5 秒**刷新一轮）。
2. **归一化连乘评分与零延迟切换**：
   发售时共 **17 个 LISP 驻点选择器**（支持运行时热重载）。每个准则（Criterion）输出 $c_i(p) \in [0, 1]$，驻点总分为所有准则**连乘积**：
   $$\text{Rating}(p, S) = \prod_{i=1}^{k} c_i(p), \quad c_i(p) \in [0, 1]$$
   任意硬性条件返回 `0` 即一票否决，最高分者胜出为**理想驻点（Ideal Post）**。由于采集与评分双系统并行，**所有驻点在全部 17 个选择器下的得分利用上一帧数据在 SPU 上持续重算**，NPC 切换状态瞬间理想驻点**立即可用、零帧延迟**！

#### （4）个体三层架构与全局战斗协调器（Combat Coordinator）
- **个体三层解耦**：① **顶层技能（Skills）**（带优先级的 FSM，每帧轮询最高优先级胜出，如 `panic`、`advance`、`melee`、`gun combat`、`hide`、`investigate`、`scripted`、`flank`） $\rightarrow$ ② **技能内部子状态机**（如枪战下的推进/后退，不直接碰动画或寻路） $\rightarrow$ ③ **底层行为栈（Behavior Stack）**（压入 `MoveToLocation`、`StandAndShoot`、`TakeCover` 等原子行为对接动画与移动）。
- **群体协调双策略**：全局单例 `Combat Coordinator` 通过 `RequestRole()` / `AcknowledgeRole()` 管控互斥角色（`Flanker`、`Approacher`、`Investigator`、`StayUpAndAimer`、`OpportunisticShooter`）：**先到先得**用于 `OpportunisticShooter` 以追求极速压制；**每帧全局择优**用于 `Flanker`，仅批准全场包抄寻路代价最低的唯一一人执行包抄。

---

### 4. 实战避坑指南与大师级工程巧思（焦点测试逼出的 5 大绝招）

作者指出：“**我们整整一半的实现决策，都是看完玩家试玩录像（Focus Testing）后做出的回应。**”最具实战价值的 5 条经验如下：

1. **包抄防抖神技：弃用动态暴露图，改用“战斗向量固定几何代价场（Combat Vector Cost Shape）”**
   - **痛点**：用玩家 Exposure Map 做包抄代价时，玩家一走动（如转过街角），原本安全的走廊瞬间变全暴露，导致包抄路线逐帧剧烈抖动跳变。
   - **解法**：计算从玩家视角指向敌群主火力的**战斗向量（Combat Vector）**（按近期开火加权平均 NPC 位置），沿该向量套一个**随向量旋转的固定几何代价场**（图 34.9）：越靠近正面中线寻路代价越高，彻底无视具体墙体（绕障全交给寻路器）。生成的路线极度稳定，且天然呈现“先大幅横拉到侧翼、再从背后绕出”的完美包抄！
2. **根治“迎着枪口冲锋找掩体”穿帮：用完整寻路轨迹否决几何最优掩体**
   - **痛点**：某掩体静态评分极高，但因长墙阻隔，寻路过去需先迎着玩家跑一大段绕过墙头再折返（图 34.6），玩家吐槽“敌人在往枪口上送”。
   - **解法**：编写准则 `ai-criterion-static-pathfind-not-near-player`，检查每 0.5 秒轮询缓存的真实路径，凡包含“朝玩家方向持续奔跑较长距离”的掩体直接零分淘汰。
3. **为战斗节奏“克制作弊”：5 米潜逃阈值将 2 分钟拖沓残局压缩至 30 秒**
   - **痛点**：默认不作弊机制下（仅广播带时间戳的最后已知位置），“包围推进 → 苦等 **10 秒以上**未见人 → 派 1 人核查 → 转入搜索”平均耗时近 **2 分钟**，早已溜走的玩家会觉得 AI 迟钝。
   - **解法**：只要玩家实际位置离开 NPC 以为的最后已知点超过 **5 米**，立刻判定玩家已潜逃，**强制派一名 NPC 立即上前核查**并快速转入 `Search`，将周期精准压缩至 **30 秒**。
4. **致命性（Lethality）心理学：失控硬直的“标点符号效应” + 动画中途零延迟举枪**
   - **心理震慑**：不堆血量不搞人海，而是让玩家每挨一枪都触发**全身受击反应动画（Full body hit reaction）**——短暂**剥夺控制权的无助感**如同打断动作流的“标点符号”，让每一枪都令人畏惧。
   - **封死莽脸**：早期切射击动画太慢导致玩家莽脸无伤；引入 `OpportunisticShooter` 后，抢到角色的 NPC **哪怕在动画播放中途（mid-animation）也会立刻强行混合打断转为站立射击**。
5. **动态潜行与策划脚本的“无损断点续接”**
   - 处于策划编排 `scripted` 巡逻对话状态的 NPC 听到诱敌声响时，仅获批 `Investigator` 角色的单人脱离脚本去理想驻点查看；若无异常则返回原位，**从刚才离开的脚本断点处无缝恢复执行**。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Navmesh (Triangulated Navmesh)** | 三角化导航网格 | 较粗粒度的全局寻路网格，在 PS3 SPU 上每帧可执行 20～40 次高速宏观路线规划 |
| **Navigation Map** | 局部导航图 | 以每个 NPC 为中心、光栅化了所有静态与动态阻挡物的固定尺寸 2D 栅格，每帧全局限算 1 次以获取精细短路径 |
| **Exposure Map** | 暴露图 | 叠加在导航网格上的 2D 二值可见性位图（`1` 为可见，`0` 为遮挡），借由内嵌 8-bit 高度图在 SPU 上跨帧并行生成 |
| **Search Map** | 搜索图 | 表示玩家潜在位置分布的动态网格；丢失目标后向邻格随时间渗流扩散，并每帧被 NPC 暴露图实时擦除可见格 |
| **Post (Cover Post / Open Post)** | 驻点（掩体驻点 / 开阔驻点） | AI 评估站位或躲藏的候选空间点，分为离线预计算的背向威胁掩体点与围绕玩家生成的开阔核查点 |
| **Post Selector** | 驻点选择器 | 由 LISP 脚本定义的空间选点评估器（发售时共 17 种），根据不同行为状态采用不同准则组合对候选驻点打分 |
| **Criterion (Criteria)** | 评估准则 | 驻点选择器中的单项打分条件（如路径有效、不朝玩家迎面跑、距离曲线），输出 $[0, 1]$ 归一化浮点数参与连乘 |
| **Skill** | 技能（顶层状态） | NPC 顶层优先级有限状态机中的最高层战术单元（如 `panic`、`flank`、`gun combat`），每帧按优先级竞选运行权 |
| **Behavior / Behavior Stack** | 行为 / 行为栈 | 压入栈中直接对接底层动画与寻路系统的轻量级原子执行对象（如 `MoveToLocation`、`StandAndShoot`） |
| **Lethality** | 致命性 | 通过高单发伤害、全身受击失控硬直以及零延迟机会射击，让单个敌人也具备极强心理威慑力的设计理念 |
| **Full Body Hit Reaction** | 全身受击反应（受击硬直） | 玩家中弹时强制播放并暂时剥夺操作控制权的全身受击动画，用于在动作流中制造强烈无助感与错误惩罚 |
| **Combat Coordinator** | 战斗协调器 | 管理全场所有 NPC 互斥战术角色分配（先到先得或全局择优）以实现小队协同的全局单例对象 |
| **OpportunisticShooter** | 机会主义射手 | 战斗协调器角色之一，确保场上时刻至少有一名有射界的 NPC 能强行打断当前动画立刻朝玩家开火 |
| **Flanker** | 侧翼包抄者 | 战斗协调器角色之一，协调器每帧对比所有 NPC 的包抄寻路代价，仅授权全场路线最优的唯一一人执行包抄 |
| **Combat Vector / Cost Shape** | 战斗向量 / 代价几何场 | 由近期开火加权的 NPC 平均位置决定的交火主方向向量，以及随该向量旋转、中心高两侧低的包抄寻路代价场 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 419–429 页）保持 **100% 逐段、逐脚本代码、逐图 1:1 严格对应**，无任何缩写、合并或删减。英文原文置于引用块中，紧随其后为中文精译、代码注释与读图说明。

---

### 34.1 Introduction ｜ 34.1 引言

> In the previous chapter, we discussed the overall design philosophy and the AI techniques behind the Infected. In this chapter, we will discuss a question that relates to the human opponents in *The Last of Us*. When we started prototyping the human enemy AI, we began with this question: *How do we make the player believe that their enemies are real enough that they feel bad about killing them?* Answering that one question drove the entire design of the enemy AI.

在上一章中，我们探讨了《最后生还者》（*The Last of Us*）的整体设计哲学以及“感染者（Infected）”背后的 AI 技术。而在本章中，我们将探讨一个关乎《最后生还者》中**人类对手**的核心问题。当我们最初开始制作人类敌人 AI 的原型时，一切都始于这样一个发问：**“我们该如何让玩家相信眼前的敌人真实到一定程度，以至于在杀死他们时会感到难受？”** 对这唯一一个问题的回答，驱动了整套人类敌人 AI 的设计。

> Answering that question required more than just hiring the best voice actors, the best modelers, and the best animators, although it *did* require all of those things. It also required solving an AI problem. Because if we couldn’t make the player believe that these roving bands of survivors were thinking and acting together like real people, then no amount of perfectly presented mocap was going to prevent the player from being pulled out of the game whenever an NPC took cover on the wrong side of a doorway or walked in front of his friend’s line of fire.

要回答这个问题，绝不仅仅是聘请最顶尖的配音演员、最优秀的建模师和最出色的动画师就能解决的——尽管这些确实全都必不可少。它还要求我们攻克一个纯粹的 AI 难题。因为如果我们无法让玩家相信这些四处游荡的幸存者小队是在像真人一样思考并协同行动，那么无论动作捕捉呈现得有多么完美，只要某个 NPC 躲在了门框错误的一侧，或者大摇大摆地走进了同伴的射击火线里，玩家就会瞬间出戏。

> To begin with, our enemies had to be dangerous. If they acted like cannon fodder, the player would treat them like cannon fodder, so the player had to feel like each and every human they encountered was a threat. They also needed to coordinate, or at least to appear to coordinate. A roving band of survivors needs to work together to survive, just as Joel and Ellie must work together, and without some sort of coordination, they would appear subhuman. They also needed to care about their own safety. These were not suicide bombers. They were survivors. They should be as careful with their own lives as the player would be with theirs.

首先，我们的敌人必须是危险的。如果他们表现得像炮灰，玩家就会把他们当炮灰看待；因此，玩家必须感觉到自己遭遇的每一个活生生的人类都是实打实的威胁。其次，他们还需要相互配合，或者至少看起来在相互配合。一支四处游荡的幸存者队伍必须靠团队协作才能活下去，就像乔尔（Joel）和艾莉（Ellie）必须携手求生一样；如果缺乏某种程度的协同配合，他们看起来就会显得低能呆板、不像真人。此外，他们还必须珍惜自己的生命安全。他们不是自杀式袭击者，而是乱世中的幸存者——他们应当像玩家爱惜自己的性命一样，小心翼翼地保全自己。

> They needed to make good choices about where to go and when to go there, and more than that, they needed to be intelligent about *how* to get there. When they lost the player, they needed to communicate that fact to each other in a way that would be obvious to the player, and when their friends died, they needed to notice.

他们需要对“该去哪里”以及“何时去那里”做出明智的抉择；更重要的是，他们必须在**“如何到达那里”**这件事上展现出足够的智慧。当他们跟丢玩家时，他们需要以一种能让玩家清晰感知到的方式向彼此互通消息；而当他们的同伴阵亡时，他们也必须有所察觉并做出反应。

> The design of *The Last of Us* also called for completely dynamic gameplay. Rarely were we guaranteed the location of the player when combat began, and at any point, the player could force the NPCs into a brand new setup from a different location. This meant that little of the NPC behavior could be scripted by hand. Instead, the NPCs had to be able to understand and analyze the play space, then adapt to the actions of the player.

《最后生还者》的游戏设计还要求支持**完全动态的玩法体验**。战斗打响时，我们几乎不可能提前笃定玩家身处何处；而且在战斗的任何时刻，玩家都可以转移方位，迫使 NPC 在全新的战局态势下重新应对。这意味着 NPC 的绝大多数行为都无法靠人工手写脚本（scripted by hand）来固定编排。相反，NPC 必须具备理解并分析游玩空间的能力，进而根据玩家的举动实时做出适应与调整。

> Putting these concepts together with a number of visual and audio bells and whistles produced human enemies that could be enjoyable to play and just believable enough that, sometimes, every now and again, the player cared about who they were killing.

将这些核心理念与诸多视觉及音效上的精巧细节结合在一起，最终塑造出了一群既富有博弈乐趣、又足够令人信服的人类敌人——可信到在某些时刻、在一次又一次的交锋之间，玩家真的会在乎自己亲手杀死的究竟是谁。

---

### 34.2 Building Blocks ｜ 34.2 基础构建模块

> Every AI system builds upon several key low-level systems. *The Last of Us* uses triangulated navmeshes, which are a fairly straightforward approach to navigation. The navmeshes are fairly coarse, and so we have a second-pass system that uses a 2D grid centered around every character on which are rasterized all static and dynamic blockers. This allows for short but very good paths, while the high-level system allows us to plan our overall route between distant points.

每一套 AI 系统都建立在若干关键的底层系统之上。《最后生还者》采用了**三角化导航网格（triangulated navmeshes）**，这是一种相当直观成熟的导航方案。由于这套导航网格划分得相对粗糙，我们还配备了第二阶段（second-pass）局部导航系统：它使用一张以每个角色为中心的 2D 栅格，并将周围所有静态与动态阻挡物全部光栅化（rasterized）到这张栅格上。这种机制能够生成距离虽短但质量极高的精细局部路径，而高层的导航网格系统则负责规划远距离两点之间的宏观总体路线。

> Pathfinding on navigation meshes is fast, especially utilizing the PS3’s SPUs. We did between 20 and 40 pathfinds every frame utilizing approximately 4 ms of SPU time. Pathfinding through navigation maps (a fixed sized grid that surrounded each NPC for detailed path analysis), by contrast, was expensive enough that we limited the game to one per frame, with each NPC needing to wait for their turn.

在导航网格上进行寻路的速度非常快，尤其是在利用了 PS3 的协处理器（SPU）之后。我们每帧可以执行 **20 到 40 次**导航网格寻路，仅占用大约 **4 毫秒**的 SPU 时间。相比之下，在**局部导航图（navigation maps**，即围绕每个 NPC、用于精细路径分析的固定尺寸栅格）上进行寻路的开销则相当高昂，因此我们将全游戏严格限制为**每帧只执行 1 次**局部导航图寻路，每个 NPC 都需要排队等待轮到自己的回合。

> One system that was new to *The Last of Us* was the *exposure map*. Early in the project, we found that in order for the AI to make good decisions about which path to take, we needed information about what the player could see and what he couldn’t see. Exposure maps were our representation of this information.

《最后生还者》全新引入的一套核心底层系统是**暴露图（exposure map）**。在项目研发早期我们就发现，为了让 AI 在“该走哪条路”上做出明智决策，我们必须掌握“玩家能看见哪里、不能看见哪里”的全局信息。而暴露图正是我们对这一可见性信息的数学表达。

> We initially implemented visibility checks by casting rays toward the player from a number of different points on the NPC’s current path and then using that information to decide whether the path was a good one or not. Unfortunately, this didn’t work very well. Not only was it slow, but it didn’t allow us to choose different paths based on the visibility information, which is what we really wanted. We then came up with concept of an exposure map, as shown in Figure 34.1. An exposure map is simply a 2D bitmap overlaid on the navigation mesh. In the exposure map, a one indicates visibility and a zero indicates occlusion.

起初，我们实现可见性检查的做法是：从 NPC 当前路径上的若干采样点朝玩家投射射线，再利用射线检测结果去评判这条路径的好坏。遗憾的是，这种做法效果很不理想——它不仅运行缓慢，而且无法让我们**基于可见性信息去主动挑选其他替代路径**，而后者才是我们真正想要的能力。于是，我们构思出了如图 34.1 所示的“暴露图”概念。暴露图本质上就是一张直接叠加在导航网格之上的 **2D 位图（2D bitmap）**。在暴露图中，`1` 代表可见（暴露于视线中），`0` 则代表被遮挡。

![Figure 34.1: The exposure map covers everything an entity can see.](../images/15-fig34-1.png)
*图 34.1：暴露图覆盖了某个实体视线所能及的全部区域（图中带竖阴影线的白色区域代表可见的 `1`，黑色障碍物背面的纯白盲区代表被遮挡的 `0`）。*

> In order to make calculating the exposure map fast, we embedded a simple height map inside of every navigation mesh. The height map used an 8-bit integer to represent the height of the world at every point on every navigation mesh. On the SPUs, we could then do very simple raycast out from the origin point in a 360° circle. Because we were working only in integer space and on the SPUs, we could parallelize this fairly easily. We then allowed the job to take multiple frames to complete. The end result is that we could continually calculate an exposure map for what the player could see, as well as an exposure map that showed everything any NPC could see as a simple bitmap using around 2–3 ms of SPU time.

为了让暴露图的计算足够快，我们在每一块导航网格内部都嵌入了一张简易的**高度图（height map）**。该高度图使用 **8 位整数（8-bit integer）**来表示每块导航网格上各个采样点的世界高度。这样一来，我们就可以在 SPU 上从观察原点出发，沿 360° 圆周向外执行极其简单的射线投射。由于全程只在**纯整数空间**运算且运行在 SPU 上，我们可以非常轻松地将其高度并行化；此外，我们还允许该计算任务跨多帧分摊完成。最终的结果令人惊艳：我们仅需消耗大约 **2～3 毫秒的 SPU 时间**，就能不间断地持续计算出一张代表“玩家视野范围”的暴露图，以及另一张以简单位图形式汇总展示“任意 NPC 视线所及范围”的联合暴露图。

> Because the exposure map was, in fact, a bitmap, we often used it as a cost in our navigation function. The cost of traveling from one node to another was increased by integrating across this bitmap and multiplying by a scale factor. So, for example, we could use our standard pathfinding algorithm to find the best route from an NPC to the player, or we could add the exposure map as an additional cost and the path would minimize the NPC’s exposure to the player’s line of sight. Our first implementation of flanking was done using this exact algorithm, and it produced surprisingly good results in the static case.

正因为暴露图本质上是一张位图，我们经常直接将它作为附加代价引入导航寻路函数中。从一个节点移动到另一个节点的通行代价，会通过沿路径在该位图上进行积分并乘以一个缩放系数（scale factor）来予以提高。举例来说，我们既可以用标准寻路算法求出从某个 NPC 通往玩家的最短路径，也可以把玩家的暴露图作为附加代价叠加进去，从而让求出的路径自动将 NPC 暴露在玩家视线下的程度降至最低。我们第一版侧翼包抄（flanking）功能正是直接用这套算法实现的，在静态场景下它展现出了出人意料的优秀效果。

---

### 34.3 AI Perception ｜ 34.3 AI 感知系统

> One of the fundaments of AI in any game, especially a game focused on stealth, is AI perception. In the *Uncharted* series, AI used a few simple systems to determine their awareness of the world.

在任何游戏中——尤其是主打潜行玩法的游戏里——AI 最核心的基石之一就是 **AI 感知（AI perception）**。在《神秘海域》（*Uncharted*）系列中，AI 曾使用过几套相当简单的系统来判定自身对周围世界的察觉程度。

> First, their sight we determined by a simple frustum and raycasts to check for occlusion. At the start of *The Last of Us*, we used this same system, as shown in Figure 34.2.

首先，视觉是通过一个简单的视锥体（frustum）配合遮挡检测射线来判定的。在《最后生还者》研发初期，我们也沿用了同一套系统，如图 34.2 所示。

![Figure 34.2: The simplest form of perception testing for NPCs had issues.](../images/15-fig34-2.png)
*图 34.2：最简单的固定夹角 NPC 视觉感知测试存在明显缺陷（紧挨在 NPC 身旁两侧的玩家反而落入视锥盲区未被看见 `Unseen player`，而极远处的玩家却因视锥张角无限延伸而被轻易发现 `Seen player`）。*

> Problems arose in playtesting, however. Often, players right next to the NPC would be unseen, while NPCs too far away were noticed, simply because the cone we used for testing was not adequate to represent real vision. The fundamental issue was that, when close, we needed a larger angle of view, but at a distance we needed a smaller one. Using a simple rule—the angle of view for an NPC is inversely proportional to distance—we reinvented our view frustum to be much more effective, as shown in Figure 34.3.

然而，在试玩测试中问题很快就暴露了出来。很多时候，明明就紧贴在 NPC 身旁的玩家反而没被看见，而距离非常遥远的目标却被轻易察觉了——原因仅仅在于我们用于检测的简单圆锥体根本不足以模拟真实的生物视觉。其根本症结在于：**距离近时，我们需要更大的视角宽度；而距离远时，我们需要更窄的视角宽度。** 凭借一条非常简单的法则——**NPC 的视角宽度与距离成反比**——我们重新设计出了效果好得多的视锥体形状，如图 34.3 所示。

![Figure 34.3: This more complex form of vision cone produced better results.](../images/15-fig34-3.png)
*图 34.3：这种改进后的复合“球茎状”视野锥取得了好得多的实际效果（近距离拥有宽广的周边余光，能可靠捕捉贴身玩家 `Seen player`；远距离则收束为窄视束，避免不合理地发现远处侧方玩家 `Unseen player`）。*

> Just because the player could be seen on one frame did not mean the NPCs had instant awareness of him. When an NPC saw the player, he would start a timer. Each frame the player was seen, the timer was incremented. Each frame the player was unseen, the timer was decremented. The player did not count as perceived until the timer reached a specified value (around 1 or 2 seconds for the typical NPC). When in combat, this threshold was much lower, and when the NPC had yet to perceive the player in its lifetime (i.e., the player is in stealth), this threshold was much higher.

仅仅在某一帧能看见玩家，并不意味着 NPC 会瞬间察觉到他的存在。当某名 NPC 看到玩家时，他会启动一个计时器：玩家处于可见状态的每一帧，计时器递增；玩家处于不可见状态的每一帧，计时器递减。直到该计时器累积达到指定阈值（对普通 NPC 而言约为 **1 到 2 秒**）时，玩家才真正算作被感知发现。处于战斗状态时，这个感知阈值会低得多；而当该 NPC 在其生命周期内还从未发现过玩家（即玩家正处于潜行阶段）时，这个阈值则会高得多。

> We tried a number of different approaches to casting rays to check for occlusion. Our initial implementation involved rays to nearly every joint on Joel’s body. Each joint was weighted, and the weighted average was compared against a threshold (typically 60%). If the sum was higher, then the player is counted as visible.

在“如何投射射线进行遮挡检测”这件事上，我们也尝试过好几种不同方案。我们最初的实现方式是朝乔尔（Joel）身体上的几乎每一个骨骼关节都投射射线：每个关节赋予不同权重，然后将未被遮挡关节的加权平均值与一个阈值（通常为 **60%**）进行比较；如果加权和高于阈值，玩家就被判定为可见。

> This produced mixed results. Although it was a decent approximation of when Joel was visible and eliminated the edge cases of being seen when just your head or finger was visible, players found it difficult to anticipate whether a given cover point was safe or not, because of the complexity of the casts.

这种做法的效果喜忧参半。尽管它相当逼真地近似了乔尔的真实可见比例，并消除了“仅仅露出一截头顶或一根手指就被敌人发现”的极端边界情况，但由于多射线加权计算的逻辑过于复杂，**玩家发现自己很难凭直觉预判某个给定的掩体点到底安不安全**。

> After some experimentation, we found that we could use a single point on Joel’s body instead. The location of that point would vary depending on whether we were in combat or stealth, as shown in Figure 34.4. If the player was in stealth, then the point is located in the center of the player’s chest. If the player has engaged an NPC in combat, the point moved to the top of the player’s head. This allows for player favoring perception in stealth while maintaining good visibility in combat.

经过一番实验摸索，我们发现其实完全可以改用乔尔身体上的**单一检测点**来替代全身关节射线。这一个点的具体位置会根据当前处于战斗状态还是潜行状态而动态切换，如图 34.4 所示：如果玩家处于**潜行状态**，该检测点位于**玩家胸口正中央**；如果玩家已经与 NPC 交火进入**战斗状态**，该检测点就会上移至**玩家头顶**。这一巧妙设计既能在潜行阶段提供明显偏向玩家（player-favoring）的宽容感知判定，又能在激烈战斗阶段保持良好的视线可见度。

![Figure 34.4: The left image shows that in stealth, the raycast point is placed on the player’s chest, in order to favor the player. The right image shows that once combat has been initiated, the raycast point is placed much higher onto the top of the head.](../images/15-fig34-4.png)
*图 34.4：左图展示了在潜行状态下（In stealth），射线检测目标点被放置在玩家胸口，以此偏袒玩家（蹲在矮掩体后即便微露头顶也绝对安全且易于预判）；右图展示了战斗一旦打响（In combat），射线检测目标点就会大幅上移至头顶位置。*

> Of note, the NPCs did not cheat with regard to knowing the player’s location in most circumstances. When the player was perceived, the NPC would create an entity object with location and time stamp and then signal all other NPCs with the player’s new location. If the player was not perceived by any NPCs, his location was never updated, instead remained in the previous location.

值得一提的是，在绝大多数情况下，NPC 在获知玩家位置这件事上**绝不作弊**。每当玩家被感知到时，发现他的 NPC 就会创建一个带有位置坐标与时间戳的实体对象（entity object），随后向全场所有其他 NPC 广播同步这一新的玩家位置。如果当前没有任何一名 NPC 感知到玩家，那么他们脑海中的玩家位置就绝不会更新，而是始终停留在上一次暴露的旧位置上。

> The combat cycle of *The Last of Us* was then as follows: The player showed himself, either visibly or by shooting his gun. The NPCs would surround him as best as they could and then began to advance on his position. If they had advanced as close as they could and they hadn’t seen the player in a long enough period (10 s or more), a single NPC was chosen to approach the player’s position to see if he was still there. If he was not, the NPCs then transitioned into the search behavior.

由此，《最后生还者》的标准战斗循环（combat cycle）如下：玩家主动暴露自己（无论是被直接目击还是开枪暴露声源） $\rightarrow$ NPC 们尽可能对玩家形成合围之势，并开始朝他的位置步步推进 $\rightarrow$ 如果他们已经推进到了所能到达的最近掩体，且在足够长的一段时间里（**10 秒或更久**）始终没有再看到玩家，就会挑出唯一一名 NPC 亲自上前靠近玩家最后出现的位置，核查他是否还躲在那里 $\rightarrow$ 如果确认不在，全体 NPC 随后转入**搜索（search）**行为。

> In our original focus tests, this combat cycle took far too long—nearly 2 min on average. Quite often, the player would have moved on long ago and would feel like the NPCs were not responsive. Our solution to this problem was to cheat. If the player moved further than 5 m from where the NPCs thought he was, he was considered to have snuck away, and we forced an NPC to approach his position immediately, so that they could enter search more quickly. This reduced the combat cycle to about 30 s and worked very well for pacing purposes.

然而在我们最初的玩家焦点测试（focus tests）中，这一套战斗循环耗时实在太久了——平均下来足足要花将近 **2 分钟**！很多时候，玩家老早就已经潜行转移到别处去了，结果只会觉得这群 NPC 反应呆滞迟钝。针对这个问题，我们的解决办法是**适度作弊**：只要玩家的真实位置距离 NPC 以为他待的地方超过了 **5 米**，系统就判定玩家已经悄悄溜走，并**立即强制指派一名 NPC 上前核查那个旧位置**，从而让他们能更快地切入搜索状态。这一改动将整套战斗转搜索周期大幅缩短到了 **30 秒左右**，对把控实战节奏起到了极佳的效果。

---

### 34.4 Cover and Posts ｜ 34.4 掩体与驻点系统

> Where to stand/take cover is one of the most fundamental decisions AIs need to make, and it is also one of the hardest. In order to properly rate and evaluate the best cover and open locations, you first need to gather a set of potential locations. We called these *posts*.

“该站在哪里 / 该躲进哪个掩体”是游戏 AI 需要做出的最基础的决策之一，同时也是最难做好的决策之一。为了妥善评估并打分选出最佳的掩体点与开阔站位点，你首先需要收集一批潜在的候选空间位置。我们将这些候选位置统称为**驻点（posts）**。

> We had two distinct types of posts. The firsts were *cover posts*. These were gathered for each NPC in a radius around the NPC’s location. Candidates were any cover spot facing away from the threat (all possible cover spots were precalculated by a tool analyzing the collision mesh). After we gathered the closest 20 cover spots for each NPC, we submitted them as a single job. Each frame, we would cast up to 160 rays to these different spots, each cover spot requiring 4 rays to determine whether the NPC could shoot and hit their target. When all of the rays for a given set of cover were complete, those covers where every ray was blocked were rejected, as shown in Figure 34.5.

我们设计了两种截然不同的驻点类型。第一种是**掩体驻点（cover posts）**。系统会在每个 NPC 当前位置周围一定半径内为其收集候选点，所有背向威胁源的掩体点均可入选（关卡中所有可能的掩体点均由离线工具通过分析碰撞网格预先计算生成）。在为每名 NPC 收集好距离最近的 **20 个掩体点**后，我们会将它们打包成单个异步任务提交。每一帧，我们最多向这些不同点位投射 **160 条射线**——每个掩体点需要投射 **4 条射线**，用来判定 NPC 躲在该处时能否探身射击并命中目标。当某组掩体的全部射线检测完成后，那些 **4 条射线全都被阻挡**的掩体点就会被直接剔除，如图 34.5 所示。

![Figure 34.5: Any cover post whose raycast is blocked is rejected.](../images/15-fig34-5.png)
*图 34.5：任何向玩家投射的射击验证射线完全被阻挡的掩体驻点（星标点位中无虚线连通视线者）都会被直接剔除。*

> We called the second type of post as an *open post*. Open posts were points in the world around the player. Primarily, these were used to find a good location for the NPCs to check the player’s last known location when they were sent forward to begin a search. We again cast rays from these locations to the last known player position and rejected any whose raycast failed. In addition, we did a pathfind, limited to 20 per frame, from every NPC to every viable post for use in our post selectors.

我们将第二种驻点称为**开阔驻点（open post）**。开阔驻点是围绕玩家周围生成的一批普通世界坐标点。它们主要用于在指派 NPC 前压展开搜索时，为其挑选一个能够看清玩家最后已知位置的理想核查站位。同样地，我们会从这些开阔驻点向玩家的最后已知位置投射射线，并剔除任何射线被遮挡的点位。除此之外，我们还会从每名 NPC 出发、向每一个有效的候选驻点执行寻路计算（全局限制为**每帧最多 20 次寻路**），所得路径数据将供后续的驻点选择器（post selectors）使用。

> Once we had a valid set of posts, we could then do analysis to select the location the NPC should use. Since every NPC behavior is significantly different, this used different criteria depending on what the NPC was doing at the time. We called these *post selectors*. Post selectors were defined in our LISP-based scripting language, with an example shown in Listing 34.1. We had 17 different post selectors when we shipped *The Last of Us*.

一旦拿到了有效的候选驻点集合，我们就可以展开分析，选出 NPC 真正应该前往的目标位置。由于 NPC 的每一种行为诉求都存在显著差异，系统会根据 NPC 当时正在执行的动作采用完全不同的评估准则组合。我们将这些评估器称为**驻点选择器（post selectors）**。驻点选择器使用我们基于 LISP 的内部脚本语言进行定义，代码清单 34.1 展示了一个具体示例。在《最后生还者》正式发售时，我们一共拥有 **17 种不同的驻点选择器**。

**Listing 34.1. This script defines a post selector which locates a good place to hide. ｜ 代码清单 34.1：这段脚本定义了一个用于寻找理想藏身处的驻点选择器（`panic` 恐慌躲藏选择器）。**

```lisp
(panic
    ;; 指定感兴趣的驻点类型：仅筛选掩体驻点（cover）
    :post-type (ai-post-type cover)
    ;; 定义连乘评估准则列表（所有准则输出 [0.0, 1.0] 归一化分值并相乘）
    :criteria (ai-criteria
        ;; 准则 1：从 NPC 当前位置到该掩体的寻路路径必须合法可达
        (ai-criterion-path-valid)
        ;; 准则 2：必须在规定的逼近半径范围之内
        (ai-criterion-within-close-in-dist)
        ;; 准则 3：该掩体点当前未被其他同伴占用
        (ai-criterion-available)
        ;; 准则 4：【关键防穿帮准则】前往该掩体的静态寻路轨迹不能迎着玩家靠近奔跑
        (ai-criterion-static-pathfind-not-near-player)
        ;; 准则 5：掩体位置不能绕到玩家身后（恐慌躲藏应当退避而非绕后）
        (ai-criterion-not-behind-the-player)
        ;; 准则 6：基于距离的连续评分曲线（3米内得分为 0.0，5米及以上得满分 1.0，中间线性插值）
        (ai-criterion-distance
            :curve (new-ai-point-curve
                ([distance 3.0] [value 0.0])
                ([distance 5.0] [value 1.0])
            )
        )
    )
)
```

> Each post selector defined what type of post it was interested in (in this case, cover and a number of different criteria). The criteria were different for each different selector and could easily be iterated on at runtime by reloading the script.

每一个驻点选择器都会声明它所关注的驻点类型（在清单 34.1 的例子中是 `cover` 掩体类型，外加一系列不同的评估准则）。不同的选择器拥有各自独特的准则组合，而且策划与程序员可以在游戏运行时通过**热重载脚本（reloading the script）**极其便捷地反复调优迭代。

> Of particular interest is the criterion **ai-criterion-static-pathfind-not-near-player**. Many times, during focus tests, players would complain that NPCs would rush forward to take cover. With some debugging, we determined that the issue was that a particular cover was the best cover choice, but in order to pathfind there, the NPC would need to move toward the player, so that they could then move away again, as shown in Figure 34.6.

在清单的众多准则中，尤其值得拿出来细讲的是 **`ai-criterion-static-pathfind-not-near-player`**（静态寻路轨迹不靠近玩家）。在早期的玩家焦点测试中，试玩者曾多次抱怨“NPC 会莫名其妙迎着玩家往前猛冲去找掩体”。经过一番调试排查，我们查明了病因：某个掩体点本身确实是几何条件最优的绝佳掩体，但受地形阻隔影响，NPC 若要寻路过去，必须**先朝着玩家的方向跑一段路绕过墙头，然后才能再折返远离玩家躲进掩体**，如图 34.6 所示。

![Figure 34.6: Sometimes the best cover could not be determined without a path. If the path to the cover required running toward the player for too long, as in this example, then the cover would be rejected.](../images/15-fig34-6.png)
*图 34.6：有些时候，不结合真实寻路路径就无法判断一个掩体到底合不合适。如果通往理想掩体（Ideal cover）的路径要求 NPC 像本例这样朝着玩家方向迎面奔跑过长时间，那么该掩体就会被直接否决剔除。*

> The solution was to write a criterion that used the pathfind information we had for every NPC to every viable cover. These paths were calculated in a round robin fashion and took about a 1/2 s to refresh, gathered at the same time as the cover-to-player raycasts. We would then analyze the path the NPC would take to each cover point, and if that path involved running toward the player for an extended period, then we would reject that cover.

我们的解决方案是专门编写一条评估准则，直接利用我们为每个 NPC 到每个有效掩体预先计算好的寻路路径信息。这些路径与“掩体到玩家”的射线检测同步采集，采用轮询（round-robin）方式分帧计算，完整刷新一轮大约需要 **0.5 秒（1/2 s）**。随后我们会分析 NPC 前往各个掩体点所必经的具体路径轨迹；只要发现某条路径包含“朝玩家方向持续奔跑较长一段时间”的路段，我们就会将该掩体直接一票否决。

> There were, in fact, two major systems operating in parallel. The first system gathered pathfinding information, raycasts, etc. The second simply processed these data using the post selectors. Since the source data were all gathered on previous frames, these post selectors could be evaluated for very low cost on the SPUs. Each criterion would produce a float value normalized between zero and one; all of the criteria for a given post selector and a given post would then be multiplied together, and the resulting value would be that particular post’s rating for that particular post selector. Next, all the posts would be sorted by rating, and the ideal post determined, simply by being the post with the highest rating, as shown in Figure 34.7.

事实上，底层有**两大核心系统在并行运转**：第一个系统专门负责跨帧收集寻路信息、射线检测结果等原始空间数据；第二个系统则纯粹使用驻点选择器对这些数据进行批处理评估。由于全部源数据都是在之前的帧里提前采集就绪的，这些驻点选择器可以在 SPU 上以极低的计算开销飞速完成评估。每一条评估准则都会产出一个归一化在 `0` 到 `1` 之间的浮点数；对于给定的驻点选择器与给定的候选驻点，将其名下所有准则的分值**全部相乘**，所得乘积就是该驻点在该选择器下的最终评分（rating）。接下来，所有候选驻点按评分高低排序，得分最高的那个点即被确定为**理想驻点（ideal post）**，如图 34.7 所示。

![Figure 34.7: Every post is rated and the one with the highest number wins.](../images/15-fig34-7.png)
*图 34.7：每个有效候选驻点都会算出 `[0, 1]` 之间的连乘综合评分（如图中 `0.61`、`0.95`、`0.85`、`0.15`），得分最高者（`0.95`）胜出成为理想驻点（Ideal post）。*

> Ratings would be different for each post per post selector and unique NPC. A post that was rejected for *panic* might be the ideal for *advance*. Note that all of the criteria for all of the posts and post selectors were evaluated continuously, so there was no delay when the NPC switched states—the ideal post for any given post selector was always available.

对于每一名不同的 NPC 以及每一种不同的驻点选择器，同一个驻点算出来的评分都会截然不同——一个在 *panic*（恐慌躲藏）选择器中被零分淘汰的驻点，放到 *advance*（战术推进）选择器里反而可能是满分理想驻点。特别需要注意的一点是：**所有候选驻点针对全部驻点选择器的所有准则都是在后台不间断持续评估的**；因此，当 NPC 发生状态切换时**完全没有任何延迟**——任意给定驻点选择器所对应的理想驻点随时都是现成可用的！

---

### 34.5 Skills, States, and Behaviors ｜ 34.5 技能、状态与行为栈

> The NPC’s top-level states, which we called *skills*, were part of an FSM. Skills were prioritized, and each skill queried every frame whether it wished to run. The skill with the highest priority won. Examples of skills include *panic*, *advance*, *melee*, *gun combat*, *hide*, *investigate*, *scripted*, and *flank*.

NPC 的顶层状态——我们称之为**技能（skills）**——隶属于一个有限状态机（FSM）。所有技能均按优先级高低排列，每一帧都会逐一轮询每个技能是否希望运行，最终由优先级最高的技能胜出接管控制权。技能的具体实例包括：*panic*（恐慌）、*advance*（推进）、*melee*（近战）、*gun combat*（枪战）、*hide*（躲藏）、*investigate*（调查）、*scripted*（受控演出脚本）以及 *flank*（侧翼包抄）。

> Each skill included its own state machine. So, for example, *gun combat* could be in the *advance* or the *back away* state. Note that these were high-level states and didn’t typically directly interface with the animation or pathfinding systems. Instead, a separate object known as a *behavior* would be pushed onto a behavior stack. Behaviors were on much lower level and were much simpler than the top-level states. Examples include MoveToLocation, StandAndShoot, and TakeCover.

每一个技能内部都包含它自己的子状态机。举例来说，*gun combat*（枪战）技能内部可以处于 *advance*（向前推进）状态或 *back away*（边打边退）状态。请注意，这些依然属于高层战术状态，通常不会直接与底层动画系统或寻路系统打交道。取而代之的是，它们会将一个名为**行为（behavior）**的独立轻量对象压入**行为栈（behavior stack）**中。行为所处的层级要低得多，逻辑也比顶层状态简单纯粹得多，典型例子包括 `MoveToLocation`（移动到指定位置）、`StandAndShoot`（站立射击）以及 `TakeCover`（进入掩体）。

---

### 34.6 Stealth ｜ 34.6 潜行与搜索机制

> Stealth was handled by two separate skills. The *investigate* skill understood how to respond to a distraction sound and had a custom post selector. If the NPCs were in their standard scripted states—fully controlled by designer-created scripts that would tell them where to move, when to move, and even what audio dialog to play—then when an audio gameplay event signaled a distraction, NPCs would request the role of an *Investigator*. Whichever NPC got that role would then walk to the ideal post as specific by the custom post selector and play an animation. If they found nothing, they would return to their previous location and pick up their script where it left off.

潜行阶段由两个独立的技能分工处理。其中，*investigate*（调查）技能懂得如何响应诱敌声响（如玩家投掷酒瓶或砖头的声音），并配有一个专属定制的驻点选择器。当 NPC 们平时处于标准的受控脚本状态（`scripted` states）——即完全由关卡策划编写的脚本控制他们该往哪走、何时走，乃至播放哪句语音台词——此时一旦有音频玩法事件发出了诱敌声响信号，周围的 NPC 就会纷纷申请 **Investigator（调查员）** 这一角色。最终获得该角色的那名 NPC 会脱离脚本，缓步走向由该专属驻点选择器挑出的理想驻点，并播放一段查看动画。如果一无所获，他就会走回先前的原位，**从刚才离开时的脚本断点处无缝恢复执行（pick up their script where it left off）**。

> This was the case if the player had not been located yet. If the NPCs were already aware of the player, they entered the *search* state. *Search* involved procedurally partitioning the map and sending the NPCs to search it. Where to search was solved by the *search map*. The search map was a series of grid cells. If the player’s location was known, all cells would be empty except the player’s current location. Once the player’s location was lost, however, the active cells would then bleed into their neighbors over time, and the potential location of the player would spread out to cover the map, as shown in Figure 34.8. Using the exposure map, any cells currently visible to an NPC would be cleared each frame. The result was a grid of cells that represented, roughly, the potential locations of the player from the NPC’s perspective, who could then search in a relatively intelligent fashion.

以上是玩家尚未暴露行踪时的处理逻辑。而如果 NPC 们此前已经发现了玩家（即从交火或目击后跟丢目标），他们则会进入 *search*（搜索）状态。*Search* 状态涉及对地图进行程序化分区（procedurally partitioning），并分派各名 NPC 前往不同区域搜寻。至于“具体该去搜哪里”，则交由**搜索图（search map）**来求解。搜索图由一系列网格单元（grid cells）构成：当玩家位置明确已知时，除了玩家当前所在的那个格子外，其余所有格子均为空；然而一旦丢失了玩家的位置，处于激活状态的格子就会随时间推移不断向相邻格子**渗流扩散（bleed into their neighbors）**，代表玩家潜在藏身位置的网格区域便会逐步蔓延覆盖整张地图，如图 34.8 所示。与此同时，系统每一帧都会利用 NPC 的**暴露图（exposure map）**，将当前处于任意 NPC 视线范围内的所有网格单元全部清空。如此一来，最终留下的网格单元就大致勾勒出了从 NPC 主观视角推算出的“玩家潜在藏匿区域”，指引他们以一种相当聪明合理的方式展开地毯式搜捕。

![Figure 34.8: Search map locations spread out until within an NPC’s line of sight.](../images/15-fig34-8.png)
*图 34.8：搜索图中的潜在目标网格从玩家最后现身处沿通道逐格向外扩散（图中箭头所示），一旦扩散至右上角 NPC 视线锥（虚线）所及的暴露区域内便会被实时擦除清空。*

---

### 34.7 Lethality ｜ 34.7 致命性与战斗协调器

> Games can create threatening enemies in a few ways. Enemies can take a lot of damage—in *The Last of Us* this broke immersion since you were supposed to be fighting humans. The number of enemies could be high—this directly contradicts our goal of making the player care about each and every kill. The enemies could deal a lot of damage—a possibility. The enemies could be very good at being hard to hit—another possibility.

电子游戏通常有几种营造敌人威胁感的手段：其一，让敌人变得非常耐打（高血量）——但在《最后生还者》里这会严重破坏沉浸感，因为你面对的理应是血肉之躯的普通人类；其二，堆叠庞大的敌人数量（人海战术）——但这直接背离了我们“让玩家在乎每一次杀戮”的核心设计初衷；其三，让敌人能够造成高额伤害——这是一条可行之路；其四，让敌人非常善于隐蔽闪避、极难被击中——这是另一条可行之路。

> We began by focusing on a concept we called *lethality*. Lethality meant that if a single enemy could kill the player, then every shot was frightening. One of the simplest and most successful things we did was make every shot the player received play a full body hit reaction. This meant that getting shot would not only deal significant damage but also take away control while the animation played out. In fact, it was the loss of control that most affected players. Those few moments of helplessness meant that every shot became a punctuation mark, a pause in the flow of the action that didn’t let them forget their mistake.

我们首先聚焦于一个我们称之为**致命性（lethality）**的核心概念。致命性意味着：只要单单一名敌人就足以置玩家于死地，那么敌人射出的每一发子弹都会令人胆寒。我们所做的最简单、也最成功的一件事，就是让玩家每挨一枪都强制播放一段**全身受击反应动画（full body hit reaction）**。这意味着中弹不仅会扣除可观的生命值，更会在受击动画播放期间**暂时剥夺玩家对角色的操作控制权**。事实上，真正对玩家心理冲击最大的恰恰就是这种“失控感”。那短短几瞬间的无助体验，让每一次中弹都化作了战斗乐章中的一个沉重“标点符号”——动作流畅感骤然停顿的一拍，让玩家根本无法忽视并忘却自己刚才犯下的走位失误。

> Another way we made enemies lethal was by making sure to provide a threat whenever possible. This meant whenever an NPC had the ability to shoot the player, they would always choose to do that. With that said, it was only necessary for one NPC to be shooting the player at any given time; all other NPCs could spend their time taking cover, flanking, etc.

我们提升敌人致命性的另一种手段，是确保只要有机会就时刻向玩家施加火力威胁。这意味着每当某名 NPC 具备向玩家开枪射击的条件时，他永远都会果断选择开火。话虽如此，在任意时刻场上其实**只需要有一名 NPC 正在朝玩家开火**就足够构成压制了；其余所有 NPC 完全可以把时间花在寻找掩体、侧翼包抄等战术机动上。

> What this meant was that we needed a way for NPCs to coordinate with one another. We created a system we called the *Combat Coordinator*. The Combat Coordinator was simply a global object that managed each NPC’s role. The roles include *Flanker*, *Approacher*, *Investigator*, *StayUpAndAimer*, and *OpportunisticShooter*.

这就意味着我们需要一套机制让 NPC 们能够彼此协调分工。为此，我们打造了一套名为**战斗协调器（Combat Coordinator）**的系统。战斗协调器本质上就是一个统一管理每名 NPC 战术角色（role）的全局单例对象。它所管控的角色包括：*Flanker*（侧翼包抄者）、*Approacher*（逼近核查者）、*Investigator*（潜行调查员）、*StayUpAndAimer*（架枪瞄准压制者）以及 *OpportunisticShooter*（机会主义射手）。

> Whenever a particular NPC desired a given role, they called the `RequestRole()` function on the Combat Coordinator. If that role was available, the function returned success, the NPC called `AcknowledgeRole()`, and no other NPC could take that role until they released it.

每当某名特定 NPC 想要承担某个给定角色时，他就会调用战斗协调器上的 `RequestRole()` 函数。如果该角色当前空缺可用，函数便返回成功，接着该 NPC 调用 `AcknowledgeRole()` 确认接管该角色；在此之后，直到他主动释放该角色之前，其他任何 NPC 都无法再抢占这一角色。

> The purpose of the *OpportunisticShooter* role was to make sure there was at least one NPC focusing on shooting the player at any given time. If any NPC was able to see and shoot the player from their current location, they requested this role. Once they had the role, they instantly began shooting the player. This greatly increased the lethality of the NPCs. Note that when an NPC had this role, they would instantly stop whatever they were doing—even mid animation—and blend to standing and shooting at the player. In earlier playtests, they were noticeably slow in transitioning to shooting, with the result that oftentimes the player would be almost completely untouched when rushing.

设立 *OpportunisticShooter*（机会主义射手）这一角色的唯一目的，就是确保在任意时刻场上至少有一名 NPC 正全神贯注地朝玩家倾泻火力。只要任何一名 NPC 在其当前位置能够看见并射中玩家，他就会立即申请该角色；一旦获批，便会在第一时间朝玩家开火。这极大地提升了 NPC 的致命压迫感。请特别注意：**当一名 NPC 拿到该角色时，他会瞬间中止自己正在做的任何事情——哪怕当前动画才刚播到一半（even mid animation）——直接强行动画混合（blend）切入站立朝玩家射击的姿态！** 在早期的试玩测试中，NPC 切换到开枪姿态的过渡明显偏慢，结果导致玩家一路猛冲莽脸时往往能毫发无损地全身而退。

---

### 34.8 Flanking ｜ 34.8 侧翼包抄算法演进

> The role of the Combat Coordinator was not simply to be a gatekeeper to a few conceptual roles. In some cases, the coordinator would only allow a single, ideal NPC to take a given role. The best example of this is the *Flanker* role. Each NPC would run a pathfind in every frame to determine their best flank route. Each flank route would then be rated based on cost, and the coordinator would choose an ideal *Flanker* for the frame. If any NPC requested to flank the player but wasn’t the ideal *Flanker*, their request would be rejected. Sometimes, as in the case of the *OpportunisticShooter*, we simply wished for the role to be taken as quickly as possible, so we would simply assign the role on a first come, first serve basis.

战斗协调器的职责绝不仅仅是给几个概念性的角色当“看门人（gatekeeper）”那么简单。在某些战术场景下，协调器只会精挑细选出**全场唯一一名条件最理想的 NPC** 来担任特定角色，其中最典型的代表就是 *Flanker*（侧翼包抄者）角色。每一帧，每名 NPC 都会运行一次寻路，计算出各自最佳的侧翼包抄路线；随后协调器会根据寻路通行代价对所有人的包抄路线进行打分评比，并选出当帧全场最理想的唯一一名 *Flanker*。如果有其他并非最佳人选的 NPC 申请去包抄玩家，他们的请求就会被协调器直接驳回。而在另一些场景下（例如前文的 *OpportunisticShooter* 机会主义射手），我们只希望该角色能被越快接管越好，因此协调器就会直接按照**“先到先得（first come, first serve）”**的原则立即予以分配。

> Although we originally used the exposure map to determine flanking, in practice this produced a number of issues. Because the exposure map changed as the player moved, often the flank routes could vary wildly from one frame to the next, and a corridor the algorithm identified as unexposed last frame could become exposed very quickly if the player was just around the corner.

尽管我们最初是利用**暴露图（exposure map）**来求解侧翼包抄路线的，但在实战打磨中这套做法暴露出了一系列棘手问题。因为暴露图会随着玩家的走动实时剧烈变化，求出的包抄路线往往在相邻两帧之间发生天翻地覆的摇摆跳变；而且，如果玩家恰好就在街角拐弯处，上一帧刚被算法判定为“完全隐蔽安全”的一整条走廊，可能在下一帧转瞬之间就彻底暴露在玩家枪口之下。

> The solution was to use a cost function based on the current *combat vector*. The combat vector was simply the current direction of combat from the player’s perspective, calculated by averaging the NPC positions weighted by any shots that had been fired recently. Given the current combat vector, the cost function for flanking a given NPC was a fixed shape in the direction of that vector, as shown in Figure 34.9.

最终解决这一顽疾的方案，是改用一套基于当前**战斗向量（combat vector）**的寻路代价函数。所谓“战斗向量”，就是从玩家视角看过去的当前正面交火主方向——通过对全场所有 NPC 的位置坐标按“近期开火射击情况”做加权平均即可求得。一旦确定了当前的战斗向量，任意 NPC 进行侧翼包抄时的寻路代价函数，就是一个沿着该战斗向量方向延伸的**固定几何形状代价场（fixed cost shape）**，如图 34.9 所示。

![Figure 34.9: The combat shape rotates with the direction of the combat vector.](../images/15-fig34-9.png)
*图 34.9：包抄寻路的梯形/扇形代价几何场（Cost shape）会随着玩家指向敌群主火力的战斗向量（Combat vector）方向同步旋转。*

> The closer to the center line (the line directly in the path of the combat vector), the higher the cost for pathfinding. The result of using this cost function was that flanking paths immediately attempted to move a large distance to the side and come around from behind, which was precisely what the player expected. In addition, the obstacles in the way were immaterial to how the cost function was created, and we instead let the pathfinding handle finding the path.

在代价场覆盖范围内，越靠近正中心轴线（即正对战斗向量延伸方向的那条中线），寻路的通行代价就越高。采用这套代价函数带来的直接效果是：求出的侧翼包抄路径会**立刻尝试先向侧面横向拉开一大段距离，然后再从侧后方迂回包抄过来**——而这恰恰就是玩家心目中最符合直觉的标准包抄走位！不仅如此，场景中具体的障碍物分布对这套代价函数的生成毫无影响（从而彻底消除了视线跳变引发的路径抖动），绕开障碍物找路的工作全权交给底层寻路器去自然处理即可。

---

### 34.9 Polish ｜ 34.9 打磨与焦点测试

> Once the AI decision making was in place, dialog could be layered in, animations could be polished, and setups could be scripted. Dialog in particular allowed the AI to communicate the decisions they make to the player, so that the NPCs could appear to be as intelligent as they sometimes were.

一旦 AI 的核心决策骨架搭建就绪，我们就可以往上一层层叠加战术语音对话、精细打磨角色动画，并编排遭遇战开场布局了。这其中，**语音对话（dialog）**发挥了至关重要的作用——它让 AI 能够将自己做出的内部战术决策清晰地传达给玩家，从而让 NPC 在玩家眼里展现出的聪明程度，终于配得上他们内在真实的智能水平。

> Then came focus testing, and more focus testing. Indeed, half of our implementation decisions were made in response to videos of players playing the game. In general, spatial analysis of the play space was perhaps the biggest win for us in terms of improving the AI’s decision making. Combining that with the Combat Coordinator produced NPCs that made coordinated, informed decisions in a dynamic play space and appeared to be working together as a group.

紧接着就是一轮又一轮无休止的**玩家焦点测试（focus testing）**。毫不夸张地说，我们整整一半的代码实现决策，都是看完玩家实际游玩录像后针对暴露出的问题做出的回应。总体而言，在提升 AI 决策质量方面，对游玩空间的**深度空间分析（spatial analysis）**或许是我们取得的最大胜利。将强大的空间分析能力与全局**战斗协调器（Combat Coordinator）**结合在一起，最终塑造出了一群能够在瞬息万变的动态空间里做出有据可依、彼此协同的明智决策，并且看起来真正在像一支团队一样并肩作战的鲜活 NPC。

---

### 34.10 Conclusion ｜ 34.10 结语

> In the end, we achieved our goal. The enemies had personality and had some sort of life, and most importantly, killing the enemies in *The Last of Us* was hard—not in the sense of difficulty but in a more emotional, more visceral sense. Because every enemy was a threat, every enemy felt more real and more alive, and because they felt alive, the player was able to build a small connection with them. The violence in *The Last of Us* was disturbing, not merely because of its graphic nature but because the player cared about the people they were attacking. The NPCs worked together, like real people. The NPCs fled and hid when threatened, like real people. The NPCs made good choices about where to go and how to get there, and most of the time they didn’t destroy the illusion the player had immersed themselves in.

最终，我们达成了立项之初的目标。游戏里的敌人拥有了个性，仿佛被赋予了某种鲜活的生命；而最关键的是，在《最后生还者》中杀死敌人变成了一件很“艰难”的事——不是指操作难度上的难，而是指在情感层面、在直击内心的生理共情层面上让人倍感沉重。正因为每一名敌人都是致命的威胁，每一名敌人才显得更加真实、更加鲜活；也正因为他们如此鲜活，玩家才得以与他们建立起一丝微妙的情感连接。《最后生还者》中的暴力之所以令人揪心不安，绝不仅仅是因为画面表现上的写实残酷，更是因为玩家真的在乎自己正在攻击的这些活生生的人。这些 NPC 会像真人一样相互配合；在遭遇生命威胁时，他们会像真人一样恐惧逃窜、寻找掩护；他们懂得明智地抉择该去向何方、又该如何安全抵达，并且在绝大多数时候，他们都没有打破玩家深深沉浸其中的那层真实幻觉。

> What we ended up with was not perfect by any means, but it answered the question of whether players cared about the people they were killing. They did.

我们最终交出的答卷绝非完美无缺，但它确确实实回答了最初的那个问题——玩家究竟会不会在乎自己亲手杀死的那些人？**他们在乎了。**

---

### References ｜ 参考文献

> *(注：原书本章末尾未附独立参考文献列表 / No standalone references section was included at the end of this chapter in the original book.)*
