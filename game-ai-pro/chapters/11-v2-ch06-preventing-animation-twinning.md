# [Vol.2 Ch.06] 利用简易黑板防止动画“双胞胎同步”现象（Preventing Animation Twinning Using a Simple Blackboard）

> **原书出处**：*Game AI Pro 2: Collected Wisdom of Game AI Professionals* (Volume 2, Chapter 6, pp. 35–38)  
> **作者**：Michael Dawe  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter06_Preventing_Animation_Twinning_Using_a_Simple_Blackboard.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：本章虽仅有短短 4 页，却是开放世界人群模拟与同屏多怪战斗表现力调优中**投入产出比最高**的工业级技巧之一。读完本部分（约 6 分钟），即可完整掌握基于环形队列的零动态分配动画黑板数据结构、惰性过期清理算法、空间距离豁免陷阱，以及反应动画 **200ms～500ms 黄金窗口与动画前摇协同**的核心实战经验。

### 1. 核心痛点与设计定位：什么是“动画双胞胎同步（Animation Twinning）”？

在塑造游戏 AI 角色时，真正决定玩家主观体验的往往不是底层决策算法有多深奥，而是**玩家对智能体的外在感知（Player Perception）**。即使 AI 决策逻辑完全合理，只要角色在视觉表现上显得笨拙、呆板或机械，就会瞬间击碎**“智能幻觉（Illusion of Intelligence）”**。

当写实风格游戏（尤其是开放世界街区或群怪聚集营地）同屏出现大量同类角色时，两个或多个处于玩家视野内的 NPC 极易在同一时刻（或人眼无法区分的极短时间差内）播放同一段动画——这一经典穿帮现象即称为 **动画双胞胎同步（Animation Twinning，国内常戏称为“广播体操感”或“克隆人同步”）**：

- **换皮不换骨依然瞬间穿帮**：人类视觉系统对运动规律高度敏感。现实生活中绝不会有两个活人做出完全同步的动作；在游戏里，**哪怕两个 NPC 拥有截然不同的外观模型与服装贴图，只要它们底层共用同一套骨骼（Identical Skeletons）并同步播放同一段骨骼动画，人眼依然会在第一时间识破其虚假的机械感**。
- **为什么不能单纯靠“狂堆美术动画资产”解决？**
  1. **研发成本瓶颈**：制作海量差异化动画直接受限于项目资金预算与动画师工时；
  2. **运行期硬件瓶颈**：当同屏涌现大规模人群（如 30 个以上角色同时模拟）时，把海量互不相同的动画资源同时驻留内存会显著恶化主机的**加载耗时（Loading Times）**与**内存开销（Memory Overhead）**。

因此，工程上最务实高效的解法是**引入受控的动画播放错峰延迟（Playback Delay）**——哪怕在两具完全相同的骨骼上复用同一段动画，只要错开恰当的时间窗口（或拉开足够的空间距离），视觉上就会自然得多。对比常见防同步思路，本章提出的**共享简易动画黑板（Simple Animation Blackboard）**具有压倒性的工程优势：

| 对比维度 | 纯靠扩充美术变体库 | 纯随机个体延迟 | 个体播放前两两互查 | 共享简易动画黑板（本章方案） |
| :--- | :--- | :--- | :--- | :--- |
| **美术资产与内存开销** | ❌ 极高（吃预算、占内存、拖慢加载） | ✅ 极低 | ✅ 极低 | ✅ **极低**（少量动画即可撑起大场面） |
| **多角色查重复杂度** | $O(1)$ | $O(1)$ | ❌ $O(N^2)$（30+ 角色两两轮询极不现实且高耦合） | ✅ **$O(K)$ 线性极速扫描**（定长环形数组，零堆分配） |
| **防近邻撞车确定性** | 视变体数量而定，仍可能随机撞车 | ❌ 弱（随机数仍会碰撞，无法感知同屏近邻） | ✅ 强 | ✅ **极强**（精准锁死冷却期与同屏近距冲突） |
| **突发反应敏捷度保障** | ✅ 无延迟 | ❌ 差（易让所有角色整体反应慢半拍） | 需额外编写协调逻辑 | ✅ **分级管控**（日常 1s 错峰 vs 突发反应 300ms 敏捷错峰） |

