# [Vol.2 Ch.36] 让 NPC 栩栩如生：打造可信角色的动画与行为控制（Realizing NPCs: Animation and Behavior Control for Believable Characters）

> **原书出处**：*Game AI Pro 2: Collected Wisdom of Game AI Professionals* (Volume 2, Chapter 36, pp. 443–461)  
> **作者**：Jeet Shroff  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter36_Realizing_NPCs_Animation_and_Behavior_Control_for_Believable_Characters.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：本章是 3A 动作/射击游戏工业界关于 **“行为具象化（Behavior Realization）”** 的经典工程总纲。如果你时间有限，只需读完本部分（约 10 分钟），即可完整掌握如何将 **Root Motion 解耦运动修正、相位匹配、骨骼遮罩/分层、叠加瞄准与 IK、微行为与群体令牌/效用排名调度** 融为一体，在极其严苛的动画内存与制作预算下打造出兼具物理真实感与清晰意图表达的鲜活 NPC。

### 1. 核心痛点与设计定位：什么是“行为具象化（Behavior Realization）”？

许多游戏中 AI 底层决策很复杂，玩家却依然觉得 NPC 呆板虚假。作者指出：**“如果玩家看不懂正在发生什么，那这段 AI 逻辑就等于根本没发生过。”** 将 NPC 的**外在动作（Actions）**与**内在意图（Intentions）**通过视觉动画与节奏调度清晰传达给玩家的过程，即 **行为具象化（Behavior Realization）**。在严苛的内存与美术产能预算下，必须同时破解三大核心矛盾：

| 核心矛盾 | 传统朴素做法的弊端 | 本章工业级解耦方案 |
| :--- | :--- | :--- |
| **控制灵活性 vs 动画保真度** | **纯游戏驱动**：胶囊体硬拖原地动画，严重滑步、丢失惯性与重量感；<br>**纯动画驱动（Root Motion）**：轨迹被动画锁死，难以贴合动态寻路或交互点 | **解耦运动提取 + 三分量独立修正**：提取 Root 运动但不直接绑死物理，按需独立修正**位移方向、朝向、速度**，兼得重心细节与 360° 操控 |
| **动作覆盖率 vs 内存与产能** | 为每种角度、移速、武器、瞄准方向做全套动画导致资产爆炸；长期持续混合（Persistent Blend）更会磨平动作细节 | **极简资产复用组合拳**：3 个起步动画修正出 360° 覆盖；窄重叠速度区间缩放播放倍率；离线遮罩 + 运行时镜像 + 局部空间分层 + 纵向叠加 / 横向 IK 双轴瞄准 |
| **个体多样性 vs 群体同步穿帮** | 多名 NPC 同步播相同长循环动画，或开战瞬间全员齐刷刷钻掩体，瞬间击碎玩家沉浸感 | **微行为打散 + 玩家中心化调度**：情境单次动画、微行为、单帧 Idle + 噪声叠加破除循环感；**动作令牌 + 三级黑板 + 动作排名 + 屏幕内具象化** 围绕玩家视线导演节奏 |

---

### 2. 系统全景架构与运行闭环

本章的技术体系可分为**下半层的“单角色动画与运动解耦合成管线”**与**上半层的“多角色群体行为差异化与分发调度闭环”**两大部分：

#### （1）单角色解耦运动修正与多层动画合成管线

```mermaid
flowchart LR
    AI["AI / 寻路控制器\n(目标方向 / 目标速度 / 瞄准点)"] --> MC["三分量独立运动修正\n(位移方向 / 朝向 / 速度)"]
    AnimAsset["基础与过渡动画资产\n(含离线相位 Phase 与 Root 数据)"] --> Extract["Root 运动提取\n(解耦姿态与位移)"]
    Extract --> MC
    MC --> Physics["物理系统更新\n(驱动角色胶囊体 Capsule)"]
    MC -- "反推播放倍率 & 程序化侧倾" --> PoseGen["基础姿态生成\n(相位匹配 / 纯姿态急停混合)"]
    MaskMirror["离线骨骼遮罩拼装\n& 运行时左右镜像"] --> PoseGen
    PoseGen --> Layering["异步动画分层叠加\n(换弹 / 手势 / 面部表情 / 噪声层)"]
    Layering --> DualAim["双轴追踪末端处理\n(横向骨骼 IK + 纵向叠加瞄准偏移)"]
    DualAim --> FinalPose["最终骨骼渲染姿态"]
```

#### （2）以玩家为中心的群体行为差异化与分发架构

```mermaid
flowchart TD
    Player["玩家状态与相机视锥\n(距离 / 可见性 / 准星指向 / 屏幕内外)"] --> RankCalc["效用动作排名计算\n(Action Ranking + 事件刺激衰减)"]
    BB["三级数据黑板\n(Global 全局 / Group 群组 / Local 个体)"] --> RankCalc
    Tokens["动作令牌池 (Action Tokens)\n(并发上限 / 冷却CD / 按人数动态缩放)"] --> Arbitrator["群体行为分发与个体执行控制"]
    RankCalc --> Arbitrator
    Arbitrator -- "高排名 NPC (屏幕内焦点)" --> HighNPC["优先站立迎战 / 解锁专属嘲讽微行为\n约束掩体选点禁止跑出屏幕外"]
    Arbitrator -- "普通排名 NPC" --> MidNPC["申请令牌执行投弹或移动射击\n通过黑板协同触发战术手势微行为"]
    HighNPC --> Micro["底层表现脱敏与打散\n(情境单次动画 + 单帧Idle叠加噪声)"]
    MidNPC --> Micro
```

---

### 3. 核心算法、管线机制与数据结构精讲

#### 模块一：解耦运动提取与三分量运动修正（Motion Extraction & Correction）
1. **为什么要将提取运动与动画更新解耦？**
   - 在动画驱动模型中，角色骨骼层级包含一个位于双脚地面中央、髋部（Hips）正下方的 **根节点（Root Node）**，每帧通过采样前后帧 Root 变换差值（Delta）提取运动。
   - **关键架构决策**：不要在更新动画姿态时直接把 Root Delta 塞给物理胶囊体！将运动拆解为三个正交分量——**位移方向（Displacement Direction，世界空间移动方向）**、**朝向（Orientation，世界空间面朝方向）**、**速度（Speed）**，在送入物理引擎前按需对任意分量做有限度的微调修正（若零修正则退化为 100% 纯动画驱动）。
2. **循环动画（Looping）修正**：
   - 用平滑插值或考虑路径曲率的可调角加速度曲线（Acceleration Curves），逐帧把位移方向和朝向拉向路径切线方向；遇到急转弯时按转弯半径同步降速，并因为姿态与运动已解耦，可直接叠加**程序化侧倾（Procedural Lean）**向玩家传递过弯离心力感。
3. **过渡与单次动画（Transition & One-Off）的帧均摊 Delta 修正**：
   - **仅用 3 个动画实现 360° 起步覆盖**：只制作 `0°`（正前）、`120°R`（右后 120°）、`120°L`（左后 120°）三个起步过渡动画。假设目标起步角是左转 `155°`（`155L`），系统选中最接近的 `120L` 动画，算出角度差 $\Delta \theta = 155^\circ - 120^\circ = 35^\circ$，再将该差值**均匀平摊到动画旋转段的 $N$ 帧（如图例中的 6 帧，每帧额外补偿约 $5.83^\circ$）**：
     $$\delta_{\text{frame}} = \frac{\theta_{\text{target}} - \theta_{\text{anim}}}{N_{\text{rot\_frames}}}$$
   - **交互终点精准对齐与受击多样性**：上下车、按开关等固定终点单次动画，同理计算动画原始终点与游戏目标点的位移/朝向差值并逐帧均摊补偿；爆炸受击飞出动画则可在提取运动上叠加均摊到全程的**随机向上抛飞分量**，用极少动画造出高低各异的炸飞轨迹。
4. **重叠速度区间（Overlapping Speed Ranges）替代全时段走跑混合**：
   - **痛点**：传统做法把走（如 `1.0 m/s`）和跑（如 `5.5 m/s`）做持续权重混合来凑出 `3.0 m/s`，这不仅强迫走和跑必须做成相同步数（违背动捕自然规律），还会彻底磨平不同速度下特有的步幅与身体重心起伏。
   - **解法**：为走、跑、冲刺设定各自的**基准速度（Reference Speed，此时以 `1.0x` 原速播放）**及对应的速度覆盖区间（例如走路区间 `[0.0, 4.0]`、基准 `1.5`；跑步区间 `[2.0, 5.0]`、基准 `4.5`）。当 AI 目标速度在非重叠区时，**只播放单一动画并按 `当前速度 / 基准速度` 缩放播放倍率（Playback Rate）**；**唯有落入极窄的重叠过渡区 `[2.0, 4.0]` 时才执行双动画混合**。同时让 AI 控制器尽量将稳态目标速度设在各档基准速度上，使角色绝大部分时间都在原汁原味地播放无损源动画！
   - **进阶解耦步数限制**：走路循环往往需要比跑步多得多的步数才不显机械。可为动画准备**基础高模版（Base Version，步数自由）**与**混合专用变体（Blending Variant，步数对齐）**，平时播基础版，一旦进入速度重叠区就通过**姿态匹配**无缝切到混合变体完成过渡，一举解放动捕限制。

#### 模块二：运动打断、相位匹配与急停纯姿态混合
1. **姿态/相位匹配（Pose / Phase Matching）**：
   - 走切跑或随时打断动画时，若按播放时间硬混，双腿会出现“剪刀腿（Scissor）”、“大风车（Windmill）”或僵死。离线为移动动画烘焙从 `0.0` 到 `1.0` 的脚步摆动周期**相位元数据（Phase Metadata，标记触地 Planted → 上摆 Upswing → 下落 Downswing）**，运行时按相同相位对齐混合。
   - **进出状态开关细节**：循环动画在**混入（Blend In）和混出（Blend Out）时均开启**相位匹配；但部分过渡动画**仅在混出时开启**，防止混入时跳过了起步发力最关键的前几帧！
2. **纯姿态混合（Pose-Only Blending）与逐骨骼混合（Per-Bone Blending）**：
   - 玩家松开摇杆或 AI 需要**瞬间急停（Stop on a dime）**是动画师的噩梦。解法是制作**根节点无任何平移（Zero Root Translation）**的急停动画，过渡时**将根节点位移与全身骨骼姿态拆开混合**：根节点完全不混入移动位移以实现物理瞬间刹停，骨骼姿态则正常从跑步姿态平滑混入急停姿态，利用肢体惯性缓冲消除视觉突兀感。进一步对上下半身设置不同混合速率（**逐骨骼混合**），还能免费获得极具质感的新陈代谢/动量滞后（Motion Lag）。

#### 模块三：多动作组合与双轴目标追踪（内存压缩利器）
1. **离线骨骼遮罩（Masking）+ 镜像（Mirroring）+ 异步分层（Layering）**：
   - **细粒度遮罩复用**：全身空手待机拆为 `下半身(A) + 上半身(B)`；持步枪待机复用 `A` 并新增 `步枪上半身(C)`；引入扛 RPG 待机时再将 `C` 拆成 `无臂躯干(D) + 步枪双臂(E)`，RPG 只需新增 `RPG双臂(F)`（拼为 `A + D + F`）。面部和手指等非每帧必动骨骼平时直接剔除导出为单帧静态 Pose。
   - **镜像与分层**：左右对称动作（左右探头瞄准、上下车）只做单侧运行时镜像；无需与底层同步的次级动作（单手引爆、双手换弹、表情手势）置于上层局部空间轨道，权重 `1.0` 完全覆盖下层（遮罩严格限制在头或手臂以保护基础姿态）。
2. **纵向叠加偏移 + 横向 IK 的双轴瞄准系统（Dual Aiming System）**：
   - **黄金分工**：全用叠加需海量九宫格姿势且骨骼易冲突，全用 IK 则破坏大俯仰角手调美感。因此：
     - **纵向俯仰（Up / Down）用叠加动画（Additives）**：必须**置于动画混合树最末端（Applied Last）**防污染。姿态平稳的循环动画用**单帧叠加姿态偏移（Additive Pose Offsets，极限帧必须直接基于参考帧修改）**；像“高空重落地（先压缩 Squash 后拉伸 Stretch）”这类姿态剧烈起伏的动画才用**同步叠加瞄准动画**，并通过**每 $X$ 帧（通常每 10 帧）抽稀采样**砍掉约 90% 内存！
     - **横向左右（Horizontal）用反向动力学（IK）**：移动系统先按水平瞄准扇区选基础移动动画，将剩余水平转角压缩在小范围内，再由少数核心骨骼通过 IK 精确锁死目标。

#### 模块四：行为多样性与以玩家为中心的群体调度
1. **低成本打破机械循环的三板斧**：
   - **情境单次动画（Contextual One-Offs）**：穿插停步挠腿、倒换重心、分层抽烟等短小非循环动作，结合运动修正贴合轨迹 + 相位匹配无缝进出循环。
   - **微行为（Micro Behaviors）**：与核心行为并行或短暂插播的轻量级子逻辑（如掩体换位前写黑板，队友独立触发“挥手示意转移”）。**核心价值在于将 AI 内部决策推理外显演给玩家看。**
   - **单帧待机姿态 + 异步噪声叠加层**：大量廉价单帧静态 Idle Pose 搭配异相呼吸/微动噪声叠加层，替代昂贵的长循环 Idle。
