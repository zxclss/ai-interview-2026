# [Vol.2 Ch.33] 《最后生还者》中的感染者 AI（Infected AI in The Last of Us）

> **原书出处**：*Game AI Pro 2: Collected Wisdom of Game AI Professionals* (Volume 2, Chapter 33, pp. 407–418)  
> **作者**：Mark Botta（Naughty Dog，《最后生还者》高级 AI 程序员）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter33_Infected_AI_in_The_Last_of_Us.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：本章由顽皮狗（Naughty Dog）核心 AI 开发者撰写，揭秘了斩获无数年度最佳游戏大奖的《最后生还者》（*The Last of Us*）如何用一套**极简、解耦且高度数据驱动的模块化 AI 架构**，打造出令人窒息的虫草菌“感染者”生态。**只需读完本部分（约 10 分钟）**，即可彻底掌握其逻辑声音感知模型、`Skills` 与 `Behaviors` 双层解耦设计、单一 C++ 类驱动多变种的数据驱动铁律、手柄接管 AI 调试法，以及全章最精妙的 **`infected-canvass`（由动画终点反向驱动位移的网格覆盖搜寻算法）**。

### 1. 核心设计定位与第一性工程哲学：“先不犯蠢，再谈聪明”

在《最后生还者》的末世中，玩家要同时面对两类截然不同的敌人：**人类猎人（Hunters）**与被虫草菌寄生的**感染者（Infected）**。顽皮狗面临的核心挑战是：**如何在共用同一套底层 AI 框架的前提下，让感染者在体感上与人类猎人产生本质差异？**

作者开宗明义地提出了一条反直觉却极具杀伤力的 3A 工业级信条：**“想要角色显得聪明，最好的办法是先确保它们不犯蠢（make our characters not stupid before making them smart）。”** 玩家对 AI 的“智能幻觉（illusion of intelligence）”其实并不来自多么深奥的顶层规划算法，而是来自合理的关卡布阵、及时的玩家反馈、扎实的动画音效，以及**绝对不发生撞墙、卡死、原地发呆等穿帮故障（glitches）**。把底层与世界交互的能力做丰富，哪怕顶层决策逻辑相当简单，角色也会无比真实可信。

| 对比维度 | 人类猎人（Hunters） | 虫草菌感染者（The Infected） |
| :--- | :--- | :--- |
| **心智与行为基调** | 冷酷理性、惜命求生，具备推理能力 | 丧失人性与自保意识，纯粹受真菌本能支配，狂乱异质 |
| **感知重心** | 视觉为主，普通人类听觉 | **听觉绝对主导**（基础听力约为猎人的 **6 倍**；循声者与巨无霸完全失明） |
| **刺激推理能力** | 看到手电筒光束或被砖头砸中能**推断附近藏有人** | **无推理能力**，仅对刺激源本身起反应（直奔砖头落地声而去） |
| **群体协作与通信** | 语言呼喊、手势沟通、包抄掩护同伴 | **代码层面零信息共享**；仅靠 `Follow` 技能产生盲从抢食的尸潮连锁感 |
| **潜行接近规则** | 传统潜行机制：玩家蹲伏即可从背后安全贴近 | **移速动态缩放声波半径**：蹲走过快仍会惊动，越贴近越须极慢推摇杆 |
| **搜索策略** | 严密协同，系统性排查战区内全部藏身盲区 | 无序狂乱、非穷尽式（搜不到会失去兴趣），靠 `infected-canvass` 制造压迫感 |
| **代码复用关系** | 独立专属的顶层 `Skills` | 与猎人**不共享任何 `Skill`**，但**共享绝大部分底层 `Behaviors`** |

---

### 2. 系统架构：`Skills` 与 `Behaviors` 双层解耦及数据驱动闭环

```mermaid
flowchart TD
    subgraph DataLayer["纯数据驱动配置层 (单一 C++ 类，代码零角色类型硬编码)"]
        Config["角色数据文件 (Data Files)\n定义特征属性 (如 vision_type) + 刺激响应阈值 + 优先级技能列表"]
    end

    subgraph SensoryLayer["感知与环境刺激层 (Senses & Stimuli)"]
        LS["逻辑声音事件 (Logical Sounds)\n移动声(随移速缩放) / 瓶砖碎裂 / 无声逻辑呼吸声"]
        Occ["射线遮挡检测 & 灵敏度乘数\nR_eff = R_base(v) * M_type * M_state"]
        Vis["受限视觉 (仅 Runner / Stalker)"]
        LS --> Occ
    end

    subgraph SkillLayer["高层决策层：Skills (回答 What & Where / 有限状态机 FSM)"]
        Priority["按优先级从高到低轮询有效性 (高优可打断低优)\n1. On-fire (着火挣扎)\n2. Throw (仅 Bloater 投掷孢子)\n3. Ambush (仅 Stalker 掩体伏击) / Chase (狂暴追击)\n4. Search (失视野搜索图排查)\n5. Follow (盲从跟随追击中的同类)\n6. Sleep (降敏沉睡哨兵)\n7. Wander (永真兜底：样条线巡逻 / 未访问多边形游荡)"]
    end

    subgraph DebugHook["调试接管开关 (Debug Override)"]
        Pad["手柄 + 屏幕调试菜单\n可一键剥离 Skills，直接指定姿态/光标选点/重放动作驱动 Behaviors"]
    end

    subgraph BehaviorLayer["底层执行层：Behaviors (回答 How / 与猎人高度共享的 FSM 层级)"]
        MoveTo["move-to (寻路 / 避障 / 翻越跳跃动画选择)"]
        Surprise["surprise (发现目标转身嘶吼定向)"]
        Canvass["infected-canvass (感染者专属：逻辑网格 + 动画终点反推狂乱搜寻)"]
        Listen["infected-listen (感染者专属：警觉倾听)"]
    end

    Config --> Occ
    Config --> Priority
    Occ --> Priority
    Vis --> Priority
    Priority -- "下达目标指令并监控成功/失败" --> BehaviorLayer
    Pad -. "替换高层决策直接驱动" .-> BehaviorLayer
    BehaviorLayer -- "汇报执行结果 (Succeed / Fail)" --> Priority
```

#### （1）`Skills`（技能/高层决策）与 `Behaviors`（行为/底层能力）的职责边界
- **`Skills` 决定“做什么与去哪里（What & Where）”**：基于角色动机、能力与环境状态回答 *“我该攻击、躲藏还是逃跑？最佳位置在哪？”* 每个角色持有一个**按优先级排序的 Skill 列表**（见原书表 33.2），系统从高到低依次测试首个合法可运行的 Skill；高优先级 Skill 可随时打断低优先级 Skill。**铁律：列表末尾的兜底 Skill（`Wander`）必须永远合法（Always Valid）**，否则角色一旦无技可施就会陷入死机、撞墙或呆若木鸡的失控穿帮状态。
- **`Behaviors` 决定“具体怎么做（How）”**：例如 `move-to` 行为封装了与导航系统的全部交互，独立决定 *“走哪条路径？如何避障？播放哪段翻越/跳跃动画？”*，完成后向父级 Skill 返回成功或失败。这种彻底解耦让同一套 `move-to` 既能被猎人用来“在阴影中潜行摸进”，也能被跑者用来“直线疯狗冲锋”；全游戏感染者与猎人共享了绝大多数底层 Behaviors，**感染者专属的底层 Behavior 只有两个：`infected-canvass` 和 `infected-listen`**。

#### （2）极致的数据驱动铁律：单一 C++ 类驱动四大变种
跑者（Runner）、潜行者（Stalker）、循声者（Clicker）、巨无霸（Bloater）在底层**完全共享同一个 C++ 类**！顽皮狗恪守了一条严苛的编码红线：**C++ 代码中绝不允许引用任何具体的角色类型名**（例如绝不写 `if (character.IsClicker())`，而是检查通用特征属性 `character.GetVisionType()`）。所有差异全部收敛在数据文件的 **Skill 组合表**与**调优参数（Tuning Variables）**中。这带来了三大实战红利：
1. **策划零等待迭代**：调整变种表现无需向 AI 程序员提需求改代码。
2. **研发末期安全试错与干净裁剪**：模块高度隔离使团队直到封盘前夕仍敢做大改——**潜行者（Stalker）就是在发售前几个月才构思并落地的**；任何失败的实验原型都能一键彻底移除，绝不留代码残余。
3. **不加怪的高性能多难度适配**：受限于主机内存与同屏性能预算，游戏无法靠“高难度多刷几只怪”来调难度。得益于全参数化，设计师直接按角色类型精细调整**刺激响应阈值**——例如低难度下循声者听到近处动静只会转身嘶吼警告，而高难度下稍有风吹草动就会毫不留情地直接发起追击。

#### （3）架构红利：手柄接管 AI 调试法（Controller-Driven Debugging）
由于 `Skills` 与 `Behaviors` 边界清晰，调试某个 NPC 时，可以直接**切掉顶层 `Skills`，改由游戏手柄配合屏幕调试菜单直接扮演高层大脑驱动 `Behaviors`**：由于 NPC 的输入维度远超手柄按键数（需指定侵略/放松姿态 Demeanor、沟通手势、注视与瞄准点、目的地坐标而非摇杆方向），选中调试角色后会弹出专属屏幕菜单，支持选状态、选 Behavior、用光标点选移动终点，还提供**一键瞬移角色**与**重放上一条移动指令**的快捷功能。动画师和程序员无需苦等 AI 自己碰巧触发某个罕见决策，就能高频打磨底层动作表现。

---

### 3. 核心感知模型与关键算法流程精讲

#### （1）逻辑声音感知系统（Logical Sound System）与动态潜行公式
感知系统完全**不解析真实音频波形**，而是由事件专门广播**逻辑声音事件**（让设计师精确掌控每种声音对每种怪的传播半径，同时音效师增改音频绝不波及 AI）。除常规声响外，团队还设计了**无真实音效、极短距离传播的“逻辑呼吸声（Logical Breathing Sound）”**，专门解决失明感染者贴身感知静止玩家的问题。

对于处于特定行为状态下的特定角色，某次逻辑声音的实际有效听觉半径 $R_{\text{effective}}$ 可归纳为：

$$R_{\text{effective}} = R_{\text{base}}(v_{\text{player}}) \times M_{\text{character\_type}} \times M_{\text{behavior\_state}}$$