> **适用动画边界划分**：
> - ❌ **不适用于移动步态动画（Locomotion）**：走、跑、转向等基础位移必须与物理运动及游戏性（Gameplay）即时绑定，通常绝不能人为卡延迟；
> - ✅ **完美适用于环境氛围动画（Ambient Animations）与应激反应动画（Reaction Animations）**：如吃贝果、打电话、看书、怪物原地巡逻待机小动作，以及听到枪声/爆炸声惊吓躲避、群体从长椅起身逃离等非位移强绑定的表现动画。

---

### 2. 系统架构与黑板查重运行闭环

当同屏同时模拟 30 个甚至更多 Agent 时，让单个 Agent 在播动画前逐一去向其余所有 Agent 查询当前动画状态既低效又破坏模块封装。引入一个所有 Agent 共享访问的中心化数据结构——**动画黑板（`AnimBlackboard`）**，即可将“多对多网状查询”降维成“单点登记与查重闭环”：

```mermaid
flowchart TD
    Req["Agent 请求播放目标动画 (animId, location)"] --> Call["调用共享黑板 AnimBlackboard::CanPlayAnim"]
    Call --> Loop{"遍历环形队列活跃记录 (front -> back)"}
    Loop -- "取出当前条目 entry" --> AgeCheck{"该条目已超过全局最大冷却期?\n(now - entry.time > maxEnforcedDelay)"}
    AgeCheck -- "是 (彻底过期)" --> Prune["惰性前推队首游标 front\n(后续查询永不再检该老条目)"]
    Prune --> Loop
    AgeCheck -- "否 (仍在关注窗口内)" --> IdCheck{"动画哈希标识符是否相同?\n(entry.animId == animId)"}
    IdCheck -- "否 (非同一动画，跳过)" --> Loop
    IdCheck -- "是 (命中同名动画)" --> TimeCheck{"距上次播放间隔小于该档位最小延迟?\n((now - entry.time) < priorityTimes[entry.priority])"}
    TimeCheck -- "否 (已安全度过冷却期)" --> Loop
    TimeCheck -- "是 (处于防同步冷却期内)" --> DistCheck{"启用距离豁免且两角色相距足够远?\n(Distance >= minSafeDistance)"}
    DistCheck -- "是 (空间分隔远不易察觉，继续查其余条目!)" --> Loop
    DistCheck -- "否 (同屏近距离时间内撞车!)" --> Deny["返回 false：禁止播放此动画\n(改选其他候选动画或稍后重试)"]
    Loop -- "队列扫描完毕且无任何冲突" --> Record["将本次播放记录 (animId, now, location, priority)\n写入环形队列队尾 back"]
    Record --> Approve["返回 true：获准立即播放动画"]
```

---

### 3. 核心数据结构与环形队列惰性清理算法精讲

整套系统仅由两个极度精简紧凑的 C++ 类构成，内存连续、CPU 缓存行（Cache Line）命中率极高，且全程**零动态内存分配**：

#### （1）单条播放记录 `AnimBlackboardEntry` 的四大正交要素
每当任意 Agent 获准开始播放一段受管动画时，向黑板写入如下四个维度的快照信息：
1. **唯一动画哈希 `Hash animId`**：由动画资源名或路径计算出的哈希值。工程上必须谨慎选择低碰撞哈希算法（如 32/64 位 FNV-1a 或 CRC32，并在资产导入/构建期做碰撞断言校验），严防哈希碰撞导致两段毫不相干的动画互相误锁。
2. **起播时间戳 `unsigned int time`**：记录该动画开始播放时的游戏时钟（通常以毫秒 `ms` 为单位），用于后续计算时间差 $\Delta t = t_{\text{now}} - \text{entry.time}$。
3. **起播世界坐标 `Vector3 worldLocation`**：记录角色播放动画时所站立的三维空间位置（可选但极有实战价值）。当同屏人数远超可选动画总数（“僧多粥少”）时，只要两个角色在空间上隔得足够远，玩家肉眼很难同时注意到他俩在做相似动作，从而可以安全放行复用。
4. **动画紧急度分级 `AnimPriority priority`**：将所有受管动画切分为截然不同的两档：
   - `NORMAL`（常规氛围类）：如看书、吃三明治、闲聊，可从容延迟较长时间也不会违和；
   - `REACTION`（紧急反应类）：如对枪击、爆炸或怪物遇袭做出的应激反馈，**绝不能延迟太久**——否则角色面对致命刺激却反应迟钝，看起来会跟“双胞胎同步”一样怪异出戏。