2. **群体行为分发四剑客**：
   - **动作令牌（Action Tokens）**：限制“扔手雷”、“移动开火”等全局并发人数，支持配置**归还后最小重获冷却时间**及**随在场人数动态缩放配额**。
   - **三级数据黑板（Global / Group / Local Blackboards）**：全局级全员共享、群组级按特定情境（如同一载具乘客）共享、本地级个体私有，实现解耦协同。
   - **动作排名（Action Ranking）**：用效用公式综合**距玩家距离、可见性、准星指向及近期枪声/受击事件（带可配衰减时长）**实时排定唯一名次。高排名焦点 NPC 不仅解锁嘲讽等专属微行为，还可在接敌瞬间**先原地站立对射几秒当即时靶子**，掩护低排名杂兵散开找掩体，避免全员缩掩体冷场。
   - **屏幕内具象化（On-Screen Realization）**：屏幕内 NPC 获得更高动作排名，且**禁止其挑选会导致自己跑出玩家屏幕视野之外的掩体或目标点**。

---

### 4. 实战避坑指南与大师级工程巧思（美术 × 程序协同铁律）

1. **给动画师立下的 4 条 Root 节点与制作硬约束**：
   - **循环移动动画**：Root 必须约束在单一水平面（如 `XZ` 平面，`Y` 朝上），且**最小化 Root 平移轨迹自身的左右弯曲度**（必须笔直，不可随胯部画 S 弯）。
   - **起步转向过渡动画**：**双脚须带轻微碎步挪动（Shuffling）**以掩盖额外旋转 Delta 带来的滑步；且旋转段 **Root 角速度须保持匀速**。
   - **瞬间急停动画**：配合纯姿态混合时，急停动画 **Root 节点须为零平移**。
   - **单帧叠加姿态**：极限姿态**必须直接从参考姿态修改生成**，严禁重摆。
2. **克制“持续混合（Persistent Blending）”的诱惑**：长期按权重混播两个动画会抹杀动捕演员的发力感与步幅特征——**优先用运动修正与播放倍率缩放保住单一源动画的纯粹姿态，仅在极窄过渡窗口内短暂混合！**

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Behavior Realization** | 行为具象化 | 通过动画与行为控制，将 NPC 的外在动作与内在心理意图清晰传达给玩家的全过程 |
| **Game-Driven / Animation-Driven Movement** | 游戏驱动 / 动画驱动运动 | 由 AI/物理直接推胶囊体配原地动画 vs 由骨骼根节点（Root Motion）提取位移驱动物理 |
| **Root Node / Motion Extraction** | 根节点 / 运动提取 | 位于角色髋部正下方地面的参考骨骼；每帧采样其平移与旋转增量以驱动角色胶囊体的过程 |
| **Decoupled Extracted Motion** | 解耦提取运动 | 不把提取的 Root 运动直接写死到物理更新，而是先分离出来供控制器按需修正方向/朝向/速度 |
| **Motion Correction** | 运动修正 | 对提取运动的位移方向（Displacement Direction）、朝向（Orientation）、速度（Speed）做独立微调 |
| **Reference Speed / Speed Ranges** | 基准速度 / 速度区间 | 循环动画以 `1x` 原速播放时的自然速度；通过划分带窄重叠区的速度段来缩放播放倍率并控制切换 |
| **Pose Matching / Phase Matching** | 姿态匹配 / 相位匹配 | 不按已播放时间、而是按肢体特征相位（如 `[0, 1]` 脚步摆动周期）对齐两个动画以避免剪刀腿 |
| **Pose-Only Blending / Per-Bone Blending** | 纯姿态混合 / 逐骨骼混合 | 急停时剔除根节点位移仅混合全身姿态的技术 / 对上下半身等不同骨骼集采用不同混合速率的技术 |
| **Animation Masking** | 动画遮罩（骨骼遮罩） | 离线按骨骼部位（如下半身、无臂躯干、双臂）拆分动画数据并按需自由重组以消除重复存储 |
| **Animation Mirroring / Layering** | 动画镜像 / 动画分层 | 运行时沿对称面翻转单侧动画省一半内存 / 在局部空间多轨道叠加无需与底层同步的次级覆盖动作 |
| **Additive Pose / Synced Additive Animation** | 叠加姿态偏移 / 同步叠加动画 | 单帧差值偏移（适于平稳循环瞄准或噪声层） / 逐帧（或每 $X$ 帧抽稀）对齐基础动画的动态差值动画 |
| **Contextual One-Off Animations** | 情境单次动画 | 在不打断底层行为的前提下，穿插进长循环动画中以打破同步与机械感的短小非循环动作（如挠腿） |
| **Micro Behaviors** | 微行为 | 与核心行为并行运行或短暂插播的细粒度子行为，用于制造差异并向玩家外显 AI 的决策意图 |
| **Action Tokens** | 动作令牌 | 限制特定群体行为（如投掷手雷、移动射击）最大并发执行人数与冷却间隔的配额许可证机制 |
| **Action Ranking** | 动作排名 | 基于距玩家距离、可见性、准星指向及受击/枪声事件效用公式为参战 NPC 分配的唯一优先级名次 |
| **On-Screen Realization** | 屏幕内具象化 | 根据玩家当前镜头可见性提高屏幕内 NPC 排名，并限制其选点防止跑出屏幕外的玩家中心化策略 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 443–461 页）保持 **100% 逐段、逐图 1:1 严格对应**，零删减、零合并、零缩写。英文原文均已清理排版断词连字符并置于引用块中，紧随其后为中文精译与原书全部 9 张高清插图的原位嵌入及读图精解。

---

### 36.1 Introduction ｜ 36.1 引言

> A core goal for game developers is to build nonplayer characters (NPCs) that are believable to the player. Believability does not necessarily imply realism, but in order to be believable, these characters must move convincingly, bound by their physicality and environment. They must look, act, and react meaningfully, both individually and in groups. Their actions and intentions must be clearly understood by the player. NPCs that maintain the illusion of believability compel the player to interact with them, further sell the fantasy, and ground the player within the game world. The process of clearly visualizing and communicating not only the NPCs’ actions but also their intentions can be referred to as behavior realization.

游戏开发者的一个核心目标，是打造出让玩家觉得可信的非玩家角色（NPC）。“可信（Believability）”并不一定意味着写实逼真（Realism），但为了令人信服，这些角色必须在自身躯体物理特性与所处环境的约束下，展现出令人信服的运动方式。无论是作为独立个体还是身处群体之中，他们的外观、行动与反应都必须合情合理、富有意义；他们的行为动作与内在意图都必须能被玩家清晰地理解。能够始终维持这种“可信幻觉”的 NPC，会自然而然地吸引玩家与之互动，进一步强化游戏的幻想沉浸感，并让玩家深深扎根于游戏世界之中。这种不仅将 NPC 的外在动作、也将他们的内在意图清晰地视觉化并传达给玩家的过程，可以称为**行为具象化（behavior realization）**。

> Animation plays a central role in bringing NPC behaviors to life. By focusing on realizing NPC behaviors with improved animation fidelity, in combination with systems that help control how behaviors are varied, assigned, and executed by NPCs, we can ensure the authenticity of our characters.

在赋予 NPC 行为生命力的过程中，动画扮演着核心角色。通过专注于以更高的动画保真度（animation fidelity）来具象化呈现 NPC 的行为，并结合一套用于控制 NPC 行为如何产生差异、如何分配以及如何执行的管理系统，我们就能够确保角色呈现出真实鲜活的质感。

> This chapter will discuss a wide range of animation techniques that can be used to provide improved realization of NPC behaviors while simultaneously addressing the cost of production and memory budgets. In addition, it will look at ways to control the execution of behaviors in an effort to provide the player with a consistently positive and believable experience.

本章将探讨一系列广泛的动画技术，它们能够在显著提升 NPC 行为具象化表现力的同时，妥善兼顾制作成本与内存预算的限制。此外，本章还将深入剖析如何控制行为的具体执行与群体调度，力求为玩家提供始终如一的优质且可信的游戏体验。

---

### 36.2 Character Movement ｜ 36.2 角色运动

> Nearly all NPCs have to be able to move in some way. Believable movement does its best to respect the laws of motion, factoring in inertia and momentum. In addition, characters that play animations that convey their intention while moving increase their authenticity by providing the player an awareness of their mental state and context. In this section, we will look at a few techniques to help accomplish this while still keeping our memory and production costs low.

几乎所有 NPC 都必须能够以某种方式移动。可信的角色运动应当竭尽所能去遵循物理运动定律，将惯性（inertia）与动量（momentum）充分纳入考量。此外，如果角色在移动过程中播放的动画能够清晰传递出他们的行动意图，让玩家直观感知到角色当前的心理状态与所处情境，就能大幅增强角色的真实可信度。在本节中，我们将介绍几种在保持低内存占用与低制作成本的前提下达成这一目标的实用技术。

---

#### 36.2.1 Movement Models ｜ 36.2.1 运动模型

> Many game engines use a game-driven approach to character movement, where the animation does not define the motion of the character. Instead, movement is driven by an AI controller that evaluates the position of the character and requests the physics system to move the character’s physical representation. The controller also feeds this information to the animation system, which plays animations that match the movement. For example, if the AI controller wishes to move the character forward, a forward moving walk or run animation might be selected by the animation system. Such animations would be authored as moving on-spot animations. This is a fully game-driven approach to character movement.

许多游戏引擎采用一种**游戏驱动（game-driven）**的角色运动方式——在这种模式下，动画本身并不定义角色的空间位移。相反，移动完全由 AI 控制器驱动：AI 控制器计算出角色的目标位置，并请求物理系统去移动角色的物理碰撞体表示；与此同时，控制器将这一运动信息同步喂给动画系统，由动画系统挑选与当前移动相匹配的动画来播放。举例来说，如果 AI 控制器希望让角色向前移动，动画系统就会选中一段向前行走或奔跑的动画。这类动画在美术制作时会被做成“原地踏步（on-spot）”动画。这就是完全由游戏逻辑驱动的角色运动方案。

> The alternative is to allow the animation to drive the character’s movement. This is referred to as animation-driven movement and is achieved through the use of a root or reference node within the character’s skeleton. The root node is a bone that represents the translation and rotation of the character’s motion during the animation. The animation contains transform data for this bone for each frame of animation, just like it does for every other bone. This node is generally placed on the ground, centered directly under the hips of the character, as shown in Figure 36.1.

另一种替代方案则是让动画本身来驱动角色的移动。这种方式被称为**动画驱动运动（animation-driven movement，即常说的根骨骼运动 Root Motion）**，它是通过角色骨骼层级中的一个**根节点（root node）**或**参考节点（reference node）**来实现的。根节点是一根专门用来表征角色在动画播放期间整体平移（translation）与旋转（rotation）的骨骼；就像对待其他普通骨骼一样，动画数据中同样存储了这根骨骼在每一帧的变换数据（transform data）。如图 36.1 所示，这个节点通常放置在地面上，正中心严格对齐角色髋部（hips）的正下方。

![Figure 36.1: The arrow represents the root node and where it lies in the hierarchy of the rig.](../images/10-fig36-1.png)
*图 36.1：底部大箭头代表根节点（Root Node）及其在角色骨骼绑定层级（Rig Hierarchy）中所处的位置（位于双脚之间地面上、髋骨正下方，并带有明确的正向朝向）。*

> Every frame, after updating the animation pose, the position and orientation of the root node is passed to the physics system, which updates the position and orientation of the character’s capsule (as shown in Figure 36.2). This is referred to as “extracting motion from the animation.”

每一帧在更新完动画骨骼姿态（pose）之后，系统会将根节点的位置与朝向传递给物理系统，由物理系统据此更新角色物理胶囊体（capsule）在游戏世界中的位置与朝向（如图 36.2 所示）。这一过程就被称为**“从动画中提取运动（extracting motion from the animation）”**。

![Figure 36.2: Motion extraction of the root node.](../images/10-fig36-2.png)
*图 36.2：根节点的运动提取流程示意图。上方“Content（原始美术资产）”中角色随帧推进产生真实的根节点位移；运行时每帧在相邻采样帧（Sample frames）之间计算出根节点的变换增量（Delta），再将该 Delta 应用到下方“In game（游戏内）”的角色胶囊体上驱动其真实前进。*

> Both these techniques have their advantages. Game-driven movement provides us with maximum level of flexibility as it drives the character independent of animation. Animation-driven movement ensures that the character’s overall motion matches that of the animation, providing the best visual results. In addition, this approach better conveys a character’s change in momentum along with intention of motion when necessary. For example, a well-authored transition animation that drives the character fully through animation can convey the energy and acceleration or deceleration needed for the character during such movement. Effective realization requires both control and fidelity, which we can achieve through a combination of both of these techniques.