- **角色类型乘数 $M_{\text{character\_type}}$**：感染者的听力设定约为人类猎人的 **6 倍**，使其在漆黑室内与阳光街道上同样致命。
- **行为状态乘数 $M_{\text{behavior\_state}}$**：未察觉玩家时听力乘数降低（处于 `Sleep` 睡眠时更是大幅衰减），放慢遭遇战节奏以便玩家观察布局。
- **随玩家移速缩放的基础半径 $R_{\text{base}}(v_{\text{player}})$**：彻底打破传统游戏“只要按下蹲键就能无脑贴背暗杀”的套路。玩家蹲走速度越快，散发的逻辑脚步声半径越大——离得远时可以快蹲接近，**一旦进入近战范围就必须极慢速轻推摇杆**。同时，感染者刚听到微弱异响时会先进入**躁动状态（Agitated State）**，给玩家留出立刻停步反应的窗口。
- **射线遮挡检测（Ray-cast Occlusion）**：每次广播逻辑声音时，从半径内每个角色向声源发射射线检测墙体与障碍物遮挡级别，只有**未被完全遮挡**的角色才会接收到该逻辑声音，既杜绝了“隔墙顺风耳”，又强化了玩家借掩体绕行的直觉。

#### （2）失视野搜索图构建（BFS 视线断裂采样 + 预测扩散）
当感染者在追击中丢失玩家视野，`Search` 技能激活：
1. **定义藏身处（Hiding Places）**：导航网格（NavMesh）上那些无法从其他区域直接看到的视觉盲区多边形。
2. **BFS 视线断裂建图**：在玩家**最后已知位置**所在的 NavMesh 多边形中心放置第 1 个搜索点（Search Point）；随后对相邻多边形执行**广度优先遍历（BFS）**，持续向外扩展直到当前多边形与该搜索点之间的**视线（Line of Sight）被遮挡切断**；此时在**父多边形（即最后一个仍能看见上一搜索点的多边形）中心**添加新搜索点。重复该过程直至覆盖整个搜索区或达到固定点数上限，最终得到一张**节点间彼此通视、且能看清周围全部藏身盲区**的搜索连通图。
3. **动态预测选点**：结合玩家预测位置算法 [Straatman 06] 在图上选点推进，使高价值搜索点随时间自然向外扩散，对习惯原地龟缩的玩家持续施压。

#### （3）全章最惊艳算法：`infected-canvass`（由动画终点反推位移的狂乱排查算法）
当感染者到达某个搜索点展开近距排查时，设计要求它表现得**狂乱急促、毫无章法（不能像训练有素的士兵那样机械扫视），同时能适应任意地形轮廓与碎石家具障碍物，绝不撞墙**。`infected-canvass` 采用了一种极度巧妙的**“以候选动画集合反推走位”**的六步闭环算法（对应原书图 33.1）：

1. **铺设逻辑网格**：以感染者当前位置为中心，在排查半径（`canvass radius`）覆盖区域内铺设一层二维逻辑网格。
2. **初始化排除区**：将障碍物占据的格子以及排查半径圆外的格子统一预先标记为**已看（`seen`）**，仅留下圆内可通行的**未看（`unseen`）**待查格子。
3. **预演候选动画终点位姿**：上层调用 Skill 传入一组可用动画集合；系统推算出每段动画播放完毕后角色将到达的**终点坐标与朝向（Location & Orientation）**。
4. **感知扇形（Sensory Wedge）覆盖计数**：针对每段动画的终点位姿，统计角色正前方一个扇形区域（Sensory Wedge）内包含的 `unseen` 格子数量（注：该扇形不必等于角色真实感官范围——**大扇形单次覆盖广、搜索快；小扇形覆盖窄、搜索更细致**）。
5. **启发式评分择优播放**：能覆盖更多 `unseen` 格子的动画期望得分更高；**近期刚播放过的动画则施加降权惩罚**以防鬼畜重复。选出综合得分最高的动画直接播放，由动画根运动自然驱动角色位移。
6. **标记更新与迭代**：动画播放结束瞬间，将该感知扇形内的所有格子标记为 `seen`，并在新位置处跳回**第 3 步**循环往复，直到超出设计师设定的排查时长。

> **为什么这个算法堪称神来之笔？**
> - **彻底解放程序与动画师**：代码**从不显式计算移动方向**，完全交由动画资产驱动；动画师也不必按死板的“八方向/四方向”制作对齐动画，可以自由发挥创作各种神经质的抽搐、猛扑与急转表演！狭窄空间自动选用**近距动画集（`near`）**高频急转环顾，开阔空间混入**远距动画集（`far`）**形成长短交错的突进排查。
> - **惊人的跨场景复用（一套逻辑，四种截然不同的表现）**：除了用于 `Search` 排查搜索点，换一套动画和极短半径参数，它就摇身一变成了：① `Chase` 追击中途偶尔急停、狂乱找人的喘息窗口；② **`On-Fire` 被火烧着时在任意复杂地形中四处乱窜扑腾且绝不撞墙的痛苦反应**；③ `Sleep` 沉睡感染者被远处巨响惊醒后起床小范围烦躁搜寻的表现！

---

### 4. 实战避坑指南与大师级设计巧思（3A 研发血泪复盘）

1. **无法清晰传达给玩家的机制，再酷也要砍掉（循声者“回声定位”弃案复盘）**
   - 现在游戏里循声者（Clicker）发出的嘶吼声（Barking），其实是早期一个野心勃勃原型的“装饰性遗留物”。团队最初想做真正的**蝙蝠式回声定位**：每次循声者嘶吼时，在后台把它的视觉瞬间开启一帧，拍下周围威胁快照更新心智模型。结果实测极其糟糕——**玩家根本想不通“为什么一个官方设定瞎眼的怪突然看见了我”**！团队曾尝试给嘶吼加上一层扫过环境的画面扭曲波纹特效，又觉得太科幻出戏，最终果断砍掉了这套复杂且无法直觉传达的机制。**铁律：向玩家清晰传达 AI 的意图，比底层模拟有多拟真重要一万倍。**
2. **游戏性高于死板拟真：燃烧瓶伤敌上限与“既致盲又致聋”的烟雾弹**
   - **燃烧瓶陷阱**：感染者没有推理能力，只会无脑冲向声源。玩家扔出一颗燃烧瓶，玻璃碎裂声会把周围所有感染者全引过来前赴后继跳进火海活活烧死——虽然完全符合虫草菌本能设定，但让高价值战斗变得过于无脑简单。解法是**硬性限制同一团火焰可烧伤的角色数量上限**，在保留高昂制作成本道具爽感的同时守住挑战底线。
   - **烟雾弹妥协**：从科学逻辑讲，烟雾弹只能阻断视线，对主要靠听觉的感染者（尤其是全盲循声者）理应毫无作用——但这会彻底废掉烟雾弹的乐趣。因此团队特意让烟雾云团**同时遮蔽视觉与听觉**！感染者被爆鸣声吸引走进烟雾后瞬间变得**既瞎又聋**，玩家得以趁机逃脱或冲进烟雾弹里徒手勒死跑者、用弹簧刀秒杀循声者，正反馈拉满。
3. **不破坏“零通信”设定的尸潮涌现：`Follow`（盲从跟随）技能**
   - 为契合无心智设定，感染者之间在代码里没有任何信息广播。但这导致一个尴尬现象：一只感染者发现玩家狂追而去，紧挨着它的其他感染者若没直接感知到玩家就会无动于衷，显得对环境过于麻木。团队新增了 `Follow` 技能：**允许空闲感染者单纯去“跟随”另一只正在追击的同类，但绝不向跟随者传递被追击目标的任何信息**（概念上源于“想把未知猎物抢归己有”的真菌本能）。结果不仅涌现出了沿途滚雪球般的尸潮追击感，还完美符合玩家直觉——**最先被惊动的那只怪，永远第一个冲到玩家脸上**。
4. **从失败的“畏光怪”蜕变出的恐怖教科书：潜行者 `Ambush`（掩体伏击）**
   - 研发后期为丰富怪物生态，曾尝试做“怕手电筒强光的感染者”，但陷入两难：怪物退缩太快显得毫无威胁，退缩太慢又显得手电筒没用。经历数轮迭代后，团队决定换一种利用黑暗的方式——直接复用人类猎人的**掩体战术评估系统**打造出 `Ambush` 技能：潜行者在暗处掩体间快速穿梭，只给玩家留下一闪而过的诡异黑影，潜伏到玩家走近才猛然扑出偷袭，一击之后立刻缩回掩体。由于怪物藏在暗处，**玩家根本摸不清场内还剩几只潜行者**，使得猎杀最后一只怪时的心理紧绷感丝毫不亚于第一只！
5. **警惕“就破例加一个 `if`”的破窗效应**
   - 作者坦言，在紧迫的开发与测试周期中，程序员无数次动念头想“就为这一件事在代码里加一句特定角色类型的 `if` 判断（*just one thing*）”。但经验表明，这“唯一一处破例”必定会随着代码扩展与复用像病毒一样四处蔓延。**死守架构纯洁性需要时刻保持警惕，而这份克制终将在项目后期的稳定性与新功能敏捷落地中获得巨额回报。**