#### （2）基于定长环形队列的黑板容器 `AnimBlackboard`
- `AnimBlackboardEntry blackboard[32]`：固定大小的静态数组，容量根据游戏同屏需要同时驱动动画的最大 Agent 人口规模（Population Size）设定；
- `size_t front, back`：队首与队尾下标游标，将静态数组作为**环形队列（Circular Queue）**运作；由于新播放的动画总是追加在 `back`，队列从 `front` 到 `back` 天然保持**按时间戳 `time` 单调非递减有序**；
- `unsigned int priorityTimes[]`：与 `AnimPriority` 枚举一一对应的最小冷却延迟配置表（例如 `priorityTimes[NORMAL] = 1000` ms，`priorityTimes[REACTION] = 300` ms）。

#### （3）`CanPlayAnim` 判定公式与两个核心算法细节
设全局需要强制执行的最大延迟上界为：

$$T_{\max} = \max_{p \in \{\text{NORMAL},\, \text{REACTION}\}} \text{priorityTimes}[p]$$

每次 Agent 请求 `CanPlayAnim(anim, location)` 时，从 `front` 向 `back` 顺序扫描每个条目 `entry`：
1. **$O(1)$ 均摊开销的队首惰性淘汰（Lazy Queue Pruning）**：
   - 若满足 $(t_{\text{now}} - \text{entry.time}) > T_{\max}$，说明该条目比系统关心的**最长冷却阈值**还要老，今后任何优先级的查询都不可能再受它阻挡；
   - 利用队列的时间单调性，直接在查询循环中顺手把队首游标 `front` 前推越过该条目。**整套黑板无需单独的每帧 `Tick` 更新函数，也无需后台定时垃圾回收**！
2. **同名冲突与“距离豁免必须全表扫完”铁律**：
   - 若 `entry.animId == anim` 且满足冷却冲突条件：

$$(t_{\text{now}} - \text{entry.time}) < \text{priorityTimes}[\text{entry.priority}]$$

   - 在**不考虑空间距离**的极简模式下，此刻可直接判定冲突并返回 `false`；
   - 在**启用空间距离豁免**（即当 $\| \text{location} - \text{entry.worldLocation} \| \ge D_{\text{safe}}$ 时允许破例播放）的模式下，如果遇到一个尚在冷却期内但距离很远的同名条目，虽然本次不直接判死刑，但**绝对不能提前返回 `true`**——**必须继续遍历检查完黑板中剩余的所有条目**！因为队列后方完全可能还躺着另一个刚刚在**你身边 1 米处**播放了同一段动画的邻居记录。
   - 一旦全部条目校验通过且动画开始播放，Agent 必须立即将该动画作为新条目压入黑板队尾。

---

### 4. 实战避坑指南与大师级工程巧思

1. **反应动画的“200ms～500ms 生死窄窗”（实测黄金参数：日常 `1s`，反应 `300ms`）**
   - 常规动画（`NORMAL`）对延迟不敏感，实测设置为 **`1 s`（1000 ms）** 即可稳定消除同屏重复感。
   - 反应动画（`REACTION`）则是极其敏感的走钢丝，必须精细反复调校：
     - **低于 `200 ms`（过短失效区）**：两段动画起步相差不到 0.2 秒，人眼根本分辨不出时间差，视觉上依然是死板的“双胞胎齐步走”；
     - **高于 `500 ms`（过长呆滞区）**：超过半秒才对爆炸或枪声做出反应，会让角色显得反射弧极长、呆若木鸡；
     - **最佳工程甜点**：**`300 ms`** 恰好卡在“既能一眼打破同步机械感，又显得全员反应足够敏捷真实”的黄金平衡点上。