这两种技术各有千秋：游戏驱动运动因为独立于动画来驱动角色，为我们提供了最高程度的操控灵活性；而动画驱动运动则能确保角色的整体空间位移与肢体动画严丝合缝地吻合，从而呈现最佳的视觉品质。不仅如此，动画驱动方式在必要时还能更好地传达角色动量的变化以及移动的意图——例如，一段制作精良、完全由动画驱动角色的过渡动画，能够淋漓尽致地展现出角色在起步或急停过程中蕴含的发力感（energy）以及加速或减速过程。高效的“行为具象化”既要求精准的控制力，又要求极高的视觉保真度，而我们可以通过将这两种技术有机结合起来，同时斩获这两大优势。

---

#### 36.2.2 Decoupling Extracted Motion ｜ 36.2.2 解耦提取出的运动

> When combining game- and animation-driven movement, it is important to ensure that the extracted motion is decoupled from the animation update. In other words, instead of directly updating physics (and the character’s capsule) with the animation’s motion when the animation pose is updated, we can separate the animation from the motion update. This allows us to modify the extracted motion in order to better control the character and also to increase animation coverage (i.e., to cover a wider range of motion using a given animation set).

在将游戏驱动与动画驱动运动相结合时，至关重要的一点是：**必须确保从动画中提取出的运动与动画姿态更新本身相解耦（decoupled）**。换句话说，我们不在更新动画骨骼姿态的同时直接拿动画的位移去更新物理系统（及角色胶囊体），而是将动画更新与运动物理更新拆分开来。这种解耦架构允许我们在把提取出的运动交给物理引擎之前先对其进行修改，从而既能更精准地控制角色，又能大幅扩展**动画覆盖率（animation coverage）**——即仅凭给定的一套有限动画集合，就能覆盖范围宽广得多的各种运动情形。

> We want to limit our modifications and base them on the original extracted motion. This avoids visual inconsistencies (such as keeping our characters from significantly sliding when moving) and also preserves specific movement characteristics such as weight and energy. In other words, it allows us to stay true to the intentions of the animation and to avoid changes that might be noticed by the player.

当然，我们需要严格限制修改的幅度，并始终以原始提取出的动画运动作为修改的基准。这样做既能避免视觉上的穿帮与违和（例如防止角色在移动时出现明显的脚底滑步），又能保留原动画特有的重量感（weight）与发力感（energy）等运动特征。简言之，它让我们在忠实还原动画师原始表现意图的同时，避免产生任何容易被玩家察觉到的破绽。

---

#### 36.2.3 Motion Correction ｜ 36.2.3 运动修正

> Character motion can be represented and updated using three core components: the displacement direction (i.e., the world space direction that the character is moving), the orientation of the character (i.e., the world space direction that the character is facing), and the speed at which the character is moving. Each frame, after the motion has been extracted, the change in displacement direction, orientation, and speed is read and applied to our character’s physical representation by passing that information to the physics system. If no change is made, then the character is being driven fully via animation.

角色的运动可以用三个核心分量来表征和更新：
1. **位移方向（displacement direction）**：即角色在世界空间中实际移动的方向；
2. **角色朝向（orientation）**：即角色在世界空间中身体面朝的方向；
3. **移动速度（speed）**：即角色当前移动的快慢速率。

在每一帧提取出根节点的原始运动之后，系统会读取位移方向、朝向和速度的变化量，并将这些信息传递给物理系统，应用到角色的物理碰撞体上。如果我们不对这三个量做任何修改，那么此时角色就是 100% 完全由动画驱动的。

> Each of these components can be corrected independently of each other, to match a specific game situation. This corrected change is then used to update physics and the character’s motion. The following sections will describe a variety of ways in which we can correct motion as well as techniques that use a combination of game- and animation-driven movement to provide greater animation coverage.

这三个核心分量中的每一个都可以**彼此独立地进行修正（corrected independently）**，以契合特定的游戏实战情境；随后，系统再使用修正后的变化量去更新物理系统与角色的实际运动。接下来的几小节将详细介绍各种修正运动的具体方法，以及如何组合运用游戏驱动与动画驱动来以小博大、换取更高动画覆盖率的实战技巧。

---

#### 36.2.4 Correcting Displacement Direction and Orientation ｜ 36.2.4 修正位移方向与角色朝向

> The animations within a movement system can be categorized as either looping, transition, or one-off (nonlooping) animations. Some examples of looping animations include forward- and backward-moving (or “backpedal”) cycles. The displacement direction and orientation for these animations typically remain at the same offset to each other throughout the course of the animation. For example, the displacement direction and orientation in a looping backpedal animation point in opposite directions throughout the entire animation. Looping animations are also created so that the start and end frames are identical, so that you can play them over and over again to make the character move continuously.

运动系统中的动画大致可划分为三类：**循环动画（looping animations）**、**过渡动画（transition animations）**以及**单次（非循环）动画（one-off / nonlooping animations）**。循环动画的典型例子包括向前走/跑循环以及向后倒退（“backpedal”）循环。在这类循环动画的整个播放过程中，位移方向与角色朝向之间的相对夹角偏移通常保持恒定不变——例如，在一段向后倒退的循环动画里，位移方向与角色面朝方向自始至终都指向完全相反的方向。此外，循环动画在制作时还会确保起始帧与结束帧完全一致，以便能够周而复始地无缝循环播放，让角色持续不断地移动。

> In contrast, transition animations may update the offset of the displacement direction and orientation throughout the course of the animation to account for the change in the transition of movement that is needed. For example, a transition animation from standing to walking might rotate the character to face the displacement direction and also move and accelerate the character in that direction. Looping, transition, and one-off animations can all use motion correction to extend their coverage.

相比之下，过渡动画在播放全过程中往往会不断改变位移方向与角色朝向之间的相对偏移，以完成所需的运动状态切换。例如，一段从站立待机到迈步走出的起步过渡动画，可能会一边旋转角色使其转头面向目标位移方向，一边让角色朝该方向迈步并逐渐加速。无论是循环动画、过渡动画还是单次动画，都可以利用运动修正技术来大幅拓展其覆盖范围。

---

##### 36.2.4.1 Looping Animations ｜ 36.2.4.1 循环动画

> The displacement direction and orientation of looping animations can be corrected to match a target direction. The target direction is set up by the path following or movement controller. In the case of following a path facing forward, the character will need to align their displacement direction and orientation to be along the path, so that they do not veer off the path or unintentionally strafe sideways.

循环动画的位移方向和角色朝向都可以通过修正来对齐目标方向（target direction），而这个目标方向是由路径跟随器（path following）或移动控制器设定的。以“面朝前方沿路径行进”的场景为例，角色需要将自己的位移方向和面朝方向双双对齐到路径切线方向上，这样才不会偏离预设路径，也不会莫名其妙地变成侧身横移（strafe sideways）。

> A wide range of smoothing algorithms can be used to drive the orientation and displacement direction toward the one needed by the path. The most basic approach would be to use a simple interpolation. On analyzing the path, every frame, the controller sets up the target directions that are needed. Then new directions are evaluated that smoothly drive the current directions to the targets. These directions are passed on to physics. Other algorithms that factor in angular acceleration, along with the curvature of the path, can be used to provide more believable results. For example, we can use sets of tunable acceleration curves to control the rate of correction of the character’s displacement direction and orientation for different circumstances. The speed of the character must also be modified to account for the radius of the turn (as shown in Figure 36.3), but speed adjustments will be discussed in a later section. Since the animation is updated independently of the corrected motion, we can add a procedural lean to account for these corrections and visually communicate this change to the player.

我们可以选用各种平滑算法，将角色当前的朝向和位移方向平滑地推向路径所需的目标方向。最基础的做法是采用简单的插值：控制器每帧分析前方路径并设定所需的目标方向，随后计算出能将当前方向平滑过渡到目标方向的新方向值，并将其传给物理系统。若想获得更真实可信的效果，则可以采用将**角加速度（angular acceleration）**与**路径曲率（curvature of the path）**一并纳入考量的进阶算法——例如，我们可以配置几组可调节的加速度曲线（tunable acceleration curves），用来控制不同情境下角色位移方向与朝向的修正速率。在过弯时，角色的移动速度也必须根据转弯半径进行相应下调（如图 36.3 所示），不过关于速度调节的具体细节我们留到稍后的小节专门探讨。此外，正因为动画姿态的更新与修正后的物理运动是相互独立解耦的，我们可以在角色身上额外叠加一层**程序化侧倾（procedural lean）**来呼应这些转向修正，从而在视觉上将角色过弯时的重心倾斜清晰传达给玩家。

![Figure 36.3: Following a path while facing forward using motion correction.](../images/10-fig36-3.png)
*图 36.3：使用运动修正技术使角色面朝前方沿折线路径平滑移动。实线为原始寻路折线，虚线为经角加速度平滑修正后的实际圆滑轨迹，在每个拐角大曲率转弯处（标有“Slow”的区间）角色会自动减速并配合程序化身体侧倾过弯。*

> In order to be able to correct the displacement direction and orientation of our animations, we must impose certain constraints on the way the root node is animated. In the case of these looping animations, the animations should be animated within one plane (such as the XZ plane; in our examples we will always assume that Y is up). In addition, we also need to minimize the curvature within the translation for the root node, as shown in Figure 36.4. Transition animations require a different set of constraints.

为了能够对动画的位移方向和朝向实施干净准确的运动修正，我们必须对美术制作根节点（root node）动画的方式施加特定的规范约束。对于这类循环移动动画而言，动画的根节点运动应当严格限制在**单一平面内**（例如水平 `XZ` 平面；在本章的所有示例中，我们统一约定 `Y` 轴垂直朝上）。除此之外，我们还必须**将根节点平移轨迹自身的弯曲度（curvature）降至最低**，如图 36.4 所示。至于过渡动画，则需要遵循另一套不同的根节点制作约束。

![Figure 36.4: Root node motion for cyclical movement animations.](../images/10-fig36-4.png)
*图 36.4：周期性循环移动动画的根节点运动规范对比。左图（√）根节点的水平平移轨迹是一条笔直向前的直线，便于程序干净地施加方向修正；右图（×）根节点自身的平移轨迹带有明显的左右蛇形弯曲，若直接在此基础上叠加方向修正会导致严重的摆动失真。*

---

##### 36.2.4.2 Transition and One-Off Animations ｜ 36.2.4.2 过渡动画与单次动画

> Transition animations, such as starting to move, planting to turn, and stop animations help to communicate a character’s change in momentum to the player. Using a naive approach, we often need a wide range of animations to cover all cases. For example, a given starting to move animation can only rotate a character by a fixed amount. Blending animations together may help to alleviate the amount of coverage needed, but persistently blending motion-based animations can lose the subtle nuances of motion particularly authored for specific directions. Motion correction can be used in this case to generate a wider range of coverage while preserving the fidelity of the original content.

诸如迈步起动（starting to move）、踩地急转（planting to turn）以及急停（stop）之类的过渡动画，能够非常有效地向玩家传达角色身体动量的变化。如果采用朴素的传统做法，我们往往需要制作海量的过渡动画才能覆盖所有角度与情形——毕竟，某一段给定的起步动画本身只能让角色旋转一个固定的角度。虽然将多段动画混合（blending）在一起能在一定程度上缓解动画覆盖率不足的压力，但对带位移的动画进行持续混合（persistently blending），会严重磨平动画师专门针对特定起步方向精心雕琢的微妙发力细节。在这种情况下，我们完全可以改用**运动修正（motion correction）**，在完好保留原始动画资产高保真质感的同时，凭空拓展出宽广得多的角度覆盖范围。

> Let us continue with the example of starting to move. When starting to move from an idle, we want the character to be able to move in any direction without getting stuck in the transition animation for too long. To account for this, we can use motion correction to perform an additional rotation after the orientation is calculated from the extracted motion. This correction adjusts for the difference between rotation in the animation and the rotation required to face the target direction, which is fixed in this case. On each frame, we add the appropriate portion of this difference as a delta to the animation rotation to ensure that the character ends up facing the intended direction. When using this approach, it is important to ensure that the animation is built with a little shuffling or movement in both feet. This helps to hide the fact that the feet will slide as the character turns. Ensuring that the difference is spread evenly across every frame of the rotational component of the animation and imposing a constraint that the root node be rotated at a constant rate during the animation, we can also help to minimize the sliding that one might notice.

让我们继续以“从待机状态迈步起动”为例。当角色从待机姿态开始移动时，我们希望他能够朝任意方向果断起步，而不要在过渡动画里拖泥带水地卡太久。为此，在从提取出的动画运动中算出原始朝向之后，我们可以利用运动修正技术额外施加一层旋转补偿。该修正量专门用来弥补“原动画自带的固定旋转角度”与“面向目标方向实际所需的旋转角度（在此例中为一个固定目标角）”之间的差值。在每一帧中，我们将这个总角度差按比例切分出一小份，作为增量（delta）叠加到原动画当帧的旋转量上，从而确保角色在转身结束时恰好精准面向期望的目标方向。在使用这种方法时，有一条至关重要的美术规范：**必须确保起步动画中角色的双脚都带有轻微的碎步挪动（shuffling or movement）**——这能在视觉上巧妙掩盖角色额外转身时脚底不可避免的轻微滑步。此外，确保将角度差**均匀平摊到动画旋转段的每一帧**上，并对美术施加**“根节点在旋转期间必须保持匀速旋转（constant rate）”**的制作约束，同样有助于把玩家可能察觉到的滑步现象压缩到极致。