6. **动静结合的关卡节奏控制：`Wander` 双模式切换与 `Sleep` 三段式唤醒**
   - **`Wander` 技能**：支持**固定样条线（Spline + 沿途翻找废墟/驻足环顾等环境交互点）**与**记忆已访问 NavMesh 多边形的随机游荡**。实战标准范式是：**遭遇战开局走固定路线**（规律可预测，鼓励玩家观察推导潜行路线），**一旦进战再脱战后无缝切为未访问多边形随机游荡**（此时怪物早已偏离原路线，改用不可预测的大范围覆盖给玩家制造全新变数）。
   - **`Sleep` 技能**：用于打造咽喉要道的定点低敏哨兵，具备细腻的**三段式梯度唤醒反馈**：① 玩家靠太近或动太快 $\rightarrow$ 轻微抽动翻身再继续睡（警告玩家放慢脚步）；② 足够远处传出较大声响 $\rightarrow$ 惊醒起身用 `infected-canvass` 小范围搜寻一圈，无果后**重新入睡**；③ 持续骚扰或声响极大 $\rightarrow$ 彻底暴怒进入 `Chase` 追击，且**追击结束后直接转为全图 `Wander` 游荡，绝不再回去睡觉**！

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **The Infected / Hunters** | 感染者 / 猎人 | 被虫草菌（*Cordyceps*）寄生丧失心智的变异体 / 隔离区外成群结队、冷血残暴的人类幸存者掠夺帮派 |
| **Runner / Stalker / Clicker / Bloater** | 跑者 / 潜行者 / 循声者 / 巨无霸 | 代表虫草菌感染由浅入深四个阶段的感染者变种（高速群攻 / 暗处掩体伏击 / 全盲回声近战狂暴 / 重甲全盲投掷孢子） |
| **Logical Sound Events** | 逻辑声音事件 | 独立于真实游戏音频、专为 AI 听觉感知广播的虚拟声音事件，半径与受众由设计师精细控制 |
| **Logical Breathing Sound** | 逻辑呼吸声 | 传播半径极短且无真实音效的特殊逻辑声音，使感染者（尤指全盲变种）能感知贴身静止不动的目标 |
| **Agitated State** | 躁动状态 | 感染者刚开始听到轻微声响但尚未锁定发现玩家时的预警状态，给予玩家在暴露前及时减速应对的机会 |
| **Skills** | 技能（高层决策逻辑） | AI 架构的顶层有限状态机，决定角色“做什么与去哪里（What & Where）”，按优先级列表抢占运行 |
| **Behaviors** | 行为（底层执行能力） | AI 架构的底层有限状态机层级，负责实现高层决策（如寻路避障、选播动画），在猎人与感染者间高度复用 |
| **`move-to` Behavior** | `move-to` 移动行为 | 封装导航寻路、动态避障与地形翻越动画选择的通用底层行为接口，向父级 Skill 汇报成功或失败 |
| **Data-Driven Design** | 数据驱动设计 | 所有感染者共用同一 C++ 类、代码中零角色类型硬编码，完全靠外部数据文件的技能表与调优参数区分变种 |
| **Hiding Places / Search Points** | 藏身处 / 搜索点 | NavMesh 上其他区域看不到的视线盲区多边形 / 通过 BFS 沿视线断裂边界生成的、用于揭露藏身处的连通图节点 |
| **`infected-canvass` Behavior** | `infected-canvass` 感染者排查行为 | 感染者专属核心底层行为：基于二维逻辑网格与候选动画终点感知扇形覆盖率，驱动无序狂乱且不撞墙的搜寻/挣扎表现 |
| **Canvass Radius / Sensory Wedge** | 排查半径 / 感知扇形 | 铺设逻辑网格的圆形搜寻范围半径 / 候选动画终点正前方用于统计未看格子数的扇形评估区（独立于真实感官视野） |
| **`seen` / `unseen` Cells** | 已看网格 / 未看网格 | `infected-canvass` 逻辑网格中的状态标记：障碍物、圆外及已被感知扇形扫过的格子标为 `seen`，其余待查格为 `unseen` |
| **`follow` Skill** | `follow` 跟随技能 | 让未感知到玩家的感染者盲目跟随正在追击的同类（不共享目标信息），在不破坏无心智设定下营造群体连锁追击感 |
| **`ambush` Skill** | `ambush` 伏击技能 | 潜行者（Stalker）替代常规 `chase` 的专属战斗技能，复用猎人掩体评估系统在暗处掩体间闪现窥视并伺机突袭撤离 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 407–418 页）保持 **100% 逐段、逐表、逐列表项、逐图 1:1 严格对应**，无任何缩写、合并或删减，并完整还原原书斜体格式。英文原文置于引用块中，紧随其后为中文精译。

---

### 33.1 Introduction ｜ 33.1 引言

> In *The Last of Us* a fungal infection has devastated human beings. The pandemic corrupts the mind and has left most of the population grotesquely disfigured and relentlessly aggressive. The survivors have been forced to struggle not only against those overcome by the fungus (known as the Infected) but also against predatory groups of survivors (known as Hunters). This chapter will focus on the AI behind the Infected. Subsequent chapters will discuss the AI for Hunters and buddy characters.

在《最后生还者》（*The Last of Us*）的世界里，一场真菌感染浩劫摧毁了人类社会。这场瘟疫侵蚀了人类的心智，使绝大多数人口变得面目狰狞、扭曲畸形，且具有无休止的攻击性。幸存下来的人们不仅被迫与那些被真菌吞噬的变异体（被称为“感染者”，the Infected）殊死搏斗，还要提防成群结队、弱肉强食的幸存者掠夺帮派（被称为“猎人”，Hunters）。本章将重点剖析感染者背后的 AI 设计，而后续章节则会探讨猎人以及同伴角色（buddy characters）的 AI 实现。

> It was our goal to make the Infected feel fundamentally different than Hunters, despite the fact that they use the same AI system. This was done with a modular AI architecture that allows us to easily add, remove, or change decision-making logic. This allows us to create characters that interact with the world in highly varied ways while keeping the code as simple as possible. Simple code is more maintainable, which is crucial when rapidly iterating on new ideas. Developing the Infected required continuous experimentation to discover what worked best. The more quickly new ideas were implemented, the sooner the designers were able to provide feedback. Keeping that cycle of refinement short enabled us to make the Infected feel grounded, entertaining, and believable.

我们的核心目标，是尽管感染者与猎人底层使用的是同一套 AI 系统，也要让感染者在玩家的体验中呈现出与猎人截然不同的本质特征。这一目标是通过一套模块化的 AI 架构实现的——它允许我们轻松地添加、移除或修改决策逻辑，从而在尽可能保持代码简洁的前提下，塑造出以丰富多样的方式与世界互动的角色。简洁的代码意味着更高的可维护性，而这对于新创意的快速迭代至关重要。开发感染者的过程需要持续不断地试验，才能摸索出哪种方案效果最好：新点子落地得越快，游戏设计师就能越早给出反馈。正是通过将这一打磨迭代的周期压缩到最短，我们才得以让感染者显得脚踏实地（grounded）、富有乐趣且真实可信。

> The best way to achieve these goals is to make our characters not stupid before making them smart. Characters give the illusion of intelligence when they are placed in well-thought-out setups, are responsive to the player, play convincing animations and sounds, and behave in interesting ways. Yet all of this is easily undermined when they mindlessly run into walls or do any of the endless variety of things that plague AI characters. Not only does eliminating these glitches provide a more polished experience, but it is amazing how much intelligence is attributed to characters that simply don’t do stupid things.

达成上述目标的最佳途径，是**在设法让角色变“聪明”之前，先确保它们“不犯蠢”**。当角色被安置在深思熟虑的关卡布阵中、能对玩家做出及时响应、播放令人信服的动画与音效，并展现出有趣的行为举止时，它们自然会给玩家带来一种“拥有智能的幻觉（illusion of intelligence）”。然而，一旦它们无脑地往墙上撞，或者做出任何一种长期困扰游戏 AI 角色的千奇百怪的愚蠢举动，前面营造的一切沉浸感都会瞬间崩塌。消除这些穿帮故障（glitches）不仅能带来更加精致打磨的游戏体验，更令人惊叹的是：**只要角色单纯做到“不干蠢事”，玩家就会自发地在脑海中赋予它们极高的智慧评价。**

---

### 33.2 The Infected ｜ 33.2 感染者概述

> The Infected are humans who have succumbed to the parasitic *Cordyceps* fungus [Stark 13]. The infection ravages the body, leaving no trace of personality, compassion, or even self-preservation. The Infected are driven only by the instincts of the fungus.

感染者是屈服于寄生性虫草菌（*Cordyceps* fungus）的人类 [Stark 13]。真菌感染肆意蹂躏着宿主的躯体，抹去了人格、同情心乃至自我保存意识的一切痕迹。感染者的一举一动，完全只受真菌的本能所驱使。

> Most survivors exist in prisonlike quarantine zones under martial law, but some choose to live outside of the quarantine zones, where they are free but constantly at risk of encountering the Infected or predatory gangs of Hunters.

大多数幸存者苟活在实行军事戒严、如同监狱般的隔离区内；但也有一些人选择生活在隔离区之外——在那里他们虽然拥有自由，却时刻面临着遭遇感染者或猎人掠夺帮派的致命风险。

> We wanted the Infected to feel fundamentally different than the Hunters. Hunters work in groups, communicate with words and gestures, and protect each other. The player can see that their cold-blooded brutality is a means to survive. In contrast, the Infected seem chaotic and alien.

我们希望感染者给人的感觉与猎人有本质区别。猎人成群结队地行动，通过话语和手势彼此沟通，并相互掩护；玩家能够看出，他们冷血残暴的行径是为了在末世中求生。相比之下，感染者则显得混乱无序且诡异非人（chaotic and alien）。

> Table 33.1 summarizes the four types of Infected that represent the progression of the infection. Runners are the most common type. They are fast and often attack in uncoordinated groups. They can see and, like all Infected, their hearing is far more sensitive than that of the Hunters, making them just as effective in a dark room as they are on a sunlit street. Stalkers are similar to Runners but hide in dark areas and ambush prey. Clickers are visibly disfigured by the infection, with masses of fungus distorting their features and leaving them blind. They have developed a type of echolocation to compensate. They are slower than Runners but have a deadly frenzy attack and ignore melee attacks that don’t use weapons. Bloaters are highly disfigured, blind, slow, and heavily armored. They grab and kill any character within reach, making melee attacks ineffective. They throw growths from their bodies that burst into disorienting clouds of irritating dust.

表 33.1 总结了代表感染病程由浅入深演进的四种感染者类型。**跑者（Runners）**是最常见的类型，它们移动迅速，常常成群发起毫无协同的猛攻；它们保留了视力，并且和所有感染者一样，听觉远比人类猎人敏锐得多，这使它们在漆黑的房间里与在阳光普照的街道上同样致命。**潜行者（Stalkers）**与跑者类似，但善于藏匿在阴暗区域伏击猎物。**循声者（Clickers）**则已被真菌感染折磨得面目全非，大团增生的菌斑扭曲了它们的五官并使其彻底失明，为此它们进化出了一种类似回声定位的能力作为补偿；它们的速度比跑者慢，但拥有致命的狂暴攻击，且无视一切不使用武器的徒手近战攻击。**巨无霸（Bloaters）**身体极度畸形肿胀、双目失明、行动迟缓且覆盖着厚重的真菌装甲；它们会一把抓住并秒杀任何进入触及范围的角色，令近战攻击对其完全无效，同时还会从身上扯下真菌肉瘤投掷出去，炸开成令人迷失方向的刺激性孢子粉尘云。

**Table 33.1 Characteristics of Infected Character Types ｜ 表 33.1 各类感染者角色的特征对比**

| Type（属性） | Runner（跑者） | Stalker（潜行者） | Clicker（循声者） | Bloater（巨无霸） |
| :--- | :--- | :--- | :--- | :--- |
| **Speed（速度）** | Fast（快） | Fast（快） | Medium（中等） | Slow（慢） |
| **Vision（视觉）** | Limited（受限） | Limited（受限） | Blind（失明） | Blind（失明） |
| **Rarity（稀有度）** | Common（常见） | Uncommon（少见） | Uncommon（少见） | Rare（罕见） |
| **Combat（战斗特征）** | Attack in groups（成群围攻） | Ambush in dark areas（阴暗处伏击） | Melee frenzy, limited melee vulnerability（近战狂暴，对近战抗性高/徒手免疫） | Armored, ranged attack, invulnerable to melee（重甲，远程投掷攻击，近战完全免疫） |

#### 33.2.1 Senses ｜ 33.2.1 感官系统

> Our characters rely on their senses to reveal enemies and distractions in their environment. They track how and when they sense each entity and focus on the one that is the most threatening. All Infected, even Runners and Stalkers, rely primarily on hearing.

游戏中的角色依靠感官来发现环境中的敌人与干扰源（distractions）。它们会记录自己是通过何种方式、在何时感知到每一个实体的，并将注意力集中到最具威胁的那一个目标上。所有的感染者——即便是仍保有视力的跑者和潜行者——都主要依赖听觉。

