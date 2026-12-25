# [2021 Ch.11] 一声“啊啊啊”就征服了我：论游戏 AI 中反应设计的重要性（You had me at 'AAAAHHH' – On the importance of reactions in game AI）

> **原书出处**：*Game AI Pro – Online Edition 2021* (Chapter 11, pp. 1–8)  
> **作者**：Sergio Ocio Barriales  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter11_You_had_me_at_AAAAHHH_On_the_importance_of_reactions_in_game_AI.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文原著，**只需读完本部分（约 8 分钟）**，即可 100% 掌握 3A 开放世界与动作/潜行游戏中 AI 反应（Reactions）设计的底层哲学、跨架构选型权衡、核心感知与受击反应矩阵，以及工业界消除“机械重复感”的实战工程参数与避坑法则。

### 1. 核心痛点与设计定位：为什么再聪明的决策算法也会被糟糕的“反应”毁掉？

在游戏 AI 研发中，工程师往往将绝大部分精力倾注在行为树、GOAP 或 HTN 等**决策系统（Decision-Making）**上，却忽视了 AI 接收突发刺激瞬间的**反应设计（Reaction Design）**。本章作者 Sergio Ocio Barriales（曾主导《细胞分裂：黑名单》《看门狗 2》《毁灭战士：永恒》等 3A 大作 AI 研发）开门见山地指出：**游戏 AI 的头号目标不是构建完美物理仿真，也不是求取数学最优解，而是塑造“表象人工智能（Apparent Artificial Intelligence）”——即一场令玩家信服且愉悦的智能幻觉。**

在现代 3A 游戏中，玩家与开发者之间存在名为 **“怀疑的悬置（Suspension of Disbelief）”** 的隐性契约：只要反馈真实自洽，玩家就愿意忽略底层的虚拟之处；而一旦 NPC 对玩家重大行为毫无反应、反应失当，或多人同帧做出一模一样的惊吓动作，玩家就会瞬间看穿“烟雾与镜子（Smoke and Mirrors）”背后的代码幕布，判定 AI “出 Bug”或“愚蠢”。

#### （1）本章所探讨的“反应”边界
广义上 AI 的任何行为切换都可视为反应，但本章聚焦的是**由突发外部刺激（Stimuli）引发、必须带有一定紧迫感即时处理的响应行为**（例如：听见枪声、中弹受击、转角贴脸撞见玩家），而非慢节奏的日程状态切换（例如：“下午 5 点到了，该停工回家了”）。在现代 3A 标准下，玩家期待**不依赖 UI 弹窗提示，直接通过 NPC 的肢体动画、朝向急停与战术呼喊（Barks）读懂 AI 内部状态的剧变**。

#### （2）四大主流决策架构处理“反应”的工程优劣对比

尽管良好的反应设计原则独立于底层决策架构，但不同架构在落地反应控制时有着截然不同的工程权衡：

| 架构方案 | 处理反应的核心机制 | 工程优势 | 核心痛点与局限性 |
| :--- | :--- | :--- | :--- |
| **状态机（FSM / HFSM）** | 直接将反应建模为状态转移（State Transitions），与普通行为切换无异 | 直观简单，状态量少时极易把控表现 | **扩展性极差**：当反应种类繁多时，状态连线呈爆炸式增长，极难维护与控制 |
| **行为树（Behavior Trees）** | 将外部刺激处理置于高优先级分支强行打断（Bail out）低优先级子树，或在特定节点**动态注入行为**（如《光晕 2》） | 兼顾模块化与策划可控性，打断优先级清晰 | 若缺乏优雅的动态注入机制，树结构容易被大量高优先级反应判断污染 |
| **自动规划器（GOAP / HTN）** | 外部刺激修改世界状态后，触发局部或全局**重规划（Re-plan）**（如《极度恐慌 F.E.A.R.》） | **扩展性极佳**，能结合复杂世界状态自动涌现合理的后续行动 | **反应表现较难精准受控**：面对完全相同的输入刺激，规划器可能因当前世界状态或目标的微小差异选出截然不同的解法，不利于精确传达设计意图 |
| **独立反应规则系统（Rule-based）** | 剥离于主决策系统之外，单独构建一套基于规则匹配的反应控制器（如《耻辱 2》《看门狗 2》） | **职责彻底解耦**，主决策树专注长线战术，规则库专注毫秒级即时反馈与语音/动画精确匹配 | 需要额外维护主决策系统与独立反应层之间的状态同步与抢占接管协议 |

#### （3）反应设计的“铁三角”目标
1. **高影响力玩家行为必有反馈（Always Provide Feedback）**：只要玩家做出了预期会惊动 AI 的高影响力操作，AI 就必须给出明确回应，绝不当“木头人”。
2. **情境契合度（Contextually Appropriate）**：严禁**过度反应（Overreact）**（如玩家只是吹了声口哨，NPC 却狼狈扑倒闪避），也严禁**反应不足（Underreact）**（如汽车即将迎面撞上，NPC 却视若无睹）。
3. **可读性与一致性（Readable & Consistent）**：尤其在潜行游戏中，戏耍和利用 NPC 的感知规律本身就是核心玩法。同一个反应可以做多个动画变体来防腻，但**反应的类别（Category）与强度等级（Intensity）必须严格一致**，确保玩家能通过模式识别学会与 AI 博弈。

---

### 2. 系统运行闭环：从感知刺激到差异化反应的完整管线

结合全章对受击反应、感知反应、高层状态机跃迁以及反重复机制的论述，我们可以将现代 3A 动作/潜行游戏的 AI 反应处理管线提炼为如下闭环架构：

```mermaid
flowchart TD
    Stimuli["外部突发刺激 (物理碰撞 / 视野捕捉 / 枪声噪音 / 诱饵)"] --> TypeBranch{"刺激通道分流"}

    TypeBranch -- "直接物理接触/碰撞" --> HitCalc["受击参数解算 (冲击力大小 + 冲击方向 + 命中部位)"]
    HitCalc --> HitReact["播放分级受击反应 (爆头 vs 四肢) 并写入持久化伤害状态 (Damage State)"]

    TypeBranch -- "视觉(体积+射线) / 听觉(距离)" --> PerceptEval["感知评估层 (当前高层状态 + 贴脸距离 + LKP确信度 + 被套路次数)"]

    PerceptEval --> Case1["常规入战跃迁: 区分 Precombat->Combat 与 Search->Combat"]
    PerceptEval --> Case2["极近距离贴脸冒出: 绕过常规累积, 瞬时满警觉抢占反应"]
    PerceptEval --> Case3["位置偏离与扑空: 远偏离播惊讶+移动急停; LKP扑空播困惑转Search"]
    PerceptEval --> Case4["战术失效反制: 连续第 N 次被同一诱饵套路 -> 识破异常并呼叫增援"]

    Case1 --> AntiRep["反重复调制层 (Mitigating Repetition)"]
    Case2 --> AntiRep
    Case3 --> AntiRep
    Case4 --> AntiRep

    AntiRep --> BarkCtrl["语音防复读: 具体高光台词加冷却锁, 冷却期降级为通用呼喊"]
    AntiRep --> GroupCtrl["群体空间去重: 并发人数配额限制 + 动画多变体 + 异构行为混搭(惊吓/逃跑)"]
    AntiRep --> TimeCtrl["生理延迟随机化: 注入 0.2~0.4 秒人类反应时随机抖动, 消除同帧机械感"]

    HitReact --> Output["最终视听表现输出 (动画 + 运动控制 Locomotion + 智能语音) -> 守护玩家沉浸契约"]
    BarkCtrl --> Output
    GroupCtrl --> Output
    TimeCtrl --> Output
```