> Using this approach, we were able to create 360° of coverage using just three start animations: a 0° direction, a 120° to the right direction, and a 120° to the left direction. This provided surprisingly good results, even though we might think more coverage would be necessary. With that said, if the fidelity is not good enough, more coverage can easily be added by adding just a few more transitions (for instance, 60° to the right and left transitions). This is illustrated in Figure 36.5.

凭借这套方案，**我们仅仅用了 3 段起步动画——正前方 `0°`、向右 `120°` 以及向左 `120°`——就成功实现了 360° 全方位的起步覆盖！** 尽管直觉上人们可能会以为需要更多动画才够用，但实际跑出来的视觉效果却出奇地好。退一步讲，如果某些对精度要求极高的场合觉得保真度还不够完美，也只需再补上寥寥几段过渡动画（例如向左 `60°` 和向右 `60°` 的起步过渡）就能轻松加密覆盖率。这一原理如图 36.5 所示。

![Figure 36.5: Motion correction applied during starting to move animations. (a) Original start animations, 0, 120R, and 120L. (b) Intended angle in white is 155L. Select the 120L animation, add on the difference of 35 degrees, and spread uniformly across the 6 frames of rotation to end up at 155 degrees from the original facing angle at the end of the rotation.](../images/10-fig36-5.png)
*图 36.5：在迈步起动动画中应用运动修正的原理图。（a）仅有的 3 段原始起步动画：`0`（正前）、`120R`（右转 120°）与 `120L`（左转 120°）。（b）白色空心箭头代表实际期望的目标起步角 `155L`（左转 155°）：系统自动选取最接近的 `120L` 动画，计算出还差 `35°` 的角度缺口，并将这 `35°` 均匀平摊到转身过程的 6 帧之中（每帧额外多转约 `5.83°`），最终在第 6 帧转身结束时精准指向距初始朝向 `155°` 的目标方位。*

> As each of our three components can be updated independently, it is worth noting that in this case, the displacement direction can be corrected as described in the previous section via the controller, the speed can be fully driven by the animation, and the orientation can be corrected using the aforementioned technique. Within the same animation, toward the end of the rotational segment, the orientation can be blended to be corrected by the same smoothing technique used in looping animations to match the requested direction. In cases where target direction is varying during the course of the animation, we can use a combined technique of orientation smoothing along with the delta rotational adjustment per frame. Different combinations of either movement model with motion correction can be used for many forms of transition animations, such as stop animations or plant and turn animations, as well as one-off animations such as rotating or reacting in place animations.

由于角色的三大运动分量均可独立更新，值得特别指出的是：在上述起步案例中，**位移方向**可以按上一小节介绍的方法交由移动控制器修正，**移动速度**可以 100% 完全由原动画驱动（以保留起步加速的爆发力感），而**角色朝向**则使用刚才介绍的帧均摊增量技术进行修正。甚至在同一段起步动画内部，当播放临近旋转段尾声时，朝向修正还可以平滑过渡切换为循环动画中所用的那套平滑追踪算法，以便无缝衔接后续移动所需的请求方向。如果在过渡动画播放中途目标方向本身还在动态变化，我们则可以把“朝向平滑追踪”与“逐帧旋转 Delta 补偿”结合起来共同作用。将两种运动模型与三分量运动修正进行灵活排列组合，几乎可以通吃所有形态的过渡动画（如急停动画、踩地急转动画）以及各类单次动画（如原地转向或原地受击反应动画）。

> Displacement direction or orientation correction can also be used to add variety to the trajectory of one-off animations such as a hit reaction or death animations from an explosion. In the case of explosion animations, we can also add a random upward component to the extracted motion, which changes how high the character’s body flies. As with the orientation changes described earlier, the upward component should be distributed across the course of the animation. All of these techniques can create variety and increase coverage from a small set of animations.

位移方向修正或朝向修正同样可以用来为单次动画的运动轨迹注入丰富的多样性——典型场景如受击硬直反应，或是被爆炸掀飞的死亡动画。以爆炸掀飞动画为例，我们还可以在提取出的原始根节点运动上**额外叠加一个随机的向上垂直分量（random upward component）**，以此改变不同角色被气浪炸飞的高度。与前文处理朝向增量修正的原则一样，这个向上的抛飞分量也应当均匀分摊到动画的整个飞行过程之中。所有这些技巧都能让我们仅凭一小套核心动画资产，就衍生出千变万化的表现并大幅拓展覆盖面。

> Finally, motion correction can also be applied to one-off animations where the end position of the character is set by the game. This can be used for animations like entering a vehicle or interacting with a specific object. As with the adjustment on the start animations, we can calculate the difference between the end position of the one-off animation and the intended target position and then apply an appropriate-sized delta, each frame, to align the character’s displacement direction and orientation accordingly. Speed adjustments can also be made to match this correction.

最后，运动修正还可以应用于那些**“角色终点位置由游戏逻辑严格指定”的单次交互动画**（例如钻进载具车门，或是伸手与场景中某个特定物体进行交互）。与起步动画的修正思路如出一辙：我们可以预先算出单次动画原始结束位置与游戏内实际目标交互点之间的位置及朝向差值，随后在每一帧施加恰当比例的增量补偿（delta），逐步将角色的位移方向与朝向精准校准到交互点上；与此同时，还可以同步微调移动速度来配合这一位置修正。

---

#### 36.2.5 Correcting Speed ｜ 36.2.5 修正移动速度

> Looping animations are typically authored to have a fixed speed throughout the animation. As mentioned earlier, in some cases, we may want to temporarily alter that speed. For example, when following a path, we might want to slow the character down as he or she goes around a tight turn. Similarly, we might want to alter the speed of the player character to match the position of the thumb stick. We want to do this without creating custom animations for every possible speed.

循环移动动画在美术制作时，通常在整个周期内都保持着某个恒定速度。然而正如前文所提到的，在许多实战情形下我们需要临时改变这一移速——比如角色沿路径行进遇到急转弯时需要减速慢行，或者玩家角色需要根据手柄摇杆（thumb stick）的推杆幅度实时连续地改变移速。显然，我们希望在不为每一种可能的速度都专门制作一套定制动画的前提下实现这一目标。

> One approach, shown in Figure 36.6, is to take two animations that were authored at different speeds and blend them together in order to achieve the desired result. While common, this approach can impose restrictions on the authoring of the animations themselves and typically results in a loss of animation fidelity. In reality, moving at different speeds introduces a wide range of subtleties in body movement and stride (distance between each step) of a character. In order to ensure that these cycles blend well with each other, these differences usually have to be heavily dampened or eliminated. In addition, in most cases, these animations need to be authored with the same number of steps, which is limiting both from a stylistic and a motion capture perspective. The bottom line is that the subtleties of motion are lost during the persistent blend of all these animations. Another approach is to drive the character’s speed through the game, while correcting the animation’s playback rate to match this speed. This maintains the original posing, weight, and motion of the character from the source animation. By limiting the correction to the extracted motion and adjusting the playback rate of the animation to match the correction, we can satisfy both the fidelity and coverage concerns.

一种常见的传统做法（如图 36.6 所示）是拿两段按不同速度制作的动画（如走路和跑步）按权重混合在一起，以此凑出期望的中间速度。这种方法虽然普遍，却会对动画资产本身的制作戴上沉重的枷锁，而且通常会导致动画保真度的明显劣化。在现实世界中，人类以不同速度移动时，躯干的律动方式与步幅（stride，即每一步跨出的距离）都会呈现出极其丰富的微妙差异；然而为了让这两个循环动画能平稳混合在一起不打架，美术往往不得不大幅削弱甚至抹平这些天然差异。雪上加霜的是，在绝大多数情况下，这两段动画还必须被强制制作成完全相同的步数，这无论是从美术风格表现还是从动作捕捉（motion capture）的实操角度来看都是一种严重束缚。归根结底，**在多段动画的持续混合（persistent blend）过程中，动作最宝贵的细腻质感被彻底磨灭了**。

另一种更优越的思路是：**由游戏逻辑直接驱动角色的实际移速，同时通过修正动画的播放倍率（playback rate）来在视觉上匹配这一速度**。这种做法原封不动地保留了源动画中角色的原始姿态、重量感与运动神韵。只要我们将速度修正幅度限制在提取运动的合理区间内，并同步缩放动画播放倍率与之对齐，就能一举兼顾高保真度与全速度覆盖率两大诉求。

![Figure 36.6: Blending animations together to create coverage for speed.](../images/10-fig36-6.png)
*图 36.6：传统的“靠混合两段动画来凑中间速度”做法示意图。为了表现 `3.0` 的速度，将速度为 `1.0` 的行走（Walk）与速度为 `5.5` 的奔跑（Run）长期按权重持续混合，结果生成的上方混合姿态既丢掉了慢走的沉稳，又失去了奔跑的跨步张力。*

> During gameplay, the target speed is calculated for the character each frame. If this speed is faster or slower than the current speed of the character, every frame, the AI controller calculates a “next” speed that approaches the target speed using smoothing or an acceleration/deceleration curve (similar to what we did for displacement direction and orientation). Since the motion is decoupled from the pose, we can pass this speed on to the physics system to move the character. At the same time, we visually match the speed of the character by adjusting their animation playback rates. As the character speeds up or slows down, we will need to transition between animations (e.g., from walk to run to sprint).

在游戏运行过程中，系统每一帧都会为角色计算出目标速度。如果目标速度比角色当前速度更快或更慢，AI 控制器就会在每一帧利用平滑插值或加减速曲线（与我们处理位移方向和朝向的手法类似），计算出一个逐步逼近目标速度的“下一帧速度”。由于物理运动已经与动画姿态解耦，我们可以直接把这个速度传给物理系统去移动角色；与此同时，我们通过动态调节动画的播放倍率，在视觉上让脚步快慢精准匹配角色的实际移速。而当角色大幅加速或减速、跨越不同运动档位时，我们就需要在不同动画之间进行切换过渡（例如从行走切换到奔跑，再切换到全力冲刺）。

> We control this by specifying a set of speed ranges. Each speed range specifies a looping animation that we have identified as a speed that our character typically moves at (i.e., their usual run speed, walk speed, sprint speed). The speeds of these animations become our reference speeds. The animation is then played back at a lower or higher rate to account for the difference between the current speed and the reference speed. Since this is simply a visual match with decoupled motion, the reference speed for an animation can be adjusted, even if it doesn’t really move at that speed in the animation, to best match the character’s movement in game. To ensure smooth motion, we allow the speed ranges to overlap, so that there are transition areas where we change from one animation to another as the speed smoothly moves up or down to the next reference speed. Each frame, we check which animation or animations are appropriate given the current speed. If only one animation is appropriate, then that is what we play. When we are in a transition where two animations are appropriate, we blend them together. Note that this is the only time when these scaled animations are blended together. The amount of overlap is defined by the available coverage. This technique is illustrated in Figure 36.7.

我们通过定义一组**速度区间（speed ranges）**来管控这一切换过程。每一个速度区间都绑定了一段代表角色典型常态移速（如常态步行速度、常态跑步速度、常态冲刺速度）的循环动画，这些动画对应的标准移速就成为我们的**基准速度（reference speeds）**。运行时，系统根据当前实际移速与基准速度之间的比值，将动画调慢或调快播放。顺带一提，由于这只是解耦运动下的一层视觉匹配，即使某段动画的原始位移并不是某个精确数值，我们也可以手动微调它的“基准速度”参数，使其在游戏内达到最顺眼的脚步贴地匹配效果。为了确保换挡过渡丝滑自然，**我们允许相邻的速度区间存在一定程度的重叠（overlap）**——这样当角色速度平滑爬升或回落至下一档基准速度时，就会经过一段专门用于切换动画的过渡带。每一帧我们都会检查当前速度落在了哪些动画的有效区间内：如果当前速度只命中了一段动画，那就纯粹只播这一段缩放倍率后的动画；当角色处于重叠过渡区内、同时命中两段动画时，才将这两段动画按权重混合起来。**请注意：这是整套机制中唯一会对缩放后的移动动画进行混合的时刻！** 重叠区的宽窄取决于各段动画在不失真前提下所能承受的速度缩放覆盖范围。整套技术如图 36.7 所示。

![Figure 36.7: Using ranges to scale the playback rate of animations to visually match the character’s motion.](../images/10-fig36-7.png)
*图 36.7：使用带重叠的速度区间缩放动画播放倍率以在视觉上匹配角色移速。区间 A（行走动画，`0.0 ~ 4.0`，基准速度 `1.5` 处以 `1x` 原速播放）与区间 B（奔跑动画，`2.0 ~ 5.0`，基准速度 `4.5` 处以 `1x` 原速播放）仅在 `[2.0, 4.0]` 的重叠区间（Overlapping range）内发生持续混合；其余速度下均单独播放对应动画并按比例缩放播放速率。*

> We can minimize the amount of time that the character remains within an overlapping range by ensuring that the AI controller always tries to set the target speed to be a reference speed. This avoids the persistent blend and ensures that the character plays the core looping animation at the reference speed, as it was originally intended as much as possible. As the overlap between these ranges is fairly small, we rarely notice the difference in the actual movement and animation sampling.