> The sensory system does not reason about the actual audio heard in the game. Instead, logical sound events are generated specifically for this purpose. This gave the game designers more control, allowing them to specify which sounds are heard at what range by which character type. It also allowed sound designers to add or modify the game’s audio without impacting the AI.

感官系统并不会直接去解析游戏里实际播放的音频数据；相反，系统会专门为此生成**逻辑声音事件（logical sound events）**。这种解耦赋予了游戏设计师更强的控制力，使他们能够精确指定哪种声音、在多大距离范围内、能被哪种类型的角色听见；同时，它也让音效设计师可以自由地添加或修改游戏音频，而完全不会波及 AI 的行为表现。

> Wherever possible, we tried to correlate the logical sound events with actual audio, so that the player would be able to understand (and predict) the reactions of the Infected. There were exceptions, however. In particular, we wanted the AI to be able to sense nearby stationary targets, so we created a logical *breathing* sound that propagates over a very short range but has no audio.

只要条件允许，我们都尽量让逻辑声音事件与实际播放的音效保持一致，以便玩家能够理解（并预测）感染者的反应。不过也有例外情况：特别是我们希望 AI 能够感知到近在咫尺却静止不动的目标，因此我们专门创造了一种在极短距离内传播、但没有任何真实音效的逻辑*呼吸*声（logical *breathing* sound）。

> Logical sounds are broadcast over a radius set by the designer, and any character within that radius—whether Infected or not—can hear it. Of course, not all characters hear equally well. We wanted the Infected to hear roughly six times better than the Hunters. We also wanted to be able to vary their hearing sensitivity based on their current behavior. For example, the Infected do not hear as well when they are unaware of the player. This makes it easier for the player to be stealthy, which slows the pace of the encounter, giving the player more opportunity to observe and plan. Thus, for a particular character type in a particular behavior, the radius of a logical sound is multiplied by a tunable value to give the effective radius within which that character will hear the sound.

逻辑声音会按照设计师设定的半径向外广播，任何处于该半径范围内的角色——无论是不是感染者——都有可能听见它。当然，并非所有角色的听力都一样好。我们希望感染者的听觉敏锐度大约是猎人的六倍；同时，我们还希望能够根据角色当前所处的行为状态动态调整其听觉灵敏度。例如，当感染者尚未察觉到玩家的存在时，它们的听力会有所下降——这让玩家更容易实施潜行，从而放慢了遭遇战的节奏，给玩家留出更多观察局势与制定计划的机会。因此，针对处于某一特定行为状态下的某一特定角色类型，逻辑声音的基础半径会乘上一个可调优的系数（tunable value），由此得出该角色实际能够听见这一声音的有效半径。

> Similar to actual audio, logical sounds are partially occluded by walls and obstacles. This was done to prevent the characters from hearing through walls as well as to reinforce the player’s natural tendency to keep obstacles between them and the Infected. Each time a logic sound event is broadcast, rays are cast from each character within the sound radius to the source of the sound to determine the level of occlusion. The logical sound is broadcast to all characters in range that are not completely occluded.

与真实的声学物理类似，逻辑声音也会被墙壁和障碍物部分遮挡。这样设计既是为了防止角色出现“隔墙听音”的穿帮现象，也是为了强化玩家下意识地在自己与感染者之间利用掩体阻隔的自然直觉。每当广播一个逻辑声音事件时，系统都会从声音半径内的每一个角色向声源发射射线（ray-cast），以判定遮挡程度；最终，该逻辑声音只会传达给范围内那些未被完全遮挡的角色。

> In order to further differentiate the Infected from the Hunters, we wanted them to be more difficult to approach stealthily. It is a common video game trope to communicate stealthy movement to the player via crouch animations: when crouching, the player can approach another character from behind without being discovered. In *The Last of Us*, this was true of Hunters, but approaching the Infected with impunity while crouched made them feel considerably less dangerous. Our solution was to scale the broadcast radius of logical movement sounds with the speed of the player. This allows approaching the Infected more quickly from farther away but requires moving more slowly at melee range. To communicate this to the player, the Infected enter an agitated state when they start to hear noise, which gives the player a chance to respond before being discovered.

为了进一步拉开感染者与猎人的体验差异，我们希望感染者更难被玩家潜行贴近。在电子游戏中，有一个司空见惯的设计惯例（trope）：通过蹲伏动画向玩家传达“潜行移动”状态——只要蹲着走，玩家就能从背后悄无声息地摸到敌人身边而不被发现。在《最后生还者》里，这套规则对人类猎人依然适用；但如果玩家只要蹲下就能肆无忌惮地贴近感染者，就会让感染者的危险感大打折扣。我们的解决方案是：**让移动所产生的逻辑声音广播半径随玩家的实际移动速度动态缩放**。这样一来，玩家在距离较远时可以用较快的蹲姿速度靠近感染者，但一旦进入近战范围，就必须把移动速度放得极慢才行。为了将这一机制清晰地传达给玩家，感染者在刚开始听到细微声响时会先进入一种**躁动状态（agitated state）**，从而在彻底暴露之前给玩家留出及时反应的余地。

> This raises an important point. Communicating the intent of the characters to the player is vital. We rejected some game features simply because they could not be communicated well. For example, Clickers make a barking sound that is an ornamental remnant of a more ambitious design. We originally wanted them to use a type of echolocation to build a local model of the environment (similar to how bats hunt and navigate). Each time that they barked, we would update their mental model of the local area by turning their vision on momentarily. This gave the character a sensory snapshot of threats in the world, but it did not communicate well and confused players that were *seen* by a blind character. We considered giving the bark a visual effect like a ripple of distortion washing over the environment but ultimately decided that this seemed too unrealistic. In the end, we abandoned this approach because it was complex and difficult to convey to the player.

这就引出了一个至关重要的原则：**向玩家清晰传达角色的意图是生死攸关的。** 有些游戏特性被我们忍痛砍掉，纯粹就是因为它们无法向玩家很好地传达清楚。举个例子，循声者（Clickers）会发出一种嘶吼咔哒声（barking sound），这其实是一个早期更具野心的设计方案留下来的装饰性遗迹。我们最初设想让它们利用一种真正的回声定位来构建局部环境模型（类似于蝙蝠捕猎与导航的原理）：每当它们发出一声嘶吼时，我们就在后台短暂地开启一下它们的视觉，以此更新它们脑海中的局部区域心智模型。这套机制虽然赋予了角色对世界中威胁目标的“感官快照”，但它的传达效果却非常糟糕，玩家们被一个明明设定为“瞎子”的角色*看见*时全都一头雾水。我们也曾考虑过给嘶吼加上一种类似扭曲波纹扫过周围环境的视觉特效，但最终觉得那样看起来太不真实、太出戏了。归根结底，我们放弃了这一方案，因为它既复杂又难以向玩家直观地传达。

#### 33.2.2 Distractions ｜ 33.2.2 干扰与诱饵机制

> When Hunters see the beam of a flashlight or are hit by a brick, they can infer that somebody is nearby. The Infected lack this insight and react only to the stimulus itself. For example, they are drawn to the sound of a thrown object landing rather than deducing the existence of the character that threw it. This response empowered the player to manipulate the Infected and made bricks and bottles as valuable as any weapon.

当人类猎人看到手电筒的光束或者被飞来的砖头砸中时，他们能够推断出附近藏着人。而感染者缺乏这种推理洞察力，它们只会对刺激源本身做出本能反应。例如，它们会被投掷物落地发出的声响吸引过去，而不会反推出投掷该物体的角色的存在。这种反应机制赋予了玩家操纵摆布感染者的能力，也让随处可见的砖头和空瓶子变得与任何枪械武器一样极具战术价值。

> This response was consistent with their instinctive behavior but it trivialized some encounters. This was particularly problematic when the player used a Molotov cocktail. The sound of the breaking bottle would attract all nearby Infected who would follow each other into the flames, become engulfed, and die. This was entertaining, but much too easy. We solved this by limiting the number of characters that could be affected by the flames. Molotov cocktails are expensive to craft and should be very effective, but not so effective that they take the challenge out of the game.

虽然这种反应完全契合感染者的本能行为逻辑，但它却让某些遭遇战变得过于儿戏。当玩家使用燃烧瓶（Molotov cocktail）时，这个问题尤为突出：玻璃瓶碎裂的声响会把附近所有的感染者统统吸引过来，它们会前赴后继地跟着踏入火海、被烈焰吞噬并活活烧死。这一幕固然很欢乐，但也未免太容易了。为了解决这个问题，我们对同一团火焰所能影响的角色数量设置了上限。燃烧瓶的合成成本很高，理应具备强大的杀伤力，但绝不能强大到彻底抹杀游戏的挑战性。

> *The Last of Us* also allows players to create smoke bombs, which are used to break line of sight and mask the movement of the player. In principle, these should be ineffective against the Infected because they rely so heavily on their hearing, but again, that would take the fun out of the game. Instead, we had them occlude hearing as well as vision. Thus, after being attracted by the detonation of a smoke bomb, the Infected enter the cloud and become essentially blind and deaf. The player is rewarded with the opportunity to flee or to move among the distracted Infected strangling Runners and dispatching Clickers with shivs.

《最后生还者》还允许玩家制作烟雾弹，用来阻断视线并掩护玩家的行动。从严格的原理上讲，烟雾弹对感染者应该毫无作用才对，因为感染者高度依赖的是听觉；但同样地，如果真按常理做成无效，就会剥夺游戏的乐趣。相反，我们让烟雾弹在遮蔽视觉的同时也一并遮蔽听觉。如此一来，当感染者被烟雾弹起爆的声响吸引过来、一头扎进烟雾云团之后，就实质上变成了既瞎又聋的状态。玩家由此获得了丰厚的战术回报：既可以趁乱全身而退，也可以穿梭在晕头转向的感染者群中，徒手勒死跑者、并用弹簧刀（shivs）干净利落地处决循声者。

---

### 33.3 AI System ｜ 33.3 AI 系统架构

> Our AI system makes a distinction between the high-level decision logic (*skills*) that decides what the character should do and the low-level capabilities (*behaviors*) that implement those decisions. This separation allows characters with different high-level skills to reuse the same low-level behaviors. For example, movement is encapsulated in the *move-to* behavior that is invoked by many different skills. Furthermore, in this behavior, the decision of where to go is independent of how the character decides to get there. One character may use the *move-to* behavior to move stealthily in the shadows, while another charges forward.

我们的 AI 系统在决定角色“该做什么”的高层决策逻辑——**技能（*skills*）**，与负责落地执行这些决策的底层能力——**行为（*behaviors*）**之间，划定了清晰的职责界限。这种分离设计使得拥有不同高层技能的角色能够广泛复用同一批底层行为。例如，移动能力被封装在 `*move-to*`（移动到目标）行为中，供各式各样的高层技能调用；不仅如此，在该行为内部，“决定去哪里”与“角色决定如何到达那里”也是相互独立的——一个角色可以调用 `*move-to*` 行为在阴影中鬼祟潜行，而另一个角色则可以调用它发起勇猛冲锋。