如上图所示，动作游戏 NPC 的一生在最高抽象层通常由一个极简的**四态有限状态机**统领（对应原书图 1）：
- **`PRECOMBAT`（战前常态）** $\rightarrow$ 可跃迁至 `COMBAT`、`SEARCH` 或 `DEATH`；
- **`COMBAT`（交战状态）** $\leftrightarrow$ 可与 `SEARCH` 双向切换，或跃迁至 `DEATH`；
- **`SEARCH`（搜寻状态）** $\leftrightarrow$ 可与 `COMBAT` 双向切换，或跃迁至 `DEATH`；
- **`DEATH`（死亡终态）**。

**核心设计铁律**：这四个顶层状态之间的**每一次跃迁**都是 NPC 生命周期中的重大事件，**必须设计专门且各不相同的过渡反应**明确传达给玩家！

---

### 3. 核心反应分类与状态判定矩阵精讲

#### （1）受击反应（Hit Reactions）：幅度三维解算与“伤痛记忆”
- **幅度解算公式逻辑**：受击反应的剧烈程度并非固定动画，而是由三个物理维度联合决定：
  $$\text{Reaction Magnitude} = f(\text{Impact Force}, \text{Impact Direction}, \text{Hit Location})$$
  即**冲击力大小**、**冲击来向**与**命中骨骼部位**（例如爆头与打中四肢必须呈现截然不同的反馈，确保玩家瞬间确认攻击已命中有效部位）。
- **状态连续性防穿帮**：如果角色刚播完一段极度痛苦的重创受击动画，下一帧切回巡逻或待机时立刻又变得神采奕奕、毫无受伤迹象，玩家的沉浸感会瞬间崩塌。工程上必须引入**持久化伤害状态记忆（Damage State Memory）**，让受伤后的姿态、表情或行动迟缓延续下去。

#### （2）感知反应（Perception Reactions）：四大高阶情境实战拆解
1. **精细化入战跃迁（Player Sighting）**：
   - **路径区分**：从毫无防备的 `Precombat -> Combat`（初见大惊）与已经提枪戒备的 `Search -> Combat`（重新锁定目标），绝不能复用同一个入战反应。
   - **近距贴脸瞬发通道（Short-Range Pop-in）**：当玩家在极近距离突然闪现到 AI 眼前时，绝不能走常规的“头顶问号慢慢攒满警戒条”流程，必须触发**近乎瞬时的满警觉切换（Immediate Change of Awareness）**与短促凌厉的应激反应，让感知显得干脆真实（Snappy）。
2. **最后已知位置（LKP）偏离与底层移动（Locomotion）平滑协同**：
   - 现代动作/潜行游戏严禁 AI 开启“全图透视挂”，而是依靠历史感知刺激维护**最后已知位置（Last-Known Position, LKP）**以及对该位置的**确信度（Confidence）**。当玩家再次暴露时，反应与移动控制必须按空间偏离度分级处理：

| 玩家新暴露位置与旧 LKP 的空间关系 | 情绪/表现层反应策略 | 底层运动控制（Locomotion）处理策略 |
| :--- | :--- | :--- |
| **距离很近 / 仍处于同一大致区域** | **禁止播放大型惊讶反应**（否则显得大惊小怪、生硬做作） | 若 AI 正朝旧 LKP 移动调查，**仅静默更新移动指令的终点（Destination）**，保持步伐连贯 |
| **距离足够远 / 位于截然不同的方位（如移动 AI 的身后）** | **必须播放惊讶反应（Surprise）**，承认自己被玩家智取（正向强化玩家的高明潜行操作），严禁一帧瞬转朝向！ | **必须先播放急停动画（Stop Animation）**刹住惯性，然后再重新起步朝新方向移动 |

3. **信念证伪与困惑反应（Confusion，`Combat -> Search`）**：
   - 当 AI 气势汹汹包抄清剿 LKP，却发现那里空无一人（内部世界信念被证伪）时，必须模拟**“困惑（Confusion）”**反应——再次承认“玩家比我们聪明”，并清晰地通过肢体与语音向玩家宣告：“我们跟丢了，现在开始散开搜捕你”（正式完成从 `Combat` 到 `Search` 的状态跃迁）。
4. **战术失效与反套路进化（Tactical Failure）**：
   - 为了营造“高智商幻觉”，系统必须在后台统计玩家是否在**反复利用同一个 AI 弱点白嫖**。
   - **经典案例**：玩家拥有一个诱饵工具，躲在暗处反复把区域内的敌人逐个勾引过来无伤暗杀。工程上可在后台计数：前 2 个 NPC 按常规好奇反应走过去；**到了第 3 个被同一手段吸引的 NPC 时，立即切换为“战术失效反制反应”**——NPC 警觉地喊出“情况不对劲！（Something is not right）”，拒绝孤身送死，直接改为呼叫增援或全面拉响警报升级态势！

---

### 4. 实战避坑指南与大师级反重复工程巧思（Mitigating Repetition）

人类大脑是自然界最敏锐的**模式识别机器（Pattern Recognition）**：这既是好事（让玩家能摸清 AI 规律），也是噩梦（大脑会以惊人的速度揪出任何重复出现的动画与语音）。在预算与工期永远受限的真实 3A 项目中，作者给出了四条黄金避坑巧思：

#### 巧思 1：利用“特异性悖论”，把好钢花在刀刃上
- **反直觉定律**：**一个反应越具体、越独特、越令人惊艳（Specific / Exotic），当它第 2 次、第 3 次出现时，玩家就越容易一眼认出它！** 一旦玩家每次都注意到重播，沉浸契约就会彻底碎裂。
- **预算分配策略**：不要试图为所有刺激都定制花哨的专属反应！只为最核心、最高频的关键刺激制作少量特殊反应，其余大量场景主动采用**低记忆度的通用反应（Generic Reactions）**——在预算受限时，这恰恰是最护沉浸感的聪明做法。

#### 巧思 2：智能语音（Smart Barks）的“高光冷却锁 + 通用台词降级”
- **踩坑实录**：潜行游戏中玩家在水井旁暴露，AI 大喊*“他在水井旁！（He is BY THE WELL）”*——初次听到时玩家会惊叹 AI 懂得识别场景（如《F.E.A.R.》战术报点）。但若玩家躲藏片刻又在原地露头，AI 连续复读*“他在水井旁！”“水井旁！”*，惊艳感会迅速转为烦躁与出戏。
- **标准工程解法**：为高辨识度“高光时刻（Cool Moments）”引入**冷却计时器（Cooldowns）或近期播放记忆锁**。冷却期内自动压制具体台词，**降级播放低特异性的通用呼喊**（如*“在那边！（OVER THERE）”*、*“我看见他了！（I SEE HIM）”*）。通用台词不易留存短期记忆，反复听也不易穿帮；同时建议联合编剧搭建动态模糊匹配对话系统（如 Valve 动态对话架构）。

#### 巧思 3：群体同屏防穿帮（上）—— 破解“广播体操式”资产重复
当同屏多个距离很近的 NPC 同时遭遇枪击进入战斗时，如果所有人做一模一样的动作，场面会极其滑稽。在动画预算有限无法无限堆变体（Variations）时，可组合使用三种低成本工程手段：
1. **并发配额限制（Concurrency Cap）**：在群体协调层硬性限制同一时刻允许播放特定反应动画的智能体最大数量；
2. **异构反应混搭（Mixing Reaction Types）**：同样面对枪击刺激，让一部分 NPC 播放拔枪惊觉动画，另一部分 NPC 直接触发抱头逃窜行为，用行为多样性替代纯动画资产堆砌；
3. **程序化动画叠加（Procedural Animation）**：通过IK、程序化躯干微调或朝向混合打破姿态克隆感。

