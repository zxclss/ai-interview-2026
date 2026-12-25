# [Vol.2 Ch.35] 艾莉：《最后生还者》中的同伴协战 AI（Ellie: Buddy AI in The Last of Us）

> **原书出处**：*Game AI Pro 2: Collected Wisdom of Game AI Professionals* (Volume 2, Chapter 35, pp. 431–442)  
> **作者**：Max Dyckhoff（Naughty Dog，《最后生还者》同伴 AI 核心工程师）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter35_Ellie_Buddy_AI_in_The_Last_of_Us.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：本章是整个《Game AI Pro》系列乃至现代动作冒险游戏史上最著名、最具实战指导价值的**同伴协战 AI（Buddy AI）设计圣经**。只需读完本部分（约 10 分钟），你就能完整掌握顽皮狗（Naughty Dog）如何在《最后生还者》发售前最后 **5 个月**推翻重做，用一套克制而精妙的空间几何、掩体融合与心理错觉机制，将艾莉打造成电子游戏史上最深入人心的 AI 伙伴。

### 1. 核心痛点与设计定位：如何终结“令人崩溃的护送任务”？

在《最后生还者》（*The Last of Us*）发售前 5 个月准备媒体试玩 Demo 时，旧版同伴 AI（蒂丝与艾莉）集中暴露了传统游戏同伴的所有顽疾：**站位怪异、乱开枪暴露潜行、挡玩家路（Getting Underfoot）**，逼得关卡策划只能用“让同伴留在后方”的老套全脚本演出把她们彻底剥离出战斗——这与全作建立“乔尔与艾莉生死羁绊”的核心叙事目标背道而驰。

为此，仅由 1 名核心工程师主笔的攻坚小组确立了**“非必要绝不作弊，把艾莉当作有血有肉的真人来共情推理”**的底层心法，并构建了与传统同伴 AI 截然相反的设计范式：

| 核心维度 | 传统平庸同伴 AI 常见做法 | 《最后生还者》艾莉 AI 的大师级解法 |
| :--- | :--- | :--- |
| **空间距离策略** | 各自为战或远远吊在后面，容易脱离视线被遗忘，也极易单独撞上敌人 AI 出洋相 | **紧贴玩家法则（Stick Close）**：始终共享同一局部空间；哪怕被敌人发现，玩家自己也必然同时暴露，绝不会把锅甩给同伴 |
| **挡路避让（Dodging）** | 玩家一靠近就提前机械弹开让路，显得毫无自主意识且动作生硬鬼畜 | **先到先得 + 最后一刻嗔怪闪避**：默认玩家会像绕开真人朋友一样绕行；直到相撞前最后一秒才播闪避动画并抱怨玩家挤占私人空间 |
| **掉队追赶（Teleport）** | 离开视野立刻悄悄瞬移到玩家身后（脚步声突兀跳变、左右方位莫名瞬移穿帮） | **日常与战斗移动零瞬移**：逼迫跟随与变速系统做到极致可靠；**全作唯一允许瞬移**仅限“玩家被敌人锁喉且失去镜头控制时的视野盲区救场” |
| **掩体协同（Cover）** | 依赖粗糙的静态路点掩体，且玩家一靠近就把同伴挤出掩体暴露在枪线下 | **离线边缘 + 运行期扇形射线动态聚类掩体**，并首创 **Cover Share（双人共用掩体）**——乔尔扶墙用身体护住艾莉，两人重叠共享同一掩体位 |
| **开火与伤害平衡** | 默认积极开枪（极易毁掉潜行）；为防抢风头强行削弱单发伤害或改成“描边枪法” | **反向开火授权**（默认**拒绝开枪**，仅在玩家开火或濒危时授权）；保持真实单发伤害与准度，但**玩家视野外命中一律计为“零伤害”** |
| **潜行暴露与技能频率** | 要么频繁帮倒忙暴露玩家，要么像永动机一样每分钟刷弹药/丢技能沦为无聊工具人 | **潜行态对敌绝对隐形**（配合 95% 拟真潜行走位压低穿帮率）；投砖、反擒抱、递弹药全部挂载**超长冷却计时器（Big Timers）**，每次触发皆成高光记忆 |

---

### 2. 系统架构与运行闭环

艾莉的 AI 并非靠庞大的学术级规划器驱动，而是严格遵循**“三层金字塔”演进闭环**：先夯实**如影随形的日常跟随与动态掩体**，再叠加**克制但雪中送炭的战斗效用**，最后注入**高密度的语音报点与环境探索灵魂**。

```mermaid
flowchart TD
    Player["玩家状态感知\n(位置 / 移动 / 潜行或交火 / 危机状态)"] --> ModeCheck{"当前处于\n战斗还是日常探索?"}

    %% 日常跟随分支
    ModeCheck -- "日常探索 (Ambient)" --> Torus["跟随圆环域 (Follow Torus)\n三段式 NavMesh 射线生成候选点"]
    Torus --> FollowRate["逐帧 5 维评分滤波\n(距玩家距离 / 同侧保持 / 避开正前方等)"]
    FollowRate --> MoveScale["有机移动执行\n(抑制碎步与横穿 + 三档移速 ±25% 动画缩放)"]
    MoveScale --> Explore["环境微交互\n(擦刀系鞋带待机 / 关卡兴趣点 POI 探索 / 最后一刻闪避)"]

    %% 战斗与掩体分支
    ModeCheck -- "战斗 / 潜行警戒 (Combat)" --> StealthRule["潜行铁律：玩家潜行时\n同伴对敌方感知绝对隐形"]
    StealthRule --> HybridCover["混合运行期掩体生成\n(静态边缘 + 玩家扇形碰撞射线法线聚类缓存)"]
    HybridCover --> CoverRate["掩体边缘 3 维评分\n(对敌点积可见性 / 距玩家远近 / 敌人移动预测)"]
    CoverRate --> CoverShare["掩体执行与 Cover Share\n(支持与乔尔重叠共用同一掩体并触发战况耳语)"]

    %% 协战与开火控制
    CoverShare --> UtilityGate{"协战与武装授权判定\n(全部受超长 CD 计时器约束)"}
    UtilityGate -- "敌人即将发现玩家" --> Brick["投掷砖块硬直控场\n(留给玩家处决或撤离窗口)"]
    UtilityGate -- "近战擒抱交互" --> Grapple["被抓自主挣脱 + 15~30s 禁锁定保护\n或视野盲区瞬移背刺解救被锁喉玩家"]
    UtilityGate -- "接入全局动态掉落系统" --> Gift["关键低谷递送弹药 / 医疗包"]
    UtilityGate -- "反向开火许可开启" --> Shoot["武装射击与动态伤害开关\n(视野外开火零伤害 / 玩家危机或久未目睹时实弹命中)"]
```

---

### 3. 核心空间算法、评分准则与关键机制精讲

#### （1）日常跟随选点：三段式 NavMesh 射线采样（`Follow Positions`）
系统在领队（玩家）周围定义一个由数据参数描述的**圆环跟随域（Follow Region / Torus）**，每帧通过发射**三组导航网格射线（NavMesh Rays）**生成高质量候选点（对应原书图 35.1）：
1. **第一组射线（可达性采样）**：从领队位置向周围跟随圆环呈扇形发射射线，确保同伴到玩家之间有畅通无阻的移动连线；每条成功抵达圆环域的射线生成一个初始候选点。
2. **第二组射线（面壁剔除）**：从每个候选点沿前进方向向前发射射线，确保该点不会正对着墙壁（实测表明，即便让角色背对墙壁站立，紧贴墙根移动在视觉上依然极其别扭，必须直接剔除）。
3. **第三组射线（同房间一致性校验 —— 实战神来之笔）**：从**玩家当前位置**向每个候选点的**“前方预测点（Forward Location）”**再射出一道射线，确保从候选点继续往前走不会在玩家与同伴之间夹进障碍物。若缺少这第三道射线，艾莉经常会隔着一道门框或栅栏站在“隔壁房间”；加上它之后，艾莉天然产生了**与玩家待在同一个物理房间内**的空间直觉！

生成的合法候选点每帧按 **5 大评分准则**选出最优目标点：
- 距领队的距离（`Distance to the leader`）；
- 尽量保持在领队的同一侧（`Staying on the same side of the leader`），避免左右横跳；
- 潜在敌方目标的可见性（`Visibility of potential targets`，按需选择隐蔽或暴露）；
- 绝不挡在玩家正前方（`Not being in front of the player`）；
- 与其他同行同伴保持合理间距（`Distance to other buddies`）。

#### （2）有机移动滤波与 `±25%` 动画移速动态缩放
为了根除 AI 跟随时常见的“机械抽搐感”，工程团队通过反复暂停游戏逐帧排查，总结出四项关键调优：
1. **移动降噪三原则**：① 严禁非必要的极短距离挪步（除非当前位置即将暴露给敌人）；② 尽量禁止为了去玩家另一侧的候选点而机械地从玩家身旁横穿跑过；③ 允许抵达跟随点附近“足够近（Close Enough）”即自然停步，绝不紧逼拥挤玩家。
2. **距离—移速映射与 `±25%` 动态缩放（解决临界振荡）**：系统根据期望移动距离映射 `Walk（走）`、`Run（跑）`、`Sprint（冲刺）` 三档模式（闲逛探索时允许慢悠悠踱步，战斗时则紧贴快移）。由于每个角色每档动画的基础移速固定且与玩家移速不同，同伴接近理想跟随距离时极易在“跑—走—跑”之间高频切换鬼畜（Oscillate）。团队允许同伴将**当前移动动画速度动态缩放最高达 `25%`**——当艾莉跑步接近切换步行的阈值距离时，先平滑放慢跑步动画速率，从而在同一运动模态下稳定停留更久。

#### （3）混合运行期掩体生成（`Runtime Cover Generation`）与共用掩体（`Cover Share`）
- **为什么不能直接复用敌方 AI 的掩体系统？** 敌方 NPC 使用的是离线工具烘焙的稀疏“掩体动作包（Cover Action Packs，基于墙面与地面碰撞交线生成的静态 `Cover Edge` 标记）”，粒度太粗；而玩家可以在世界任意矮墙或障碍物处随时进掩体，艾莉必须拥有同等细腻的掩体感知力才能紧贴玩家。
- **静态 + 程序化扇形射线聚类缓存算法**（对应原书图 35.2）：
  1. 先扫描收集周围已有的离线静态掩体边缘（Static Cover Edges）；
  2. 从领队（玩家）位置向周围碰撞几何体发射一圈**扇形物理射线（Fan of Raycasts）**，比对各命中点的碰撞平面法线（Normal）与空间坐标，将**位置相邻且法线方向近似**的命中点动态合并成**程序化掩体边缘（Procedural Cover Edges）**；
  3. 随着玩家不断移动，持续执行射线检测并将新边缘与历史边缘合并（延展成更完整的长掩体边），统一存入高速缓存，仅在缓存空间即将耗尽时才淘汰旧数据（因计算开销极高，仅对同伴 NPC 开启）。
  4. 随后对所有缓存边缘按 **3 大核心指标**评分选优：① **对敌可见性**（点积检测 `Dot-product check`）；② **距领队远近**；③ **预测未来可见性**（通过投射敌方移动轨迹提前预判是否即将暴露）。