2. **最隐蔽的跨工种深坑：动画前 0.5 秒若幅度太小，300ms 代码延迟也会完全失效！**
   - **穿帮复现**：有时程序员明明已经在黑板里严格卡死了 `300 ms` 的错峰延迟，但在实机画面中，两个角色受惊时在一段时间内看起来依然一模一样！
   - **根本原因**：问题出在**动画资产本身的运动曲线分布**上。如果某段反应动画在**开头前 0.5 秒（500 ms）几乎没有明显的肢体运动**（例如角色先原地僵直半秒才开始转身抱头），那么任何小于 500 ms 的起播时间差，在这前 0.5 秒重合期内呈现出的画面姿态都是静止且完全一致的！
   - **标准解法**：绝不能只靠程序闭门调数值！**必须与项目动画师（Animators）协同办公**，确保反应动画在**起始第一小节（前 200～300 ms）就包含足够鲜明的动作幅度与姿态变化梯度**，保证在合理延迟窗口内前后两帧具备清晰的视觉区分度，随后再结合实机观感微调延迟毫秒数。

3. **20+ 人同屏暴乱“动画不够分”高压实战：用 `worldLocation` 优先保住同屏近邻差异**
   - 作者在真实项目中遇到过这样一个典型高压场景：**超过 20 个 NPC** 原本坐在公园长椅与野餐桌上，突发威胁来袭时，这 20 多人需要**同时播放反应动画从座位上起身应对**，但项目里可用的起身反应动画总数远远少于 20 个！
   - 如果死守全局唯一时间锁，要么大半个人群傻坐在椅子上干等冷却（严重穿帮），要么取消限制全员做广播体操。引入 `worldLocation` 空间距离控制后，系统精准阻止了**屏幕上彼此紧挨着（同一张长椅或相邻野餐桌）的角色**播放相同动画，同时允许屏幕远端或相隔较远区域的角色在冷却期内复用动画，用有限的动画预算极大提升了整场群体骚乱画面的自然度。

4. **工程落地加固 Checklist（防环形队列越界与惰性淘汰误删）**
   - **惰性淘汰阈值必须取全局最大值 $T_{\max}$**：推进队首 `front` 时，判断“条目是否过老（too old）”的比较基准**必须是 `priorityTimes` 数组中的最大值（如 `1000 ms`）**，切勿误写成当前查询动画自身的优先级延迟（如 `300 ms`），否则一次 `REACTION` 查询会错误地把 500 ms 前登记、仍在保护期内的 `NORMAL` 动画提前移出队首！
   - **队首推进的连续性约束**：只有当当前条目恰好位于 `front`（即连续过期前缀）时才推进 `front` 指针；若后续扩展了更多具有悬殊冷却时长的优先级档位，务必保持只裁剪队首连续超期段。
   - **环形数组容量冗余与满队覆写保护**：原书示例按 30 人规模开了 `blackboard[32]`，实战中若有单个角色在 1 秒内中断旧动作连切新动作的可能，建议将环形缓冲区容量设为 `同屏最大活跃人数 × 2`（如 `64` 或 `128`，总共也仅占 1~2 KB 内存），并在队满（`(back + 1) % CAP == front`）时强制前推 `front` 覆写最老记录，彻底杜绝环形回绕死锁或越界。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Animation Twinning** | 动画“双胞胎同步”现象 | 两个或多个角色在极相近时刻播放同一段动画，导致视觉上难分彼此、露出机械破绽的现象 |