> Skills decide what to do based on the motivations and capabilities of the character, as well as the current state of the environment. They answer questions like *Do I want to attack, hide, or flee?* and *What is the best place for me to be?* Once a decision is made, behaviors are invoked to implement it. For example, if movement is required, the skill may invoke the *move-to* behavior and then wait for it to succeed or fail.

**技能（Skills）**根据角色的动机、自身能力以及当前的环境状态来决定下一步做什么。它们负责回答诸如 *“我是想进攻、躲藏还是逃跑？”* 以及 *“对我而言眼下最佳的位置在哪里？”* 之类的问题。一旦做出决策，技能就会调用相应的底层行为去加以实现。例如，如果需要移动，高层技能便会调用 `*move-to*` 行为，然后等待它返回成功或失败的结果。

> The *move-to* behavior attempts to reach the destination using whatever capabilities are available to it. It answers questions like *Which route should I take?* and *Which animations should I play?* It generates paths, avoids obstacles, selects animations to traverse the environment, and ultimately reports the results to the parent skill.

而 `*move-to*` 行为则会动用角色所具备的一切运动能力，设法抵达目的地。它负责回答诸如 *“我该走哪条路线？”* 以及 *“我该播放哪些动画？”* 之类的问题。它负责生成寻路路径、避开障碍物、挑选跨越地形环境的动作动画，并最终将执行结果汇报给父级技能（parent skill）。

#### 33.3.1 Philosophy ｜ 33.3.1 设计哲学

> As a general rule, characters don’t need complex high-level decision-making logic in order to be believable and compelling and to give the illusion of intelligence. What they need is to appear grounded by reacting to and interacting with the world around them in believable ways. Of course, they also need to avoid doing stupid things. Characters in *The Last of Us* can see and hear threats and distractions, they can navigate by climbing over obstacles and jumping gaps, they can look around corners, they can respond to fire, and they can search for prey. By building a rich set of behaviors that allow characters to interact with the world and picking appropriate behaviors even in fairly simple ways, we create characters that draw the player into the drama of the moment, which sell the story and make the experience meaningful.

作为一条普遍规律，游戏角色并不需要多么复杂的高层决策逻辑，就能显得真实可信、引人入胜并营造出拥有智能的幻觉。它们真正需要的，是通过以令人信服的方式对周围世界做出反应并与之互动，从而展现出“脚踏实地的融入感（grounded）”；当然，它们还必须避免做出愚蠢的穿帮举动。在《最后生还者》中，角色能够看见和听见威胁与干扰，能够通过翻越障碍物和跨越裂隙来寻路导航，能够探头观察拐角，能够对烈火做出反应，还能够搜寻猎物。通过构建一套允许角色与世界深度互动的丰富底层行为库，哪怕高层挑选这些行为的方式相当简单直接，我们依然能塑造出把玩家深深拽入当下戏剧张力之中的鲜活角色——正是它们撑起了故事的说服力，并赋予了整段游戏体验深刻的意义。

> In order to be able to reuse skills as widely as possible, we needed to keep them flexible but well encapsulated and decoupled, so that each skill could be adjusted to fit its particular use without affecting other skills. This was very valuable in the late stages of development. Features changed quickly, and it was important to be able to insulate the rest of the code from unstable prototypes. Our modular approach also made it easy to completely remove any failed experiments without fear of leaving any remnants behind. This allowed us to experiment with major changes to the AI right up to the end of the project. For example, Stalkers were conceived of and implemented only a few months before the game shipped.

为了尽可能广泛地复用各项技能，我们需要在保持它们灵活性的同时做到良好的封装与解耦，从而确保针对特定用途调整某一项技能时不会牵连到其他技能。这一点在项目开发的后期阶段价值连城：当时功能需求变化极快，能否将代码库的其余部分与尚不稳定的实验原型隔离开来显得至关重要。模块化的架构还让我们能够轻而易举地将任何失败的实验尝试彻底移除，完全不必担心在代码里留下任何残余垃圾。正是这种底气，允许我们一直到项目临近收尾前夕，仍敢于对 AI 进行大刀阔斧的改动尝试——例如，潜行者（Stalkers）这一整个新兵种，就是在距离游戏正式发售仅剩短短几个月时才构思出来并落地实现的。

#### 33.3.2 Data-Driven Design ｜ 33.3.2 数据驱动设计

> One key to keeping the code general was to never refer to any of the character types in code, but instead to specify sets of characteristics that define each type of character. All of the Infected character types share a single C++ class and are differentiated only by the set of skills and the values of the tuning variables in their data files. For example, the code refers to the *vision type* of the character instead of testing if the character is a Runner or a Clicker. This may sound like a minor distinction, but it is central to our efforts to keep the code general. Rather than spreading the character definitions as conditional checks throughout the code, it centralizes them in tunable data. This gives designers control over character variations, rather than requiring them to request changes from the AI team, which would slow their iteration times considerably. Furthermore, when adding a new type of Infected or changing an existing type in a fundamental way, there is no need to hunt down all of the places in the code that refer to the character. There aren’t any! Just add or remove skills, behaviors, and tuning variables, and everything is kept modular and flexible.

保持代码通用性的一大关键秘诀，是**绝不在代码中直接引用任何具体的角色类型**，而是改用一组组特征属性（characteristics）来定义每一种角色。所有的感染者角色类型在底层都共享同一个 C++ 类，彼此之间仅靠各自数据文件中配置的技能集合（set of skills）与调优变量（tuning variables）数值来加以区分。举个例子，代码中读取的是角色的*视觉类型（vision type）*，而不是去判断“这个角色究竟是跑者还是循声者”。这听起来似乎只是微不足道的差别，但它却是我们维持代码通用性的核心支柱。它没有把角色定义拆碎成散落在代码各处的条件分支判断，而是将它们集中收拢到了可调优的数据配置当中。这把控制角色变种表现的主动权直接交到了设计师手中，省去了他们每次微调都得向 AI 编程团队提需求改代码、从而严重拖慢迭代速度的麻烦。更妙的是，每当需要新增一种感染者类型，或者对现有类型做颠覆性改造时，根本不需要去代码库里大海捞针般搜寻引用了该角色的所有地方——**因为代码里压根儿就没有半处引用！** 只需增删技能、行为和调优变量即可，整个系统始终保持着高度的模块化与灵活性。

> This approach requires constant vigilance. There were many occasions when we were tempted to add a check for a specific character type for *just one thing*. Unfortunately, that *one thing* tends to proliferate as code is extended and reused, or as features are added, or just for convenience when testing. The lesson here is to stay true to your design principles because that consistency will pay off in terms of stability and ease of implementing new features.

贯彻这种架构方法需要时刻保持高度警惕。在开发过程中，有无数个瞬间我们都曾动过念头，想*“就为了这一件小事”*在代码里加一句针对特定角色类型的判断。不幸的是，随着代码的扩展与复用、新功能的不断叠加，或者仅仅是为了测试时图个方便，那*“唯一一处破例”*往往会像野草一样疯狂蔓延开来。这里的经验教训是：**务必坚守你的架构设计原则**，因为这份始终如一的克制，终将在系统稳定性以及开发新功能的便捷度上给你带来丰厚的回报。

> An additional benefit became clear when we added the difficulty levels to the game. Because of memory and performance restrictions, difficulty couldn’t be tuned by adding more characters to encounters. Keeping all of the character-specific data tunable made it straightforward to configure the difficulty settings for each character type individually. For each character type, designers modified the thresholds at which the Infected would respond to stimuli. For example, at lower difficulty settings, Clickers respond to nearby stimuli by turning and barking, whereas at higher difficulty settings, they are less forgiving and will often chase the player at the slightest provocation.

当我们为游戏添加不同难度等级时，数据驱动的另一项额外优势也清晰地凸显了出来。受限于主机内存与运行性能预算，我们无法靠往遭遇战里塞入更多敌人来提升难度。而将所有角色专属数据保持为可调优参数，使得针对每种角色类型单独配置不同难度下的表现变得轻而易举。设计师为每一种角色类型分别修改了感染者对环境刺激做出反应的阈值：例如，在较低难度下，循声者对附近的刺激反应仅仅是转过身去发出嘶吼警告；而在较高难度下，它们的容错率极低，哪怕面对最轻微的声响挑衅，也往往会毫不留情地直接追杀玩家。

#### 33.3.3 Implementation ｜ 33.3.3 具体实现机制

> The AI for a specific type of character is implemented as a set of skills that invoke a hierarchy of behaviors. Both skills and behaviors are implemented as straightforward finite-state machines. Skills tend to be tailored to specific character types, while behaviors are more widely reused. For example, Hunters and Infected characters do not share any skills but they share most of their behaviors.

某一特定类型角色的 AI，在实现上表现为调用一套行为层级树（hierarchy of behaviors）的一组技能（skills）。无论是技能还是行为，底层都采用直观简明的**有限状态机（finite-state machines，FSM）**来实现。其中，技能往往是针对特定角色类型量身定制的，而底层行为则得到了更广泛的跨兵种复用——例如，人类猎人与感染者之间**不共享任何一项高层技能**，但他们却**共享了绝大部分底层行为**。

> Each type of character maintains a prioritized list of skills. These are tested one at a time from highest to lowest priority to determine if they are valid to run. Testing stops when a valid skill is found. The last skill in the list must always be valid or the character could get into an uncontrolled state and become unresponsive, freeze, walk into a wall, or otherwise look stupid. Skills run until they are completed or are interrupted by a higher priority skill.

每种类型的角色都维护着一份按优先级排序的技能列表。系统会按优先级从高到低逐个测试这些技能，判断它们当前是否满足运行条件；一旦找到第一个合法有效的技能，测试即刻停止。**列表中的最后一项兜底技能必须永远保持合法有效**，否则角色就有可能跌入失控状态，变得毫无反应、原地僵死、径直撞墙，或者展现出其他愚蠢的穿帮模样。选中的技能会一直运行下去，直到它自身执行完毕，或者被更高优先级的技能强行打断。

#### 33.3.4 Debugging ｜ 33.3.4 调试机制

> Maintaining the separation between skills and behaviors has another benefit. We can debug a character by replacing the skills with logic that drives the high-level decisions from a game controller. Of course, nonplayer characters take input differently than a player character. For example, they move to specific locations as opposed to taking directional input from a thumb stick. Conversely, they have controls that the player character doesn’t have. They can select from several demeanors (e.g., whether to appear aggressive or relaxed), they have numerous gestures for communication, they have to select look and aim points, and they have a rich set of behaviors to choose from. There are far more inputs available to nonplayer characters than there are buttons on a controller!