#### 巧思 4：群体同屏防穿帮（下）—— 注入 0.2～0.4 秒人类生理反应时抖动
- **隐蔽深坑**：哪怕你经费充裕，给同屏 5 个 NPC 每人都做了一套**完全不重样的独有惊吓动画**，只要他们在**同一帧（Exact Same Frame）**同时启动播放，玩家依然会本能地觉得“假、像机器人”！
- **生理学黄金参数**：真实人类的生理反应时间存在个体差异，通常分布在 **0.2 秒至 0.4 秒（200ms～400ms）** 之间。在群体反应触发器中为每个 NPC 注入该区间内的**随机时间延迟（Randomized Time Delays）**，仅需几行代码，就能彻底消除“同帧同步机械感”，让成群敌人的应激波次瞬间呈现出有血有肉的自然层次！

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Apparent Artificial Intelligence** | 表象人工智能 | 游戏 AI 的核心设计哲学：不追求完美仿真或数学最优解，而是打造令玩家信服且有趣的“智能幻觉” |
| **Suspension of Disbelief** | 怀疑的悬置（沉浸契约） | 源自柯勒律治（1817）的美学概念；指玩家愿意暂时放下怀疑、接受游戏规则并沉浸于虚拟世界的心理契约 |
| **Stimulus / Stimuli** | 刺激（单数 / 复数） | AI 感知到的外部环境突发变化或事件（如枪声、物理受击、近距离撞见玩家） |
| **Reaction** | 反应（即时响应行为） | AI 针对需紧迫处理的输入刺激所表现出的行为、动画或语音变化，用于向玩家传达内部状态跃迁 |
| **Overreact / Underreact** | 过度反应 / 反应不足 | 反应幅度脱离上下文情境的两种失真错误（如对口哨扑倒闪避属过度反应，对迎面撞来的汽车无视属反应不足） |
| **Readable and Consistent** | 可读性与一致性 | 反应设计的核心指标：面对相同刺激时动画可有变体，但反应的类别（Category）与强度（Intensity）必须稳定可预期 |
| **Barks / Call-outs** | 战术语音播报 / 呼喊 | NPC 在感知变化或战斗中喊出的简短语音（如“他在水井旁！”“我看见他了！”），用于增强沟通感与可读性 |
| **Hit Reaction** | 受击反应 | 因与其他实体发生直接物理接触或碰撞（如拳击、中弹）而播放的即时反馈动作，用以确认攻击命中 |
| **Damage State** | 伤害状态（负伤记忆） | 持久化记录角色受损程度的状态机制，避免角色刚播完极度痛苦的受击反应后瞬间恢复常态导致穿帮 |
| **Perception System / Reaction** | 感知系统 / 感知反应 | 模拟视觉（体积检测 + 射线检测）与听觉（距离检测）的虚拟感官系统，以及由其捕获事件所触发的反馈动作 |
| **Precombat / Combat / Search / Death** | 战前 / 战斗 / 搜索 / 死亡 | 动作游戏 AI 生命周期在最高抽象层的四态有限状态机模型，任意两态间的跃迁均需向玩家清晰反馈 |
| **Last-Known Position (LKP)** | 最后已知位置 | 在不作弊透视玩家真实坐标的前提下，AI 基于历史感知刺激推算并记忆的“玩家最后现身位置”模型 |
| **Confidence** | 确信度 | AI 对玩家所在位置认知把握的笃定程度；当高确信度预期被打破时，应触发强烈的惊讶反应 |
| **Confusion** | 困惑（信念证伪反应） | 当 AI 清剿 LKP 却发现玩家早已转移、自身对世界的信念被证伪时表现出的疑惑反馈（对应 `Combat -> Search`） |
| **Tactical Failure** | 战术失效（反套路机制） | AI 检测到玩家正反复利用同一弱点（如连续用诱饵无风险勾引敌人）时，改变常规反应并升级战术的反制设计 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（*Game AI Pro – Online Edition 2021*, Chapter 11, pp. 1–8）保持 **100% 逐段、逐列表项、逐图、逐参考文献 1:1 严格对应**，零删减、零缩写。英文原文置于引用块中（完整保留原书斜体与强调格式），紧随其后为精准流畅的中文工业级译文。

---

### 1 Introduction ｜ 1 引言

> Reactions are an important aspect of an AI’s performance, and getting them right is fundamental to any modern AAA game AI system.

反应（Reactions）是 AI 整体表现中至关重要的一环，把反应做对、做好，是任何现代 3A 游戏 AI 系统的立身之本。

> This chapter is NOT about decision-making, it is about good reaction design regardless of the decision-making approach. How should our NPCs react to different stimuli? We will talk about our objectives when working on AI reactions, and how these can contribute to building good game AI. We will also talk about some of the basic reactions that every open-world/action AAA game should have.

本章探讨的**不是**决策制定（decision-making），而是无论底层采用何种决策方案都通用的**优秀反应设计**。我们的 NPC 究竟该如何对不同的刺激（stimuli）做出反应？我们将探讨在开发 AI 反应时应当确立的设计目标，以及这些目标如何助力打造出色的游戏 AI。此外，我们还将梳理每一款开放世界或动作类 3A 游戏都应当具备的几类基础反应。

> Disclaimer: there is a wide array of video game experiences, and each presents different challenges. Some of the tips presented in this chapter may or may not be applicable to other genres.

免责声明：电子游戏的体验形态千差万别，每种品类都面临着各自不同的挑战。本章分享的部分技巧可能适用于其他游戏品类，也可能并不适用，请结合具体项目斟酌取舍。

---

### 2 Apparent Artificial Intelligence ｜ 2 表象人工智能

> Artificial Intelligence – it is everywhere. From manufacturing to robotics, self-driving cars to medical applications, or simply to enhancing your photos, AI has become one of the hot topics of our era. It has even been compared to the introduction of electricity a century ago (Ng 17). But what about game AI? Is it real AI? To answer this question, we should talk about our goal. What is the problem that we are trying to solve?

人工智能——如今已无处不在。从工业制造到机器人技术，从自动驾驶汽车到医疗应用，乃至简单到为你美化手机照片，AI 已然成为我们这个时代最炙手可热的话题之一。它甚至被比作一个世纪前电力的诞生（Ng 17）。那么游戏 AI 呢？它算是“真正的 AI”吗？要回答这个问题，我们首先得谈谈我们的目标：我们试图解决的问题究竟是什么？

> In a video game, our number one goal is to create a fun and rich experience. Our objective is not to build a perfect simulation, nor it is to always find the optimal solution to our problems - we are crafting an enjoyable experience. An *Apparent Artificial Intelligence*. An illusion.

在电子游戏中，我们的头号目标是创造一段有趣且丰富的体验。我们的目的既不是构建一套完美无瑕的仿真系统，也不是永远去求取问题的最优解——我们是在精心雕琢一种令人愉悦的体验。一种**表象人工智能（Apparent Artificial Intelligence）**。一场幻觉。

---

### 3 Reactions and Decision Making ｜ 3 反应与决策制定

> When an agent perceives a stimulus, this information goes to some decision-making system, choosing whether to ignore the event or handle it. If the event is handled, the AI is “reacting” to that change. In a sense, every change of behavior or strategy made by the AI can be considered a type of reaction, but this chapter is more focused on those changes that are a result of an incoming event that needs to be handled with some urgency (e.g. hearing a gunshot) vs other types of situations such as “it is 5 pm and it is time for me to stop working and need to start heading home”.