| **Player Perception** | 玩家感知 | 玩家对游戏 AI 角色外在言行合理性与生动度的主观感受，是衡量游戏智能体成败的首要维度 |
| **Illusion of Intelligence** | 智能幻觉 | 让玩家相信游戏正在模拟真实生命体的沉浸错觉；滑稽、生硬或同步的动作会瞬间打破该幻觉 |
| **Identical Skeletons** | 相同骨骼（共用骨架） | 即使角色外观模型不同，只要绑定在同一套骨骼上同步播放相同动画，人眼仍会迅速识破人工痕迹 |
| **Locomotion Animations** | 移动步态动画 | 走、跑等基础移动动画；因受游戏性与位移响应强约束，通常不能为了防同步而强加播放延迟 |
| **Ambient Animations** | 环境氛围动画 | 如吃贝果、看书、打电话等非紧急日常表现动画，非常适合通过约 1 秒的延迟消除机械同步感 |
| **Reaction Animations** | 反应动画 | 对枪火、爆炸或威胁做出的紧急应激动画，延迟必须严控在 200～500ms 窄窗内（推荐 300ms） |
| **Blackboard (`AnimBlackboard`)** | 黑板（动画黑板） | 所有智能体共享读写的中心化记录表，集中存储近期开播动画信息以实现快速防重查询 |
| **Circular Queue** | 环形队列（循环队列） | 利用定长数组与 `front`/`back` 首尾游标构建的先进先出缓冲区，无需动态内存分配即可高效轮转记录 |
| **Hash / Hash Collisions** | 哈希值 / 哈希碰撞 | 用作动画唯一标识的紧凑摘要值；工程选型时必须避免不同动画算出相同哈希而引发误拦截 |
| **`AnimPriority` (`NORMAL` / `REACTION`)** | 动画优先级分类 | 区分“可长延迟常规动画”与“须敏捷响应的反应动画”的枚举，决定查重时套用哪一档冷却阈值 |
| **Queue Front Advancement (Lazy Pruning)** | 队首前推（惰性过期淘汰） | 在 `CanPlayAnim` 遍历时顺手将早于最大关注延迟的老旧记录滑出队首 `front`，省去独立维护开销 |
| **World Location (`worldLocation`)** | 世界空间位置 | 角色播放动画时所处的三维坐标，用于在动画种类少而同屏人数多时优先阻止近邻角色撞动画 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 35–38 页）保持 **100% 逐段、逐代码块、逐条参考文献 1:1 严格对应**，无任何缩写或删减。英文原文置于引用块中（已修复原 PDF 排版断词连字符），紧随其后为中文精译与代码逐行注释。

---

### 6.1 Introduction ｜ 6.1 引言

> Arguably, the most important aspect of an artificial agent in a game is the player perception of that agent. An agent acting intelligently can break the illusion of intelligence by looking awkward, silly, or robotic to the player. When a realistic game has many similar characters, as is frequently the case in open-world games, it can become quite likely for two or more characters visible to the player to begin playing the same animation simultaneously, a problem known as animation twinning. However, avoiding animation twinning is a relatively easy problem to solve, even for large character populations.

毫不夸张地说，游戏中人工智能体（artificial agent）最重要的一个方面，莫过于**玩家对该智能体的外在感知（player perception）**。即便一个智能体的底层决策再聪明，只要它在玩家眼里看起来笨拙、滑稽或像机器人一样机械，就会瞬间打破“智能幻觉（illusion of intelligence）”。当一款写实风格的游戏包含大量相似角色时（这在开放世界游戏中尤为常见），玩家视野内的两个甚至更多角色极有可能会在同一时刻开始播放同一段动画——这一问题被称为**动画“双胞胎同步”现象（animation twinning）**。好在即便面对庞大的角色群体规模，避免动画双胞胎同步其实也是一个相对容易解决的问题。

---

### 6.2 Animation Twinning ｜ 6.2 动画“双胞胎同步”现象

> Animation twinning occurs when two agents play back the same animation at a close enough time so as to appear indistinguishable. It is easily noticeable to a player and breaks the illusion that a game is simulating actual persons, since real people never exhibit the exact same motions in real-world situations. Even when two agents have different appearances, the same animations playing on the two identical skeletons are quickly picked out as artificial by the human eye. While ideally agents would have a wide variety of animations to play, realistically, the available number is constrained by budgets and animator time. Additionally, if a game puts a large population of characters on screen, console loading times and memory overhead may become a factor in loading many different animations to be played back.

当两个智能体在极其相近的时间点回放同一段动画，以至于在视觉上难分彼此的时候，就会发生**动画双胞胎同步**。玩家极易察觉到这种异样，从而打破“游戏正在模拟真实人物”的沉浸错觉——因为在现实世界的情境中，活生生的人绝不可能展现出分毫不差的同步动作。**哪怕两个智能体拥有截然不同的外观模型，只要在两具完全相同的骨骼（identical skeletons）上播放相同的动画，人眼依然能迅速识破其中的虚假人工痕迹。** 理想情况下，智能体当然应该拥有丰富多样的动画可供播放；但在现实开发中，可用动画的数量严格受制于开发预算与动画师的工时。此外，如果游戏需要在同屏呈现大规模的角色群体，游戏主机的加载耗时（loading times）与内存开销（memory overhead）也会成为制约同时加载大量不同回放动画的关键瓶颈。