- **意外 Bug 成就的经典设计 —— `Cover Share`（双人共用掩体）**：最初玩家靠近时艾莉会主动弹出掩体让位，既显得蠢又容易害她挨枪子。团队专门制作了一套乔尔直接贴到同伴所在掩体点、一只手撑在艾莉身旁墙上并用身体将她护在怀里的双人动作（不影响玩家正常瞄准射击）。某次因代码 Bug 导致**艾莉反过来主动穿进乔尔正占据的掩体进入了这套共用状态**，大家惊讶地发现画面无比自然温情！微调动画转正后，配合双人贴靠在掩体后对刚刚战斗的轻声吐槽对话，玩家几乎不可能不对怀里受庇护的艾莉产生强烈的怜惜与保护欲。

---

### 4. 战斗协战、数值幻觉与大师级工程取舍（实战避坑指南）

1. **铁律一：把所有协战高光技能锁进“超长冷却计时器（Really Big Timers）”**
   - **预判投砖（Throwing）**：手无寸铁阶段的艾莉通过挂钩敌人的感知与移动系统，在**预测敌人即将看见玩家的前一刻**精准砸出砖块将其眩晕数秒，既不提前暴露潜行，又为玩家创造跑路、近战或擒抱窗口；依靠超长 CD 确保每次砸砖都令人印象深刻。
   - **近战擒抱（Grapples）去“护送化”**：早期每次艾莉被抓都逼玩家去救，迅速沦为烦人的护送任务。正式版改为赋予艾莉**自主挣脱动画 + 挣脱后 15～30 秒内禁止再次被敌人锁定**；仅在极低频、确保她在玩家视线内且玩家自身未被抓时才触发求救。反过来，当玩家被敌人锁喉绝望时，允许艾莉利用玩家失去镜头控制的盲区瞬移过来一刀背刺救场——哪怕十几个小时流程只发生一次，也会成为玩家津津乐道的高光时刻。
   - **无缝接入经济系统的赠予（Gifting）**：直接复用游戏原有的区域与尸体动态物资掉落算法（仅限弹药与医疗包，剔除武器改造零件以保留搜刮乐趣），即便开发末期上线也丝毫不破坏难度平衡；实测发现某玩家卡关时艾莉每分钟递一次弹药彻底毁掉了惊喜感，遂同样加上超长 CD，让她只在最紧要关头轻声递上救命补给。
2. **铁律二：反转开火决策（默认“不想开枪”）与潜行重入识别**
   - 敌方 AI 默认积极开火，而艾莉底层逻辑被反转为**默认拒绝开火**（既防潜行暴雷，又契合小女孩初次开枪的犹豫人设），仅在**玩家主动开枪/高噪近战**或**敌人意图模型判定玩家面临即时生命危险**时才授予开火权。
   - **智能停火**：若玩家试图悄悄摸走脱离战斗，系统通过比对**“玩家真实坐标”与“敌人感知记忆中的玩家坐标”**——一旦两者出现显著偏差，立即判定玩家重回潜行态并剥夺同伴开火权限。
3. **铁律三：视野外命中“零伤害（Zero Damage）”平衡幻觉 + 鬼祟待机补帧**
   - 艾莉拿到枪后一度化身“杀戮机器”。不能削单发伤害（玩家 3 枪死、同伴 10 枪死显得假），也不能大幅砍准度。顽皮狗的妙招是：**只要玩家视线没看着受击目标，同伴开枪就只播枪声、造成 0 点伤害！** 战场敌人编制丝毫不受影响，而当“玩家很久没亲眼见她打中人”或“玩家残血/被冲锋/被擒抱命悬一线”时，立刻恢复实弹伤害让她打出关键击杀！此外，为了把射速压低到合理水平以下，动画师为她制作了一套紧张缩头张望的**“鬼祟（Furtive）”待机动画**填补两次射击间的漫长空白，把数值妥协巧妙转化成了少女在枪林弹雨中的真实紧张感。
4. **铁律四：潜行态对敌“绝对隐形”—— 95% 的拟真也抵不过 1 次猪队友毁信任**
   - 研发绝大部分时间里敌人都看得见艾莉，这倒逼团队把同伴潜行走位打磨到了 **90%～95% 不会暴露**的极高水准；但临近封盘时团队做出了最关键的决断：**只要玩家处于潜行状态，同伴对敌方 NPC 彻底隐形！** 因为哪怕只出现 1 次玩家苦心潜行却被 AI 猪队友连累发现，玩家对艾莉的情感信任就会瞬间破裂；而前期练就的 95% 完美潜行选位，则保证了“艾莉大摇大摆从敌人眼皮底下跑过却不被发现”的穿帮画面极少发生。
5. **铁律五：比真人更严苛的报点校验（`Callouts`）与低成本高回报的探索系统（`Explore`）**
   - 游戏采用无小地图的极简 HUD，艾莉压低声音或惊呼的威胁报点是极佳的战场雷达；但测试发现，**一旦同伴报点时敌人刚好缩回墙后导致玩家一眼看不到，玩家不会觉得敌人狡猾，只会觉得艾莉智障乱报假警！** 因此报点条件必须比人类直觉更严苛：确保报点瞬间目标对玩家真实可见。
   - 战后与玩家心理神同步的爆粗口语音、擦刀/系鞋带/理头发微待机动画，以及仅花 **1 天时间**写就的**关卡兴趣点（POI）探索系统**（让艾莉在无战斗大场景里自己翻柜子、好奇打量废弃世界），共同证实了本章最深刻的结语：**顶级角色 AI 的成败不在于底层驱动系统有多复杂，而在于角色表演的微妙细节（Nuances）与海量内容库的深度融合。**

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Buddy AI** | 同伴 AI（伙伴协战 AI） | 在《最后生还者》中全程陪伴并辅助玩家的友方角色 AI（以艾莉为核心，亦涵盖蒂丝、比尔、大卫等） |
| **Escort Quest** | 护送任务 | 传统游戏中因同伴脆弱无能、频繁挡路或需玩家反复搭救而令玩家深恶痛绝的枯燥玩法体验 |
| **Getting Underfoot** | 挡路 / 碍手碍脚 | 同伴 AI 停留在玩家移动路径或瞄准线上、干扰玩家正常空间操作的典型负面表现 |
| **Ambient Following** | 日常跟随（非战斗跟随） | 无战斗探索阶段，同伴在玩家周围动态选点、平滑变速并保持自然空间陪伴的跟随机制 |
| **Follow Region (Torus)** | 跟随区域（圆环域） | 以领队（玩家）为中心、由内外半径等数据参数定义的圆环状候选跟随点生成空间 |
| **Navmesh Rays / Pathfinding Raycasts** | 导航网格射线 / 寻路射线检测 | 在导航网格上高速投射的三组空间射线，用于筛选路径畅通、不面壁且与玩家处于同一房间的跟随点 |
| **Cover Action Packs** | 掩体动作包 | 离线关卡工具烘焙生成的稀疏掩体数据集合，供普通敌方 NPC 使用，但对紧贴玩家的同伴而言粒度过粗 |
| **Cover Edge Features (Static & Procedural)** | 掩体边缘特征（静态与程序化） | 描述墙面与地面交线高度与转角属性的掩体边；同伴系统将离线静态边与运行期扇形物理射线聚类边混合缓存 |
| **Cover Share** | 共用掩体（双人掩体共享） | 允许乔尔与艾莉重叠占据同一个掩体位置、由乔尔用身体护住艾莉并触发专属互动语音的协同掩体机制 |
| **Combat Utility** | 战斗效用（协战辅助能力） | 同伴在战斗中为玩家提供的投砖控场、近战解围、物资赠予等具象化支援价值 |
| **Melee Grapples** | 近战擒抱（近身缠斗） | 敌人抓住同伴或玩家进入锁喉/扭打状态；艾莉既可自主挣脱获短暂免锁定保护，也可在玩家被抓时瞬移背刺救场 |
| **Gifting** | 物资赠予 | 艾莉接入游戏底层动态掉落系统，在长冷却约束下适时向玩家递送弹药或医疗包的支援行为 |
| **Furtive Idle Animation** | “鬼祟”待机动画（紧张张望动画） | 为压低艾莉开枪射速以平衡伤害，在射击间隔播放的紧张缩头观察动画，兼具填补空档与塑造性格双重作用 |
| **Vocalizations & Callouts** | 情绪语音与威胁报点 | 与战斗系统深度绑定的战况感叹语音，以及基于玩家视野盲区建模的潜在威胁耳语/惊呼预警 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 431–442 页）保持 **100% 逐段、逐列表项、逐图 1:1 严格对应**，零删减、零缩写。英文原文置于引用块中（已修复原 PDF 跨行连字符断词），紧随其后为贴合游戏工业界习惯的中文精译。

---

### 35.1 Introduction ｜ 35.1 引言

> In the last couple of chapters, you have read about the hunter and infected AI from Naughty Dog’s third-person action adventure game *The Last of Us*. This chapter moves on to discuss the buddy AI.

在前几章中，你已经读到了顽皮狗（Naughty Dog）第三人称动作冒险游戏《最后生还者》（*The Last of Us*）中关于猎人（人类敌人）与感染者 AI 的设计解析。本章将继续深入探讨本作的**同伴 AI（buddy AI）**。

> The whole game focuses on relationships between characters and none more strongly than that of Ellie and Joel, the player’s avatar. Ellie accompanies the player throughout most of the game, and we needed the player to love her companionship. We were acutely aware of the common pitfalls with AI companions: the risk of them turning into a tedious “escort” quest, generally getting underfoot, or turning into mindless drones with no agency in the world. We had to make sure that Ellie never annoyed or frustrated the player and that she remained a compelling entity throughout the game. Most importantly, we had to build a character that the player cared for.