当智能体（agent）感知到某种外部刺激时，这一信息会被送往某个决策系统，由后者决定是忽略该事件还是对其进行处理。如果该事件得到了处理，那么 AI 就是在对这一变化做出“反应（reacting）”。从广义上讲，AI 在行为或策略上做出的每一次改变都可以算作某种形式的反应；但本章更聚焦于**由需要带着一定紧迫感去应对的突发输入事件所引发的行为变化**（例如：听见一声枪响），而非诸如“现在下午 5 点了，我该停下手头的工作准备回家了”之类的常规情境切换。

> There are multiple techniques that have been used in video games to control decision-making in general, reaction handling in particular. Some common ones are:

在电子游戏中，业界曾采用过多种不同的技术来统筹通用的决策控制、尤其是具体的反应处理。其中常见的方法包括：

> - State-based solutions, such as Finite-State Machines (FSMs) or their Hierarchical versions (HFSMs) can handle reactions as state transitions, so there is no real difference between a reaction and another type of behavior change. However, this does not scale when the number of reactions is very high, as the number of transitions can be hard to control.

- **基于状态的解决方案**：例如有限状态机（FSM）或其分层版本（分层有限状态机，HFSM），它们可以将反应直接作为状态转移（state transitions）来处理，因此在底层机制上，一次紧急反应与其他类型的普通行为切换并没有本质区别。然而，当反应的数量非常庞大时，这种方案难以扩展——因为状态转移连线的数量会膨胀到难以控制的程度。

> - Behavior Trees (BTs) are, in some ways, evolutions of HFSMs and can handle reactions in multiple different ways, from simply authoring the tree in a way that handling of external stimuli is higher priority and can cause other parts of the tree to bail out as necessary, to more elegant solutions that can inject new behaviors dynamically at certain points of the tree (Isla 05).

- **行为树（Behavior Trees, BTs）**：在某种程度上可视为 HFSM 的演进形态，它能够通过多种不同方式来处理反应——最直接的做法是在编写行为树时将外部刺激处理放在更高优先级的分支上，使其在必要时能够强制打断并退出（bail out）树的其他部分；而更优雅的方案则支持在行为树的特定节点处动态注入（inject）新的行为（Isla 05）。

> - Automated planners, such as GOAP or HTNs, could require a partial or full re-plan. These scale better (Orkin 06), but reactions will be less controllable in this situation, as the algorithm can be choosing different solutions with the same input event, depending on the current state of the world and what the goal of the NPC is.

- **自动规划器（Automated planners）**：例如目标导向动作规划（GOAP）或分层任务网络（HTN），在面对外部刺激时可能需要触发局部或完整的重新规划（re-plan）。这类系统的扩展性更好（Orkin 06），但在这种架构下，反应的可控性会有所降低——因为面对完全相同的输入事件，算法可能会根据当前的世界状态以及 NPC 当前的目标，推演出截然不同的应对方案。

> - Some games also build solutions separate from their main decision-making system to control reactions. An example of such approach could be a rule-based system (Couvidou 17), (Blouin-Payer 2017).

- **独立于主决策系统之外的专用反应方案**：也有一些游戏在主决策系统之外单独构建专门的模块来控制反应。基于规则的系统（rule-based system）就是此类方法的一个典型例子（Couvidou 17），（Blouin-Payer 2017）。

> Reactions are used to communicate state changes to the player, and although some of this information can also be reported through UI notifications, there is an expectation in modern AAA games of getting this information directly from the agents’ behaviors and animations, so getting them right is key (Mononen 08).

反应的核心作用是向玩家传达 AI 内部的状态变化。尽管其中一部分信息也可以通过 UI 提示来告知玩家，但在现代 3A 游戏中，玩家们普遍期望能够直接从智能体的行为举止与动画表现中读出这些信息，因此把反应做扎实至关重要（Mononen 08）。

---

### 4 Our Objectives ｜ 4 我们的设计目标

> Our first objective when playing a reaction is *to always provide feedback to high-impact player actions*. In other words, if the player performs an action and is expecting a reaction from the AI, we need to match their expectations.

在播放反应时，我们的首要目标是：**始终对高影响力的玩家行为提供反馈（to always provide feedback to high-impact player actions）**。换句话说，如果玩家实施了某个动作，并且心里期待 AI 会对此有所反应，我们就必须接住并满足他们的这一预期。

> Our second goal is to build reactions that are *contextually appropriate*. Our agents must show behaviors that are believable and appropriate for the situation. We should not have NPCs dive out of the way when the player whistles at them (overreact) and we should not have an AI ignore a car that is about to run it over (underreact).

我们的第二个目标是：打造**贴合上下文情境（contextually appropriate）**的反应。智能体必须展现出令人信服且与当下处境相称的行为。我们既不应该让 NPC 在玩家朝他们吹口哨时就狼狈地扑倒闪避（**过度反应，overreact**），也不应该让 AI 对一辆即将从它身上碾过去的汽车视若无睹（**反应不足，underreact**）。

> Our last goal is for our reactions always to be *readable and consistent*. Players need to learn how to play with our gameplay systems, and that includes the AI. This is an especially important point in stealth games, where players often have multiple ways to toy with the perception of the NPCs, and their predictable reactions are a big part of the gameplay expectations – we can have multiple versions of the same reaction, but the type of reaction (i.e. category and intensity) cannot change.

我们的最后一个目标是：让反应始终保持**可读性与一致性（readable and consistent）**。玩家需要摸索并学会如何与我们的各项玩法系统打交道，而 AI 正是其中重要的一环。这一点在潜行类游戏中尤为关键——在这类游戏里，玩家往往拥有多种手段去戏耍和试探 NPC 的感知系统，而 NPC 可预测的反应规律正是核心玩法预期的重要组成部分。我们可以为同一种反应制作多个不同版本的表现变体，但**反应的类型（即所属类别与剧烈程度）绝不能随意改变**。

---

### 5 Suspension of Disbelief ｜ 5 怀疑的悬置（沉浸契约）

> It is quite common to hear the expression “suspension of disbelief” when we talk about game AI. This idea was introduced back in 1817 by Samuel Taylor Coleridge (Coleridge 1817), when he talked about *“the willingness of readers to accept the implausibility of a story, so long as there was sufficient truth to engage their attention”*.

每当谈论游戏 AI 时，我们经常会听到“怀疑的悬置（suspension of disbelief）”这一说法。这一概念最早由塞缪尔·泰勒·柯勒律治（Samuel Taylor Coleridge）于 1817 年提出（Coleridge 1817），当时他将其阐述为：*“只要故事中蕴含着足以吸引读者注意力的真实感，读者便愿意主动接纳故事中不合情理的部分。”*

> In a video game, we can define “suspension of disbelief” as the disposition of the player to accept our rules and get immersed in the world we are creating. As developers, it also represents our contract with our players – we should avoid breaking these rules and shattering the illusion. Reactions play an important role in this quest.

在电子游戏中，我们可以将“怀疑的悬置”定义为：玩家愿意接受我们设定的规则、并全身心沉浸到我们所创造的虚拟世界中去的一种心理倾向。而作为开发者，它同样代表着我们与玩家签订的一份契约——我们应当极力避免违背这些规则、避免亲手打碎这场幻觉。在这一使命中，AI 的反应扮演着举足轻重的角色。

> The objectives we presented in the previous section were aimed at achieving this preservation of the player’s immersion. For example, a lack of reaction violates the objective of “always providing feedback to player’s actions”; the player can interpret this as broken or unresponsive AI, and start seeing behind the curtain in our game of smoke and mirrors. Similarly, inappropriate reactions can look silly and out of context, or just buggy.