> One practical solution is to introduce a delay in animation playback, as the same animation played back on two identical skeletons with such a delay looks much more natural. This solution is quick to implement and requires minimal animator time to ensure adequate differentiation among the animations a character can play in a particular situation. While locomotion animations probably cannot be delayed for gameplay reasons, most other ambient animations, such as eating a bagel or talking on a cell phone, will benefit from a short delay to prevent characters from looking mechanical and breaking the illusion of intelligence.

一种务实的解决方案是在动画回放中引入**延迟（delay）**，因为同一段动画在两具相同骨骼上只要错开这样一段延迟再播放，观感上就会自然得多。这套方案实现起来非常迅速，只需占用极少的动画师工时，就足以保证角色在特定情境下可播放的动画之间具备充分的差异度。虽然基础移动步态动画（locomotion animations）出于游戏性（gameplay）原因恐怕无法强加延迟，但绝大多数其他环境氛围动画（ambient animations）——例如吃贝果（bagel）或打手机——都能受益于一段短暂的错峰延迟，从而防止角色显得呆板机械并打破智能幻觉。

---

### 6.3 Animation Blackboard ｜ 6.3 动画黑板

> Assuming a large population of agents (say, 30 or more being simulated at once), it is impractical for a single agent to query the animations of every other agent before playing an animation of its own. However, a single data structure available to all agents, such as a blackboard [Isla 02], can be used to store the relevant information in a manner that can be quickly checked for duplicates. When an agent needs to play an animation, the blackboard can be checked to ensure that no other character is playing the same animation within whatever time period is specified. Once an agent has permission, the blackboard is updated with the animation the agent has chosen to play.

假设场景中存在大规模的智能体群体（比如同时模拟 30 个甚至更多角色），让单个智能体在播放自身动画之前逐一去查询其余每一个智能体的动画状态是不切实际的。然而，我们可以利用一个对所有智能体开放共享的单一数据结构——例如**黑板（blackboard）** [Isla 02]——以支持快速查重的方式统一存储相关信息。每当某个智能体需要播放动画时，都可以先检查黑板，确保在指定的冷却时间段内没有其他任何角色正在播放同一段动画。一旦该智能体获得播放许可，就将它选定播放的动画更新登记到黑板之中。

> The `AnimBlackboardEntry` definition in Listing 6.1 shows the information stored about every animation playing. First, each animation needs a unique identifier to be checked against. Practically, this can be any hashed value based off of the animation, carefully selected to avoid hash collisions. Next, the game time that the animation started playing at is stored, so we can allow characters to play the same animation after whatever amount of delay is appropriate. The world location where the agent is standing is useful in situations where characters must play the same animation due to many characters being on screen with a small number of animations to choose from, as players will have more difficulty noticing similar animations being played when they are separated in space. Finally, it is useful to separate animations into two categories: those which can easily be delayed for a significant amount of time (reading a book, eating a sandwich) and those which must not be delayed for very long (reacting to gunfire or an explosion). Agents that fail to react quickly to important stimuli will look just as odd as those that play identical animations.

代码清单 6.1 中的 `AnimBlackboardEntry` 定义展示了针对每一段正在播放的动画所存储的信息。首先，每段动画都需要一个供比对查重的**唯一标识符**；在实际工程中，这可以是基于动画计算出的任意哈希值（`Hash`），但需审慎选择哈希方式以避免发生哈希碰撞（hash collisions）。其次，条目中存储了该动画**开始播放时的游戏时间**，以便我们在经过恰当的延迟时长之后，重新允许其他角色播放同一段动画。再次，记录智能体所站立的**世界空间位置（`worldLocation`）**也非常有用：当同屏角色众多而可选动画数量很少、角色不得不复用相同动画时，只要播放相似动画的角色在空间上彼此分隔开，玩家就会更难察觉到重复。最后，将动画划分为**两个类别**也大有裨益：一类是可以轻松延迟较长时间的常规动画（如看书、吃三明治），另一类则是绝不能延迟太久的反应动画（如对枪声或爆炸做出反应）。面对重要刺激却不能迅速做出反应的智能体，看起来会和播放完全相同动画的智能体一样古怪违和。

**Listing 6.1. `AnimBlackboardEntry` definitions. ｜ 代码清单 6.1：`AnimBlackboardEntry` 定义。**