整部游戏的核心都聚焦于人物之间的关系，而其中最浓墨重彩的，莫过于艾莉（Ellie）与玩家所操控角色乔尔（Joel）之间的羁绊。在游戏绝大部分流程中，艾莉都陪伴在玩家左右，我们需要让玩家真心喜爱她的陪伴。我们非常清醒地认识到 AI 同伴常见的种种深坑：她们极有可能把游戏拖入枯燥乏味的“护送任务（escort quest）”，动不动就挡路碍事（getting underfoot），或是沦为对这个世界毫无主观能动性的木讷机器。我们必须确保艾莉绝不会惹恼玩家或让玩家感到挫败，并让她在整个游戏历程中始终保持鲜活迷人的存在感。而重中之重在于，我们必须塑造出一个让玩家真正牵挂、在乎的角色。

> Ellie is new to the world outside the military safe zone in which she grew up and new to the brutality and violence of the infected and humanity at large. She is seeing landscapes, cities, and actions as the player would, instead of through the world weary eyes of Joel. She is a young and fragile character in a dangerous world, and we wanted the AI to highlight this as well as support her growth and strength later in the game.

艾莉从小在军事隔离区里长大，她对外面那个广阔的世界一无所知，也从未直面过感染者乃至整个人类社会的残酷与暴戾。她看待沿途风景、废弃城市与激烈冲突的视角，恰恰与玩家初入这个世界时的视角一致，而非乔尔那双饱经沧桑、厌倦尘世的眼睛。在这个危机四伏的世界里，她是一个年轻而脆弱的角色；我们希望 AI 系统既能凸显出她初期的这份脆弱感，又能支撑起她在游戏后期逐渐展现出的成长与坚韧。

---

### 35.2 Starting from Scratch ｜ 35.2 推翻重来，从零起步

> The first decision we had to make was to start from scratch with just a few months of development remaining. Five months before we shipped, we had to present a press demo of the game, a combat encounter through a tight environment with a dozen or so infected. We wanted it to showcase how tense it would be fighting the infected and how having buddies with you would both aid you and increase the emotional impact of an encounter.

我们不得不做出的第一个重大决定，就是在距离游戏开发收官仅剩短短几个月时彻底推翻重做。在正式发售前 5 个月，我们需要向媒体展示一段游戏试玩 Demo——那是一场发生在狭窄空间内、与十几个感染者周旋的遭遇战。我们原本希望借这场战斗展现出与感染者搏杀时的窒息紧张感，同时展示身边有同伴并肩作战将如何为你提供实质帮助，并放大整场遭遇战的情感冲击力。

> At that time, the two buddies in the encounter, Tess and Ellie, exhibited all the negative traits of buddy AI that we were trying to avoid: positioning themselves awkwardly, shooting at the wrong time, and generally getting underfoot. To avoid this, they had to be scripted for the entire duration, explained away using the video game trope of “staying back.” Doing this completely removed them from the encounter and the player’s attention; it was clear this was an unacceptable approach.

然而在当时，参与这场遭遇战的两位同伴——蒂丝（Tess）和艾莉——几乎把我们极力想要规避的同伴 AI 负面毛病犯了个遍：站位极其别扭、在不该开枪的时候乱开枪，而且动不动就挡在玩家路上碍手碍脚。为了掩盖这些问题，当时不得不把她们全程写死成脚本演出，并用电子游戏里最老套的“你们留在后面别动”作为借口打发掉。这种做法把她们从战斗体验和玩家的注意力中彻底抹除了；很显然，这是一条完全不可接受的死胡同。

#### 35.2.1 The Plan ｜ 35.2.1 重构计划

> The first thing we decided on was to keep buddies really close to the player. If a buddy is close to the player character, she is less likely to run into problems with enemy AI. Additionally, if she is far away from the player, she is easily forgotten, and the player will feel alone in the world, which is contrary to our storytelling goals for the game.

我们敲定的第一件事，就是让同伴**紧紧贴近玩家（keep buddies really close to the player）**。如果同伴离玩家角色足够近，她单独撞上敌人 AI 并惹出麻烦的概率就会大大降低。此外，如果她离玩家太远，就很容易被玩家遗忘在脑后，玩家会觉得自己在这个末世里孤身一人——这与我们整部游戏的叙事目标完全背道而驰。

> Once she reliably stayed close to the player, we started to give her utility in the form of both noncombat and combat behaviors. With these in place, she no longer felt like an escort quest. If she helps the player out of a tight situation, then the player feels thankful, grows to appreciate her presence, and has an improved opinion of the game in general.

一旦她能够可靠地紧跟在玩家身边，我们就开始通过非战斗与战斗行为赋予她实质性的**辅助效用（utility）**。有了这些能力托底，带她同行就再也不会让人觉得是在做枯燥的护送任务了。每当她帮玩家从险境中脱困时，玩家自然会心生感激，越来越珍视她的存在，进而对整款游戏产生更高的好感与评价。

> Finally, we added touches to make her an interesting character, with a progression of combat vocalizations, a library of ambient animations for her to play, and a suite of noncombat conversation tracks. These systems are driven by the content creators, and with minimal effort, a character can become much more engaging.

最后，我们为她添上了画龙点睛的性格细节，使她成为一个生动有趣的角色：包括随剧情递进变化的战斗情绪语音（combat vocalizations）、一套供她随时播放的日常环境动画库，以及成体系的非战斗闲聊对话音轨。这些系统均由内容创作者直接驱动，只需极小的工程投入，就能让角色魅力实现质的飞跃。

#### 35.2.2 Approach ｜ 35.2.2 研发心法

> One extremely important aspect of the development was how we thought about Ellie and the other buddies. We always treated her as an actual human being and spent time trying to get into her head, reasoning what she would do in a given situation and why. We tried to avoid the “gamification” of her AI as much as possible, restricting ourselves from cheating or doing things that would seem inhuman. We grew to genuinely care for Ellie and her well-being.

整个研发过程中至关重要的一环，是我们看待艾莉及其他同伴的思维方式。我们始终把她当作一个真实存在的活人来对待，花大量时间尝试走进她的内心，设身处地去推演她在特定处境下究竟会怎么做、为什么会这么做。我们尽可能避免将她的 AI “游戏机制化（gamification）”，严格限制自己去搞底层作弊或是做出任何违背人类常理的举动。渐渐地，我们自己也发自内心地开始关心艾莉和她的安危。

> The decision to avoid cheating was extremely important. It’s easy to cut corners by cheating, but even if the player never notices, it still moves you away from creating a living, breathing character, which was completely at odds with our goals for Ellie. There were exceptions, but we stuck to this policy as much as we possibly could.

确立“拒绝作弊”这一原则具有极其深远的意义。靠底层作弊来抄近道固然轻松，但哪怕玩家从未察觉破绽，这种妥协依然会让你背离“塑造一个有血有肉、真实呼吸的角色”这一初心，而这与我们对艾莉的期许格格不入。尽管最终也有极个别例外，但我们在能力所及范围内始终死守着这条准则。

---

### 35.3 Ambient Following ｜ 35.3 日常跟随

> There are a lot of reasons for keeping a buddy character close to the player. Primarily, if she is sharing the same space as and behaving similarly to the player, then her actions can by definition be no more stupid than what the player is doing. If she has positioned herself correctly and is still seen by an enemy, then the player will have been seen too and consequently will attribute the failure to themselves rather than the buddy.

让同伴角色紧贴玩家有诸多好处。最核心的一点在于：如果她与玩家共享同一片局部空间，并采取与玩家相似的行动姿态，那么从定义上讲，**她的举动就绝不可能比玩家自己正在做的事更愚蠢**。如果她已经正确选好了站位却依然被敌人发现，那么紧挨着她的玩家必然也同时暴露了——如此一来，玩家自然会把潜行失败归咎于自己的失误，而不会迁怒于同伴。

> Additionally, a buddy that is close to the player has increased opportunity to trigger relevant dialogue. This dialogue can both serve as character exposition and provide gameplay utility. For example, rather than having the buddy run out from hiding next to the player when she is about to be seen by an enemy, she can vocalize the threat and allow the player to handle it. We can also vocalize exclamations of surprise or good fortune, augmenting the tension and reward of an encounter.

此外，同伴紧贴玩家还能创造更多触发应景对话的契机。这些对话既能起到刻画人物性格的作用，又能提供实实在在的玩法效用。举个例子，当躲在玩家身旁的同伴即将被敌人看见时，与其让她慌不择路地从藏身处窜出去，不如让她低声开口预警威胁，把处置权交给玩家。我们还可以让她在遇袭或脱险时发出惊呼或庆幸的感叹，从而进一步烘托遭遇战的紧绷感与正反馈。

> In the context of *The Last of Us*, when the player is separated from Ellie and no longer has her vocalizations of danger to rely on, the encounter becomes increasingly tense, and consequently, the relationship with the buddy is strengthened.

放在《最后生还者》的语境下，当玩家在剧情中被迫与艾莉分开、再也没有她的危险预警语音可以依赖时，战斗氛围便会陡然变得更加压抑紧绷——而这种强烈的缺失感，反过来又让玩家与同伴之间的情感纽带变得更加牢不可破。

#### 35.3.1 Follow Positions ｜ 35.3.1 跟随点生成与评估

> To enable a buddy character to follow the player, or another character, we created a follow system that generated and evaluated positions near the leading character, and then moved the buddy there elegantly. The core of this was a follow region, a torus around the leader described by a set of parameters provided in data.

为了让同伴角色能够顺畅地跟随玩家（或其他领队角色），我们打造了一套专门的跟随系统，负责在领队角色附近动态生成并评估候选位置，随后引导同伴优雅地移动过去。该系统的核心是一个**跟随区域（follow region）**——即围绕领队周围、由一组配置数据参数所定义的**圆环域（torus）**。

> A number of candidate follow positions were generated inside this follow region and then evaluated for quality. The generation of the candidate follow positions was done by casting three sets of navmesh rays, as shown in Figure 35.1.

系统会在这个跟随圆环域内生成若干候选跟随点，然后对它们的质量进行打分评估。候选跟随点的生成是通过投射**三组导航网格射线（navmesh rays）**来完成的，如图 35.1 所示。

> A first set of rays fan out from the leader position to the follow region in order to make sure that there is a clear line of movement from the buddy to the player. One candidate follow position is generated for each ray that reaches the follow region; see Figure 35.1a.

第一组射线从领队位置向四周的跟随圆环域呈扇形发散射出，以确保从同伴到玩家之间存在一条畅通无阻的移动路径。每一条成功抵达跟随圆环域的射线都会生成一个候选跟随点（见图 35.1a）。