为了尽量缩短角色停留在重叠混合区内的时间，我们可以让 AI 控制器在设定巡航目标速度时**总是优先选用某一档基准速度（reference speed）**。这样就能彻底规避长期持续混合，确保角色在绝大多数时间里都在以 `1x` 基准原速播放原汁原味的核心循环动画，完美呈现动画师最初的设计意图。而且由于区间重叠带本身相当窄，玩家在短暂的换挡过程中几乎察觉不到实际位移与动画采样之间的细微差异。

> Transition animations, such as start or stop transitions, can also be speed corrected to visually match the target speed of motion. In these cases, the speed is not constant throughout the animation, so specific reference speeds are defined for the varying acceleration and deceleration segments within the animation. Further improvement can be made by removing the need for the reference animations to have the same number of steps. This allows for more freedom when capturing and creating data. For example, a walk animation requires far more steps to look natural than a run, since the walk is at a much slower pace and begins to look mechanical when looped, while a highly intentional run is far more forgiving. In order to do this, we need two variants of the animation: the base version and a variant that is intended specifically for blending. When in an area of the speed range that overlaps, we play the blending variant, but as soon as we are out of the overlap range, we go back to the better-looking base version. We can use an animation technique known as pose matching (described later) to allow us to smoothly blend between the base version and the blending variant as needed.

像起步、急停这类过渡动画，同样可以实施速度修正以在视觉上匹配目标运动速度。只不过过渡动画在播放全程中的速度并非恒定值，因此需要针对动画内部不同的加速段与减速段分别定义相应的基准速度。在此基础上，我们还可以做出一项重大改进：**彻底解除“各档基准循环动画必须拥有相同步数”的硬性限制**，从而为动捕拍摄与美术制作松绑。打个比方，一段自然耐看的行走动画所需要的步数远远多于奔跑动画——因为慢走节奏舒缓，步数太少一旦循环起来很快就会显得机械呆板；而目的性极强的快速奔跑对短循环的宽容度则高得多。为了兼得自由步数与平滑过渡，我们可以为该动画准备两个变体：**基础版（base version，步数自由、表现力最佳）**与**混合专用变体（blending variant，专门按统一标准步数裁剪对齐以供混合）**。当角色移速落入重叠过渡区时，我们临时切到混合专用变体来完成跨档位混合；而一旦驶出重叠区，就立刻切回观感更出色的基础版。我们可以利用稍后即将介绍的**姿态匹配（pose matching）**技术，在基础版与混合专用变体之间实现随时的无缝切换。

> Using speed correction along with speed ranges can yield a higher level of quality while still allowing for the smooth transitions that we can get by blending the transitions as we speed up or slow down.

将速度修正与重叠速度区间结合使用，既能收获远高于传统全时段混合的动画品质，又能完整保留角色在加减速换挡时通过混合带来的丝滑过渡体验。

---

### 36.3 Interrupting and Blending Movement ｜ 36.3 运动的打断与混合

> One of the challenges when transitioning between moving animations is that if the time between footfalls, or the motion of the arms, or some other significant feature in the two animations is not precisely in sync, the character’s appendages may scissor, freeze, windmill, or otherwise move implausibly. For example, the time between footfalls when running is generally longer than the time in between footfalls when walking. Thus, at one second into a run animation, the right foot may be descending, headed toward a foot plant. In the walk animation, the right foot may already have planted, and the left foot may be swinging forward. If you try to blend these two animations simply based off of time, you’ll get odd results because the feet are doing different things. This is particularly common when we must interrupt an animation at any point.

在两段移动动画之间切换过渡时，一大棘手难题在于：如果两段动画的落脚间隔（time between footfalls）、手臂摆动或是其他显著肢体特征没有精确同步，角色的四肢就会在混合期间出现**“剪刀腿”交错（scissor）、半空僵死（freeze）、“大风车”乱抡（windmill）**等违背人体工学的怪异扭曲。举例来说，奔跑动画中两次落脚之间的时间间隔通常与行走动画不同：在奔跑动画播放到第 1 秒时，右脚可能正处于向下落、即将踩地的阶段；而在行走动画的第 1 秒处，右脚可能早就已经踩实地面，反倒是左脚正在向前迈出。如果你单纯按照“已播放时间（elapsed time）”把这两段动画硬混在一起，由于左右脚在各自时间点上做着截然相反的动作，混合结果必然惨不忍睹。当我们必须支持在任意时刻随时打断当前动画时，这个问题尤为突出。

---

#### 36.3.1 Pose Matching ｜ 36.3.1 姿态匹配

> Pose matching is a technique that addresses this problem. Instead of blending animations based on elapsed time, we blend the two animations based on their pose. In most moving animations, the pose can be defined by phase. In this case, the phase of an animation is defined as the time in the swing cycle of each foot, as shown in Figure 36.8, going from 0 to 1. With that said, for any given set of animations, the definition used should depend on the feature that you are trying to match. Phase information can be generated offline and stored as metadata, keeping runtime calculations to a minimum.

**姿态匹配（Pose matching）**正是专门攻克这一顽疾的核心技术。它不再基于动画已播放的绝对时间来混合，而是**基于两段动画当前的肢体姿态（pose）来进行对齐混合**。在绝大多数移动类动画中，姿态都可以用**相位（phase）**来量化定义——在此场景下，动画的相位即定义为每只脚在自身迈步摆动周期（swing cycle）中所处的归一化进度（如图 36.8 所示，取值从 `0` 递增到 `1`）。当然，对于任意一组待衔接的动画而言，相位的具体定义应当取决于你真正想要对齐同步的那个关键肢体特征。这些相位信息完全可以在**离线阶段预先计算生成并作为元数据（metadata）存储起来**，从而将游戏运行时的计算开销压到最低。

![Figure 36.8: Phase match information, going from 0.0 to 1.0 with respective frames.](../images/10-fig36-8.png)
*图 36.8：脚步周期的相位匹配信息示意图。横轴为动画帧（第 1~16 帧），每个完整的单脚迈步周期经历“踩实触地（Planted）→ 抬腿上摆（Upswing）→ 迈步下落（Downswing）”并映射为 `0.0` 到 `1.0` 的归一化相位值（图中第 1~7 帧为第一只脚的 `[0, 1]` 周期，第 8~16 帧为另一只脚的 `[0, 1]` 周期）。混合时按相同相位值对齐采样即可保证双脚迈步节奏严丝合缝。*

> States can define whether to apply pose matching when they blend in from another state or only when they blend out to another state. Looping animations, for instance, will choose to pose match when a character transitions to and from them, since they include phase information for the entire cycle. Certain transition animations, however, may only choose to apply pose matching when transitioning out of the state. This is necessary because pose matching on entry may cause us to skip the most important parts of the animation.

动画状态机中的各个状态可以灵活配置：究竟是在**从其他状态混入（blend in）**时启用姿态匹配，还是仅在**混出到其他状态（blend out）**时才启用姿态匹配。举例来说，循环移动动画由于整个周期都包含完整的相位信息，因此无论是切入还是切出都会全程开启姿态匹配；然而，某些特定的过渡动画（如起步动画）则**只会选择在切出该状态时启用姿态匹配**——这一点非常关键，因为如果在刚进入起步过渡动画时也强行按相位跳转帧，很可能会直接跳过该动画开头最核心的发力起步帧！

---

#### 36.3.2 Pose-Only and Per-Bone Blending ｜ 36.3.2 纯姿态混合与逐骨骼混合

> Interrupting movement to come to a stop also poses a unique set of challenges. Stop animations are transitions that are used to convey the shift in momentum and deceleration needed when a character comes to a stop. Often, our games require that the characters come to a stop on a dime, especially when dealing with the player releasing game pad input. Stopping in an instant is an animator’s nightmare. Coming to a complete stop immediately is both physically impossible and visually unnatural. This problem is exacerbated by the fact that if you’re using motion capture, the data will always have some motion in it. A simple animation technique that helps to improve the quality of this is pose-only blending.

打断正在进行的移动并让角色停下来，同样面临着一组独特的挑战。急停动画（stop animations）本质上是用来传达角色刹停时重心动量转移与减速缓冲过程的过渡动画。然而在实际游戏中，玩法设计常常要求角色能够**“原地瞬间刹停（come to a stop on a dime）”**——尤其是在处理玩家突然松开手柄摇杆输入的时候。对动画师而言，“瞬间急停”简直是一场噩梦：一帧之内从高速移动瞬间完全静止，不仅在物理定律上绝无可能，在视觉观感上也极其生硬违和；如果你使用的还是真人动作捕捉数据，问题就更棘手了，因为真人在急停动捕时身体不可避免总会向前冲出一段惯性位移。能够简单高效地大幅改善这一表现的动画技术，就是**纯姿态混合（pose-only blending）**。

> When we transition from a movement animation to our stop animation, we can blend the pose and the root node separately. In the case of an instant stop, we do not include any of the root node translation, which ensures that the character will stop instantly, but we still blend in the pose from the movement animation, which helps to create the illusion of deceleration and alleviates the visual harshness of the sudden transition. In order to work, this requires that the root node for the stop animations be authored without any translation.

当我们从移动动画切向急停动画时，我们可以**将全身骨骼姿态（pose）与根节点位移（root node）拆分开来分别处理混合**。在需要瞬间急停的场合下，我们完全剔除根节点平移分量的混入，从而确保角色胶囊体在物理位置上立即刹停分毫不差；但与此同时，我们依然让全身骨骼姿态从刚才的移动动画平滑过渡混入急停动画——这股肢体姿态上的惯性缓冲能够巧妙营造出“正在减速收势”的视觉错觉，极大缓解了突然急停带来的生硬突兀感。为了让这套机制正常运作，美术在制作急停动画时必须遵守一条硬性要求：**急停动画的根节点必须制作为不含任何平移（authored without any translation）**。

> This idea can be further extended not just to blend the root node without any blending but also to blend different sets of bones at different rates. This is known as per-bone blending. Using this technique, we can create the illusion of momentum or motion lag, for example, by blending in the upper- and lower-body parts differently.

这一拆解混合的思想还可以进一步延伸：不仅可以把根节点单独拎出来不做位移混合，还可以**让角色身上不同的骨骼集合以各自不同的速率进行混合**——这就是所谓的**逐骨骼混合（per-bone blending）**。利用这项技术，只要让上半身与下半身按不同的过渡速率混入目标动画（例如双腿先一步停稳，上身躯干稍慢半拍收住），就能极为逼真地营造出身体动量与动作滞后感（motion lag）的物理幻觉。

---

### 36.4 Combining Actions ｜ 36.4 动作的组合与并发

> NPCs often need to do more than one thing at the same time. For instance, they might need to carry and aim their weapons while running or talk on a cell phone while riding a bicycle. In the case of carrying or aiming weapons, having to create content for each different weapon type is also cumbersome and expensive. Memory limitations make this approach further challenging. In this section, we will discuss techniques for realizing these features using specific combat-based examples.

NPC 常常需要在同一时刻并行做好几件事——例如一边奔跑一边持枪瞄准，或者一边骑自行车一边打手机。就拿“持枪与瞄准”来说，如果必须针对每一种不同的武器类型都从头制作全套全身移动与待机动画，不仅制作过程繁琐枯燥、成本高昂，严苛的运行内存限制也会让这种堆砌资产的做法寸步难行。在本节中，我们将结合具体的战斗实例，探讨如何高效实现这些多动作并发与资产复用特性。

---

#### 36.4.1 Animation Masking ｜ 36.4.1 动画遮罩（骨骼遮罩）

> Sharing animation data among features is a great way to save on animation memory. Animation masking is one way to do this. We can use bone masks to split animations into combinations of masked animations that can be recombined as needed. This allows us to ensure that there is never any duplication of animation data. Data that can be shared is exported out as a mask only once. This mask is then reused as needed. Masks should be generated offline. We can think of our final animation pose as being built at runtime from a combination of these bone masks.

在不同功能特性之间共享动画数据，是节省动画内存的一剂良方，而**动画遮罩（Animation masking）**正是实现数据共享的核心手段之一。我们可以利用骨骼遮罩（bone masks），将完整动画切分成若干局部遮罩动画片段的组合，并在需要时按需重新拼装。这能从根源上确保内存中**绝不存在任何重复冗余的动画数据**：凡是可跨状态共享的骨骼部位数据，只作为独立遮罩导出一次，随后在各处反复复用。所有遮罩切分都应当在离线导出阶段完成；而角色在游戏运行时的最终基础骨骼姿态，就可以视为由这些积木般的骨骼遮罩在运行时动态拼装而成的。

> Figure 36.9 demonstrates this idea using the example of an idle animation. The original idle animation can be thought of as using no mask, including all bones shown at the very top. However, as we build content to hold a two-handed weapon such as a rifle, we realize the upper-body portion of the animation needs to be different, but the lower-body portion of both of these animations is the same. So we mask the original animation into two: a lower-body mask (A) and an upper-body mask (B). We then share the lower-body mask for both animations and need only a rifle holding upper-body mask (C) to create the rifle holding idle. When a significantly different weapon type is introduced, such as an RPG, we only need to change the arms of the upper-body two-handed rifle mask (C). And so we further mask that to separate the arms into their respective masks (E) and (F), along with the armless upper-body animation (D) to account for the two different weapons. This allows us to minimize our use of animation memory.