我们在上一节提出的三项设计目标，其根本目的正是为了守护玩家的这种沉浸感。举例来说，缺乏反应直接违背了“始终对玩家行为提供反馈”的目标；玩家会将这种毫无动静的表现解读为 AI 坏掉了或迟钝失灵，进而开始看穿我们这场由“烟雾与镜子（smoke and mirrors）”构筑的障眼法幕后的真相。同样地，不合时宜的反应也会显得愚蠢滑稽、脱离语境，甚至让人觉得就是出了 Bug。

> We also talked about readability and consistency as important qualities for our reactions. This is because our brains are extremely good at pattern recognition (Mattson 14). We want our players to have a high-level understanding of our systems and build certain expectations regarding the responses our agents will manifest to the players’ actions. But this also means our brains will easily spot repetition – and this is not a desirable trait for video game reactions.

我们还强调了可读性与一致性是反应设计的重要品质。这是因为人类的大脑极其擅长**模式识别（pattern recognition）**（Mattson 14）。我们希望玩家能够从宏观上理解游戏系统的运作规律，并对“智能体会对自己的行动做出何种回应”建立起稳定的心理预期。但与此同时，这也意味着我们的大脑会轻而易举地察觉到**重复（repetition）**——而对于电子游戏的 AI 反应而言，重复感绝不是什么讨喜的特质。

---

### 6 Mitigating Repetition ｜ 6 缓解重复感

> In development, we are oftentimes limited by budget or time constraints. This mainly means that we can only afford to solve a finite number of problems and try to minimize unplanned, less polished situations as best we can. Applied to reactions, this means we can probably only build a handful of specialized reactions for certain important or frequent stimuli, while many others will be more generic by necessity.

在实际研发中，我们常常受制于预算或工期的捉襟见肘。这主要意味着我们只能负担得起解决有限数量的问题，并竭尽所能去减少那些计划之外、打磨不足的粗糙状况。具体到反应设计上，这意味着我们往往只能针对某些至关重要或高频出现的核心刺激打造屈指可数的几套专属特化反应（specialized reactions），而其余大量场景则势必只能采用更为通用的反应（generic reactions）。

> Now, this is not strictly a bad thing. Going back to the discussion about repetition in video game AI, it is important to note that the more specific or exotic a reaction is, the easier it will be for players to notice it when it happens a second time, a third time, and so on. Soon they will see it every time, and the suspension of disbelief will be broken.

不过，严格来说这倒未必是一件坏事。回到刚才关于游戏 AI 重复感的讨论，有一点非常值得注意：**一个反应越具体、越独特抢眼（exotic），当它第二次、第三次乃至更多次发生时，玩家就越容易一眼注意到它。** 用不了多久，玩家每次都会盯上这个重复套路，而“怀疑的悬置”所维系的沉浸感也就随之宣告破裂了。

#### 6.1 Voice Repetition ｜ 6.1 语音重复

> Think about the following case. Let us say we are playing a stealth game, and the player is spotted near a water well. An agent shouts “he is BY THE WELL” and combat breaks out. The player hides but is spotted again at the same location almost right away. “He is BY THE WELL”, the AI repeats. “BY THE WELL”. Although the fact that our AI is calling out a specific location will most likely surprise the player and be noted as good AI (Orkin 15), the perception of the player will quickly turn into annoyance when things get repeated over and over again.

不妨设想下面这个案例。假设我们正在玩一款潜行游戏，玩家在一口水井附近被敌人发现了。一名敌方智能体大喊道：“他在**水井旁边**（he is BY THE WELL）！”随即战斗爆发。玩家迅速藏匿起来，但几乎转眼间又在同一个位置再次暴露。“他在**水井旁边**！”AI 重复喊道，“**水井旁边**！”尽管 AI 能够准确报出具体地标位置这一事实，起初极大概率会让玩家感到惊艳，并在心里给“高水平 AI”记上一功（Orkin 15），可一旦同样的话被翻来覆去地不断复读，玩家的观感就会迅速从惊艳转为厌烦。

> A solution for this problem could come with the addition of cooldowns, or somehow remembering that certain “cool moments” have already recently been played, so it is better to hold off and use a generic response instead. More general call-outs, such as “OVER THERE” or “I SEE HIM” are less specific, and therefore less memorable. Building this type of system and working with your writers can lead to great results (Ruskin 12).

解决这一问题的一种有效思路是引入**冷却时间（cooldowns）**，或者通过某种记忆机制记录下某些“高光时刻（cool moments）”近期刚刚播放过，因此在一段时间内最好先按兵不动，改用通用的回应来替代。更为宽泛的战术呼喊——例如“**在那边**（OVER THERE）”或“**我看见他了**（I SEE HIM）”——由于指向性没那么具体，反而更不容易在玩家脑海中留下深刻印象。搭建这样一套语音调度系统，并与编剧团队紧密配合，往往能收获极为出彩的效果（Ruskin 12）。

#### 6.2 Repetition in Groups ｜ 6.2 群体中的重复

> Another problem we can face is related to group reactions. If multiple AI agents are on screen (the closer they are, the more noticeable this problem will be) and all play the same reaction simultaneously, we are giving players another reason to break their immersion and just spot something that simply “does not look good”. Going back to our stealth game example, we have a group of two NPCs that are unaware of the player. The player then decides to engage our group and starts shooting around the agents, which triggers a “shots fired” reaction. At that point, both our agents play a reaction animation and transition into a combat state. There are two problems with this picture: they reacted the same way, and they reacted at the same exact time.

我们可能面临的另一个棘手问题与**群体反应（group reactions）**有关。如果屏幕中同时出现多名 AI 智能体（他们彼此站得越近，这个问题就越扎眼），并且所有人在同一时刻播放一模一样的反应，那我们无疑又亲手递给了玩家一个出戏的理由，让他们一眼揪出“看着就很假、很别扭”的破绽。回到刚才的潜行游戏例子：假设有两名尚未察觉玩家存在的 NPC 站在一起，此时玩家决定主动出击，朝这两名智能体周围开枪射击，从而触发了“遭遇枪击（shots fired）”反应。就在那一刻，两名智能体同时播放了一段惊觉反应动画并双双转入战斗状态。这幅画面里存在两个严重问题：**第一，他俩反应的方式一模一样；第二，他俩做出反应的时刻分秒不差。**

> For asset repetition, we could tackle the problem simply by brute force (i.e. add variations to our animations, which is always a good idea). But, again, in a world ruled by budget constraints, this may not always be possible. Different approaches can be taken in this case, such as limiting the number of agents that can present a behavior or reaction at the same time, mix different types of appropriate reactions (e.g. have some of the NPCs run away instead of playing an animation) or some other procedural animation techniques (Shroff 2015).

针对**资产层面的重复（asset repetition）**，我们可以单纯靠“大力出奇迹”来硬解（即为动画制作丰富多样的变体，这永远是个好主意）。但话又说回来，在一个处处受预算掣肘的现实开发世界里，堆砌资产并非总是可行。这种情况下我们可以采取多种变通策略：例如**限制同一时刻允许呈现某项特定行为或反应的智能体最大数量**；**混搭不同类型但同样贴合情境的反应**（比如让其中一部分 NPC 直接拔腿逃跑，而不是留在原地播反应动画）；或是引入其他**程序化动画技术（procedural animation techniques）**（Shroff 2015）。

> For timing, slight time delays go a long way toward mitigating the ‘simultaneous reaction’ problem. In general, if all of the NPCs in our group react simultaneously, on the exact same frame (even if each of them is using a different, unique animation), something will feel off to the player. Humans have different reaction times – generally between 0.2 and 0.4 seconds (Rabin 15) –, so simultaneous responses will look robotic and unrealistic. To mitigate this problem, we can add some randomization to our reaction times – this will make our group reactions feel more natural.