> A second set of rays are then cast forward from each candidate position to make sure the position isn’t facing a wall (Figure 35.1b). We tried allowing positions that would be close to a wall and just had the character face away from the wall, but in practice, a buddy moving right next to a wall feels unnatural.

接着，第二组射线从每个候选位置沿前进方向向前射出，以确保该位置不会正对着墙壁（见图 35.1b）。我们曾尝试过保留紧挨墙壁的候选点、只让角色把朝向背对墙壁即可，但在实际测试中，同伴紧贴着墙根移动看起来非常不自然。

> Finally, rays are cast from the player’s location to each “forward” location, to ensure that movement forward from this location wouldn’t put an obstacle between the player and the buddy (Figure 35.1c). This ray may seem unnecessary, but in testing, we found that without it, Ellie would choose to stand on the other side of a doorway or fence. Adding this ray gave her a desire to stand in the same “room” as the player.

最后，第三组射线从**玩家当前位置**射向每个候选点的“前方预测位置（forward location）”，以确保同伴从该候选点继续向前移动时，不会在玩家与同伴之间夹进障碍物（见图 35.1c）。这道射线初看似乎有些多余，但在实际测试中我们发现，如果没有它，艾莉经常会选在门框或栅栏的另一侧落脚。加上这道射线检测后，她便自然而然地表现出了想要与玩家站在同一个“房间”里的空间倾向。

![Figure 35.1: The generation of follow positions by casting a set of pathfinding raycasts. (a) Cast rays to generate candidate positions. (b) Cast rays to check forward direction. (c) Cast rays to check future position.](../images/18-fig35-1.png)
*图 35.1：通过投射三组寻路射线生成候选跟随点。（a）从领队呈扇形发射射线以生成候选位置（被左侧障碍物阻挡打叉的射线被剔除）；（b）从各候选点向前发射射线检查前进方向是否撞墙；（c）从领队射向各候选点的前方预测点，剔除隔着窄墙/门框（右上角打叉处）会导致两人处于不同房间的候选点。*

> The resulting follow positions are then rated every frame, and an optimal position is chosen for the buddy to move to. These ratings are based on a number of criteria including
> - Distance to the leader
> - Staying on the same side of the leader
> - Visibility of potential targets (either hiding or exposing)
> - Not being in front of the player
> - Distance to other buddies

随后，筛选出的合法跟随位置会在每一帧接受评分，并从中挑出得分最高的最优位置供同伴前往。这些评分综合了多项准则，主要包括：
- **距领队的距离**（Distance to the leader）
- **保持在领队的同一侧**（Staying on the same side of the leader）
- **对潜在目标的可见性**（Visibility of potential targets，视情境决定是隐蔽还是暴露）
- **不要处在玩家正前方**（Not being in front of the player）
- **与其他同伴的距离**（Distance to other buddies）

#### 35.3.2 Moving ｜ 35.3.2 移动控制

> Once we had chosen a position to move the buddy toward, we had to make sure she would perform the movement in a believable manner. We would watch her follow the player around a space, and if we saw a movement that seemed unnecessary or unnatural, we would pause the game and start investigating the cause.

选定同伴要前往的目标跟随点之后，我们还必须确保她以令人信服的自然姿态完成移动。我们会盯着她在各种空间里跟随玩家走动，只要看到任何一个显得多余或别扭的动作，就立刻暂停游戏，深挖背后的诱因。

> From this, a lot of filters were added to the movement to make it appear more intelligent. First, we limited short-distance moves, only allowing them if they were absolutely necessary, for example, if her current location was exposed by an enemy. Then we prevented her from running past the leader character if possible, unless not doing so meant stopping in an undesirable location. It appeared very forced if she picked a follow position on the opposite side of the player and mechanically ran past the player. Allowing her to get “close enough” to her follow position, and not crowd the player, gave her follow behavior a very organic feel rather than the rigid behavior she had before.

正是通过这种死磕细节的排查，我们为移动系统加上了许多过滤条件，使其表现得更加聪明。首先，我们限制了极短距离的细碎挪步，只有在绝对必要时（例如她当前所处位置即将暴露在敌人视线中）才允许执行。其次，我们尽可能禁止她从领队角色身旁横穿跑过，除非不穿过去就意味着只能停留在某个糟糕危险的位置上——因为一旦她选中了位于玩家另一侧的跟随点，然后像机器人一样直愣愣地从玩家身边跑过去，观感会显得极其生硬刻意。允许她只要走到离目标跟随点“足够近（close enough）”的地方便可停步、且不去贴身挤占玩家空间，这让她的跟随行为呈现出一种非常鲜活有机的质感，彻底摆脱了早期的僵硬机械感。

> Of course most of the time we are not generating follow positions around a stationary leader, as the player will be moving around the environment too. As the player moves, both the follow region and the generated follow positions move too. We regenerate follow positions each frame, but we include criteria in the position ratings to try and smooth out any noise.

当然，绝大多数时候我们并不是围绕一个原地站桩的领队生成跟随点，因为玩家自己也在环境里不停移动。随着玩家移动，跟随圆环域以及由此生成的候选跟随点也会随之同步移动。虽然我们每一帧都会重新生成跟随点，但我们在位置评分函数中专门加入了平滑稳定性准则，以滤除高频抖动噪声。

> In an ambient environment where the player is casually exploring a place, Ellie is allowed to saunter after the player without much urgency, while during combat, we like to keep her very close to the player. This meant creating a mapping from the desired movement distance to the buddy’s movement speed to allow us to specify how urgently the buddy should move to her follow position. For short distances, a walk is sufficient; for extremely long distances, she must sprint; and in between, she may run.

在玩家悠闲搜刮探索的非战斗日常环境中，我们允许艾莉不紧不慢地踱步跟在玩家身后；而在战斗期间，我们则希望她紧紧贴在玩家身旁。这意味着我们需要建立一套从“期望移动距离”到“同伴移动速度”的映射关系，以便精确控制同伴前往跟随点的紧迫程度：距离很短时，慢走（walk）足矣；距离极远时，必须全力冲刺（sprint）；介于两者之间时，则采用小跑（run）。

> Each movement mode (walk, run, and sprint) had a single fixed speed, which varied across buddies and was different from the player’s movement speed. This meant that when following the player, she would approach some ideal distance from him and then oscillate between running and walking, which was clearly unnatural. To prevent this, we allowed the buddy to scale her movement animation speeds by as much as 25%, allowing her to stay in a given movement mode for longer. As she neared the threshold to start walking, she would scale back the speed of her run.

然而，每种运动模态（走、跑、冲刺）原本都只有一个固定的基础移速，这个速度在不同同伴角色身上各不相同，而且也与玩家的移动速度不一致。这就导致她在跟随玩家时，一旦逼近某个理想距离临界点，就会在“跑步”和“步行”两种状态之间反复高频切换振荡（oscillate），看上去显然极其不自然。为了根除这一现象，我们允许同伴将自身的**移动动画播放速度动态缩放最高达 25%**，从而使她能在当前运动模态下稳定维持更长时间。每当她跑步接近切换为步行的距离阈值时，系统就会平滑调低她的跑步动画速度。

#### 35.3.3 Dodging ｜ 35.3.3 避让与闪避

> We made the decision to have buddies not explicitly move out of the way of the player if they were there first. If the player and a buddy character are both stationary, we find that the player is not typically inclined to run straight at her, just as you would not run straight at a real-life friend standing near you. Instead of preemptively making her move, we assume the player is going to try and go around her and only at the last second make her play a canned animation dodging out of the way (along with a vocalization admonishing the player for encroaching on her personal space). This approach to dodging took what can frequently be a really frustrating and unrealistic behavior and turned it into a character element, making the player subconsciously respect Ellie and her choices.

在避让逻辑上，我们做出了一个反直觉的设计决策：**如果同伴先站在了某个位置，她绝不会主动提前给玩家让路。** 我们观察发现，当玩家与同伴角色都处于静止状态时，玩家通常并不会直勾勾地朝她撞过去——就像在现实生活里，你也绝不会直愣愣地撞向站在身旁的朋友一样。因此，我们没有让她先发制人地提前挪窝，而是默认玩家会主动绕开她；直到快要撞上的最后一秒，才让她播放一段预设好的侧身闪避动画（同时配上一句抱怨玩家挤占她私人空间的嗔怪语音）。这种闪避处理方式，把传统游戏里常常令人窝火又虚假的“AI 让路”难题，巧妙转化成了展现人物鲜活个性的叙事细节，让玩家在潜意识里对艾莉以及她的自主选择产生尊重。

#### 35.3.4 Teleportation ｜ 35.3.4 关于瞬移的取舍

> One popular method to keep buddy characters near a player is teleportation, which can be effective but has a number of downsides. We decided very early on to never teleport the buddies for the purpose of keeping them near the player.

在许多游戏中，把同伴角色留在玩家身边的一种常见捷径是“瞬移（teleportation）”，这招虽然省事有效，却伴随着诸多弊端。我们在研发极早期就立下铁律：**绝不为了跟紧玩家而对同伴使用瞬移。**

> There were a number of reasons for this. The audio department didn’t want the buddy’s footsteps to suddenly appear closer to the player. We also didn’t want to have situations where you know that Ellie is on one side of you and then suddenly she’s on the other with no explanation for how she got there. You can write robust checks against this sort of issue, but if the player gets even a hint that teleportation is happening, it feels a little strange and can break the suspension of disbelief. We also just wanted to avoid it on principle, believing that if we aimed to make Ellie keep up with the player in all situations, then the end result would be more robust and believable. When we avoid cheating, we are forced to address the situations where we might cheat in a realistic way, and this creates small details in the character’s behavior that make Ellie feel like a living, breathing character who is grounded in the world in which you are both participating.

做出这一决定有多方面原因。首先，音频部门不希望同伴的脚步声毫无征兆地在玩家耳边突然拉近；其次，我们也绝不希望出现“你明明记得艾莉刚还在你左手边，结果一转眼她却莫名其妙出现在你右手边、完全没法解释她是怎么过去的”这种诡异场面。你固然可以编写各种严密的检测条件来防穿帮，但只要玩家嗅到哪怕一丝一毫瞬移的痕迹，就会产生微妙的违和感，瞬间打破沉浸感（suspension of disbelief）。此外，从设计原则上我们也不愿妥协——我们坚信，只要立志让艾莉在任何复杂地形下都靠真本事跟上玩家，最终打磨出的移动系统就一定会更加强健可信。当我们堵死了“作弊”这条退路时，就倒逼自己必须用符合现实逻辑的方式去攻克那些原本想靠作弊糊弄过去的棘手场景；而这一过程中沉淀下来的细微行为表现，恰恰让艾莉真正变成了一个有血有肉、与你共同扎根于同一片物理世界中的鲜活生命。