维持技能与行为之间的清晰解耦还带来了另一大好处：在调试某个角色时，我们可以把它的顶层技能替换掉，改用由游戏手柄直接驱动高层决策的调试逻辑。当然，非玩家角色（NPC）接收输入的方式与玩家操控的主角截然不同——举例来说，NPC 是向着某个具体坐标位置移动，而不是直接读取手柄摇杆的方向输入。反过来，NPC 还拥有许多玩家角色所没有的控制维度：它们可以在多种神态举止（demeanors，比如表现得极具侵略性还是放松悠闲）之间切换，拥有大量用于沟通交流的手势动作，必须指定注视点（look points）与瞄准点（aim points），还有一整套丰富的底层行为可供挑选。非玩家角色可用的输入选项，远远超出了一个游戏手柄上的按键总数！

> To support all of these inputs, an on-screen menu appears when a character is selected for debugging. From here, we can put the character into the desired state, select the desired behavior, and use a cursor to select a destination. We also have convenience options to teleport the character and repeat the last move command, making it much easier to refine animations and behaviors without needing to rely on waiting for the skills to use them.

为了支持所有这些丰富的输入维度，当某个角色被选中进入调试模式时，屏幕上会弹出一套专属调试菜单。通过这个菜单，我们可以将角色直接置入期望的状态、选定想要测试的底层行为，并用屏幕光标直接点选移动目的地。此外，我们还提供了“一键瞬移角色”和“重复上一条移动指令”等便捷选项，这使得打磨动画与底层行为变得无比轻松高效，再也不必苦苦等待高层技能在游戏运行中碰巧触发它们了。

---

### 33.4 Skills and Behaviors ｜ 33.4 技能与行为详解

> Table 33.2 contains the skills used by each type of Infected, sorted by priority. Priorities specify which skills should be allowed to interrupt each other. For example, the *chase* skill is allowed to interrupt the *search* skill but can be interrupted by the *on-fire* skill. The *wander* skill is the fallback for all types of Infected and is always valid. Conceptually, if the Infected aren’t busy doing anything else, they’ll be wandering around their environment.

表 33.2 列出了每种感染者所使用的全部技能，并按优先级从高到低排列。优先级规定了哪些技能被允许相互打断：例如，`*chase*`（追击）技能可以打断 `*search*`（搜索）技能，而它自身又可以被 `*on-fire*`（着火）技能打断。`*wander*`（游荡）技能是所有感染者类型的兜底技能，且永远合法有效。从概念上讲，只要感染者没有忙着干别的事情，它们就会在周围环境中四处游荡。

**Table 33.2 Prioritized Skills for Infected Character Types ｜ 表 33.2 各类感染者角色的技能优先级列表（由高到低）**

| 优先级序位 | Runner（跑者） | Stalker（潜行者） | Clicker（循声者） | Bloater（巨无霸） |
| :---: | :--- | :--- | :--- | :--- |
| **1（最高）** | On-fire（着火） | On-fire（着火） | On-fire（着火） | On-fire（着火） |
| **2** | Chase（追击） | Ambush（伏击） | Chase（追击） | Throw（投掷） |
| **3** | Search（搜索） | Sleep（睡眠） | Search（搜索） | Chase（追击） |
| **4** | Follow（跟随） | Wander（游荡） | Follow（跟随） | Search（搜索） |
| **5** | Sleep（睡眠） | — | Sleep（睡眠） | Follow（跟随） |
| **6** | Wander（游荡） | — | Wander（游荡） | Sleep（睡眠） |
| **7（兜底）** | — | — | — | Wander（游荡） |

> Our goal was to share as much of the AI between the Infected characters as possible so that new character types could be added easily. When development started, it was unknown how many character variations there would be or how they would behave. We experimented with different types of game play and a variety of character types. Each variation went through several iterations before it showed promise and was kept for further refinement or until the potential was exhausted and it was cut. As a result, most of the skills are shared by all Infected character types. Only two skills are used by a single character type: the *ambush* skill used by the Stalker and the *throw* skill used by the Bloater. The Infected spend most of their time in the *wander* and *chase* skills. Similarly, most of these skills invoke behaviors that are also used by the Hunters. There are only two behaviors that are unique to the Infected: the *infected-canvass* behavior and the *infected-listen* behavior.

我们的目标是尽可能在各类感染者角色之间共享更多的 AI 逻辑，以便能够轻松添加新的角色变种。在开发刚起步时，谁也不知道最终会有多少种角色变体，也不清楚它们具体会如何行动。我们尝试了不同类型的玩法和各式各样的角色原型；每一种变体都要经历好几轮迭代，要么展现出潜质并被保留下来继续打磨，要么在潜力耗尽后被直接砍掉。最终沉淀下来的结果是：绝大多数技能都由所有感染者角色类型共享，只有两项技能是由单一角色类型独占的——即潜行者使用的 `*ambush*`（伏击）技能，以及巨无霸使用的 `*throw*`（投掷）技能。在实际游戏里，感染者绝大部分时间都处于 `*wander*`（游荡）和 `*chase*`（追击）这两项技能之中。同样地，这些技能所调用的大多数底层行为也与人类猎人共享；完全属于感染者独有的底层行为只有两个：`*infected-canvass*`（感染者排查）行为与 `*infected-listen*`（感染者倾听）行为。

#### 33.4.1 Search Skill ｜ 33.4.1 搜索技能（Search Skill）

> Hunters have a complex search skill that enables them to uncover all hidden locations in an encounter in a coordinated way. The Infected, on the other hand, are not particularly well organized or thorough, so an Infected-specific search skill was needed. The *search* skill becomes valid to run when an Infected loses track of the player during a chase. The search is not exhaustive; they eventually lose interest and resume wandering around. The intent of the skill is to keep the player moving as the character explores nearby hiding places.

人类猎人拥有一套复杂的搜索技能，能够相互配合、系统性地排查掉遭遇战区域内所有的隐蔽角落。相比之下，感染者既没有严密的组织性，行事也并不彻底，因此我们需要一套专为感染者定制的搜索技能。当感染者在追击途中跟丢玩家时，`*search*`（搜索）技能便满足条件开始运行。这种搜索并非穷尽式的——它们最终会失去兴趣，重新恢复四处游荡的状态。该技能的核心设计意图，是在感染者排查附近藏身处的过程中持续逼迫玩家移动，不让玩家安逸地原地龟缩。

> Hiding places are polygons on the navigation mesh that are not visible from other parts of the navigation mesh. When the search begins, a graph of *search points* is generated that reveal hiding places. A search point is added at the center of the polygon containing the last known location of the target entity. A breadth-first traversal visits neighboring polygons until line of sight to the search point is broken. A new search point is added at the center of the parent polygon (i.e., the last polygon with line of sight to the previous search point). This process continues until the entire search area is visited or a fixed number of search points have been added. The result is a graph of points with visibility to each other and to all of the hiding places around them.

所谓的“藏身处（hiding places）”，是指导航网格（navigation mesh）上那些无法从导航网格其他区域直接望见的多边形。当搜索开始时，系统会生成一张能够揭露这些藏身处的**搜索点（*search points*）**连通图：首先，在包含目标实体最后已知位置的多边形中心添加第一个搜索点；随后，通过广度优先遍历（breadth-first traversal）依次访问相邻的多边形，直到当前多边形与该搜索点之间的视线（line of sight）被阻断为止；此时，在父多边形（即最后一个仍与前一个搜索点保持视线连通的多边形）的中心添加一个新的搜索点。这一过程不断重复，直至遍历完整个搜索区域，或者已添加的搜索点达到固定数量上限。最终生成的便是一张节点间彼此通视、并且能将周围所有藏身盲区尽收眼底的搜索图。

> Points are selected on the search graph based on the predicted location of the player [Straatman 06]. This has the effect of propagating desirable search points over time, which the Infected explore in a natural-looking search pattern, and puts pressure on players who tend to stay put. When an Infected reaches a search point, it briefly investigates before moving on.

系统会根据对玩家位置的预测 [Straatman 06] 在这张搜索图上挑选目标点。这一机制产生了让高价值搜索点随时间推移向外自然扩散的效果：感染者会以一种看起来非常自然的搜索路径逐点探索，并对那些倾向于呆在原地不动的玩家持续施加心理压迫。每当感染者抵达一个搜索点时，都会先进行短暂的近距排查，随后再前往下一个点。

> When investigating, we wanted the Infected to appear to move around frantically and cover as much of the immediate area as possible without looking planned or methodical. Also, since search points can be generated anywhere on the navigation mesh, the area to search could be an arbitrary shape and size and may contain obstacles like debris or furniture. The *infected-canvass* behavior was designed to meet these requirements. It works as follows (and is illustrated in Figure 33.1):

在进行近距排查时，我们希望感染者表现得四处狂乱走动，在尽可能覆盖眼前大片区域的同时，绝不能显得有计划或有条理。此外，由于搜索点可能生成在导航网格上的任何位置，待排查的区域可能呈现出任意形状与大小，且内部可能散布着废墟瓦砾或家具之类的障碍物。`*infected-canvass*`（感染者排查）行为正是为了满足这些严苛需求而设计的。它的具体工作流程如下（并如图 33.1 所示）：

> 1. A logical grid is placed over the area covered by the *canvass radius* and centered on the Infected.
> 2. Obstacles and the area outside of the canvass radius are marked as *seen*, leaving an area of cells that need to be checked.
> 3. The invoking skill provides the behavior with a collection of animations that it can use. We determine the location and orientation that the character will have at the end of each of these animations.
> 4. The number of *unseen* cells in a sensory wedge in front of the character is counted for each animation. The wedge need not match the area covered by the actual senses. A larger wedge gives more coverage for a faster search and a smaller wedge gives a more thorough search.
> 5. Animations that result in more *unseen* cells are more desirable. Animations that were played recently are less desirable. The most desirable animation is played, moving the character.
> 6. When the animation has completed, the cells in the sensory wedge are marked *seen* and the process repeats at the new location from step 3.

1. 以感染者当前位置为中心，在*排查半径（canvass radius）*所覆盖的区域上铺设一层二维逻辑网格。
2. 将障碍物占据的区域以及排查半径圆外的区域统一标记为*已看（seen）*，从而只留下一片需要排查的待检单元格区域。
3. 调用该行为的上层技能会向其提供一组可用的动画集合；我们推算出每段候选动画播放结束时，角色将会处于怎样的终点位置与朝向。
4. 针对每一段动画，统计角色终点正前方一个“感知扇形（sensory wedge）”区域内所包含的*未看（unseen）*单元格数量。这个扇形不必与角色真实感官所覆盖的范围完全一致：较大的扇形单次覆盖面更广，能带来更快速的搜索；较小的扇形则会带来更细致彻底的搜索。
5. 能够覆盖更多*未看（unseen）*单元格的动画期望得分更高；而近期刚刚播放过的动画期望得分则会降低。最终系统选出期望度最高的那段动画进行播放，并随之驱动角色移动。
6. 当该段动画播放完毕后，将上述感知扇形内的所有单元格标记为*已看（seen）*，接着在新的位置上从第 3 步开始重复整个流程。