图 36.9 以待机（idle）动画为例直观演示了这一递进拆分思路。最顶部的原始空手待机动画可以看作“无遮罩（no mask）”状态，包含了全身所有骨骼。然而，当我们开始制作“双手持步枪待机”的资产时，我们发现角色上半身的动作需要重做，但下半身双腿站立的动作与空手待机其实一模一样。于是，我们在第二行把原始动画拆成两块遮罩：**下半身遮罩（A）**与**空手上半身遮罩（B）**；接着让两种待机共享同一份下半身遮罩（A），只需额外制作一份**持步枪上半身遮罩（C）**，拼成 `A + C` 就得到了持步枪待机。更进一步，当游戏又引入了一种持握姿势截然不同的重武器（如肩扛式火箭筒 RPG）时，我们发现其实只需要替换掉持步枪上半身遮罩（C）里的两条手臂，躯干与头部的呼吸律动依然可以共用！于是如第三行所示，我们继续将遮罩（C）细拆为**无臂躯干上半身遮罩（D）**，外加分别对应步枪和 RPG 的**双臂遮罩（E）与（F）**（即 `A + D + E` 构成步枪待机，`A + D + F` 构成 RPG 待机）。这种细粒度的遮罩拆分让我们把动画内存占用压缩到了极致。

![Figure 36.9: Masking animations for an idle with weapons.](../images/10-fig36-9.png)
*图 36.9：持枪待机动画的逐级骨骼遮罩拆分示意图。顶层为未拆分的全身空手待机；中层拆分为共用的下半身（A）、空手上半身（B）与持步枪上半身（C）；底层在引入 RPG 后进一步将（C）拆解为共用的无臂躯干与头部（D），以及仅包含双臂骨骼的步枪手臂遮罩（E）和 RPG 手臂遮罩（F），实现零冗余的极致内存复用。*

> We can further optimize this by masking out bones that do not require key frame data for every frame of the animation. These often include the face and finger bones. They can be exported as simple poses, so that we only include data for those animations that require their bones to move.

沿着这条思路，我们还可以做更深一层的内存优化：**把那些不需要在动画每一帧都存储关键帧数据的细节骨骼直接用遮罩剔除出去**——最典型的就是面部骨骼（face bones）与手指骨骼（finger bones）。平时只需将它们导出为极其轻量的单帧静态姿态（simple poses），只有当某段特殊动画确实需要面部做表情或手指做精细动作时，才为这些骨骼包含逐帧动画数据。

---

#### 36.4.2 Animation Mirroring ｜ 36.4.2 动画镜像

> In order to save additional memory, we can make use of animation mirroring. Mirrored animations are animations that can be played symmetrically on either side of a plane, for example, animations that can be played either to the right or left, requiring the same movements in either direction (looping animations where the character is aiming either to the left or right side or one-off animations such as entering or exiting a vehicle from either side). Content is built only for one side and mirrored during runtime to get the coverage for the other side.

为了进一步压榨并节省内存，我们还可以充分利用**动画镜像（animation mirroring）**技术。镜像动画是指那些可以沿着角色对称平面在左右两侧对称播放的动画——例如向左或向右做出完全对称动作的动画（像是角色向左探身瞄准与向右探身瞄准的循环动画，或是从左侧车门与右侧车门上下车的单次交互动画）。美术只需制作单侧的动画资产，游戏运行时通过实时镜像翻转即可免费获得另一侧的完整动作覆盖，直接省下一半内存与制作工时。

---

#### 36.4.3 Animation Layering ｜ 36.4.3 动画分层

> Animation layering is a technique that can be used to play secondary actions that do not need to be synchronized with the base action. Animation layers can be thought of as tracks that can play an animation. You can think of the main layer as being the base animation that is played on the character. Once the base animation has been selected as either a no mask or combined with a set of masked animations, additional layers of animation that do not need to be synchronized with the base animation can be sequentially blended together with this pose to create the final pose of the character. When a layer’s blend weight is 1.0, it means that the animation that is being played on that layer is completely overriding the animation on the layer beneath it. This is exactly what is needed when we want to play an animation that can cover and override multiple base animations. This saves us additional authoring time and memory.

**动画分层（Animation layering）**是一项专门用于播放**“无需与底层基础动作保持相位同步的次级动作（secondary actions）”**的强大技术。你可以把各个动画层想象成一条条能够独立播放动画的多轨音视频轨道：主轨道（main layer）播放的是角色当前的基础全身动画；一旦底层基础动画（无论是无遮罩完整动画，还是由多块骨骼遮罩拼装成的基础姿态）选定生成完毕，那些不需要与底层脚步同步的附加动画层就可以按顺序逐层混合叠加到基础姿态之上，最终合成为角色的完整输出姿态。当某个上层轨道的混合权重（blend weight）达到 `1.0` 时，意味着该层正在播放的局部动画会**完全覆盖（completely overriding）**它下方轨道对应骨骼的动作。当我们希望用同一段上层动作通吃并覆盖底部多种不同基础移动状态时，这正是梦寐以求的特性，能为我们再度省下可观的美术制作时间与内存空间。

> For example, we could have an animation that uses a single arm to detonate an explosive or both arms to reload a weapon. This technique also works very well for things like facial animation and conversational gestures. These animations can generally be used across several base animation states. Animation data per layer are applied sequentially in the local space of the character. To ensure that these animations work well, we must enforce the bone masks to be flexible enough to be applied independently of the base animation state. We can do this by limiting the masks to head or arm-only animations, thus preserving the base pose as best as possible.

举几个典型例子：我们可以制作一段“腾出单手按下起爆器引爆炸药”的动画，或是一段“双手给武器换弹匣”的动画；同样，这项技术对于面部表情动画以及交谈时的手势动作（conversational gestures）也极为契合。这类上层动画通常可以跨底层好几种基础状态（站立、慢走、蹲伏、跑步）直接通用。每一层的动画数据都是在角色的**局部骨骼空间（local space）**中按先后顺序依次应用的。为了确保这些分层动画无论叠在哪种基础状态上都自然协调，我们必须严格约束其骨骼遮罩的范围，使其具备独立于底层状态的高度适应性——最佳实践是**将上层分层动画的遮罩严格收窄在“仅限头部”或“仅限手臂”的骨骼上**，从而最大程度地保留底层基础姿态的躯干重心与律动感。

> These techniques are not limited to weapons or combat alone. The important takeaway here is that when it comes to dealing with large feature sets, it is important to think of ways to reuse animation content as widely as possible.

当然，上述遮罩、镜像与分层技术绝不仅限于武器持握或战斗系统。这里最核心的工程启示在于：**每当面对庞大的角色功能特性集时，架构师首先应当思考如何设计管线，让每一份动画资产都能在尽可能广阔的范围内被极致复用。**

---

### 36.5 Tracking ｜ 36.5 目标追踪与瞄准

> NPCs often need to be able to track another object—for instance, by looking at another wandering NPC or aligning a weapon to aim at a specific target. Furthermore, we often need our NPCs to be able to track an object in all directions. Tracking an object while aiming a weapon without breaking the original pose or sticking the weapon through any part of the character’s body is a difficult problem to get right. In this section, using aiming as an example, we can look at some techniques to solve this problem.

NPC 经常需要能够实时追踪（track）另一个目标对象——比如转头注视另一个路过的闲逛 NPC，或是调转枪口精确瞄准某个特定目标；不仅如此，我们通常还要求 NPC 能够朝全空间任意方向追踪目标。如何在举枪瞄准追踪目标的同时，既不破坏角色原本优雅的基础姿态，又绝不让武器穿模戳进角色身体任何部位，是一个极难做好的经典难题。在本节中，我们就以武器瞄准为例，剖析攻克这一难题的组合技术方案。

---

#### 36.5.1 Additive Aiming Poses ｜ 36.5.1 叠加瞄准姿态

> Additive animations are animations that are applied as additional offsets to an existing animation. These animations are created by taking the difference between two animations to generate offsets per frame. We can apply these offsets onto the base animation to generate a different pose. Many games use additives to provide extra runtime animation noise. This adds variety and communicates a character’s context to the player, for instance, additional breathing when a character is tired or leaning when making a hard turn.

**叠加动画（Additive animations）**是指作为额外骨骼偏移量（offsets）叠加应用到现有基础动画之上的特殊动画。它的生成方式是：对两段动画做差（taking the difference），逐帧提取出骨骼变换差值偏移；运行时将这些偏移量叠回到基础动画之上，就能生成出全新的派生姿态。许多游戏广泛使用叠加动画来为角色注入额外的运行时微动噪声（animation noise），从而增加动作多样性并向玩家传递角色当下的状态情境——例如角色疲惫时叠加剧烈喘息，或是在急转弯时叠加身体侧倾。

> There are two different ways we can generate and apply additive offsets: either as additive pose offsets (as a single frame) or as additive animation offsets (animations that are synced with the original animation). In either case, these additive offsets are created offline.

生成和应用叠加偏移主要有两种不同形态：一种是**叠加姿态偏移（additive pose offsets，仅包含单帧差值）**，另一种是**叠加动画偏移（additive animation offsets，与原始基础动画逐帧同步的多帧差值动画）**。无论采用哪一种形态，这些叠加偏移数据都是在离线阶段预先计算生成的。

> When using additive pose offsets, we must specify the animation pose and a reference pose that we can use to generate the offsets for that pose. For example, in the case of a leaning pose additive, we would provide the maximum leaning pose as the animation pose and the straight pose as the reference pose. When we generate the additive pose offset for this, we would get the additive offsets necessary to add to the straight pose to create the maximum leaning pose. We should ensure that the additive animation pose is built directly from the reference pose. This ensures a controlled and high-fidelity final pose when applying the offsets at runtime.

在使用单帧叠加姿态偏移时，我们必须同时指定一帧**目标动画姿态（animation pose）**和一帧用于求差的**参考姿态（reference pose）**。打个比方，在制作身体侧倾叠加姿态时，我们会把“最大幅度侧倾姿态”设为目标姿态，把“直立端正姿态”设为参考姿态；离线求差生成的叠加姿态偏移，就精确记录了“把直立姿态扭向最大侧倾姿态所需的骨骼增量”。这里有一条关键的美术制作准则：**目标叠加姿态必须在参考姿态的基础上直接调整制作出来**——只有这样，才能确保运行时把偏移量叠加到其他基础动画上时，最终合成姿态干净可控、高保真且绝不走形。

> Coming back to the example of aiming, animators can create aiming poses for the maximum angles needed for aiming. We then use a reference pose of the base animation to generate the offsets for each maximum angle. Finally, a persistent blend of these pose offsets is used at runtime to create the final pose with the weapon aimed correctly. We should make sure this blended additive is applied last within the animation blend tree. This minimizes the adulteration of the pose. If further precision or fidelity is required, we can add more pose offsets at specific angles until we get the quality results that we need.

回到武器瞄准的例子：动画师可以针对瞄准所需的各个极限角度制作对应的极限瞄准姿态，随后我们以基础动画的某一参考姿态为基准，离线求出每个极限角度对应的单帧姿态偏移。到了游戏运行时，系统对这些极限姿态偏移做持续权重混合（persistent blend），就能实时合成出枪口精准指向目标角度的最终姿态。在管线顺序上，**我们应当确保这层混合后的叠加瞄准偏移在整棵动画混合树（animation blend tree）的最末端最后一步应用（applied last）**，以防后续混合节点污染破坏已经校准好的瞄准姿态。如果某些区间还需要更高的指向精度或姿态保真度，只需在特定中间角度多补几帧瞄准姿态偏移加密采样即可，直至达到满意的品质。

> It is often a good idea to use this solution only for vertical aiming, that is, upward and downward, and instead to use inverse kinematics (IK) for our horizontal aiming. This dual aiming system will be discussed in greater detail later.

在工程实践中，一个非常明智的做法是：**仅将这套叠加姿态方案用于纵向瞄准（vertical aiming，即向上仰射与向下俯射），而将横向瞄准（horizontal aiming，即左右水平转动）交给反向动力学（IK）来处理**。这套“纵向叠加 + 横向 IK”的双轴瞄准系统（dual aiming system）我们稍后会做更深入的展开。

> Additive pose offsets work exceptionally well for looping animations where the overall pose does not change significantly throughout the course of the base animation. Using additives for aiming provides the animator more control and allows the character to still hit key-authored poses, resulting in higher quality. In addition, using additive poses is a great way to minimize the amount of memory and time needed to create fully synced aiming animations for every base animation that would need to support aiming.

对于整个播放周期内全身整体姿态起伏不大的循环移动/待机动画而言，单帧叠加姿态偏移的效果极其出色。用叠加姿态做瞄准赋予了动画师充分的造型掌控力，让角色在俯仰瞄准时依然能精准还原动画师手调的关键持枪美感，视觉品质远胜纯程序化旋转；与此同时，相比于为每一段支持瞄准的基础动画都去制作全套逐帧同步的多方向瞄准动画，单帧叠加姿态能省下惊人的内存空间与美术工时。

---

#### 36.5.2 Additive Aiming Animations ｜ 36.5.2 叠加瞄准动画