针对**时机层面的同步（timing）**，引入微小的时间延迟对于缓解“同时反应”问题可谓立竿见影。一般而言，如果小队里的所有 NPC 都在分毫不差的**同一帧（exact same frame）**同时做出反应——即便他们每个人播放的都是各不相同的独有动画——玩家心里依然会觉得有哪里不对劲。真实人类的反应时间因人而异——通常分布在 **0.2 秒到 0.4 秒之间**（Rabin 15）——因此整齐划一的同步响应会显得如同机器人般僵硬失真。为了消除这一问题，我们可以为智能体的反应时间注入一定的随机扰动——这会让群体反应瞬间显得自然生动得多。

---

### 7 Hit Reactions ｜ 7 受击反应

> Hit reactions are those played as a result of direct contact (or collision) with some other entity or object (e.g. being punched or hit by a bullet). Virtually every game uses this type of reactions in some form. They are intended to provide immediate feedback so the player knows that an attack has connected. The magnitude of the reaction is normally dictated by a combination of factors such as the force and direction of the impact, and the location of the hit (e.g. headshot vs. shooting a limb). Bad hit reactions can easily break the suspension of disbelief. For example, if we play a very painful hit reaction and immediately after our character goes back to being happy and without showing any sign of damage, this could be perceived as inconsistent or implausible. Maintaining some sort of memory, such as a damage state, could be a good way to solve some of these issues. Good hit reactions can be crucial for gameplay (Campbell 18).

受击反应（Hit reactions）是指角色因与其他实体或物体发生直接接触（或物理碰撞）而触发播放的反应（例如遭到拳击或被子弹击中）。几乎每一款游戏都会以某种形式运用这类反应。它们的核心使命是提供即时反馈，让玩家直观确认自己的攻击已经结结实实地命中了目标。受击反应的幅度（magnitude）通常由多种因素共同决定，例如冲击力的大小与方向，以及具体的命中部位（例如：爆头与击中四肢的表现截然不同）。糟糕的受击反应极易打破玩家的“怀疑的悬置”沉浸感。举例来说，假如我们刚让角色播放了一段痛苦万分的重创受击反应，结果下一秒他立刻又恢复成若无其事的欢快模样、浑身上下看不出半点负伤迹象，玩家就会觉得前后割裂、荒唐失真。在系统中维护某种形式的记忆——例如持久化的**伤害状态（damage state）**——是解决此类不一致问题的良方。优秀的受击反应往往对核心战斗手感和玩法体验起着决定性作用（Campbell 18）。

---

### 8 Perception Reactions ｜ 8 感知反应

> A perception system is a set of simulated senses that allow AI agents to detect changes in their environment. Most games use “sight” as the main way for the AI to gather information; this sense is usually implemented as a combination of volume checks and raycasts that help the agents determine if an entity is in their field of view and needs to be recognized. “Hearing” is also commonly used; it can be implemented as some type of distance check from the source of the noise to the NPC. This topic is complex and outside of the scope of this chapter, but many good resources on the subject, such as (Walsh 15) and (Welsh 15).

感知系统（perception system）是一套模拟感官机制，用于让 AI 智能体侦测周围环境中的变化。绝大多数游戏都将“视觉（sight）”作为 AI 收集外界信息的主要途径；这一感官通常通过**体积检测（volume checks）与射线检测（raycasts）相结合**的方式来实现，用以帮助智能体判定某个实体是否处于其视野范围（field of view）内并需要加以识别。“听觉（hearing）”同样十分常用，它通常可以实现为某种从噪音源头到 NPC 之间的距离检测机制。感知系统本身是一个庞大而复杂的课题，超出了本章的讨论范畴，但业界已有许多深入探讨该主题的优秀资料可供参考，例如（Walsh 15）与（Welsh 15）。

> A perception reaction is the consequence of an event captured by the AI’s perception systems (e.g. seeing the player or hearing a loud noise). Having a strong set of these reactions is key if we want to build good, responsive, believable AI, and there are some basic types that every good game AI should have.

而**感知反应（perception reaction）**，正是由 AI 感知系统所捕获的事件触发的后续表现结果（例如看见了玩家，或是听见了一声巨响）。如果我们想要打造出优秀、灵敏且令人信服的 AI，拥有一套扎实丰富的感知反应体系便是重中之重；其中有几类基础感知反应，是任何优秀的游戏 AI 都不可或缺的标配。

#### 8.1 Combat State Transitions ｜ 8.1 战斗状态跃迁

> The lifetime of an agent in a video game can usually be represented (at a very high-level) as a state machine with a very limited number of states. For example, the typical action game could be depicted, at a very high level, as an FSM with four states – PRECOMBAT, COMBAT, SEARCH and DEATH (note: these states can be split further into smaller parts, but this is not in the scope of this chapter). The structure of this state machine is shown in Figure 1.

在电子游戏中，一个智能体的整个生命周期通常可以在非常宏观的高层抽象上，表示为一个状态数量极为精简的状态机。例如，一款典型的动作游戏在最高层级上可以描绘为一个包含四个状态的有限状态机（FSM）——**`PRECOMBAT`（战前）**、**`COMBAT`（战斗）**、**`SEARCH`（搜索）**以及 **`DEATH`（死亡）**（注：这些宏观状态内部还可以进一步细分为更小的子状态，但这不在本章的讨论范围内）。该高层状态机的拓扑结构如图 1 所示。

![Figure 1: Basic high-level structure of an AI agent’s brain in an action video game.](../images/09-fig1.png)
*图 1：动作电子游戏中 AI 智能体大脑的基本高层状态结构（包含 `Precombat` 战前、`Combat` 战斗、`Search` 搜索与 `Death` 死亡四个核心状态：`Precombat` 可单向跃迁至 `Combat`、`Search` 或 `Death`；`Combat` 与 `Search` 之间可双向切换；`Precombat`、`Combat` 与 `Search` 均可跃迁至终态 `Death`）。*

> Transitions between any of these states should be communicated to the player, as they are a big event in the lifetime of our NPCs. Players need to get clear feedback about these changes.

这几个核心状态中任意两者之间的跃迁，都应当明确无误地传达给玩家——因为它们都是 NPC 生命周期中的重大转折事件。玩家需要针对这些状态变化获得清晰直观的反馈。

#### 8.2 Player Sighting ｜ 8.2 发现玩家

> In our high-level state machine, any transition into the Combat state is an interesting one. These transitions happen when the AI becomes fully aware of the player (enemy) and it is ready to engage, and we definitely should build a different reaction for each of the transitions that take us into Combat (e.g. Precombat → Combat; or Search → Combat).

在我们的高层状态机里，任何通往 `Combat`（战斗）状态的跃迁都格外值得雕琢。当 AI 完全察觉到玩家（敌人）的存在并准备正式交火时，就会发生这类跃迁；对此，**我们绝对应当为每一条通往 `Combat` 状态的不同跃迁路径分别打造各不相同的专属反应**（例如：从毫无防备的 `Precombat → Combat` 战前转战斗，与已经处于警戒搜寻中的 `Search → Combat` 搜索转战斗，两者的反应绝不应雷同）。

> There is, however, an even more special transition into combat, which happens when the player just pops in front of an AI at a very short range. This should cause an almost immediate change of awareness, where the agents become fully aware of the player almost instantly. It is important to differentiate this particular case from just regular detection – it will make perception feel much more realistic and snappy.

然而，还有一种更为特殊的入战跃迁情境：**当玩家在极近的距离突然冒出来、直接怼到 AI 眼前时**。这种情况应当引发近乎瞬时的警觉度剧变（almost immediate change of awareness），使智能体在电光石火间立即完全意识到玩家的存在。将这种贴脸突发的特殊情况与常规的渐进式侦测区分开来至关重要——这会让整套感知系统显得更加真实、干脆利落（snappy）。