> Ultimately, the only time a buddy will teleport is when they need to immediately aid the player with a melee struggle, which is discussed later. We also considered allowing teleportation to bring Ellie closer to the player in cases where she was sufficiently far away, but in practice, this was rarely necessary.

最终，全作唯一允许同伴瞬移的时刻，只有她需要立刻冲上来解救陷入近战缠斗（melee struggle）的玩家之时——这一点稍后会详细探讨。我们也曾考虑过在艾莉被甩开极远距离的极端情况下允许她瞬移拉近，但在实际游玩测试中，几乎从未需要动用这一保底手段。

---

### 35.4 Taking Cover ｜ 35.4 寻找与进入掩体

> The follow system described earlier was largely used for ambient (i.e., noncombat) situations. Combat following, and particularly cover selection, requires something slightly different.

前文介绍的那套跟随系统主要用于日常（即非战斗）场景。而战斗状态下的跟随——尤其是**掩体选择（cover selection）**——则需要一套略有不同的专门机制。

> *The Last of Us* is a cover-based third-person game, so it was necessary to have the buddy characters take cover with the player efficiently. Our tools create “cover action packs” that represent places an AI character can take cover against a wall or similar obstacle, but ultimately this representation was too coarse for our needs. While enemy NPCs only require sparse information about where they can take cover, the player can take cover anywhere in the world. If we were going to keep the buddy characters nearby, then they needed to have the same ability.

《最后生还者》是一款重度依赖掩体的第三人称游戏，因此必须让同伴角色能够高效地与玩家协同进入掩体。我们的关卡工具原本会烘焙生成“掩体动作包（cover action packs）”，用来标记 AI 角色可以靠墙或贴着类似障碍物隐蔽的位置；但归根结底，这种静态表达的粒度对于同伴需求而言实在太粗糙了。敌方 NPC 只需要场景中稀疏分布的掩体点信息就够用了，而玩家却可以在世界里的**任何一处**矮墙或障碍物旁随时贴靠进掩体。如果我们要让同伴时刻紧贴在玩家身旁，她们就必须具备与玩家同等细腻的任意位置进掩体能力。

#### 35.4.1 Runtime Cover Generation ｜ 35.4.1 运行期动态掩体生成

> We used a hybrid approach to generate runtime cover, combining the system used by the NPCs with the dynamic system used by the player. We already have “cover edge” features generated by our tools, which are used to create the cover action packs that the enemy AI uses. These simply represent the intersection of a wall and floor collision plane, with a markup to indicate height and cornering.

我们采用了一种**混合方案（hybrid approach）**来生成运行期掩体，将敌方 NPC 使用的静态系统与玩家角色使用的动态贴靠系统有机结合了起来。我们的离线工具原本就会生成“掩体边缘（cover edge）”特征数据（敌方 AI 使用的掩体动作包正是由此构建的）。这些掩体边缘本质上就是墙面碰撞体与地面碰撞平面的交线，并附带了标明掩体高度以及侧身转角（cornering）属性的标记信息。

> To generate the runtime cover, first, we scan the environment around us and look for nearby cover edge features. We then augment this with a set of procedurally generated cover edge features. We cast a fan of raycasts from the leader’s position against the collision geometry (see Figure 35.2a), compare the normal of the collision plane and location of each hit point, and then combine nearby points with a similar normal into procedural cover edge features (Figure 35.2b).

为了生成运行期掩体，我们首先扫描周围环境，查找附近已有的离线掩体边缘特征；随后，我们再用一组**程序化实时生成的掩体边缘特征（procedurally generated cover edge features）**对其进行扩充增强。具体做法是：从领队（玩家）所处位置向周围的物理碰撞几何体发射一圈扇形射线（见图 35.2a），比对每个射线命中点所在碰撞平面的法线方向（normal）与空间位置，接着将**位置相邻且法线方向近似**的命中点合并聚合成程序化掩体边缘特征（见图 35.2b）。

> These two sets of cover edge features, one static and one procedural, are then combined and cached for future use. As the leader character moves, we perform the same tests (Figure 35.2c, d) and combine the results with the previous results. We only evict cover edge features from this cache when we start running out of storage. This combined set of cover edge features benefits from both the information derived by the tools and the runtime features, creating a more accurate set than either method alone. Unfortunately, the process was very computationally expensive, so doing it for all characters was unfeasible, and we had restrict it to just the buddy NPCs.

这两组掩体边缘特征——一组离线静态、一组运行期程序化——随后会被合并到一起并写入缓存（cache）以备后续使用。随着领队角色在场景中移动，我们不断重复同样的射线检测（见图 35.2c、d），并将新探测到的结果与缓存中的历史结果融合延展。只有当缓存存储空间即将耗尽时，我们才会从中淘汰旧的掩体边缘特征。这套融合后的掩体边缘集合同时兼顾了离线工具提炼的精确元数据与运行期动态探测的灵活性，构建出了比单独使用任一方法都更加精准完备的掩体表达。不过遗憾的是，这套流程的计算开销相当昂贵，无法推广到场上所有角色，因此我们不得不将其严格限制为仅供同伴 NPC 使用。

![Figure 35.2: Generation of procedural cover edge features using collision raycasts. (a) Fire rays to find nearby collision. (b) Combine similar collision points to form cover edge features. (c) Fire rays again, when the leader moves. (d) Combine collision points with previous cover edge features to create larger edges.](../images/18-fig35-2.png)
*图 35.2：利用物理碰撞射线实时生成程序化掩体边缘特征。（a）从领队位置向四周发射扇形射线探测附近的碰撞面命中点；（b）将位置相邻且法线近似的碰撞点合并成程序化掩体边缘线段（图中粗黑线）；（c）当领队向右移动后再次发射扇形射线；（d）将新命中点与此前缓存的掩体边缘特征融合，拼接延展成更完整的长掩体边缘。*

> This set of cover edges is then rated to choose an ideal edge on which the buddy character should take cover. A large amount of time went into generating and tweaking the set of rating functions for cover edges, the most important being
> - Visibility to enemies, a dot-product check
> - Proximity to leader
> - Predicted future visibility, derived by projecting enemy movement

接下来，系统会对缓存中的这组掩体边缘进行评分，挑选出一条最理想的边缘供同伴角色进入掩体。我们投入了大量时间来编写和反复调优掩体边缘的评分函数集，其中权重最核心的三大指标为：
- **对敌人的可见性**（Visibility to enemies，通过向量点积检测 `dot-product check` 计算）
- **与领队的接近程度**（Proximity to leader）
- **预测未来可见性**（Predicted future visibility，通过向前投射敌人的移动轨迹推导得出）

#### 35.4.2 Cover Share ｜ 35.4.2 双人共用掩体（Cover Share）

> Originally, the player was unable to share cover with a buddy; in fact, if the buddy saw the player approaching, she would pop out of cover, assuming that the player wanted to be in that location. This removed intentionality from the buddy’s movement, much in the same way as dodging would, as discussed earlier. In order to solve this, we created an animation set in which Joel was able to enter cover on top of a buddy character, placing his hand on the wall next to her and shielding her with his body. The player was able to perform all the normal actions such as shooting or moving, and we didn’t need to move the buddy at all.

在最初的版本里，玩家是无法与同伴共用同一处掩体的；事实上，以前只要同伴看见玩家朝自己走过来，她就会猜测玩家想要占据这个位置，于是主动从掩体状态里弹出来让位。这就像前文讨论过的“提前主动闪避让路”一样，瞬间抽空了同伴行为的主观意图感，显得呆板又出戏。为了彻底解决这一痛点，我们专门制作了一套动画：允许乔尔直接重叠着进入同伴角色正在占据的同一个掩体点——他会把手撑在艾莉身旁的墙面上，用自己的身躯将她牢牢护在怀里。在此状态下，玩家依然可以毫无阻碍地执行瞄准射击或移动等一切常规操作，而我们也根本不需要把同伴赶走。

> One time, because of a bug, Ellie entered cover through Joel into this shared cover state. We realized it looked really believable, and with some small modifications to the animation set, we made it work all the time, allowing Ellie to take cover exactly where the player was.

有一次，纯粹因为一个代码 Bug，艾莉反过来直接穿过正在掩体里的乔尔、主动钻进了这个双人共用掩体状态！我们看到后眼前一亮，意识到这一幕看起来简直无比真实可信；于是只对动画集做了少许微调，我们就把这个“美丽 Bug”转正成了常态化机制，允许艾莉随时主动钻进玩家正占据的精确位置与乔尔共享掩体。

> We also added special dialogue lines, so the buddy character would comment on recent combat while sharing cover with the player. This cover share system really enhanced the bond with Ellie. It took our “stick close to the player” mantra to its logical conclusion, and it was virtually impossible as a player not to feel some compassion for Ellie when in cover share.

我们还专门为这一状态配上了特殊对话台词，让同伴角色在与玩家紧紧贴靠共用掩体时，低声点评刚才惊险的战况。这套共用掩体系统（Cover Share）极大地升华了玩家与艾莉之间的情感羁绊——它将我们“紧贴玩家”的核心信条推向了最极致的逻辑终点；作为玩家，每当在枪林弹雨中把艾莉护在身下共享掩体时，你几乎不可能不对她涌起一股深深的怜惜与保护欲。

---

### 35.5 Combat Utility ｜ 35.5 战斗协战效用

> Once we had the buddies following the player as robustly and smoothly as possible, it was time to move on to make them useful in combat. We always wanted Ellie and the other buddies to explicitly support the player rather than go off and do their own fighting. There were a number of ideals that drove our development of the buddy combat utility.

一旦我们把同伴的跟随系统打磨得足够稳健丝滑，下一步就是让她们在实战中真正发挥用处。从始至终，我们都希望艾莉和其他同伴是以**明确辅助玩家**为核心定位，而不是脱离玩家跑去各自为战。在开发同伴战斗效用系统时，有几条核心设计理念一直指引着我们。

> The game’s difficulty was very carefully balanced, and we wanted to ensure the buddy performed consistently in a given encounter so that they wouldn’t upset this balance. In particular, we didn’t ever want a buddy to overpower an encounter and make the player feel useless. It was also important to make sure that the player saw the buddies doing things in combat. This is true of all AI characters but particularly so for buddies; they can be the most intelligent AI ever created, but if the player doesn’t see what they are doing, then it is wasted effort.