> The pose-based additive aiming solution does have a limitation. Additive pose offsets don’t quite work when the pose itself changes significantly during the course of the base animation. An example of such an animation would be a hard landing animation from a long fall. Since there is a significant squash component during the beginning of the animation, followed by a stretch component after which the hips and head stabilize, we would require different offsets along the course of the animation to ensure that we maintain the intended aiming direction. To solve this problem, we can use synced additive animations that are authored at the required maximum aiming angles. We then can generate offsets frame by frame for the whole animation. As before, we then blend in a weighted offset to create the angles we need. This solution should only be used for animations that require it, because it requires significantly more memory. When it is required, we can decrease the memory requirements by only creating an additive pose for every X frames of the base animation (where X is typically something like 10) and apply the offsets accordingly. This still provides the animators enough control to create high-quality aiming offsets, while dramatically reducing the size of the additive animations.

不过，基于单帧姿态的叠加瞄准方案确实存在一个局限：**当底层基础动画在播放过程中自身姿态发生剧烈变化时，单帧固定偏移就力不从心了**。最典型的例子就是角色从高处坠落后的“重落地缓冲动画（hard landing animation）”：由于动画开头有一段剧烈的屈膝深蹲压缩（squash）过程，紧接着又是一段起身拉伸（stretch）过程，最后髋部和头部才恢复稳定——要想在这整段剧烈起伏的过程中始终把枪口稳稳锁死在目标瞄准方向上，不同时间点显然需要截然不同的骨骼补偿偏移。为了解决这一问题，我们可以改用按各极限瞄准角专门制作的**同步叠加动画（synced additive animations）**，针对整段基础动画逐帧求差生成完整的动态偏移序列；运行时同样按角度权重混合这些动态偏移。由于这种逐帧同步方案消耗的内存要大得多，我们**只应将其用在确实存在剧烈姿态起伏的少数特殊动画上**。即便在必须使用的场合，我们也可以通过**抽稀采样**大幅削减其内存开销：**每隔 `X` 帧（`X` 通常取 `10` 左右）才为基础动画生成一帧叠加瞄准姿态**，运行时在相邻采样帧间插值应用偏移。事实证明，这种每 10 帧一采样的做法既能给动画师留出足够的控制精度来制作高品质动态瞄准，又能将叠加瞄准动画的内存体积砍掉一个数量级。

---

#### 36.5.3 Inverse Kinematics ｜ 36.5.3 反向动力学（IK）

> Although we could use additives for both vertical and horizontal aiming, doing so would require a lot more poses to ensure coverage of every possible aim angle. In addition, it can limit the animators to altering only very specific sets of bones in each directional offset to ensure that they don’t conflict with each other. Finally, if you need additive animations (rather than just poses), authoring the animations to meet these constraints can be painfully time-consuming.

虽然从理论上讲，我们也可以把纵向和横向瞄准全都交给叠加动画来做，但那样就需要制作成倍增长的九宫格/多维网格瞄准姿态才能覆盖所有可能的水平与垂直组合角度。更麻烦的是，为了保证横向偏移与纵向偏移同时叠加时不发生骨骼旋转冲突，动画师在制作每个方向的偏移时会被迫只能动极其受限的特定几根骨骼；而一旦遇到需要制作多帧同步叠加瞄准动画（而非单帧姿态）的情形，在这种严苛骨骼约束下逐帧调动画简直耗时耗力到令人痛苦。

> As an alternative, IK works relatively well for horizontal aiming because the core rotation for aiming horizontally can be limited to a smaller set of bones. To make this work well, the locomotion system should select its movement animations based on the horizontal aiming range. Within a range, the horizontal aiming coverage needed is reasonably small and thus easily achievable through the use of IK. We can also choose to use a cheaper version of this for horizontal tracking when pointing or looking at an object. This rule generalizes that when using IK, it is important to select the right animations and bones to apply the IK to.

作为更优雅的替代方案，**反向动力学（IK）在横向水平瞄准上表现相当出色**——因为水平转体瞄准的核心旋转完全可以收敛在少数几根躯干/肩臂骨骼上完成。为了让水平 IK 发挥最佳效果，底层的移动系统（locomotion system）应当先根据水平瞄准角度扇区选出朝向最接近的基础移动动画（例如前走、侧移或倒退）；这样在单个扇区内部，剩余需要补偿的水平瞄准夹角就已经相当小了，交给 IK 就能毫不费力且毫无违和感地精准对齐。当角色只是用手指指向某物或转头注视（looking at）某个目标时，我们还可以选用计算开销更低廉的简化版水平追踪 IK。这也引出了一条普适的工程通则：**每当使用 IK 时，选对底层配合的基础动画、并精准圈定参与 IK 解算的骨骼链，是决定最终效果成败的关键。**

> In addition to horizontal tracking, we use IK in other situations such as a postprocessing for foot or hand placement and for adding procedural variation to the pose.

除了水平目标追踪之外，我们还会在许多其他场合使用 IK——例如作为动画管线末端的后处理步骤（postprocessing）来实现双脚贴合崎岖地形（foot placement）或手掌扶靠掩体表面（hand placement），以及用来为角色姿态注入程序化的细微随机差异。

---

### 36.6 Behaviors ｜ 36.6 行为控制与群体调度

> The animation techniques described previously increase the fidelity of character realization of each individual NPC. However, maintaining the believability of our world requires us to think beyond that, looking at how often a character executes a specific behavior, how varied it is, and how it is distributed across multiple NPCs.

前文探讨的各项动画技术，极大地提升了每一个独立 NPC 个体的角色具象化保真度。然而，要想维系整个游戏世界的可信度，我们的视野就必须跳出单个角色的骨骼动画，从更高维度去审视：**一个角色执行特定行为的频率有多高？行为本身具备多少差异性？以及当场上同时存在多名 NPC 时，这些行为是如何在群体之间合理分配与调度的？**

---

#### 36.6.1 Creating Variety ｜ 36.6.1 创造行为多样性

> Too often in games, we see an NPC play the same animations or behavior over and over again. One solution is to have a lot of animation and behaviors to pick from, but this can be expensive from both an authoring and memory standpoint. The ideas presented in this section can help to create the illusion of variation without requiring prohibitively large amounts of content.

在各种游戏里，我们实在太常看到 NPC 一遍又一遍机械重复地播放着完全相同的动画或行为。最简单粗暴的解决办法当然是堆砌海量的备选动画与行为库供随机抽取，但这无论从美术制作产能还是运行内存预算的角度来看都昂贵得不切实际。本节介绍的几项巧思，能够帮助我们在无需堆砌海量资产的前提下，四两拨千斤地营造出丰富多变的**“差异化幻觉（illusion of variation）”**。

---

##### 36.6.1.1 Contextual One-Off Animations ｜ 36.6.1.1 情境单次动画

> Games generally make use of a large number of looping animations to communicate fundamental NPC actions such as idling or moving. While it’s important to include variations of these animations, they tend to be longer in length compared to other animations in the game. If we were to create a lot of variation for each of these cycles, we would quickly run out of both development time and memory. Consider walking, for example. People within a similar context (the same height, age, and mental state) walk in a similar fashion. Either changes to this cycle will not be very noticeable or they will look unnatural. It is the smaller nonlooping actions and movements, such as changes in stride, shifts in weight, or looking around, that differentiate how one walks from another.

游戏通常会使用大量循环动画来表现待机（idling）或移动（moving）等 NPC 基础动作。虽然为这些基础动作提供差异化变体很重要，但循环动画的时长往往比游戏里其他动画长得多——如果我们真去为每一种基础循环都制作一大堆完整变体，开发工时与内存预算很快就会捉襟见肘。不妨以“走路”为例仔细想想：处于相似情境下（身高、年龄与心理状态相近）的人，其迈步走路的基础周期律动其实是大同小异的；你刻意去改基础步态循环，改轻了玩家根本看不出来，改重了又会显得怪异做作。真正将甲的走路姿态与乙区分开来的，其实是穿插在行走过程中的那些**细小的非循环偶发动作**——比如某一步突然迈大/迈小了步幅、身体重心临时左右倒换了一下，或是边走边四下张望了一眼。

> Contextual one-off animations add variety and help to break up looping animations. By matching the context of the looping animation, they further communicate a character’s behavior to the player. These animations do not interrupt the underlying behavior, but instead desynchronize and vary them. Continuing with the example of walking, examples of some contextual one-offs might include stopping to scratch your leg, shifting your weight from side to side, and an animation to smoke (played as a mask on a different layer to save memory). These one-offs can be motion corrected to match both the current speed and the trajectory of the motion. For full-body one-offs, we use phase matching to transition seamlessly in and out of the one-off animation and back to the underlying looping animation. Most importantly, the contextual one-offs contain only the change we want to make to the base animation, so they are much smaller and can be reused across different contexts, which significantly increases the amount of variation we can create given a particular animation budget.

**情境单次动画（Contextual one-off animations）**正是通过打破单调的循环周期来注入鲜活多样性的利器。通过紧密贴合当前循环动画所处的情境，它们能进一步向玩家深化传达角色当下的状态与行为意图。这些单次小动作**并不会打断底层正在执行的 AI 行为逻辑**，而只是在表现层将多个 NPC 的步调打散（desynchronize）并制造个性化差异。仍以走路为例，典型的情境单次动画包括：停下脚步挠一挠腿、行走中左右倒换一下肩膀重心，或是抬手抽一口烟（抽烟动作可做成局部遮罩放在独立动画层上播放以节省内存）。对于带位移的单次动画，我们可以利用前文的**运动修正**技术使其完美贴合角色当前的移速与行进轨迹；对于全身性的单次动画，我们则利用**相位匹配（phase matching）**丝滑无缝地从底层循环切入单次动画，并在播完后再无缝切回底层循环动画。最关键的是，情境单次动画只包含我们想要施加的那一小段局部变化片段，因此体积小巧玲珑，且往往能跨不同情境交叉复用——让你在固定的动画内存预算内所能创造出的排列组合多样性呈指数级暴增！

---

##### 36.6.1.2 Micro Behaviors ｜ 36.6.1.2 微行为

> Just as we can break up looping animations with smaller one-offs to create the illusion of variation within them, we can also extend this idea to vary behaviors themselves through the use of micro behaviors. Micro behaviors can be thought of as smaller subbehaviors that can run their logic in parallel with a core behavior, simply to provide variation. These behaviors can also temporarily interrupt a core behavior to perform a specific action, returning back to the core behavior after completion. Similar to animation one-offs, we can make use of a wide variety of micro behaviors to support the core behavior and break up behavior synchronization.

正如我们能用短小的单次动画打断长循环动画来营造视觉多样性一样，我们也可以把这一思想上升到 AI 行为逻辑层，通过引入**微行为（micro behaviors）**来让行为本身变得丰富多变。微行为可以理解为**与某个核心主行为（core behavior）并行运行其轻量逻辑、专门用于制造表现差异的小型子行为（subbehaviors）**；必要时，微行为也可以短暂接管并挂起核心行为以做出某个特定战术小动作，完成后再无缝交还给核心行为继续执行。与动画层的单次动画类似，我们可以挂载种类繁多的微行为来烘托核心行为，彻底打破多个 NPC 在行为节奏上的机械同步感。

> For example, imagine a combat situation with two NPCs that are executing a cover behavior. While in cover, they are peeking and shooting, evaluating for better cover, etc. One of the NPCs decides to reposition, and before the character performs this action, it shares this information with all other NPCs that are part of that scene. The cover behavior (i.e., being executed by all NPCs in cover) can include a micro behavior that reads this and plays a one-off animation to order an NPC to reposition. This doesn’t need to be synchronized and runs independently on each NPC. The behavior logic chooses how often to select these micro behaviors. What’s more, like contextual one-offs, micro behaviors can often be reused across multiple behaviors.

举个生动的实战例子：设想在一场交火中有两名 NPC 正在执行“掩体作战（cover）”核心行为——躲在掩体后探头射击、评估周围是否有更好的掩体等等。此时其中一名 NPC 的 AI 决定换位转移（reposition）到新掩体；在它真正动身跑出去之前，它先把“我即将转移”这条消息广播共享给同场战斗的所有友军 NPC。而所有处于掩体行为中的其他队友身上，都挂载着一个监听该消息的微行为：它读到这条消息后，就独立播放一段“挥手下令/示意队友转移掩护”的单次战术手势与语音。这完全不需要复杂的双人强同步锁定，而是在每个 NPC 身上各自独立运行，由行为逻辑自行控制触发这类微行为的频率与冷却。更妙的是，就像情境单次动画一样，许多微行为也可以跨多个不同的核心主行为直接复用。

> Another advantage to micro behaviors is that, in addition to creating variety, they can be used to clearly communicate the NPC’s intent, making the reasoning behind the core behaviors apparent to the player. This is a crucial part of behavior variation. We often focus on tweaking values or adjusting utility formulae to make the NPC execute a behavior slightly differently. While this form of variation in behavior is important, if we don’t clearly support this, it may be barely noticed by the player. Making the reasoning behind the behaviors obvious to the player allows the player to interact with them in meaningful ways. If the player doesn’t understand what’s happening, it might as well not be happening at all.