> The agents’ confidence in their knowledge of the player’s whereabouts may also play into the type of reaction produced. If the AI is certain the player is at some location, but the player is spotted at a completely different position, the reaction should be different. NPCs that show surprise towards a player action are reinforcing the player’s behavior (i.e. the game is acknowledging the player has bested it), enhancing the gameplay experience.

此外，智能体对自身所掌握的“玩家行踪信息”抱有多高的**确信度（confidence）**，也应当影响最终触发的反应类型。如果 AI 原本笃定玩家藏在某个位置，结果却在一个截然不同的方位发现了玩家的踪影，它所表现出的反应就应当有所区别。当 NPC 对玩家的出奇制胜流露出惊讶之情时，实际上是在对玩家的精妙操作给予正向强化（也就是说，游戏通过 NPC 的惊讶公开承认“玩家智取了 AI”），从而大幅提升游玩时的成就感与整体体验。

#### 8.3 Player Absence ｜ 8.3 玩家失踪（不在预期位置）

> In action/stealth games, it is very common to avoid having AI agents that magically know the whereabouts of the player unless he/she is currently visible. Instead, the AI will create a “last-known position” model through the different perception stimuli it has received over time. When we have this type of system, there are two big reactions that we should consider building:

在动作与潜行类游戏中，一种非常普遍的设计准则是：除非玩家当前正暴露在视野之内，否则绝不让 AI 智能体像开了全图透视般“神奇地”知晓玩家的真实去向。取而代之的是，AI 会根据一段时间内陆续接收到的各类感知刺激，在内部建立一个**“最后已知位置”（last-known position，简称 LKP）**模型。当我们采用这类系统时，有两大关键反应是必须重点考虑构建的：

> - *The player is located at a different location*: If the player is detected at a different location that is far enough from our original guess, the AI should acknowledge it has been outsmarted, by looking surprised. Some games forget this reaction, and the result on screen is an instantaneous change of orientation in the AIs to face the new position, but this looks very unnatural. If instead, the new location is very near to the old one, a special reaction is not really necessary. In fact, adding a big reaction could negatively affect the look of our AI.
>
>   Player detection updates can also inform what our locomotion should do: if the AI is moving toward the position (e.g. if it is trying to investigate it) and the position is updated and still in the same general area as the old LKP, all we should probably do is update the destination of our move command; on the other hand, if the new position is anywhere else (e.g. behind the moving agent), the AI should play a stop animation before restarting the movement.

- **玩家出现在了另一个不同的位置（*The player is located at a different location*）**：如果玩家在另一个位置被重新侦测到，且该位置与 AI 原本猜测的地点相距足够远，那么 AI 就应当表现出惊讶的姿态，以此承认自己被玩家耍了（outsmarted）。有些游戏忘记做这一层反应，结果呈现在屏幕上的画面就是 AI 在一帧之内突兀地瞬间扭转朝向去正对新位置，看起来极其生硬不自然。反过来，如果新发现的位置离旧猜测点非常近，那就完全没必要播放什么特殊反应了；事实上，此时若强行播一个幅度很大的惊讶反应，反而会弄巧成拙、损害 AI 的观感。

  玩家侦测位置的更新同时还应当指导底层**运动控制（locomotion）**该如何衔接：如果 AI 当时正朝着猜测位置移动（例如正准备过去调查），而更新后的新位置依然处于旧 LKP 所在的同一大致区域内，那我们通常只需静默更新移动指令的目标终点（destination）即可；反之，如果新暴露的位置在其他截然不同的方向（例如正好位于正在移动的智能体身后），那么 AI **应当先播放一段急停动画（stop animation），刹住脚步之后再重新起步转向新目标**。

> - *Confusion*: If our agents decide to clear the position where they think the player is, but they discover that their belief was wrong (i.e. the player has moved away), it is common to simulate the notion of “confusion”, or the degree to which the AI beliefs of the world have just proven false. In this case, we should once more acknowledge the player is “smarter than us”, and clearly feedback that “we are going to start looking for him/her”. This is actually the transition from “combat” into “search” in our high-level FSM.

- **困惑（*Confusion*）**：如果智能体决定上前清剿它们自以为玩家藏身的那个位置，赶到现场却发现自己的判断错了（即玩家早已悄悄溜走），此时业界的通行做法是模拟出“困惑（confusion）”的概念——即展现出 AI 对外部世界所持的信念刚刚被事实证伪的受挫感。在这种情况下，我们应当再一次大方地向玩家认输，承认玩家“比我们更聪明”，并清晰地传达出“接下来我们要开始四处搜捕他/她了”的信号。这实际上对应的正是前文高层有限状态机中从 **`combat`（战斗）向 `search`（搜索）** 的状态跃迁。

#### 8.4 Tactical Failure ｜ 8.4 战术失效

> To give the illusion of smart AI, we should try to find a way to detect situations in which players are taking advantage of an AI weakness, and react to them. Letting the player know “this is not going to work anymore”, and modifying our agents’ tactics accordingly will be a big boost to the believability and quality of our AI.

为了营造出“AI 很聪明”的逼真幻觉，我们应当设法检测出“玩家正在钻空子、反复利用某个 AI 弱点”的局面，并针对性地做出反应。明确地通过反应告诉玩家**“这一招接下来可不管用了”**，并随之调整智能体的战术策略，将会极大地提升 AI 的可信度与整体品质感。

> For example, let us say the player has a tool to lure AI agents to his or her position and keeps using this as a strategy to deal with all the agents in an area with low or no risk. We could “counteract” this on the AI side by changing the regular reaction and behavior of the third agent that is attracted by this tool – the NPC should acknowledge “something is not right” and change its strategy (e.g. calling for reinforcements or escalating the situation).

举个例子，假设玩家手里有一件能够将 AI 智能体引诱到自己身边来的道具，并且一直靠着这招“一招鲜”，在几乎零风险的情况下逐个暗算清理某片区域里的所有敌人。针对这种套路，我们完全可以在 AI 侧予以“反制（counteract）”——当**第三名智能体**被同一件诱饵道具吸引时，直接改变它原本该走的常规反应与行为逻辑：让这名 NPC 警觉地表示“情况不对劲（something is not right）”，并果断变更行动策略（例如直接呼叫增援，或是拉响警报全面升级警戒态势）。

---

### 9 Conclusion ｜ 9 结语

> In this chapter, we have shown different ideas that can help readers create more engaging and human-like characters through reactions –building good ones can change the player’s perception of the quality of our games!

在本章中，我们展示了多种通过精心设计反应来帮助读者塑造更具吸引力、更富人性化色彩的游戏角色的思路——打造出色的 AI 反应，足以彻底改变玩家对整款游戏品质的观感与评价！

> As a summary, the key takeaways are:

总而言之，本章的核心要点如下：

> - Use smart barks that can convey a feeling of intelligence, but do not overuse them. Writers are your allies.
> - Use animation variations as much as possible – this will avoid repetition problems.
> - Randomize reaction times – this will make your agents’ responses look and feel more human.
> - Match your players’ expectations when it comes to reactions – if a player is expecting a response from the game, make sure you have built one.

- **善用能传递智能感的战术语音（smart barks），但切忌滥用复读**。编剧团队是你最得力的盟友。
- **尽可能多地使用动画变体（animation variations）**——这将有效避免视觉上的机械重复问题。
- **对反应时间进行随机化处理（randomize reaction times）**——这会让智能体的应激反馈无论看起来还是体验起来都更具“人味”。
- **在反应设计上接住并匹配玩家的心理预期**——只要玩家做出了某个动作并期待游戏给出回应，请务必确保你已经为之准备好了相应的反应。