```cpp
// 动画优先级分类：常规日常动画（NORMAL）与紧急反应动画（REACTION）
enum AnimPriority {NORMAL, REACTION};

class AnimBlackboardEntry {
    Hash animId;              // 动画的唯一哈希标识符
    unsigned int time;        // 动画开始播放时的游戏时间戳
    Vector3 worldLocation;    // 智能体播放该动画时所站立的世界空间坐标
    AnimPriority priority;    // 该动画所属的延迟优先级类别
};
```

> The `AnimBlackboard` definition in Listing 6.2 defines an array that will be used as a circular queue of `AnimBlackboardEntry` items. The size of the array will depend on the maximum number of agents needing to be animated simultaneously. Finally, the `priorityTimes` array stores the delay necessary before playing an identical animation.

代码清单 6.2 中的 `AnimBlackboard` 定义了一个静态数组，用作存放 `AnimBlackboardEntry` 元素的**环形队列（circular queue）**。该数组的容量大小取决于需要同时播放动画的最大智能体数量。最后，`priorityTimes` 数组负责按优先级存储再次播放相同动画之前所必需的最小延迟时间。

**Listing 6.2. `AnimBlackboard` definition. ｜ 代码清单 6.2：`AnimBlackboard` 定义。**

```cpp
class AnimBlackboard {
    AnimBlackboardEntry blackboard[32];  //Sized for population（按需同时驱动动画的群体规模设定数组大小）
    size_t front, back;//Treat array as a circular queue（队首与队尾下标：将数组作为环形队列管理）
    unsigned int priorityTimes[];//One per AnimPriority（每个 AnimPriority 对应一档最小冷却延迟时长）
};
```

> When an agent needs to check if playing a particular animation is permitted, it can call `CanPlayAnim` as defined in Listing 6.3. Every call to `CanPlayAnim` walks from the front of the queue to the back. If the current entry is older than the maximum delay we care to enforce, the front of the queue can be pushed up to that entry, since it will never need to be checked against again. If an entry is found that we need to consider based on the time it was played, we compare the identifier of the animations and, if they match, return false if the time since that animation was played is within the delay period. Otherwise, the animation is allowed. Distance can also be considered here, if it was included in the `AnimBlackboardEntry` definition by allowing animations that would have been disallowed if they are far enough apart. If allowing animations based on distance, every entry in the blackboard must be checked. Once the animation has started to play, the agent must add it to the blackboard.

当智能体需要检查是否获准播放某段特定动画时，可以调用代码清单 6.3 中定义的 `CanPlayAnim` 函数。每次调用 `CanPlayAnim` 都会从队列的队首（`front`）向队尾（`back`）顺序遍历。如果当前条目比我们关心强制执行的最大延迟还要老，就可以直接把队首游标 `front` 前推到该条目处（淘汰之），因为后续永远不再需要拿它做比对了。如果根据播放时间找到了一个需要纳入考量的有效条目，我们就比对两者的动画标识符：若标识符相匹配，且自该动画上次播放以来经过的时间仍处于最小延迟期内，则返回 `false`；否则允许播放该动画。如果在 `AnimBlackboardEntry` 定义中包含了位置字段，也可以在这里一并考量**空间距离**——当两个角色相距足够远时，对原本会被禁止的同名动画予以破例放行。**需要注意的是，如果启用了基于距离的放行机制，就必须把黑板中的每一个有效条目全部检查完（不能遇到第一个远距同名条目就提前结束检查）。** 一旦动画正式开始播放，智能体就必须将其登记添加到黑板中。

**Listing 6.3. `CanPlayAnim` function pseudocode. ｜ 代码清单 6.3：`CanPlayAnim` 函数伪代码。**

```cpp
bool AnimBlackboard::CanPlayAnim(Hash anim, Vector3 location) {
    // 遍历环形队列中的每一个活跃条目（从 front 到 back）
    For each entry
        // 若条目已超过系统关注的最大延迟期限，顺手将队首 front 前推以惰性清理过期记录
        If entry is too old, move the front of the queue up
        // 若该条目的动画 ID 与当前请求的动画不同，直接跳过
        If entry isn’t our anim, skip it
        // 若命中相同动画 ID：检查距上次开播的时间差是否小于该优先级的最小冷却延迟
        If entry is our anim:
            If (now - entry.time) < min delay for entry.priority
                return false
    //Add the anim to the blackboard here, or do it afterwards
    // （可在此处直接将该动画写入黑板，也可在函数返回后确认起播时再写入）
    return true
}
```