首先，整部游戏的难度经过了极其精密的调校平衡，我们必须确保同伴在特定遭遇战中的表现稳定可控，绝不能打破既有的难度天平。尤其是，我们绝对不希望同伴在战斗中强到喧宾夺主、反倒让玩家觉得自己像个多余的看客。与此同时，**确保玩家亲眼看见同伴在战斗中的活跃表现**同样至关重要。这条铁律适用于一切游戏 AI 角色，对同伴 AI 更是如此——哪怕你写出了人类历史上最聪明的 AI，只要玩家没看见她们在干什么，那一切努力都是白费力气。

> There are also large sections of the game where Ellie is unarmed, but she still needs to interact in combat and support the player. This is where we started our development of combat behaviors.

此外，在游戏相当长的一段流程里艾莉都是手无寸铁的，但她依然需要参与到战斗互动中并为玩家提供支援。因此，我们的战斗行为开发正是从无武装协战起步的。

#### 35.5.1 Throwing ｜ 35.5.1 投掷砖块

> One of the most visceral combat actions Ellie performs is when she throws a brick at an approaching enemy. The logic to decide when to throw is very simple; we need to make sure that she isn’t giving away the player’s location but that she still throws the brick promptly enough to be effective. One of the primary triggers for the throw action is driven by hooking into the enemy perception and movement systems and predicting if they will be able to see the player in the near future.

艾莉最具冲击力、最解气的协战动作之一，就是捡起砖块狠狠砸向逼近的敌人。决定何时投掷的判定逻辑其实非常纯粹：我们既要确保她不会因为贸然砸砖而暴露玩家的潜行位置，又要保证她出手足够果断及时以发挥控场实效。触发投掷动作的核心条件之一，就是直接挂钩敌人的感知系统与移动系统，**提前预判该敌人是否即将在极短时间内看见玩家**。

> These thrown objects stun the target for a few seconds, allowing the player to follow up in a number of ways: running away, melee attacking the enemy, grappling, etc. The throw action is put on a really long timer, to ensure it doesn’t get overused. We always want it to be special and memorable when such an action occurs.

砸出的砖块或杂物会让目标陷入数秒的眩晕硬直，从而为玩家留出丰富的后续操作窗口：趁机逃离、冲上去近战痛殴，或是上前锁喉擒抱等等。我们将这个投掷行为挂载在一个**非常长的冷却计时器（really long timer）**上，以防它被滥用。我们希望每当这一幕发生时，对玩家而言都是特别且令人难忘的高光瞬间。

#### 35.5.2 Grapples ｜ 35.5.2 近战擒抱与反救援

> Next, we added melee grapples, allowing an enemy to target and grab a buddy character. This was largely done through data by design, thanks to a verbose melee scripting system. We originally required the player to save Ellie every time she was grappled, but this quickly became tedious and clearly tipped us toward the “escort quest” design we were trying to avoid. Instead, we gave her a suite of animations allowing her to escape the grapple herself, after which she would reposition away from the temporarily stunned enemy, and we would disallow her from being targeted again for 15–30 s.

接下来，我们加入了近战擒抱（melee grapples）互动，允许敌人锁定并抓住同伴角色。得益于一套表达力极强的近战脚本系统，这部分功能绝大部分由策划直接通过数据配置完成。最初，我们设定每次艾莉被敌人抓住时都必须由玩家亲自赶去解救；但这很快就变得繁琐恼人，明显把体验推向了我们避之唯恐不及的“护送任务”泥潭。为此，我们改而为她配备了一套**自主挣脱擒抱的动画**——挣脱之后，她会迅速拉开距离远离暂时陷入硬直的敌人，同时系统会在接下来的 **15～30 秒内禁止敌人再次将她选为攻击目标**。

> We kept the requirement for the player to save her in certain situations, but it was always done intentionally and infrequently. We would make sure she was visible and easily accessible to the player and that the player wasn’t currently grappled himself. We wanted the player to want to protect Ellie, just not so often that it was irritating.

我们在特定情境下依然保留了需要玩家出手救她的设计，但这始终是在极其克制的低频度下刻意安排的。在触发求救前，我们会严格校验确保艾莉正处于玩家视线范围内且很容易赶过去救援，同时确保玩家自己当时没有正被其他敌人缠住。我们希望激发玩家发自内心地想要保护艾莉，但绝不能频繁到惹人心烦。

> We also implemented the reverse situation; sometimes the player is grabbed by an enemy, and buddy characters are able to save you. People tend to feel really grateful if Ellie stabs a guy who has them in a headlock; this can take a desperate situation and turn the tables.

与此对应，我们也实现了反向救援机制：有时当玩家被敌人死死抓住时，同伴角色能够冲上来救你一命。当玩家被人锁喉命悬一线、艾莉突然冲出来一刀捅翻那名歹徒时，几乎所有玩家都会涌起一股发自肺腑的感激之情——这一刀足以瞬间扭转山穷水尽的绝境。

> As mentioned earlier in this chapter, grapples are the only time we allow teleportation of a buddy. We decided that if the player is being grappled and we want Ellie to save them, then it’s an acceptable time to teleport. During the grapple, the player has no camera control, so we can ensure it is facing in a direction that does not reveal the teleport.

正如本章前文所提到的，近战擒抱救援是全作**唯一允许同伴使用瞬移**的例外时刻。我们认为，当玩家已经被敌人死死缠住且系统决定让艾莉出手相救时，破例使用瞬移是完全可以接受的。因为在被擒抱扭打期间，玩家暂时失去了自由旋转镜头的控制权，所以我们能够精准确保摄像机朝向不会穿帮暴露艾莉瞬移过来的过程。

#### 35.5.3 Gifting ｜ 35.5.3 物资赠予

> We already had one scripted sequence where one of the buddies, David, gave the player a box of ammo while fighting off infected at the start of the Winter chapter. Players reacted so well to this that we felt it should be something systematic that Ellie could do.

在“冬季（Winter）”章节开头抵御感染者围攻的桥段里，我们原本有一段固定脚本演出：当时的临时同伴大卫（David）会递给玩家一盒弹药。试玩玩家对这个细节的反响极其热烈，让我们意识到完全应该将其提炼成一套由艾莉常态化掌握的系统级能力。

> The game uses a complex drop system that works out what supplies should spawn in an area and what dead bodies should drop, and we just hooked straight into this to figure out what Ellie should give the player. We restricted it to ammo and health packs, meaning that the player would still need to scavenge for crafting items to apply as weapon upgrades. Because it was tied directly into the existing system, it didn’t change the difficulty balancing that had already occurred, despite coming online very late in development.

游戏本身就拥有一套复杂的动态掉落系统，专门负责测算当前区域应当刷出哪些补给物资以及敌人尸体应当掉落什么物品；我们直接把艾莉的赠予逻辑挂接到了这套底层掉落系统上，由它来决定艾莉该递给玩家什么补给。我们将赠予品类严格限定在**弹药与医疗包**两类，这意味着玩家依然需要亲自去翻箱倒柜搜刮用于合成与武器升级的零件材料。正因为这套机制直接复用了现有的全局经济掉落系统，所以尽管它在开发周期非常靠后的阶段才正式上线，也丝毫没有破坏早已调校完毕的全局难度平衡。

> We added another really long timer to her gifting, to prevent annoying the player. In the first playtest that we ran with gifting enabled, we noticed one player was stuck in a particular spot, and Ellie would give him ammo every minute. It not only highlighted that the level design needed some fixing, but it devalued the act of gifting. When properly tuned, it really helped to enhance the bond between her and the player; she would whisper and hand you something useful at exactly the right times.

为了防止惹烦玩家或产生副作用，我们同样给她的物资赠予加上了一个**超长的冷却计时器**。在刚开启赠予功能的第一轮试玩测试中，我们发现有位玩家卡在了某个难关迟迟过不去，结果艾莉每隔一分钟就跑过来塞给他一盒弹药！这不仅暴露了该处关卡设计需要修补，更让“同伴雪中送炭”这一行为彻底贬值廉价化了。而在将冷却节奏精心调准之后，这套系统极大地深化了她与玩家之间的羁绊——她总能在你最弹尽粮绝的恰当时机凑近耳语，把急需的救命物资递到你手里。

---

### 35.6 Armed Combat ｜ 35.6 持枪武装战斗

> Having an extensive suite of unarmed combat behaviors, it was time to focus on making Ellie use a gun effectively and believably. For positioning, we used both the procedural cover edge features and the follow positions discussed earlier. Again we stuck with our mantra of staying near the player, and the settings for generation of follow positions were tuned to bring her closer to the player and allow her to move more responsively.

打磨完丰富扎实的无武装协战行为库之后，就到了攻克剧情后期“如何让艾莉既有效又真实可信地使用枪械”的阶段了。在空间站位方面，我们同时结合了前文详述的程序化动态掩体边缘特征与跟随点系统。我们依然坚守“紧贴玩家”的核心信条，并将跟随点生成的各项参数调得更加紧凑，让她比日常探索时贴得更近、移动响应也更加敏捷。

> For the most part, we would try and mirror the player’s decisions, crouching and taking cover or standing upright and out in the open in conjunction with the player’s character. When in doubt, we would always prefer to select a cover location, as that was rarely a bad place to be.

在绝大多数情况下，我们会尽量让同伴镜像模仿玩家的姿态决策：玩家蹲伏进掩体，她也随之压低身姿找掩体；玩家起身在开阔地带交火，她也会同步站立策应。而每当局势不明朗、拿不准该选哪种姿态时，系统总是优先倾向于挑选掩体位置——毕竟躲进掩体里几乎永远不会是个坏主意。

> Initially, we planned for the adult buddies like Tess and Bill to operate more independently in the environment, but in practice, it always felt like they were abandoning the player, and we didn’t want that. Instead, they all behave like Ellie, although with more relaxed parameters for positioning and movement.

起初，我们曾计划让蒂丝（Tess）和比尔（Bill）这类成年战斗老手同伴在场景中更独立自主地大范围穿插作战；但在实际体验中，这样做总给人一种“他们丢下玩家不管了”的疏离感，这绝非我们想要的效果。因此最终所有成年同伴也都采用了与艾莉相同的紧贴跟随内核，只是在站位半径与移动紧迫度的参数配置上比艾莉更宽松从容一些。

#### 35.6.1 Shooting ｜ 35.6.1 开火许可逻辑

> The game heavily emphasizes stealth, so having a buddy give away your location is extremely infuriating and breaks all of the trust that the buddy has gained. Thus, knowing when (and when not) to shoot is absolutely key.