---

### 10 References ｜ 10 参考文献

> [Blouin-Payer 17] Blouin-Payer, R. 2017. *Helping It All Emerge: Managing Crowd AI in ‘Watch Dogs 2’*. Game Developers Conference 2017. https://www.gdcvault.com/play/1024152/Helping-It-All-Emerge-Managing (accessed April 2018)

- **[Blouin-Payer 17]** Rémi Blouin-Payer，2017 年 GDC 演讲：《助力涌现：管理〈看门狗 2〉中的人群 AI》（阐述了开放世界人群独立反应规则与涌现行为管理方案，2018 年 4 月访问）。

> [Campbell 18] Campbell, J., Loudy, K. *Embracing Push Forward Combat in ‘DOOM’*. Game Developers Conference. https://www.gdcvault.com/play/1024940/Embracing-Push-Forward-Combat-in (accessed April 2018)

- **[Campbell 18]** Jason Campbell 与 Kaitlyn Loudy，GDC 演讲：《在〈毁灭战士〉中拥抱推进式进攻战斗》（详解了受击反应与硬直反馈对高速 FPS 核心战斗循环的关键价值，2018 年 4 月访问）。

> [Coleridge 1817] Coleridge, S. T. 1817. Biographia Literaria. Chapter XIV.

- **[Coleridge 1817]** 塞缪尔·泰勒·柯勒律治，1817 年著：《文学传记》（*Biographia Literaria*）第 14 章（首次正式提出“怀疑的悬置 / suspension of disbelief”美学理论的经典文献）。

> [Couvidou 17] Couvidou, L., Sadoulet, X. 2017. *Taking Back What’s Ours: The AI of ‘Dishonored 2’*. Game Developers Conference 2017. https://www.gdcvault.com/play/1024159/Taking-Back-What-s-Ours (accessed April 2018).

- **[Couvidou 17]** Laurent Couvidou 与 Xavier Sadoulet，2017 年 GDC 演讲：《夺回属于我们的一切：〈耻辱 2〉的 AI 设计》（分享了潜行动作游戏中独立于主决策逻辑之外的反应控制与感知反馈架构，2018 年 4 月访问）。

> [Isla 05] Isla, D. 2005. Handling Complexity in the Halo 2 AI. *In Proceedings of the Game Developers Conference.*

- **[Isla 05]** Damian Isla，2005 年 GDC 论文集：《驾驭〈光晕 2〉AI 的复杂性》（游戏工业界行为树开山奠基文献，介绍了刺激抢占与动态行为注入机制）。

> [Mattson 14] Mattson, M. P. 2014. *Superior Pattern Processing is the Essence of the Evolved Human Brain*. Frontiers in Neuroscience 8, 265. http://doi.org/10.3389/fnins.2014.00265 (accessed January 2018)

- **[Mattson 14]** Mark P. Mattson，2014 年发表于《神经科学前沿》（*Frontiers in Neuroscience*，第 8 卷 265 页）：《卓越的模式处理能力是人类大脑进化的本质》（解释人类大脑为何对模式规律与重复穿帮极度敏感的神经科学依据，2018 年 1 月访问）。

> [Mononen 08] Mononen, M. 2008. *The Structure of Action Game AI*. aiGameDev.com. http://aigamedev.com/open/article/structure-action-game-ai/ (accessed April 2018)

- **[Mononen 08]** Mikko Mononen（Recast & Detour 作者），2008 年发表于 aiGameDev.com：《动作游戏 AI 的架构》（探讨如何通过智能体的行为与动画向玩家直观传达内部状态，2018 年 4 月访问）。

> [Ng 17] Ng, A. 2017. Artificial Intelligence is the new electricity. https://www.youtube.com/watch?v=21EiKfQYZXc (accessed January 2018).

- **[Ng 17]** 吴恩达（Andrew Ng），2017 年演讲视频：《人工智能是新时代的电力》（2018 年 1 月访问）。

> [Orkin 06] Orkin, J. 2006. Three states and a plan: the AI of FEAR. *In Proceedings of the Game Developers Conference (vol. 2006, p. 4).*

- **[Orkin 06]** Jeff Orkin，2006 年 GDC 论文集：《三个状态与一个计划：〈极度恐慌 F.E.A.R.〉的 AI》（GOAP 规划器在 3A 射击游戏中的经典落地实践）。

> [Orkin 15] Orkin, J.. 2015. Combat Dialogue in FEAR: The Illusion of Communication. In *Game AI Pro 2: Collected Wisdom of Game AI Professionals*, ed. S. Rabin, Boca Raton, FL: A K Peters/CRC Press.

- **[Orkin 15]** Jeff Orkin，2015 年收录于《Game AI Pro 2》（Steve Rabin 主编）：《〈极度恐慌 F.E.A.R.〉中的战斗对话：沟通的幻觉》（揭示如何用情境报点语音让玩家产生“AI 正在协同战术沟通”的强烈智能幻觉）。

> [Rabin 15] Rabin, S. 2015. Agent Reaction Time. In *Game AI Pro 2: Collected Wisdom of Game AI Professionals*, ed. S. Rabin, Boca Raton, FL: A K Peters/CRC Press.

- **[Rabin 15]** Steve Rabin，2015 年收录于《Game AI Pro 2》：《智能体反应时间》（系统量化了 0.2～0.4 秒人类生理反应时间在游戏 AI 拟人化延迟设计中的应用法则）。

> [Ruskin 12] Ruskin, E. 2012. *AI-driven Dynamic Dialog through Fuzzy Pattern Matching. Empower Your Writers!* Game Developers Conference 2012. https://www.gdcvault.com/play/1015528/AI-driven-Dynamic-Dialog-through (accessed April 2018)

- **[Ruskin 12]** Elan Ruskin（Valve），2012 年 GDC 经典演讲：《基于模糊模式匹配的 AI 驱动动态对话：为你的编剧赋能！》（《求生之路》《传送门 2》背后兼顾高情境契合度与防重复冷却的动态规则语音架构，2018 年 4 月访问）。

> [Shroff 15] Shroff, J. 2015. Realizing NPCs: Animation and Behavior Control for Believable Characters. In *Game AI Pro 2: Collected Wisdom of Game AI Professionals*, ed. S. Rabin, Boca Raton, FL: A K Peters/CRC Press.

- **[Shroff 15]** Jeet Shroff，2015 年收录于《Game AI Pro 2》：《实现栩栩如生的 NPC：可信角色的动画与行为控制》（探讨动画变体、程序化微调与行为协同技术）。

> [Walsh 15] Walsh, M. 2015. Modeling Perception and Awareness in Tom Clancy’s Splinter Cell Blacklist. In *Game AI Pro 2: Collected Wisdom of Game AI Professionals*, ed. S. Rabin, Boca Raton, FL: A K Peters/CRC Press.

- **[Walsh 15]** Martin Walsh，2015 年收录于《Game AI Pro 2》：《〈汤姆·克兰西之细胞分裂：黑名单〉中的感知与警觉度建模》（潜行游戏视觉/听觉感知与分级警觉度设计的工业级标杆文献）。

> [Welsh 15] Welsh, R. 2015. Crytek’s Target Tracks Perception System. In *Game AI Pro 2: Collected Wisdom of Game AI Professionals*, ed. S. Rabin, Boca Raton, FL: A K Peters/CRC Press.

- **[Welsh 15]** Rich Welsh，2015 年收录于《Game AI Pro 2》：《Crytek 的目标轨迹（Target Tracks）感知系统》（详解《孤岛危机》系列如何建模非作弊的感知刺激记忆与最后已知位置 LKP）。