---

### 6.4 Delay Times and Animation Considerations ｜ 6.4 延迟时长设定与动画制作考量

> The amount of time animations should be delayed is subjective, but good results were found with a 1 s delay for normal animations and 300 ms for reaction animations. In general, the delay for normal animations is less critical than the delay for reaction animations, and the delay amount needs careful examination and adjustment. Too small of a delay (under 200 ms) produces indistinguishable differences, while too long of a delay (over 500 ms) results in characters not reacting quickly enough.

动画究竟应该延迟多长时间带有一定的主观性，但在实际项目中，**为常规动画（normal animations）设置 `1 s` 延迟、为反应动画（reaction animations）设置 `300 ms` 延迟**取得了非常理想的效果。总体而言，常规动画的延迟设定不像反应动画那样苛刻敏感，反应动画的延迟数值必须经过仔细的审视与反复调校：**过短的延迟（低于 `200 ms`）产生的差异肉眼几乎无法分辨，而过长的延迟（超过 `500 ms`）又会导致角色反应不够敏捷。**

> Also important in discussing the delay amounts is how the animations themselves can affect the delay needed, again impacting reaction animations more significantly. If the first half-second of a particular reaction animation has very little character movement, a delay less than that will still produce characters looking identical for a period of time. Work with the project animators to ensure enough variation in the first section of the animation and ensure consistency across a reasonable delay period, then experiment and adjust the timing based on what looks best.

在探讨延迟时长时，另一个同样重要的问题是**动画资产本身的特性会如何反过来影响所需的延迟量**——这一点同样对反应动画的影响最为显著。如果某段特定反应动画在**开头的前半秒（first half-second）几乎没有多少角色肢体动作幅度**，那么任何小于半秒的延迟依然会导致多个角色在一段时间内看起来一模一样。因此，**务必与项目动画师通力合作**，确保动画的起始第一小节就包含足够的动作变化幅度，并在合理的延迟周期内保持表现协调一致，然后再通过实机试验，根据最佳视觉观感微调具体的时间参数。

> While including the location an animation plays at is optional, it proved useful in situations where a population of over 20 characters all needed to play reaction animations simultaneously to get up from park benches and picnic tables in order to react to a threat. Despite having a number of animations to play considerably less than the population, the location information helped stop characters that were near to each other on screen from playing similar animations, which improved the overall appearance of the scene.

虽然在黑板中记录动画播放的空间位置是一个可选项，但在某些实战场景下它已被证明极具价值：例如在一个拥有**超过 20 名角色**的人群场景中，所有角色需要同时播放反应动画，从公园长椅和野餐桌上起身以应对突发威胁。尽管可供播放的起身动画种类远远少于在场角色总数，空间位置信息依然成功阻止了**屏幕上彼此靠近的角色**播放相似动画，从而显著改善了整场画面的总体视觉表现。

---

### 6.5 Conclusion ｜ 6.5 结语

> Characters playing simultaneous animations can look awkward, but it’s simple to create a solution to avoid exact animation duplicates and performs well for large populations. While increasing the available number of animations for characters to play will always help reduce delays in playback, a short amount of time spent implementing this blackboard system will produce a marked difference in the appearance of the game, even with a relatively limited number of animations to choose from.

多个角色同步播放相同动画看起来会相当尴尬出戏，但构建一套避免动画完全重复的解决方案其实非常简单，且在大规模角色群体下依然拥有出色的运行性能。诚然，增加可供角色播放的动画资产数量永远有助于缩短回放等待延迟；但只需花费极短的开发时间实现这套简易黑板系统，即便在可选动画数量相对有限的条件下，也能为游戏的最终画面表现带来立竿见影的质的提升。

---

### Reference ｜ 参考文献

> - **[Isla 02]** Isla, D. and Blumberg, B. 2002. Blackboard architectures. In *AI Game Programming Wisdom*, ed. S. Rabin, pp. 333–344. Hingham, MA: Charles River Media.（Damian Isla 与 Bruce Blumberg 撰写的游戏 AI 黑板架构经典奠基文献）