![Figure 33.1: Selecting an animation in the infected-canvass behavior near an obstacle.](../images/08-fig33-1.png)
*图 33.1：在靠近障碍物的情况下，`infected-canvass`（感染者排查）行为挑选动画的六步过程图解。（读图指南：**子图 1** 以中心黑色三角代表的感染者为圆心、按排查半径铺设逻辑网格，左上角灰色长方形为障碍物；**子图 2** 将障碍物覆盖格及圆外格全部涂灰标为 `seen`，圆内白色格为待查 `unseen`；**子图 3** 预演两段候选动画的移动轨迹与终点位姿 [灰色三角]；**子图 4** 统计两个终点正前方打点感知扇形内的 `unseen` 白格数——上方短距离动画覆盖 `10` 格，下方较大幅度绕行动画覆盖 `18` 格；**子图 5** 择优播放覆盖 `18` 格的动画驱动感染者移至新位置；**子图 6** 动画结束将该扇形扫过的 `18` 个格子全部涂灰更新为 `seen`，随后在此新位置进入下一轮循环。）*

> The *Infected-canvass* behavior never explicitly selects the direction the character moves—it is based solely on the available animations. This made the code much simpler and animators were not restricted to producing animations in a fixed number of directions, which gave them the freedom to create a larger variety of expressive performances. Designers had control over the canvass radius and how long the character continues to canvass. For variety, the behavior includes sets of animations that move the character both near and far. In a small area, the character uses the *near* set of animations and turns quickly to look in all directions in an unpredictable (and seemingly random) order. In larger areas, the *far* set of animations are added to the mix, resulting in the character moving across the canvass area in short and long bursts. The process is not exhaustive, but it is convincingly frantic, it looks organic, and it is very flexible. The behavior was used by several other Infected skills in addition to the *search* skill.

`*Infected-canvass*` 行为**从来不会显式地去计算或选择角色的移动方向**——角色怎么走，完全取决于当前有哪些可用动画。这一思路让代码变得异常简洁，同时也解放了动画师：他们不再受限于必须按固定的几个方向去制作对齐动画，从而拥有了充分的创作自由，去设计种类更丰富、极具表现力的肢体表演。游戏设计师则可以自由控制排查半径的大小以及角色持续排查的时长。为了进一步丰富变化，该行为包含了能让角色近距离移动和远距离移动的不同动画集：在狭窄空间内，角色只使用*近距（near）*动画集，以难以预测（且看似随机）的顺序快速转身朝各个方向张望；而在较开阔的区域内，*远距（far）*动画集也会被混入候选池中，使角色以长短交错的爆发式冲刺横穿整个排查区域。这一过程虽然并非滴水不漏的穷尽搜索，但那种狂乱急促的劲头极具说服力，看起来浑然天成、充满生物感，而且拥有极高的灵活性。除了 `*search*` 技能之外，感染者的其他好几项技能也都复用了这一底层行为。

#### 33.4.2 Chase Skill ｜ 33.4.2 追击技能（Chase Skill）

> Most of the Infected have almost trivially simple combat tactics: when an entity is sensed, they get to it as fast as possible and attack it. This is done by the *chase* skill.

绝大多数感染者的战斗战术都简单直白到了极点：一旦感知到某个目标实体，就以最快速度冲到它面前发动攻击。这一过程正是由 `*chase*`（追击）技能负责完成的。

> When an entity is first encountered, the Infected turns toward the stimulus and screams to alert the player that they have been discovered. The *chase* skill does this by invoking the *surprise* behavior that selects from a set of animations that orient the character in the appropriate direction.

当首次遭遇目标实体时，感染者会猛地转向刺激源并发出凄厉尖叫，以此警示玩家“你已经被发现了”。`*chase*` 技能通过调用 `*surprise*`（惊觉）行为来实现这一表现——该行为会从一组转身动画中挑选出能将角色自然朝向目标方向的那一段来播放。

> Next, the *chase* skill invokes the *move-to* behavior, which provides an interface to the navigation system and is responsible for moving the character to a location or entity. As the entity moves through the environment, the *move-to* behavior continuously updates the path, leaving the parent skill to simply monitor for success or failure. This is one of the key advantages of the modular behavior system—it allows us to keep the high-level logic in the skills very simple.

紧接着，`*chase*` 技能会调用 `*move-to*`（移动至目标）行为。该行为提供了对接导航系统的统一接口，全权负责将角色移动到指定坐标或动态实体身旁。随着目标实体在环境中不断移动，`*move-to*` 行为会持续动态更新寻路路径，而父级技能只需要轻松监控该行为最终返回成功还是失败即可。这正是模块化行为系统最核心的优势之一——它让我们能够将顶层技能中的决策逻辑维持得极其简单纯粹。

> During the chase, the character will occasionally pause to reorient, giving the player more opportunity to hide or prepare an attack. Instead of simply pausing movement, the *infected-canvass* behavior is used for a very short duration in a small area and with a special set of animations, which gives the Infected the appearance of frantically trying to reacquire the player during the chase.

在追击过程中，感染者偶尔会短暂顿步以重新调整朝向，这为玩家留出了更多趁机躲藏或蓄力反击的喘息窗口。但我们并没有让它呆板地停下脚步，而是调用了 `*infected-canvass*` 行为，让它在极短的时间、极小的区域内运行一套专属动画集合——这赋予了感染者在追杀中途依然狂乱焦躁地试图重新锁定玩家的逼真表现。

#### 33.4.3 Follow Skill ｜ 33.4.3 跟随技能（Follow Skill）

> Unlike Hunters, the Infected do not communicate with one another. They share no information anywhere in the code. This is consistent with the idea that they are not intelligent and only respond instinctively to the stimuli in their environment. Consequently, if an Infected senses the player and starts to chase, any nearby Infected that do not directly sense the player are oblivious. Although this makes sense, in practice it made the Infected seem a bit too insensitive to their environment.

与人类猎人不同，感染者彼此之间没有任何沟通交流。在代码的任何角落里，它们都不会共享半点信息。这完美契合了“它们毫无心智、仅靠本能对环境刺激做出反应”的世界观设定。然而这也带来了一个直接后果：如果某只感染者感知到了玩家并开始追击，周围任何没有直接感知到玩家的同类都会对此浑然不觉。虽然从逻辑设定上讲这完全说得通，但在实际游玩体验中，这却让感染者显得对周围环境的剧变有些过于麻木迟钝了。

> As an alternative, we added the *follow* skill, which allows one character to follow another that is chasing something. The following character does not receive any information about the entity being chased; it just has the compulsion to follow along. Conceptually, the Infected seek the opportunity to claim the unknown prey for themselves. As a result, when an Infected is alerted and starts chasing the player, it may pick up others along the way, but as the player expects, the alerted character will be the first to arrive.

作为替代解决方案，我们新增了 `*follow*`（跟随）技能，允许一只感染者跟随另一只正在追逐某物的同类。处于跟随状态的感染者**并不会接收到关于被追逐目标实体的任何信息**；它纯粹只是出于一种本能冲动而盲目跟上。从概念设定上讲，感染者是在试图寻找机会将那未知的猎物抢归己有。如此一来，当某只感染者被惊动并开始追杀玩家时，它可能会在沿途像滚雪球一样把其他同类也捎带上；但正如玩家直觉所预期的那样，最先被惊动的那只感染者，一定会第一个冲到玩家面前。

#### 33.4.4 Ambush Skill ｜ 33.4.4 伏击技能（Ambush Skill）

> The *ambush* skill is a combat skill used by Stalkers that replaces the *chase* skill used by all of the other Infected types. It was created late in the development of the game while experimenting with different character types. The character types we had were solid but we wanted more variety. We experimented with a light-sensitive character that the player could hold at bay with a flashlight. This showed promise but when the characters reacted quickly, they didn’t feel dangerous, and when they reacted more slowly, the flashlight didn’t feel effective. After a few iterations, we decided to take advantage of the dark in a different way. The idea was to have the character move from cover to cover, providing only glimpses to the player in dark environments. They would lay in wait until the player wandered too close, then attack and run back into cover. This simple concept proved very effective at heightening the sense of horror. In encounters with Stalkers, the player naturally became more defensive and approached each corner with caution. Keeping the Infected out of sight also served to hide the number of characters in the encounter, which made tracking down the last Stalker as tense as the first.

`*ambush*`（伏击）技能是潜行者（Stalkers）专属的战斗技能，用来替代所有其他感染者类型所使用的 `*chase*` 技能。它是在游戏开发后期探索不同角色变种的过程中诞生的。当时我们已有的几种感染者表现都很扎实，但我们渴望更丰富的战斗变化。我们最初尝试过一种对光线敏感的角色，让玩家可以用手电筒强光将它们逼退。这个点子起初颇具潜力，但实测却陷入了两难：当怪物对光照反应太快时，它们让人感觉毫无威胁；而当它们反应太慢时，又让人觉得手电筒根本不管用。经过几轮迭代后，我们决定换一种思路来利用黑暗环境：让这类角色在掩体与掩体之间快速穿梭转移，在昏暗的场景中只给玩家留下一闪而过的惊鸿鬼影；它们会静静潜伏等待，直到玩家在不知不觉中走得太近，便猛然扑出发动偷袭，得手后又迅速逃回掩体背后。事实证明，这个简单的概念在拉满恐怖氛围方面效果拔群！在与潜行者的遭遇战中，玩家会不由自主地转入高度防御姿态，小心翼翼地试探每一个拐角。让感染者隐匿在视线之外，还顺带起到了隐藏战区内怪物总数的妙用——这使得搜寻并干掉最后一只潜行者时的神经紧绷感，丝毫不亚于面对第一只的时候。

> *Ambush* is the only Infected-specific skill that uses cover. Cover locations are selected using a system that evaluates points in the environment based on how suitable they are to ambush the player or to retreat after an attack. This system is shared with the Hunters and will be described in more detail in the chapter describing their AI.

`*Ambush*` 是所有感染者专属技能中唯一会利用掩体（cover）的技能。掩体位置的挑选由一套战术评估系统完成，该系统会根据环境中的各个候选点究竟有多适合伏击玩家、或是有多适合在偷袭得手后撤退隐蔽来进行打分。这套掩体评估系统与人类猎人是共用的，并将在后续专门探讨猎人 AI 的章节中展开更详细的介绍。

#### 33.4.5 Throw Skill ｜ 33.4.5 投掷技能（Throw Skill）

> The Bloater is the only Infected character with a projectile attack. The fungus has swollen its body into a misshapen mass of armored plates and bulbous fungal growths. The Bloater rips these growths from various armored plates and throws them ahead of the moving player to produce a cloud of particles that briefly slow movement. The armor plates spawning these growths can be destroyed, and the *throw* skill plays animations that select from other plates until they are all destroyed and the Bloater dies. Until then, there is no limit to the number of growths a Bloater can throw, which prevents it from becoming less challenging as the encounter progresses.