本作极度强调潜行体验，因此倘若同伴擅自开枪暴露了你的藏身位置，那种体验会令人抓狂暴怒，瞬间摧毁同伴此前好不容易建立起来的全部信任。所以，精准拿捏**何时可以开枪（以及何时绝对不能开枪）**是成败的关键所在。

> The first thing we did was reverse the logic for shooting; instead of being happy to shoot most of the time—like the enemy NPCs—Ellie wants to *not* shoot. This not only makes sense for AI reasons but also for real-world reasons; she is a young girl and hesitant to use a gun. We then built logic to give her permission to fire.

我们做的第一件事，就是**彻底反转开火决策的默认逻辑**：敌方 NPC 在绝大多数时候都是“只要有机会就乐意开枪”，而艾莉的底层默认倾向则是**“不想开枪（wants to *not* shoot）”**。这不仅在 AI 防暴雷层面合情合理，在现实人物塑造层面更是严丝合缝——她毕竟只是个初次握枪的小女孩，对扣动扳机天然怀有犹豫与畏惧。在此基础上，我们再搭建显式授予她“开火许可（permission to fire）”的门控逻辑。

> If the player is actively firing a weapon or engaging in noisy melee combat, then Ellie is allowed to fire upon her target. In addition, we model the intentions of enemy NPCs and allow her to fire if the player is in immediate danger. Finally, if the player was trying to sneak away from an encounter, we tried to recognize this by comparing the player’s location with the enemy NPC’s perception of where the player was. If these were significantly different, then we considered the player to be back in stealth, and shooting would no longer be allowed.

具体而言：如果玩家正在主动开枪射击，或是正在进行动静很大的近战肉搏，那么艾莉就会获得许可向她的目标开火；此外，我们还会对敌方 NPC 的攻击意图进行建模，一旦判定玩家面临迫在眉睫的即时危险，也会立即授权她开枪救驾。最后，如果玩家在交火中途试图悄悄摸走脱离战斗，我们会通过比对**“玩家的真实空间位置”与“敌方 NPC 感知记忆中认为玩家所在的位置”**来识别这一意图——只要两者出现了显著偏差，系统就立刻判定玩家已重新回到潜行状态，随即收回同伴的开火许可。

#### 35.6.2 Balancing ｜ 35.6.2 伤害与难度平衡

> After we enabled gun usage, suddenly Ellie was a killing machine. She did the same damage as the player and was pretty accurate. Fortunately, we had a lot of knobs to control her damage output: damage values, accuracy, firing rate, and so on.

刚为艾莉解锁枪械使用时，她一夜之间变成了一台恐怖的“杀戮机器”——她的子弹单发伤害与玩家完全一致，而且枪法相当准。好在我们手里握有许多可以用来调控她伤害输出的参数旋钮：单发伤害数值、射击命中率、开火射速等等。

> We didn’t want to change damage, because that makes an NPC feel broken. If it takes the player three shots to down an enemy, it should take the buddy the same number of shots (with some small margin of error). We also didn’t want to change the fire rate or accuracy too much. That would make her face down an enemy with her gun pointing at it and shoot so infrequently or inefficiently that again she felt broken. We made minor changes to fire rate and accuracy to bring them to a believable limit on a per encounter basis, but the buddies were still far too effective.

首先，我们不愿意调低单发伤害，因为那会让 NPC 显得很假、像出了 Bug 一样：如果玩家打倒一名敌人需要三枪，那么同伴打倒同一名敌人也理应是三枪左右（仅允许极小的浮动误差）。其次，我们也不想过度削砍她的射速或命中率——否则就会出现“她明明端着枪跟敌人脸贴脸对峙，却半天不开一枪或者枪枪描边打不中”的滑稽场面，同样会显得 AI 智障坏掉了。我们针对每场遭遇战对射速和命中率做了小幅微调，把它们压到了合理可信的下限边缘，但即便如此，同伴的杀敌效率依然高得过了头。

> In order to address this, we decided that if the player isn’t going to see the hit, then it isn’t necessary for a buddy to do any damage. This meant the player would hear a normal burst of gunshots, but the composition of the encounter didn’t change. In practice, players rarely realized that the buddy wasn’t doing any damage, so we were able to retain game balance without breaking the player’s immersion in the game.

为了破解这个两难困局，我们做出了一个大胆的决定：**只要玩家视线看不到这次受击命中，同伴开这一枪就没有必要造成任何实质伤害！** 这意味着玩家耳边依然会听到节奏正常的激烈枪声，但整场遭遇战的敌人数量与战局构成丝毫不会被同伴悄悄清空。在实际游玩中，玩家几乎从没察觉到同伴其实在“打空包弹”，我们由此在不破坏丝毫战场沉浸感的前提下，完美守住了游戏的难度平衡。

> With that said, we didn’t want Ellie to feel completely useless, so we tried to identify key moments when it would be good for her to hit and damage a target. In particular, if the player hasn’t seen her shoot anyone recently, or if the player is in immediate danger from a charging enemy, low health, a grapple, or something similar, then this is a good time for Ellie’s shots to start landing.

话虽如此，我们也绝不希望艾莉真让人觉得毫无建树，因此我们专门识别出一系列最适合让她实弹命中并打出真实伤害的关键时刻。具体来说，**如果玩家已经有一阵子没亲眼看见她射中过敌人了**，或者**玩家正深陷危机（如被敌人迎面冲锋、自身残血濒死、正被近战擒抱或类似险境）**，系统就会立刻开启实弹结算，让艾莉的子弹枪枪到肉地为你解围。

> Despite all of these changes, we still found the need to lower her fire rate below “realistic” levels to balance damage, so we gave her a “furtive” idle animation that makes her look nervous when she wasn’t shooting. This really helped pad out the gaps between shots, and the animation also helped to build her character.

尽管采取了上述所有调控手段，为了稳住全局伤害预期，我们发现还是需要把她的平均射速压到略低于“写实交火”的水平。为此，我们专门给她加了一套**“鬼祟不安（furtive）”的待机动画**，让她在不开枪的间歇期看起来神情紧绷、畏缩张望。这套动作极其自然地填补了两次射击之间的漫长空档，同时还顺带深化了她身处险境时的少女人物形象，可谓一举两得。

#### 35.6.3 Cheating ｜ 35.6.3 终极妥协：潜行态下的“作弊”

> Throughout development, there was one prominent decision that we had to make: specifically, whether or not enemies could see Ellie and be alerted by her. For the majority of development, they were able to see her, and this drove us to make her as stealthy as possible, perfecting the AI as much as we could. In practice, it worked about 90%–95% of the time, and we were very proud of how close we got to perfect buddy stealth, but ultimately we had to make a decision one way or the other. Neither option was ideal: either buddies would occasionally give away the player’s location, or enemies would never be able to see buddies unless they were actively in combat.

纵观整个开发周期，有一个悬在头顶的核心抉择是我们迟早必须拍板的——具体而言，就是**敌人究竟能不能看见艾莉并因她而拉响警报？** 在绝大部分研发周期里，敌人都是能够正常看见她的；这一高压约束倒逼着我们竭尽全力去把她的潜行走位做得尽善尽美，将同伴潜行 AI 打磨到了极致。在实战测试中，这套真实潜行 AI 在 **90%～95%** 的时间里都表现得天衣无缝，我们也为自己能如此逼近“完美的同伴潜行”而深感自豪；但到了封盘关头，我们终究必须在两条道路间做出非此即彼的决断。两个选项都不是十全十美的：要么容忍同伴在剩下的 5% 极端情况里偶尔连累玩家暴露位置；要么规定除非已经正式进入交火状态，否则敌人永远看不见同伴。

> In the end, we decided that the only viable option was to make buddies invisible to enemy NPCs if the player was being stealthy. The result is that sometimes a buddy will run past a bad guy in clear view and not be seen, but as discussed, we had done a lot of work to make sure this wouldn’t happen frequently. It breaks realism but considers the alternative. If Ellie was seen even once and gave away the player’s location, then the bond between them would become fractured, and we wanted to avoid that at all costs.

最终，我们认定唯一可行的选择就是：**只要玩家正处于潜行状态，同伴对所有敌方 NPC 一律绝对隐形。** 这样做的代价是，偶尔会出现同伴在毫无遮挡的视野里从坏蛋眼皮子底下跑过却没被发现的穿帮画面（尽管如前所述，前期打磨出的高水准潜行选点已经确保了这种场面极少发生）。这诚然打破了写实性，但请设想一下另一种后果：只要艾莉哪怕被敌人发现**一次**并害得玩家潜行前功尽弃，玩家与她之间的情感信任就会出现难以弥合的裂痕——而这是我们愿意不惜一切代价去避免的灾难。

---

### 35.7 Finishing Touches ｜ 35.7 画龙点睛的细节打磨

> Having a robust, well balanced, and ultimately fun buddy AI up and running, it was finally time to add the little touches that would really make Ellie and the other buddies come alive. It’s important to recognize that much of what makes a character really deep and compelling has nothing to do with AI; it is having a large library of content to draw from.

当一套稳健、平衡且充满乐趣的同伴 AI 核心骨架顺利运转起来之后，终于到了添上那些能让艾莉与其他同伴彻底“活过来”的微妙细节之时。我们必须清醒地认识到：**一个角色之所以能显得深邃动人、魅力十足，很大程度上其实与 AI 算法本身无关，而是源于背后有一座庞大而细腻的内容素材库可供调取。**

#### 35.7.1 Vocalizations ｜ 35.7.1 战况情绪语音

> We realized very early on that there needed to be close integration between the combat AI and the dialogue system. This enabled us to easily have a buddy comment on specifics of the recent combat, such as the types of kill she had witnessed or if she had saved you during the fight.

我们在极早期就意识到，必须将战斗 AI 与对话系统深度打通融合。借由这一紧密集成，我们可以轻而易举地让同伴针对刚刚结束的那场战斗的具体细节发表感叹——比如点评她刚才亲眼目睹的残酷击杀方式，或是提起她在混战中救了你一命的惊险瞬间。

> Completely by coincidence, we noticed that Ellie’s vocalizations would frequently mirror what the player was exclaiming. After a particularly gruesome battle, it wouldn’t be uncommon for the player to utter profanities, followed shortly by Ellie playing an identical vocalization. This made an entirely unplanned connection between the player and Ellie.