微行为还有另一项不可估量的战略价值：除了制造多样性之外，**它能够将 NPC 脑海中的决策意图清晰外显地传达出来，让核心行为背后的思考推理过程对玩家一目了然！** 这是行为差异化设计中极其关键却常被程序员忽视的一环——AI 程序员往往沉迷于微调参数或打磨精妙的效用公式（utility formulae），好让 NPC 在数值层面上做出略有差异的决策；这类内在决策差异固然重要，但如果缺乏明确的外在视听表现支撑，玩家在激烈的游戏过程中根本察觉不到你的 AI 有多聪明！只有把行为背后的因果推理直白地演给玩家看，玩家才能读懂局势并与 NPC 展开真正有意义的战术博弈。请牢记游戏 AI 界的至理名言：**“如果玩家压根看不懂正在发生什么，那这一切就跟根本没发生过毫无区别。”（If the player doesn’t understand what’s happening, it might as well not be happening at all.）**

---

##### 36.6.1.3 Using Additives with Idles ｜ 36.6.1.3 在待机状态上应用噪声叠加动画

> Idle animations suffer from the same issues described previously. They are cyclical and long. Additionally, they require a lot of variation to be compelling enough to notice. To deal with this problem, we can use a set of noise-based additive animations on a large number of idle poses (single-frame animations). These additive animations are played on a different animation layer and are unsynchronized with the base idle pose to add extra variation. This can create a large amount of variation from single-frame idle animations, which can save a great deal of animation memory and production time.

待机（Idle）动画同样深受前文所述痛点的困扰：它们既是周期性循环，单段时长又长，而且往往需要海量的差异化变体才能让人觉得自然鲜活、不露破绽。为了低成本攻克这一难题，我们可以**准备一大批极省内存的静态待机姿态（single-frame animations，即单帧待机 Pose），再将一组基于噪声的呼吸/晃动叠加动画（noise-based additive animations）叠加其上**。这些噪声叠加动画在另一条独立的动画层轨道上异步（unsynchronized）播放，从而组合衍生出丰富的随机律动感。这种“大量廉价单帧静态待机 Pose × 少量通用异步噪声叠加层”的架构，能用单帧待机资产变幻出惊人的待机多样性，一举省下极其可观的动画内存与制作周期。

---

#### 36.6.2 Behavior Distribution ｜ 36.6.2 群体行为的分发与调度

> One often overlooked aspect of NPC behaviors is how behaviors are distributed among a group of NPCs. NPCs whose behaviors are synchronized to happen at just the same time easily break the player’s suspension of disbelief. In this section, we will look at ways to assign and distribute NPC behaviors.

在 NPC 行为系统设计中，一个极易被忽视的维度是**行为如何在成群的 NPC 之间进行协调分发（behavior distribution）**。如果一群 NPC 像提线木偶一样在同一瞬间齐刷刷做出相同的行为反应，瞬间就会击碎玩家的沉浸感（即打破“怀疑的暂停”，suspension of disbelief）。在本节中，我们将深入探讨如何科学地分配与调度群体 NPC 的行为。

---

##### 36.6.2.1 Action Tokens ｜ 36.6.2.1 动作令牌

> We often need to control how often a specific action occurs. For example, while a group of NPCs are executing their cover behavior, we might need to control how often an NPC throws a grenade. We can use the concept of action tokens to help with this. Each action that can be executed by multiple NPCs is assigned a particular number of tokens, and before an NPC can execute an action, they must acquire one of these tokens. For example, characters that want to shoot at the player when moving all can share a set of “move and shoot tokens.” These tokens are used to limit the number of characters that can be moving and shooting at the same time.

我们常常需要严格管控某类特定动作在全场发生的频率与并发密度——比如当一群敌方 NPC 都在掩体后与玩家交火时，我们必须控制他们向玩家投掷手雷的频率，绝不能让五六个敌人同时往玩家脚下扔一排手雷。我们可以引入**动作令牌（action tokens）**机制来优雅解决这一问题：为每一种可被多名 NPC 执行的受控动作分配固定数量的“令牌”配额；任何一名 NPC 在真正执行该动作之前，都必须先成功申请并持有一枚对应的令牌。再比如，所有想要一边移动一边向玩家开火的角色，都可以共享同一个“移动射击令牌池（move and shoot tokens）”，以此严格限制同一时刻场上最多允许几名敌人同时边跑边射。

> The token system should support designer-specified parameters for each type of action. For example, the designers might want to specify the minimum amount of time that an NPC must wait after releasing a token before acquiring it again and whether the number of tokens should scale based on the number of characters in the scene. Using these sorts of parameters, we can control not only how often an action occurs but also how it is distributed across multiple characters.

一套成熟的令牌系统应当针对每种动作向游戏策划暴露丰富的可配置参数。例如，策划可能希望规定：某名 NPC 在用完并归还令牌后，**必须至少等待多长冷却时间才能再次申请同一类令牌**（从而强迫令牌轮流落到其他队友手里）；以及**令牌池的总配额是否应当根据当前场景内的参战角色总人数按比例动态缩放（scale）**。借助这类精细的令牌参数，我们不仅能牢牢把控特定动作的全场发生频率，还能确保高光动作在多名角色之间均匀轮转分布。

---

##### 36.6.2.2 Blackboards ｜ 36.6.2.2 数据黑板

> In order to facilitate communication between logic that is spread across different behaviors for an individual character as well as among multiple characters, we can make use of data blackboards. These data blackboards can be defined at a global, group, or local level. All characters have access to the global blackboard, characters that are part of a specific context, have access to that context’s group blackboard (e.g., all of the passengers in a vehicle might share a group blackboard), and finally each individual character always has access to its own local blackboard. Through the blackboards, we can communicate and manage actions and behaviors for the NPCs within a specific scene, while still keeping the logic independent of each other.

为了让分散在单个角色不同行为模块之间的逻辑、乃至跨多个角色之间的逻辑能够顺畅通信协同，我们可以构建一套分层**数据黑板（data blackboards）**架构。数据黑板可以划分为三个作用域层级：**全局级（global）**、**群组级（group）**与**个体本地级（local）**。场上所有角色都能读写全局黑板；处于同一特定战术或交互情境下的角色集合，共同访问该情境专属的群组黑板（例如：坐在同一辆载具里的所有乘客共享一个载具群组黑板）；最后，每一个独立角色始终拥有一块完全归自己私有的本地黑板。通过这三级数据黑板作为唯一的数据交换枢纽，我们既能在特定场景内高效协调并管控全体 NPC 的动作与行为，又能让各个行为模块的代码逻辑保持高度独立与彻底解耦。

---

##### 36.6.2.3 Action Ranking ｜ 36.6.2.3 动作排名

> In addition to action tokens, we can evaluate and assign a unique rank to each character within a specific situation. For example, all NPCs that are currently engaged in combat can be given a combat action rank. We can then assign specific actions or behaviors to characters with different ranks or rank categories.

除了用动作令牌做配额限流之外，我们还可以实时评估场上局势，并为特定情境下的每一名角色动态评定一个**唯一的优先级名次（unique rank）**。举例来说，所有当前正处于交战状态的 NPC 都可以被实时赋予一个“战斗动作排名（combat action rank）”；随后，我们就可以根据角色所处的不同名次或名次梯队，向他们差异化地指派特定的专属动作或行为策略。

> These action ranks can be used to ensure that the NPCs that are most relevant to the player are the ones that execute the most interesting behavior. We can use a simple utility-based formula to determine the ranks. Factors such as the distance to the player, whether the character is visible to the player, whether the player is aiming at the character, and event-based values such as hearing gunfire or receiving damage from a bullet can be used to calculate the action rank. The event-based stimuli can be limited to influence the action rank for a set period of time (which should be specified by the designer).

引入动作排名的核心目的，是**确保全场与玩家关系最紧密、最受玩家关注的那些焦点 NPC，恰恰是去执行最精彩、最富表现力行为的那批角色**！我们可以采用一个简洁的**基于效用的评分公式（utility-based formula）**来实时计算排名高低：诸如与玩家的距离远近、该角色当前是否处于玩家视线可见范围内、玩家准星是否正指着该角色，以及基于瞬时事件的动态加分项（如刚听到附近枪声，或刚被玩家子弹击中受伤），都可以作为效用因子纳入动作排名的计算。其中，基于瞬时事件的刺激加分（event-based stimuli）可以设定为仅在一段有限持续时间内对排名产生加成影响（具体的衰减生效时长应交由策划配置）。

> Some behaviors can be scripted to execute unique rank-specific micro behaviors to further add variation within the scene. For example, a character holding a high action rank may be allowed to taunt the player. In addition, we can use ranks to specify unique behaviors for particular characters before allowing their systemic AI to run. For example, we can require high-action-ranked NPCs to stand and shoot the player for a few seconds, when the player first initiates combat with a particular group of NPCs. This gives the player a few targets to engage with first, while the others scatter for cover, rather than just allowing everyone to rush for cover.

有了这套排名机制，许多行为都可以被编排为触发“特定排名段位专属”的微行为，从而进一步丰富战场层次感——比如只允许当前持有高动作排名的焦点角色对玩家做出挑衅嘲讽（taunt）动作。不仅如此，在放手让通用系统化 AI（systemic AI）接管角色之前，我们还可以利用动作排名在关键开场节点定向安排富有戏剧张力的战术分工！举一个极佳的实战设计案例：当玩家刚刚向某一群敌人开火发起突袭时，我们可以强制要求**动作排名最高的那一两名焦点 NPC 先留在原地站立向玩家对射几秒钟**，而让其余排名较低的敌人四散奔逃寻找掩体——这种“高排名迎战当靶子 + 低排名散开找掩体”的差异化调度，能确保玩家在开战第一秒就有爽快的即时射击目标可打，而不是眼睁睁看着所有敌人一窝蜂全缩进掩体后面导致战斗冷场！

---

##### 36.6.2.4 On-Screen Realization ｜ 36.6.2.4 屏幕内具象化优先

> In order to make our behaviors more player centric, we can distribute behaviors based on what the player is actually seeing. For example, we can use on-screen realization as part of our utility ranking to ensure that NPCs that are on-screen receive a higher action ranking than those offscreen. We can also use on-screen realization to influence behavior execution. For example, we can ensure that NPCs that are on-screen choose cover or goal positions that do not cause them to run offscreen (which is often annoying to the player).

为了让整套 NPC 行为体系真正做到**“以玩家为中心（player centric）”**，我们可以直接根据**玩家当前屏幕镜头实际看到的画面**来指导行为分发。一方面，我们可以把**屏幕内具象化（on-screen realization）**作为效用排名公式的重要一环，确保位于玩家屏幕视野之内的 NPC 始终获得比屏幕外 NPC 更高的动作排名（把最好的微行为与战术令牌留给镜头里的演员）；另一方面，我们还可以直接用屏幕可见性去约束具体的行为空间选点——例如，**强制要求当前处于玩家屏幕内的 NPC 在挑选掩体或移动目标点时，优先选择不会让自己跑出玩家屏幕视野之外的位置**（因为在激战中眼看着正瞄准的敌人动不动一溜烟跑出屏幕视野外，往往会让玩家感到非常烦躁）。

---

### 36.7 Conclusion ｜ 36.7 结语

> AI character development must include a strong focus on the synergy between animation and behavior. Having the right mindset and focus on realizing characters ensures that our NPCs make appropriate and intended decisions while still maintaining a strong sense of believability. This effort contributes significantly to the overall player experience.

游戏 AI 角色的研发，必须高度重视**动画系统与行为系统之间的深度协同（synergy）**。树立正确的“角色具象化”思维定式并将研发重心倾注于此，才能确保我们的 NPC 在做出恰当、符合设计意图的战术决策的同时，始终散发着令人信服的生命质感——而这份努力，将对玩家的整体游戏体验产生不可估量的积极贡献。

> Using animation techniques that focus on creating coverage while preserving the original authored animations, using a minimal amount of content, and reusing animation content, we can strive to maintain a high level of overall fidelity while keeping our memory budget in check. When it comes to motion, our emphasis is on displaying behavioral intent, variation, and preservation of momentum.

通过综合运用本章介绍的各项动画技术——专注于在完好保留原始精调动画质感的前提下拓展覆盖率、用最精简的资产撬动最大表现面，以及通过遮罩、镜像、分层与叠加实现极致的动画资产复用——我们完全有能力在严守内存预算红线的同时，维持极高的整体视觉保真度。而在处理角色运动时，我们的核心准则始终聚焦于三点：**外显行为意图、创造丰富差异，以及忠实保留物理动量感。**

> Finally, it is important to focus on solutions that explicitly manage variety and that distribute behaviors between characters. This level of realization control, centered on the player, guarantees a consistently positive experience.

最后，同样至关重要的一点是：必须在架构层显式地管理行为多样性，并在多个角色之间科学地调度与分发行为。唯有达到这种**以玩家体验为圆心**的全局具象化控制高度，才能确保为玩家奉上始终如一、精彩绝伦的游戏体验。

---

> [!NOTE]
> **原书体例核对说明**：经核对 *Game AI Pro 2* 原版 PDF（第 443–461 页），本章（Chapter 36）原文在 `36.7 Conclusion` 结束处即告完结，原书未附独立参考文献（References）列表；全章所有自然段与全部 9 幅原书插图（Figure 36.1–36.9）均已 100% 完整收录并逐段精译。