巨无霸（Bloater）是唯一拥有远程投射物攻击能力的感染者角色。肆虐的真菌将它的躯体催生膨胀成了一团由厚重真菌甲片与球状肉瘤构成的畸形巨物。巨无霸会从身体各处的装甲板扯下这些真菌肉瘤，朝移动中的玩家前方预判投掷，炸开成一团能短暂迟缓玩家移动速度的孢子粒子云。生长这些肉瘤的真菌装甲板是可以被玩家打碎破坏的，而 `*throw*`（投掷）技能会自动播放从其余完好甲片上扯取肉瘤的对应动画，直到所有装甲板尽数被毁、巨无霸倒地毙命为止。在那之前，巨无霸能够投掷的肉瘤数量没有任何上限——这有效防止了随着战斗拖延、巨无霸因“弹药耗尽”而导致压迫感与挑战性下降。

#### 33.4.6 On-Fire Skill ｜ 33.4.6 着火技能（On-Fire Skill）

> It may be odd to consider reacting to being engulfed in flame as an AI skill because, unlike other skills, it doesn’t show intent and isn’t a conscious decision. However, the goal here is not so much to show the intent of the character as it is to allow it to react to its situation and to make it more believable and entertaining.

把“对全身被烈焰吞噬做出反应”视作一项 AI 技能，听起来或许有些怪异——因为与其他技能不同，着火挣扎并不体现角色的主观意图，也不是一种有意识的决策。然而，这里的设计目的本来就不在于展示角色意图，而在于让角色对自身所处的险境做出即时反应，从而使其表现得更加真实可信、更具观赏乐趣。

> The *on-fire* skill works by invoking the *infected-canvass* behavior briefly in a small area, with a custom set of animations. This causes the character to flail and dart around chaotically in an arbitrary environment without running into walls. It also provides emergent variation in the reaction because it combines several smaller reactions for the full effect. This is a great example of a case where we were able to reuse the same behavior with different contents (in this case, different animations) in order to achieve a very different, customized, and compelling result.

`*on-fire*`（着火）技能的底层实现方式，正是在一小片区域内短暂调用 `*infected-canvass*`（感染者排查）行为，并为其传入一套专门定制的痛苦挣扎动画集！这使得着火的角色能够在任意复杂地形环境中四处挥舞乱窜、陷入彻底的混乱，却**绝对不会蠢兮兮地撞到墙上**。同时，由于完整的燃烧表现是由好几段小型反应动画动态拼接而成的，它还自然涌现出了千变万化的受创演出效果。这是一个堪称典范的架构复用案例：我们仅仅是向同一个底层行为喂入了不同的内容资产（在这里就是换了一套动画），便收获了一种截然不同、高度定制化且极具视觉冲击力的惊艳效果。

#### 33.4.7 Wander Skill ｜ 33.4.7 游荡技能（Wander Skill）

> The *wander* skill is the lowest priority skill for all of the Infected character types. It is the fallback that is used when nothing else is valid to run. When the Infected are not agitated, they will move throughout the environment either randomly or in predictable patterns. The challenge was to do this in such a way that the player is forced to make tactical decisions about when to move, distract, or attack.

`*wander*`（游荡）技能在所有感染者角色类型的技能列表中都处于最低优先级，是当没有任何其他技能满足运行条件时启用的保底机制。当感染者未受到惊扰刺激时，它们便会以随机漫步或可预测的规律路线在场景中四处走动。这里的设计挑战在于：如何通过游荡路线的编排，迫使玩家必须围绕“何时推进、何时投掷诱饵引开、何时暴起发难”做出富有深度的战术抉择。

> Designers can specify whether the character wanders on a fixed route or randomly. Fixed routes require laying out a spline in the level editor and specifying environmental interactions at various points. These can be as simple as pausing and looking around or as complex as triggering a brief behavior (such as scavenging through debris) before returning to moving along the spline. Random wandering selects a random polygon on the navigation mesh as a destination. As the character moves, it keeps track of the polygons it visits. On arrival, it randomly selects a polygon that hasn’t been visited and continues to wander. This has the effect of covering a large area in an unpredictable way.

设计师可以指定角色是沿着固定路线巡逻还是随机游荡。**固定路线（fixed routes）**需要在关卡编辑器中铺设一条样条曲线（spline），并在沿途各个节点上配置环境交互动作——这些交互既可以简单到只是驻足环顾四周，也可以复杂到触发一段简短的行为（比如在废墟瓦砾中翻找扒拉），做完之后再回到样条线上继续前进。**随机游荡（random wandering）**则会在导航网格上随机挑选一个多边形作为目的地；在角色移动过程中，它会持续记录自己已经访问过的所有多边形；每当抵达目的地后，它就会从尚未访问过的多边形中随机挑选一个新目标并继续游荡。这种机制能够以不可预测的轨迹覆盖大片活动区域。

> Both types of wandering have their uses. A fixed route is predictable, which makes it useful for crafting stealth encounters where the player is encouraged to deduce the pattern and avoid it. Random movement is useful for covering a large area in unpredictable ways, offering the player a different challenge. In practice, fixed routes are used for the initial setup of an encounter, and random movement is used after leaving combat when the character may be far away from the original route.

这两种游荡模式各有各的用武之地：固定路线具有可预测性，非常适合用来精心编排潜行关卡，鼓励玩家观察摸清敌人的巡逻规律并巧妙绕开；随机移动则擅长以难以捉摸的方式覆盖大面积区域，给玩家带来截然不同的应对挑战。在实际关卡设计中，**固定路线通常用于遭遇战开局时的初始布阵；而当感染者进入战斗又脱离战斗后——此时角色往往早已远离了最初的巡逻路线——系统便会切换为随机游荡模式**。

#### 33.4.8 Sleep Skill ｜ 33.4.8 睡眠技能（Sleep Skill）

> Designers can configure the Infected to sleep when idle instead of using the *wander* skill. This is an idle state that greatly reduces the sensitivity of the senses, giving the player the opportunity to avoid, distract, or dispatch the character more easily. This skill was also useful for creating sentries at choke points throughout the game, since sleeping Infected stay where they are placed.

设计师还可以将感染者配置为在空闲时进入睡眠，而不是运行 `*wander*` 游荡技能。这是一种会大幅降低感官灵敏度的待机状态，让玩家有机会更轻松地绕开、引诱或悄然解决掉该角色。同时，由于沉睡的感染者会老老实实地呆在摆放它们的原地不动，这项技能在全游戏各个关卡的咽喉要道（choke points）布置定点哨兵时也格外好用。

> Sleeping characters react to disturbances in several ways. If the player moves too quickly or too near a sleeping Infected, it will stir briefly before settling back into slumber. This is feedback to inform the player that they should exercise more caution. If the player makes a loud noise from a great enough distance, the Infected will wake up and use the *infected-canvass* behavior to move about a small area searching for the disturbance before going back to sleep. If the player continues to disturb the character or is sufficiently loud, it will wake enraged and *chase* the disturbance. When the chase ends the Infected will wander through the environment instead of going back to sleep.

沉睡中的角色会根据受惊扰程度做出分层次的梯度反应：如果玩家在沉睡的感染者身旁移动得太快或靠得太近，它会短暂地抽动惊醒一下，随后又重新沉入梦乡——这是专门给玩家传达的预警反馈，提示玩家接下来应当更加小心谨慎。如果玩家在足够远的距离外弄出了较大的声响，感染者便会醒来起身，调用 `*infected-canvass*` 行为在一小片区域内走动搜寻异响来源，无果后还会重新回去睡觉。但如果玩家持续不断地惊扰该角色，或者制造出的动静足够巨大，它就会在暴怒中彻底惊醒，并直接启用 `*chase*` 技能追杀声源。而一旦这场追击结束，该感染者将会转为在环境中四处游荡，再也不会回去继续睡觉了。

---

### 33.5 Conclusion ｜ 33.5 结语

> The Infected are a compelling part of a complex world. They are the result of design, art, sound, animation, and programming coming together to make characters that fit seamlessly into the environment, making the world more believable. They are entertaining characters and are worthy opponents that command respect but can be overcome with skill.

感染者是《最后生还者》这一复杂末世画卷中极具魅力的核心组成部分。它们是游戏设计、美术、音效、动画与程序工程多领域紧密协作的结晶——正是多方合力，才塑造出了这些与周围环境天衣无缝地融为一体的鲜活角色，让整个游戏世界变得更加真实可信。它们既是富有表现力与趣味性的角色，也是值得玩家敬畏、却又能凭借高超技巧将其战胜的可敬对手。

> The capabilities provided by the behaviors allow the skills to focus on high-level decisions. This simplified the development process and enabled new ideas to be rapidly explored in order to refine the Infected into engaging opponents. Keeping the code simple and modular made it more maintainable and stable. This made it easier to isolate glitches that made the characters look stupid. Eliminating these problems went a long way toward making the Infected look smart.

底层行为（behaviors）所提供的丰富能力，让顶层技能（skills）得以全身心聚焦于高层决策。这种分层架构大幅简化了研发流程，使团队能够快速探索验证各种新创意，从而将感染者一步步打磨成引人入胜的劲敌。保持代码的简洁与模块化带来了更高的可维护性与稳定性，也让我们更容易定位并隔离那些令角色显得愚蠢的穿帮故障。而消灭了这些愚蠢穿帮问题，本身就在很大程度上让感染者显得无比“聪明”。

> Skills and behaviors are a small part of a complex AI character, but they provide the decision making needed to make the character respond convincingly to the player. Keeping it simple was the key. Using tuning values that were independent of the type of character allowed all of the Infected to share the same skills and behaviors but respond in ways that were unique and interesting.

在一个复杂的现代游戏 AI 角色体内，技能与行为虽然只占其中的一小部分，但正是它们提供了关键的决策中枢，使角色能够对玩家的一举一动做出令人信服的响应。**保持简单（Keeping it simple）是贯穿始终的制胜密钥。** 通过采用独立于具体角色类型的通用调优参数，所有感染者得以共享同一套技能与底层行为代码，却依然在玩家面前展现出了各具特色、耐人寻味的差异化反应。

---

### References ｜ 参考文献

> - **[Stark 13]** Stark, C. 2013. The creepy, real science behind “The Last of Us.” http://mashable.com/2013/07/26/the-last-of-us/ (accessed September 10, 2014).（《〈最后生还者〉背后令人毛骨悚然的真实科学：寄生虫草菌生态考据》）
> - **[Straatman 06]** Straatman, R., A. Beij, and W. van der Sterren. 2006. Dynamic tactical position evaluation. In *AI Programming Wisdom 3*, ed. S. Rabin, pp. 389–403. Boston, MA: Charles River Media.（《动态战术位置评估》，《AI 游戏编程智慧 3》经典论文，本章 `Search` 搜索图中基于玩家预测位置动态选点的参考算法）