完全出于意料之外的巧合，我们在测试时发现艾莉的情绪感叹词经常与屏幕前玩家的真实惊呼神同步！在经历了一场格外惨烈血腥的恶战后，屏幕前的玩家往往会忍不住脱口骂出一句脏话，而紧接着下一秒，游戏里的艾莉也低声骂出了一模一样的感叹词。这种未经刻意编排的心灵共鸣，在玩家与艾莉之间缔结了一种妙不可言的情感连接。

#### 35.7.2 Callouts ｜ 35.7.2 潜在威胁报点

> Next, we added callouts of unseen threats, either whispered or yelled depending on the severity of the situation. This system tries to model the player’s view of the world and keep track of threats that they aren’t aware of, and will then have a buddy comment on the threat at an appropriate time.

随后，我们加入了针对盲区威胁的**语音报点系统（callouts）**，同伴会根据事态的危急程度选择压低声音耳语提醒或是大声疾呼警告。这套系统会尝试对玩家当前的视野范围进行建模，持续追踪那些玩家尚未察觉的潜在威胁，并在恰当的时机安排同伴出声示警。

> One very important thing we discovered when testing this new callout system is that it is absolutely imperative to ensure that whenever a buddy calls out an enemy, the enemy is there for the player to see. We were a little overzealous with our callouts originally, and Ellie would call out someone who she had only just caught a glimpse of or who may have ducked behind a wall again. When the player heard her warn about an enemy that they were unable to spot, it reflected badly on Ellie’s intelligence, so we iterated hard to eliminate bad callouts. This is a classic example of a situation where the requirements for AI are actually more stringent than they would be for human intelligence.

在测试这套新报点系统时，我们发现了一条铁律：**每当同伴出声报点提示某名敌人时，必须百分之百确保玩家转头看过去时真能看见那名敌人！** 最初我们的报点触发写得有些过于积极，导致艾莉经常把她自己刚刚匆匆瞥见一眼、或者报点瞬间刚好又缩回墙后的敌人给报出来。每当玩家听到她的警告转过视角却半天找不到人影时，玩家并不会觉得是敌人躲得快，而会直接觉得艾莉的 AI 很蠢、在乱报假警；为此我们经过了高强度的反复迭代，彻底消灭了所有无效报点。这正是一个绝佳的经典佐证——在许多游戏交互场景下，**玩家对 AI 表现提出的严苛要求，实际上比对真人智慧的要求还要高得多**。

> When the system was working and tuned, it really helped give the player a better view of the world. We had a pretty minimal HUD—no minimap in the corner showing enemy locations—so any additional information you could get about the encounter was invaluable. Ellie was acting as an information source for the player, and it really improved the bond.

当这套报点系统调校成熟后，它极大地拓展了玩家的战场态势感知力。由于本作采用了极其克制的极简 HUD 界面——屏幕角落里根本没有显示敌人红点方位的小地图——因此在遭遇战中能获取到的任何额外空间情报都是无价之宝。艾莉由此化身成了玩家最值得信赖的战场耳目，两人的默契与羁绊也随之更上一层楼。

#### 35.7.3 Ambience ｜ 35.7.3 日常氛围与环境探索

> Huge portions of the game have no combat, and we needed Ellie to be interesting and alive during these sections. There are lots of scripted dialogue interactions with the player, of which some are explicitly triggered through the controller and others are triggered dynamically after combat encounters.

整部游戏中有很大一部分篇幅是没有战斗的平静旅途，我们需要让艾莉在这些段落里同样显得鲜活有趣、充满生命力。为此游戏中铺设了海量与玩家的脚本对话互动，其中一部分由玩家按下手柄按键主动触发（可选对话），另一部分则在遭遇战结束后根据上下文动态触发。

> We also created a suite of idle animations for her to play, things as simple as cleaning her knife, tying her shoelace, or straightening her hair. Fortunately, it was really easy for animators to get content like this into the game.

我们还为她制作了一整套丰富的日常微待机动画（idle animations），都是诸如擦拭弹簧刀、蹲下系鞋带或是整理耳边碎发这样质朴自然的小动作。幸运的是，我们的管线工具让动画师能够极其轻松地把这类细节素材源源不断地导入到游戏里。

> Finally, we added an “explore” system for buddies where designers would instrument the world with points of interest and cinematic interactions for her to use. The designers loved this and very quickly made the open spaces a lot livelier with buddies searching them, looking in cabinets, and so on. It’s a really basic system, it only took a day or so to implement, but it felt great going into a space and having Ellie start wandering off looking at things. She shared in the player’s wonderment at this abandoned world. We got a lot of good feedback about the sections where Ellie would explore, and designers loved having this tool to flesh out their spaces.

最后，我们为同伴打造了一套**“环境探索（explore）”系统**，允许关卡策划在世界各处布设兴趣点（points of interest）与微演出交互点供她触发使用。策划们爱透了这个功能，很快就让原本空旷的场景变得生机勃勃——同伴们会在房间里四处搜寻、打开橱柜翻看等等。从技术角度看，这其实是个极其基础的小系统，总共只花了大约一天时间就写完了；但当你走进一片新区域，看到艾莉自然地散开脚步、好奇地到处打量驻足时，那种体验简直棒极了。她与玩家一同分享着面对这座荒废末世时的惊叹与好奇。艾莉自由探索的这些桥段收获了海量好评，关卡策划们也极度喜爱用这件利器来为他们搭建的空间注入灵魂。

---

### 35.8 Conclusion ｜ 35.8 结语

> After all of this, buddy AI in *The Last of Us* was a complete success and really enhanced the game. Our hard work paid off and strengthened the bond between Ellie and the player, and the half dozen additional buddy characters that the player encounters throughout the game are unique and believable entities in the world.

历经上述这一切打磨，《最后生还者》中的同伴 AI 取得了彻头彻尾的成功，极大地升华了整部作品的品质。我们的心血得到了丰厚回报：艾莉与玩家之间的情感羁绊坚不可摧，而且玩家在漫长旅途中先后结识的另外五六位同行同伴角色，也都在这片末世中展现出了各具特色、真实可信的生命力。

> Just 5 months of development from a very small team—just one core engineer with backup from the rest of the character engineering team—meant that we had to have laser focus on what we needed to accomplish. We learned that the key to good buddy AI development and AI development, in general, does not lie in the complexity of the systems driving it but in the nuances of the character performance.

仅仅 **5 个月**的研发周期、外加一支极其精干的袖珍团队——只有 **1 名核心工程师**主笔，由角色工程组其他同事提供支援——意味着我们必须像激光一样死死聚焦于最核心的目标。这段经历让我们深刻领悟到：**打造优秀同伴 AI（乃至广义上的所有游戏 AI）的真正秘诀，绝不在于底层驱动系统有多么高深复杂，而在于角色行为表演中那些丝丝入扣的微妙细节（nuances）。**

> Getting into the right mindset was absolutely key for this. It sounds clichéd, but from day one, we tried to approach Ellie’s character, and all the other buddies, as living, breathing characters in a world we were creating. Trying to empathize with their situation and reason about how they would operate in this world was central to everything we did.

摆正研发心态是达成这一切的绝对前提。这听起来或许有些老生常谈，但从推翻重做的第一天起，我们就坚持将艾莉以及所有其他同伴当作我们所创造的世界里真正有血有肉、有呼吸的活人来对待。设身处地去共情她们的处境、推演她们在这个残酷世界里的所思所行，是我们所做的每一个技术决策的圆心。

> The core of Ellie’s AI is a robust and believable following system. Even before Ellie was able to shoot or do anything in combat, she felt great just by moving intelligently, taking cover in good locations, and staying out of the player’s way. After that was in place, we did everything possible to eliminate the traditional annoyances associated with buddy characters, coupled with giving her agency in the world through her combat abilities.

艾莉 AI 的基石，是一套强健且令人信服的**跟随系统**。甚至早在艾莉还不会开枪、没有任何战斗技能之前，单凭她聪明自然的移动走位、恰到好处的掩体选择以及绝不挡路碍事的分寸感，就已经让人觉得体验极佳了。这块基石立稳之后，我们竭尽所能铲除了传统同伴角色身上一切惹人厌烦的毛病，再辅以各类实战协战能力赋予她在这个世界中的主观能动性（agency）。

> The majority of the development time was spent on iteration, rather than building new systems. We had an almost manic obsession with fine-tuning the details of follow positioning, firing parameters, and ambient dialogue triggers. Having the tools available to iterate on and debug AI is absolutely essential, and it enabled prototyping new behaviors and tweaking things as we were watching them.

我们绝大部分研发时间都花在了**高频迭代调优**上，而非堆砌新系统。我们对微调跟随选点权重、开火控制参数以及日常对话触发时机抱有一种近乎偏执狂热的执念。拥有一套趁手的实时 AI 调试与迭代工具是绝对不可或缺的命脉，正是它让我们能够快速验证新行为原型，并一边观察角色表现一边现场调整参数。

> Another key to success was to put the buddies’ combat abilities behind really big timers. In a long game, you don’t want to tire the player out with witty banter, overzealous gifting, or special moves. If Ellie saved you from a melee grapple just once during the game, you would remember that moment fondly and talk about it. If she gave you a health pack around every corner, you wouldn’t think of her as helpful, but it would become just another pickup, devaluing the act and her presence.

另一条通往成功的黄金法则是：**把同伴的战斗协战技能全部锁在超长的冷却计时器（really big timers）后面。** 在一部流程漫长的叙事作品中，你绝不希望用没完没了的俏皮话、殷勤过头的送补给或是高频刷屏的特殊招式把玩家搞得审美疲劳。如果在整趟通关旅程中，艾莉只在你命悬一线时冲上来把你从敌人的锁喉擒抱中救下过**一次**，你就会对那个瞬间念念不忘、津津乐道；反之，倘若她每拐过一个街角就塞给你一个医疗包，你非但不会觉得她贴心能干，反而会把这当成随处可见的廉价掉落物，彻底稀释掉这份善举与她自身存在的分量。

> Finally, making the decision that a buddy would never break stealth was an extremely important one to make. Ultimately, we are making a game here, and your buddy AI can be as intelligent or realistic as possible, but if they ruin what the player is trying to do just once, it’s all in vain.

最后，拍板决定**“同伴永远不会破坏玩家潜行”**是一个无比关键的决断。归根结底，我们做的是服务于玩家体验的游戏；无论你的同伴 AI 写得多么聪明绝顶、多么拟真写实，只要她们哪怕有**一次**毁掉了玩家苦心经营的意图与努力，之前所做的一切就全都付诸东流了。

---

> [!NOTE]
> **原书编排说明**：原书本章（*Game AI Pro 2*, Chapter 35, pp. 431–442）正文至此全部结束，原版未附设独立参考文献（References）小节。
