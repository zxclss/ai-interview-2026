# [2021 Ch.09] 《地平线：零之曙光》中多尺寸与多形态机械兽的避障系统（Obstacle avoidance for robots of multiple sizes and forms in Horizon Zero Dawn）

> **原书出处**：*Game AI Pro – Online Edition 2021* (Chapter 9, pp. 1–11)  
> **作者**：Carles Ros Martínez（Guerrilla Games）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter09_Obstacle_avoidance_for_robots_of_multiple_sizes_and_forms_in_Horizon_Zero_Dawn.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段啃英文，**只需读完本部分（约 8 分钟）**，即可 100% 掌握游骑兵工作室（Guerrilla Games）在《地平线：零之曙光》中为体型悬殊、狭长巨大的机械兽群量身定制的**矩形速度障碍（Rectangular Velocity Obstacles）**完整几何管线、全部 4 个核心数学公式、联合 VO 轮廓求并算法，以及 3A 开放世界量产落地的硬核工程取舍。

### 1. 核心痛点与设计定位：为什么放弃传统圆形，采用“冻结旋转的矩形 VO”？

在《杀戮地带》（*Killzone*）这类以人类士兵为主的传统动作射击游戏中，动态避障通常把角色近似为**二维圆（Circle）**——因为圆具有完美的**旋转不变性（Rotational Invariance）**，无论角色朝向何方，碰撞包络都不会改变。

然而在《地平线：零之曙光》的开放世界中，栖息着从小型侦察兽**守视者（Watcher）**到巨型霸王龙状**雷霆牙（Thunderjaw）**等形态各异的仿生机械兽。它们普遍具有**身躯狭长（Elongated）且尺寸跨度极大**的特征：
- 若继续使用外接圆包络，狭长身躯两侧会留出巨大的虚假空白半径，导致两只守视者根本无法并肩贴近行走（视觉上隔着诡异的空气墙），在雷霆牙这种巨兽身上失真更会被急剧放大。
- 从理论上讲，经典**速度障碍（Velocity Obstacle, VO）**公式本身与形状无关，适用于任意多边形；但一旦放弃圆形改用矩形，角色在采取某个候选避障速度时往往会随之转身朝向新速度方向——要把“不同候选速度引发的未来矩形旋转”精确耦合进 VO 几何构建中，数学复杂度与 CPU 开销都会陡增。

游骑兵工作室在此做出了一个极具性价比的 **3A 工程折中**：**采用有向矩形（2D OBB）构建速度障碍，但在单帧构建 VO 时仅使用矩形当前的初始朝向，假定其在避障速度下不发生旋转**；至于贴近障碍物急转弯时因未计入旋转而可能引发的轻微穿模（Clipping），则交由后置的**代价评分函数对“贴障转向”施加高额惩罚**来化解！

| 对比维度 | 传统圆形 VO / ORCA | 精确计入旋转的多边形避障 | 《地平线》冻结朝向矩形 VO（本章方案） |
| :--- | :--- | :--- | :--- |
| **狭长巨兽贴合度** | ❌ 极差，侧翼冗余空间巨大，无法并肩同行 | ✅ 极高，任意转向均严丝合缝 | ✅ **优秀**，长条机械兽可紧贴并肩行走无虚空 |
| **几何构建复杂度** | 极低（点到圆切线，具备旋转不变性） | 极高（速度方向与形状朝向非线性耦合，难以闭式求解） | **适中**（两个有向矩形做 2D 闵可夫斯基和，退化为凸多边形切线锥） |
| **急转弯穿模风险** | 无旋转穿模 | 无旋转穿模 | 贴障急转弯偶有轻微穿模，靠**评分函数抑制贴障转向**压制到肉眼难察 |
| **PS4 实机单帧耗时** | 约 10～30 µs / 实体 | 难以在主机预算内大规模实时运行 | **约 60 µs / 实体**（20 只机械兽密集逃窜场景，占移动总 CPU 的 1/3） |

---

### 2. 系统架构与单帧避障运行闭环

《地平线：零之曙光》的单实体每帧避障更新由五大紧密衔接的阶段组成，完整数据流转闭环如下：

```mermaid
flowchart TD
    Input["输入：周边动态实体位置与过去 0.5s 平均速度\n以及当前持续拉绳路径的下一目标点"] --> Step1["阶段 1：障碍物过滤与相关性排序\n剔除后方 120° 盲区 / 低优先级机械兽 / 越过目标点障碍\n按保守碰撞时间 TTC 升序截取 Top-5 障碍物"]
    Step1 --> Step2["阶段 2：逐个构建不截断矩形 VO 锥\n双矩形闵可夫斯基和扩张 + 投射切线无限锥 + 平移障碍物速度 v_b"]
    Step2 --> FastCheck{"快速放行检查：\n期望速度 v_d 是否落在\n全部 VO 锥体外部？"}
    FastCheck -- "是（无碰撞风险）" --> ApplyDesired["直接采用期望速度 v_d"]
    FastCheck -- "否（存在碰撞风险）" --> Step3["阶段 3：构建联合速度障碍 Combined VO\n边与边求交 + 内含 VO 计数法提取并集外轮廓线段"]
    Step3 --> Step4["阶段 4：离散候选速度采样与运动学裁剪\n提取联合 VO 顶点 + 边上特征点，剔除超出 [s_min, s_max] 的速度"]
    Step4 --> HasValid{"是否存在合法\n候选避障速度？"}
    HasValid -- "否（完全封死）" --> Deadlock["防死锁安全阀：\n先输出零速度急停；若持续超时仍无解则强行恢复 v_d 脱困"]
    HasValid -- "是" --> Step5["阶段 5：Effort 代价函数评分选优\n综合期望偏差、当前惯性、角速度反向惩罚、贴障系数 p_o 与近目标系数 p_t"]
    ApplyDesired --> PathHack["输出落地：单帧临时篡改跟随路径点以匹配选定速度"]
    Deadlock --> PathHack
    Step5 --> PathHack
```

---

### 3. 核心几何算法、数学公式与评分机制精讲

#### （1）阶段 1：基于“保守碰撞时间（Conservative Collision Time）”的 Top-5 预筛
生成单个 VO 乃至后续多锥体求并（Combined VO）的开销随障碍物数量显著增长。受行人交互幂律研究 [Karamouzas 2014] 启发，**决定障碍物威胁程度的不是欧氏空间距离，而是预计发生碰撞的剩余时间（Time-to-Collision）**——远处正高速迎面冲来的机械兽，远比近处正背向远离的机械兽更危险。

为此，系统用外接圆做极速粗估，定义了实体 $a$ 与障碍物 $b$ 在最坏情况（假设 $a$ 以最大速度全力朝 $b$ 迎头撞去）下的**保守碰撞时间**：

$$\text{conservative\_collision\_time}(a, b) = \frac{\text{rough\_gap}(a, b)}{\text{max\_approach\_speed}(a, b)} \tag{1}$$

其中粗略间距 $\text{rough\_gap}(a,b)$ 与最大接近速率 $\text{max\_approach\_speed}(a,b)$ 分别为：

$$\text{rough\_gap}(a, b) = d_{ab} - (r_a + r_b) \tag{2}$$

$$\text{max\_approach\_speed}(a, b) = s_{a_{\max}} + \vec{v}_b \cdot (\vec{p}_a - \vec{p}_b)_u \tag{3}$$

- **符号物理含义**：$d_{ab}$ 为两实体中心 $\vec{p}_a, \vec{p}_b$ 的距离；$r_a, r_b$ 为各自**矩形外接圆（Circumcircle）**半径；$s_{a_{\max}}$ 为 $a$ 的最大移动速率；$(\vec{p}_a - \vec{p}_b)_u$ 为从 $b$ 指向 $a$ 的**单位方向向量**，故点积项 $\vec{v}_b \cdot (\vec{p}_a - \vec{p}_b)_u$ 即为障碍物 $b$ 当前速度在“朝向 $a$ 连线方向”上的投影速率。
- **三大“责任豁免”前置过滤规则**（在选取最小保守碰撞时间的 **最多 5 个** 障碍物之前，直接把避障责任推给对方或忽略）：
  1. **后方 $120^\circ$ 盲区过滤**：虽然避障模块拥有 $360^\circ$ 全向感知（Omni-perception），但为防止角色像脑后长眼一样诡异地躲避身后追兵，直接剔除位于实体正后方 $120^\circ$ 扇弧内的所有障碍物（由后方来者自己负责避让前车）。
  2. **避障优先级（Avoidance Priority）压制**：“百兽之王”雷霆牙绝不会给弱小的侦察兽让路！每个机械兽都配置了避障优先级，**所有优先级低于自身的障碍物一律无视**。至于静止挡路的小怪如何给高优先级巨兽腾地方，则由另一套辅助机制接管：在高优先级巨兽前方投射一个**“危险区域（Danger Area）”**，静止机械兽一旦检测到自身处于危险区域内便主动起身闪避。
  3. **越过目标点之后的障碍物过滤**：实体无需操心到达当前目标点**之后**才会发生的碰撞（注：《地平线》中的当前目标点是寻路路径经持续**拉绳平滑 String-pulling** 后的下一个拐点）。同时也会在此阶段过滤掉碰撞时间超出远期阈值的障碍物。

#### （2）阶段 2：基于矩形闵可夫斯基和（Minkowski Sum）构建不截断 VO 锥
对筛出的每个相关障碍物（例如小型的守视者 $a$ 躲避巨型的雷霆牙 $b$），按三步构建其专属速度障碍锥 $VO_{ab}$：
1. **双矩形闵可夫斯基和降维**：为了把“矩形 $a$ 与矩形 $b$ 的碰撞检测”降维成“质点 $a$ 与扩张多边形的碰撞检测”，将两个有向矩形做**闵可夫斯基和**——直观几何做法是将守视者 $a$ 的矩形中心依次放到雷霆牙 $b$ 矩形的四个顶点上，再用一根“橡皮筋”绷紧所有最外侧顶点，围成的外包络凸多边形即为扩张边界。
2. **切线投射无限锥**：从守视者当前中心位置向该扩张多边形的两侧外边界引两条切线射线，夹出一个无限延伸的二维扇形锥体。
3. **叠加障碍物速度平移（且不截断锥体！）**：将该无限锥整体按雷霆牙当前速度向量 $\vec{v}_b$ 平移，即得到速度空间中的 $VO_{ab}$。只要双方保持匀速，落在锥内的任何速度必在未来某刻相撞，锥外则绝对安全。
   - **关键取舍（为何不做 VO 锥顶截断）**：教科书级 VO 通常会按预测时间窗口 $\tau$ 把锥尖截平（允许 $\tau$ 秒之后的远期碰撞），但游骑兵实测发现机械兽体型庞大，**永远希望尽早开始柔和转向避让**，因此《地平线》中的 VO 是**完全不截断的完整尖锥**（远期无关障碍已在阶段 1 靠碰撞时间阈值筛掉）。

#### （3）阶段 3 & 4：联合速度障碍（Combined VO）轮廓求并与离散候选速度采样
若期望速度 $\vec{v}_d$ 不幸落入任意一个 VO 锥内部，由于最优避障速度必然以最小必要裕度贴着某个 VO 的边缘滑过（[Guy 2009, Snape 2011]），我们需要求出所有相关 VO 并集 $\bigcup_i VO_{ai}$ 的外边界——即**联合速度障碍（Combined VO）**。
- **联合 VO 外轮廓 5 步求交计数算法**：
  1. 取某一个 VO 的一条边，求出它与所有其他 VO 各条边的全部交点；
  2. 统计该边的起点（即该 VO 的锥顶 Apex）总共落在了多少个其他 VO 的内部（记为初始引用计数）；
  3. 沿该边依次跨过每个交点，动态增减当前线段落在其他 VO 内部的计数；
  4. 凡是**计数严格为 0（即位于所有其他 VO 外部）**的相邻交点区间，生成一条有效外轮廓线段；
  5. 对全部（最多 5 个）VO 的所有边重复上述步骤，收集到的全部线段即拼成 Combined VO 的完整外周长（工程实现中需专门妥善处理**共线重叠边、重合交点、重合锥顶**三类几何退化情况）。
- **在连续轮廓上采样有限候选速度**：外轮廓上的点仍有无穷多个，《地平线》在联合 VO 上精确提取以下 **4 类几何特征点**作为离散候选集：
  - 联合 VO 的**所有顶点（Vertices）**；
  - 对联合 VO 的每一条边 $E$：
    1. 期望方向最大速率向量 $\vec{v}_{du} \cdot s_{\max}$（其中 $\vec{v}_{du} = \vec{v}_d / \|\vec{v}_d\|$）与边 $E$ 的交点；
    2. 边 $E$ 上距离期望速度终点 $\vec{v}_d$ **几何距离最近的点**；
    3. 边 $E$ 上模长恰好等于期望速率 $s_d$、最小移动速率 $s_{\min}$ 或最大移动速率 $s_{\max}$ 的点（即以原点为圆心、这三个速率为半径的圆与线段 $E$ 的交点）。
  - **运动学速率裁剪**：采样完成后，剔除所有速率模长落在实体允许区间 $[s_{\min}, s_{\max}]$ 之外的非法候选点。

#### （4）阶段 5：千锤百炼的 `effort` 代价评分公式（防抖动、防局部极小值、防贴障穿模的三合一利器！）
对所有合法候选速度，系统计算以下**避障努力度（`effort`，越小越优）**，选出代价最低者作为本帧避障速度：

$$\text{effort} = (1 - p_o)(400\alpha_d + 50\beta_d + 70\gamma) + 0.5(1 - p_t)(400\alpha_c + 50\beta_c) \tag{4}$$

公式中所有变量均已归一化至 $[0, 1]$，这串看似经验主义的权重背后蕴含着极深的调参智慧：
1. **宁可微幅减速，绝不轻易乱拐弯（方向权重 `400` vs 速率权重 `50`，高达 $8:1$）**：
   - $\alpha_d, \beta_d$ 分别为候选速度与**期望速度**的方向偏差和速率偏差；$\alpha_c, \beta_c$ 分别为与**当前实际速度**的方向偏差和速率偏差。
   - 高达 $8:1$ 的方向/速率惩罚比，使得机械兽遇到侧前方交叉障碍时，会优先选择**保持航向稍微收油减速让对方先过**（如原书图 6 中减速代价仅 `15`，而大幅转向代价高达 `31`～`97`），彻底根除了传统避障常见的左右乱晃“蛇皮走位”。
2. **角速度反向抑制项 $\gamma \in \{0, 1\}$（权重 `70`）**：当候选速度要求的转向方向与实体**当前角速度方向相反**时置 `1`，防止实体在临界点附近左右反复横跳摆尾。
3. **终点直达开关 $p_t \in \{0, 1\}$**：当实体非常接近目标点时 $p_t = 1$，此时后半项 $0.5(1 - p_t)(\dots)$ 直接归零——相当于**关掉当前运动惯性约束**，鼓励角色在临近终点时干脆利落地直接拐向目标点。
4. **静态贴障系数 $p_o \in [0, 1]$（全公式最精妙的灵魂参数！）**：衡量若实体沿直线朝目标点行进，距离撞上某个**静止障碍物的 VO** 有多近。当越贴近庞大静止障碍物或由多只机械兽组成的“肉墙”时，$p_o \to 1$，前半项 $(1 - p_o)(\dots)$ 趋近于 `0`，后半项（维持当前航向 $\alpha_c$ 与当前速率 $\beta_c$）占据绝对主导！它一石三鸟地解决了三大难题：
   - **绕越巨型障碍不回头**：激励机械兽坚定保持同一绕行方向，绕过大体型障碍或兽群人墙；
   - **逃离局部极小值（Local Minima）**：防止刚绕开一点就被期望速度拉回去陷入死循环；
   - **根治“矩形未计旋转”导致的贴障穿模**：强烈抑制机械兽在紧贴障碍物身旁时突然转向，恰好完美弥补了第 1 节“假设矩形不旋转”的理论短板！

---

### 4. 实战避坑指南与大师级工程巧思（3A 落地真相）

1. **技巧 1：用“过去 0.5 秒滑动平均速度”代替“上一帧瞬时速度”**
   - 直接读取障碍物上一帧的瞬时速度极易受动画根运动抖动或单帧物理噪点污染。改为对障碍物**过去 0.5 秒的速度求平均**，不仅彻底滤除了帧间高频噪声，还免费附赠了一个极具生物真实感的副产品——当目标突然急转变向时，周围个体会表现出约半秒的**自然反应延迟**，而不是像联网同步机器人一样瞬间整齐划一地条件反射。
2. **技巧 2：无解死锁双层安全阀 + 城市平民的《天际》式“顺势驻足”与“禁 360° 兜圈”**
   - **机械兽防卡死兜底**：当所有候选速度均不合法时，先返回零速度让机械兽停步等待；若停顿一小段时间后依然找不到任何合法避障速度，则触发安全机制**强行返回期望速度 $\vec{v}_d$ 硬挤过去**，确保绝不在极端边缘情况下永久卡死。
   - **城市平民拟人化包装**：受《上古卷轴 5：天际》（*Skyrim*）启发，当处于闲逛（Idle）状态的城市平民找不到合法避障速度被迫停下时，故意**延长其驻足停留时间**，营造出悠闲驻足观望的松弛感；同时实时检测平民是否即将走出极不自然的 **“360° 原地转圈避障”**，一旦发现苗头立即强制其停步驻足，两者结合大幅提升了城镇人群的自然度。
3. **技巧 3：果断的工程裁剪——圆矩混合降维与彻底无视 NavMesh 静态边界**
   - **圆与矩形混合交互**：游戏里同样存在适合用圆近似的人类与部分机械兽。圆与圆之间正常做双圆闵可夫斯基和；但遇到**圆与矩形混合**时，直接偷懒**先把圆转成外接正方形/矩形**再走矩形管线——因为混杂场景极少，根本不值得额外写一套圆与有向矩形精确求交代码。
   - **避障层完全无视 NavMesh 边界**：尽管《地平线》用导航网格（NavMesh）做全局寻路与移动空间硬约束，但**动态避障模块完全不读取 NavMesh 静态几何**！在广袤开阔的野外这省下了巨量开发与运行成本。万一避障把角色推撞到 NavMesh 边界上，角色只会停下，随后通常靠三种情况自愈：① 挡路障碍物走开了；② 下一帧选了远离边界的另一侧绕行；③ 角色固执地往边界方向挤，视觉上呈现为在障碍物和墙壁之间“硬挤过去（Squishing）”。作者坦言这对主城街巷是个冒险决定（狭窄走廊多的游戏绝不建议忽略静态几何，可改用 [Snape 2011] 将每条 NavMesh 边界当作静态线段障碍生成 VO），但对《地平线》的开放世界而言，事后证明这笔开发时间省得非常值。
4. **技巧 4：架构自省——速度控制与动画驱动的底层搏斗，以及对“真人避障”的颠覆性洞察**
   - **与动画驱动移动的冲突**：《地平线》的路径跟随系统是**动画优先于速度向量（Animation-driven）**的，根本不直接吃速度向量；为了强行接入 VO 算出的避障速度，工程上采取了一个“相当丑陋但管用（quite ugly, but does the trick）”的做法——**每帧临时篡改角色脚下的跟随路径点去迎合本帧避障速度**。这导致路径跟随与避障系统在底层互相拉扯，且 VO 天生带有类似车辆转向（Vehicle-like）的平滑机械感，放在机械兽身上恰到好处，放在鲜活的人类身上却反讽地显得“像个机器人”。
   - **对真人人群避障的终极顿悟**：游戏发售复盘时，团队发现即使城市平民执行了**几何上 100% 完美的无碰撞避障**，玩家看着依然觉得假——因为人类观察者对现实中同类的微动作太熟悉了。作者花数天研究真实街头人群录像后得出两个深刻结论：
     1. 人类步态充满无法用简洁规则穷举的随机扰动（受心情、年龄、性格、文化、天气、社交礼仪等无数上下文影响），**纯算法公式路线已触及拟真天花板**；
     2. **现实中的人类其实根本不擅长提前完美避障！人类真正极其擅长的是“避障过晚甚至避障失败后的临场补救行为（Recovery Behavior）”**（如侧身闪肩、急停歉意手势、擦肩调整等）。这也正是游骑兵工作室后续转向**机器学习（模仿真实人类避障数据）**的核心动因。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Velocity Obstacle (VO)** | 速度障碍（速度障碍锥） | 速度空间中的一个锥形禁区：只要双方保持当前速度不变，任何落入锥内的速度向量都将在未来某时刻导致碰撞 |
| **Combined VO** | 联合速度障碍 | 当前实体针对周边多个相关障碍物分别构建的多个 VO 锥体的几何并集（$\bigcup VO$），其外轮廓即临界安全避障速度集合 |
| **Rotational Invariance** | 旋转不变性 | 圆形无论如何绕中心旋转其几何包络都不变的性质；矩形缺乏该性质，是异形避障的核心难点 |
| **Minkowski Sum** | 闵可夫斯基和 | 将两个点集（如两个有向矩形）的所有向量两两相加的几何运算，可将“双形状碰撞”等价降维为“质点对扩张凸多边形碰撞” |
| **Conservative Collision Time** | 保守碰撞时间 | 假设实体以最大速率全力朝障碍物迎面撞去时粗略估算的最坏碰撞时间，用于每帧极速筛选出最紧迫的 Top-5 障碍物 |
| **Circumcircle** | 外接圆 | 恰好包围整个矩形顶点的最小圆，在预筛选阶段用其半径 $r_a, r_b$ 快速估算粗略间距 |
| **Omni-perception** | 全向感知 | 避障期间实体默认能知晓周围 $360^\circ$ 全部障碍物状态（但会手动滤除后方 $120^\circ$ 扇弧以防不自然的背后闪避） |
| **Avoidance Priority & Danger Area** | 避障优先级与危险区域 | 高优先级巨兽无视低优先级小怪的等级机制；巨兽前方投射“危险区域”唤醒静止小怪主动让道 |
| **String Pulling** | 拉绳算法（路径拉直） | 沿导航网格走廊移动时持续像拉紧绳子一样消除多余中间拐点、获取下一个直视目标路径点的平滑技术 |
| **VO Truncation** | 速度障碍锥截断 | 传统 VO 按预测时间阈值削去锥顶以忽略远期碰撞的操作；《地平线》为尽早启动避障**未做截断**，改在选障阶段按时间过滤 |
| **Desired Velocity ($\vec{v}_d$)** | 期望速度 | 假定前方没有任何动态障碍物时，实体沿当前路径朝目标点正常行进所希望采取的理想速度向量 |
| **Effort (Scoring Function)** | 避障努力度（代价评分函数） | 衡量某个候选避障速度偏离期望速度、改变当前惯性或逆转角速度所需综合代价的归一化评分公式，值越小越优 |
| **ORCA (Optimal Reciprocal Collision Avoidance)** | 最优互惠碰撞避免 | [van den Berg 2011] 提出的经典多智能体避障变体，假设双方各自承担一半避障责任并转化为半平面线性规划（本章未采用） |
| **Recovery Behavior** | （避障延迟/失败）补救行为 | 作者观察真实人群得出的核心概念：真人并不总是提前完美避障，而是依赖快撞上或擦碰瞬间丰富自然的肢体临场补救动作 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 1–11 页）保持 **100% 逐段、逐公式、逐列表、逐图 1:1 严格对应**，零删减、零合并、零缩写。英文原文置于引用块中，紧随其后为中文精译与几何/公式解析。

---

### 1 Introduction ｜ 1 引言

> The world of Horizon Zero Dawn is inhabited by a family of animal-inspired robots with vastly disparate sizes and forms. While this gives the player a delightful experience, it challenges traditional obstacle avoidance systems used in humanoid-based games like the Killzone series. Traditionally, obstacles are approximated as circles to take advantage of the rotational invariant nature of the circle, but in Horizon, the elongated nature of many of the robots makes circles a poor-fitting choice. Having large robots only accentuates this discrepancy even more. We needed a different solution for Horizon Zero Dawn because it was unacceptable for the robots to stay so far apart. We opted for velocity obstacles [Fiorini 1998] using rectangular shapes.

《地平线：零之曙光》（*Horizon Zero Dawn*）的世界里栖息着一大家族以动物为灵感的机械兽，它们的体型尺寸与外观形态差异悬殊。这种多样性虽然为玩家带来了赏心悦目的游戏体验，却对《杀戮地带》（*Killzone*）系列这类以人形角色为主的游戏所采用的传统避障系统提出了严峻挑战。传统做法通常将障碍物近似为圆形，以便利用圆的**旋转不变性（rotational invariant nature）**；但在《地平线》中，许多机械兽身躯狭长，用圆形来拟合效果极差，而巨型机械兽的存在更是将这种包络失真进一步放大。我们需要为《地平线：零之曙光》寻找一套截然不同的解决方案，因为让机械兽之间被迫隔开如此夸张的距离是绝对无法接受的。最终，我们选择了基于**矩形形状**的**速度障碍（Velocity Obstacles, VO）**方案 [Fiorini 1998]。

![Figure 1: Two Watchers can’t get close to each other if approximated by circles (left), but if using rectangles the gap disappears (right).](../images/12-fig1.png)
*图 1：如果用圆形来近似包络，两只守视者（Watcher）根本无法彼此靠近（左）；而改用矩形包络后，两者之间的虚假空隙就消失了（右）。*

> The velocity obstacle (VO) concept is well known in the game industry. Most papers and demos use circles to represent obstacles, but the VO formulation is actually shape agnostic, and theoretically can be used with any shape. Once more, the benefit of circles is their rotational invariant nature, which simplifies avoidance algorithms drastically, so the challenge of using any shape other than a circle is factoring in the rotation of the shape.

速度障碍（VO）的概念在游戏工业界早已耳熟能详。绝大多数学术论文与演示程序都使用圆形来表示障碍物，但 VO 的数学定义本身其实是**与形状无关（shape agnostic）**的，理论上可以应用于任何几何形状。正如前文所言，使用圆形的最大好处在于其旋转不变性能够大幅简化避障算法；因此，改用圆形以外任何其他形状的核心挑战，就在于如何将**形状自身的旋转（rotation）**纳入考量。

> Our first implementation of VOs using rectangles considered only the initial orientation of the rectangles, and then assumed that the rectangle would not rotate for any chosen avoidance velocity. Obviously this is not true, as entities will typically rotate to face their movement direction. But we used this concept in our first prototype to have an idea of how well it could perform. The pleasant surprise was that this approach turned out to be good enough for Horizon, and it didn’t seem worth the extra effort (and most likely performance cost) to factor in the rotation for different avoidance velocities. Although some clipping can occur when a robot changes directions abruptly nearby another robot, this was reduced by tweaking the scoring function to penalize rotations next to another obstacle, as explained in detail later. The final game only very occasionally has clipping, and even then, it is mostly on dense scenarios with a lot of movement, where the player attention is almost always focused somewhere else.

我们在实现基于矩形的 VO 第一版时，只考虑了各个矩形当前的初始朝向，并假设无论最终选定哪个避障速度，该矩形都不会发生旋转。这显然不符合实际情况，因为实体通常会旋转身体以朝向自身的移动方向。不过，我们在首个原型中还是先采用了这一简化思路，想摸底看看它到底能达到怎样的效果。令人惊喜的是，事实证明这种方法对于《地平线》而言已经**足够出色（good enough）**了，似乎完全不值得再花费额外的研发精力（以及极大概率随之而来的性能开销）去把不同避障速度引发的旋转计算进去。虽然当一只机械兽在另一只机械兽身旁突然急转弯变向时确实会发生少许穿模（clipping），但正如后文将详细解释的那样，我们通过微调评分函数、对“紧挨着其他障碍物时的转向行为”施加惩罚，显著减少了此类现象。在最终发售的成品游戏中，穿模极少发生；即便偶尔出现，也大多发生在包含大量高速运动的密集混战场景中，而此时玩家的注意力几乎总是集中在别处。

> In the next sections I go step by step through the final obstacle avoidance algorithm implemented in Horizon Zero Dawn, pointing out when a certain step has been highly tweaked for the specifics of Horizon, and if you should adjust it for your own game if planning to adopt this algorithm. At the end I present some conclusions and personal thoughts to move obstacle avoidance a step forward towards greater realism.

在接下来的各个章节中，我将一步步拆解《地平线：零之曙光》最终落地的完整避障算法，并在某些针对《地平线》特殊需求做过深度定制的环节予以特别说明，指出如果你打算在自己的游戏中采用这套算法应当如何相应调整。在文章最后，我还会分享一些总结复盘与个人思考，探讨如何将避障技术向更高的真实感再推进一步。

---

### 2 Gathering the most relevant obstacles ｜ 2 收集最相关的障碍物

> The first step of the avoidance algorithm is to gather those obstacles that are most relevant. The cost of generating VOs for many obstacles, and especially generating the combined VO that we’ll see later, can be expensive. Intuitively, when there are many obstacles we’re interested mainly in the nearby ones, but measured in collision time, not in distance [Karamouzas 2014]. Taking advantage of this, we limit the obstacle avoidance to a subset of the obstacles. Specifically, in Horizon we select up to 5 obstacles every update.

避障算法的第一步，是收集那些**最相关的障碍物**。为大量障碍物逐一生成 VO——尤其是生成我们稍后将看到的“联合速度障碍（combined VO）”——计算代价可能会非常高昂。从直觉上讲，当周围存在许多障碍物时，我们主要关心的是那些“近处”的障碍物，但这里的“远近”应当**用碰撞时间（collision time）来衡量，而非空间距离** [Karamouzas 2014]。利用这一洞察，我们将避障计算限制在全部障碍物的一个子集内。具体而言，在《地平线》中，每次更新我们**最多只选取 5 个障碍物**。

> Obstacles are selected based on what we call the *conservative collision time*. This is a rough estimate of the time it would take for an entity $a$ to collide with an obstacle $b$ in the worst case (i.e. when $a$ chooses a velocity that takes $a$ the fastest possible towards $b$):

障碍物的筛选依据是我们称之为**保守碰撞时间（conservative collision time）**的指标。它粗略估算了在最坏情况下（即当实体 $a$ 选择了一个能让自己以最快速度冲向障碍物 $b$ 的速度向量时），实体 $a$ 与障碍物 $b$ 发生碰撞所需的时间：

$$\text{conservative\_collision\_time}(a, b) = \frac{\text{rough\_gap}(a, b)}{\text{max\_approach\_speed}(a, b)} \tag{1}$$

> where

其中：

$$\text{rough\_gap}(a, b) = d_{ab} - (r_a + r_b) \tag{2}$$

> and

且：

$$\text{max\_approach\_speed}(a, b) = s_{a_{\max}} + \vec{v}_b \cdot (\vec{p}_a - \vec{p}_b)_u \tag{3}$$

> with $d_{ab}$ being the distance between the center positions $\vec{p}_a$ and $\vec{p}_b$ of $a$ and $b$ respectively, $r_a$ and $r_b$ the radii of the circumcircles of the respective rectangles of $a$ and $b$, $s_{a_{\max}}$ the maximum speed at which $a$ can move, and $\vec{v}_b$ the current velocity of $b$. See Figure 2 for an example where an obstacle farther away than a closer obstacle has a higher relevancy.

上式中，$d_{ab}$ 分别为实体 $a$ 与障碍物 $b$ 的中心位置 $\vec{p}_a$ 和 $\vec{p}_b$ 之间的距离，$r_a$ 和 $r_b$ 分别为 $a$ 和 $b$ 各自矩形的**外接圆（circumcircles）**半径，$s_{a_{\max}}$ 是实体 $a$ 所能达到的最大移动速率，$\vec{v}_b$ 是障碍物 $b$ 的当前速度向量（注：$(\vec{p}_a - \vec{p}_b)_u$ 表示从 $\vec{p}_b$ 指向 $\vec{p}_a$ 的单位向量）。参见图 2 给出的示例：一个空间距离更远的障碍物，反而比距离更近的障碍物具有更高的避障相关性。

> From all obstacles, we choose those which have a smaller conservative collision time. The *conservative_collision_time(a,b)* function is highly inaccurate, but it’s fast and sufficient to give us a good subset of the most relevant obstacles to consider for avoidance.

在所有候选障碍物中，我们优先选取保守碰撞时间更小的那些。虽然 `conservative_collision_time(a, b)` 函数算出的时间非常不精确，但它计算极快，而且完全足以帮我们筛选出一个高质量的最相关障碍物子集，供后续避障阶段处理。

![Figure 2: A farther obstacle is more relevant if it has a smaller estimated collision time.](../images/12-fig2.png)
*图 2：如果远处障碍物的预估碰撞时间更短，它就比近处障碍物更具相关性。（图中数值演算解读：设 $r_a = r_b = r_c = 1$，自身最大速率 $s_{a_{\max}} = 2$。障碍物 $b$ 虽远在 $d_{ab} = 5$ 处，但正迎面驶来，$\vec{v}_b \cdot (\vec{p}_a - \vec{p}_b)_u = 1.5$，算得保守碰撞时间为 $\frac{5 - (1+1)}{2 + 1.5} \cong \mathbf{0.86}$；而障碍物 $c$ 虽近在 $d_{ac} = 2.5$ 处，却正背向驶离，$\vec{v}_c \cdot (\vec{p}_a - \vec{p}_c)_u = -1.5$，算得保守碰撞时间为 $\frac{2.5 - (1+1)}{2 - 1.5} = 1$。因此更远的 $b$ 威胁更紧迫！）*

> In some situations we don’t want to avoid an obstacle, but rather delegate to the obstacle the responsibility to avoid us. In Horizon there are three cases where this happens:

在某些情形下，我们并不希望当前实体去躲避某个障碍物，而是希望把避障的责任委托给那个障碍物，让对方来躲避我们（或直接无需避让）。在《地平线》中，以下三种情况会触发这种处理：

> - **The obstacle is at the back of the entity.** During obstacle avoidance the entities have omni-perception. This is convenient, but we don’t want an entity trying to avoid an obstacle approaching from behind. To prevent this we filter out all the obstacles within a 120 degrees arc at the back.
> - **The obstacle has a lower avoidance priority.** In Horizon, the king of the robots doesn’t step aside for puny robots. To achieve this, each robot is given an avoidance priority and robots with smaller avoidance priority are ignored. This also means that stationary robots will have to move out of the way of higher priority robots. The details of this behavior are outside the scope of this chapter, but briefly it’s a combination of placing a “danger area” in front of the higher priority robot and having the stationary robots move aside when they detect that they are inside a danger area.
> - **The obstacle is located beyond the target destination.** We don’t want to try to avoid collisions that would occur after reaching the destination. Velocity obstacles can be built to ignore such collisions, but we’ll see in the next section that we don’t use this extension, and why. In practice we found that just ignoring obstacles beyond the destination is good enough. Of note here is that in Horizon the target destination is the next point on the path, and the path is “string pulled” continuously as the robot moves.

- **障碍物位于实体的后方。** 在避障计算期间，所有实体都具备全向感知（omni-perception）能力。这在工程上很方便，但我们绝不希望看到一个实体诡异地试图躲避从自己正后方靠近的障碍物。为了防止这种现象，我们会直接过滤掉位于实体正后方 $120^\circ$ 扇弧范围内的所有障碍物。
- **障碍物的避障优先级更低。** 在《地平线》里，“机械兽之王”是绝不会给弱小机械兽让路的。为了实现这一点，每种机械兽都被赋予了一个**避障优先级（avoidance priority）**，所有避障优先级低于自身的机械兽都会被直接无视。这也意味着，处于静止状态的低优先级机械兽必须主动给高优先级机械兽腾出道路。该让路行为的具体实现细节超出了本章的讨论范畴，但简而言之，它是通过在移动的高优先级机械兽前方放置一个**“危险区域（danger area）”**，并让静止的机械兽在检测到自身处于危险区域内时主动移步闪开来实现的。
- **障碍物位于目标目的地之后。** 我们不希望实体去费力躲避那些“要等到达目的地之后才会发生”的碰撞。虽然可以通过扩展速度障碍（即截断锥体）来忽略此类碰撞，但在下一节中我们将看到我们并没有采用这种扩展，以及背后的原因。在实践中我们发现，直接忽略位于目的地之后的障碍物就已经足够好了。这里值得补充说明的是，在《地平线》中，“目标目的地”指的是寻路路径上的下一个路径点，并且随着机械兽的移动，这条路径会持续进行**“拉绳平滑”（string pulled）**处理。

---

### 3 Building the velocity obstacles ｜ 3 构建速度障碍（VO）

> Once we have the most relevant obstacles, we have to build the velocity obstacle for each one of them. A velocity obstacle is a well-known concept [Fiorini 1998], but in this section I will still go over an overview of how a velocity obstacle is built, and especially the particularities of how they are build in Horizon.

拿到了最相关的障碍物列表后，接下来就必须为其中的每一个障碍物构建对应的速度障碍（VO）。速度障碍是一个广为人知的经典概念 [Fiorini 1998]，但在本节中，我仍将扼要回顾速度障碍的构建流程，尤其是它们在《地平线》中构建时的独特之处。

> Consider the two robots shown in Figure 3, a Watcher and a Thunderjaw, each with a different rectangle used for its obstacle representation, and let the Watcher be the one avoiding the Thunderjaw. To generate the VO, we first want to reduce the two shapes problem to a point and a shape problem. We do this by adding the two rectangles together in an operation that’s called the Minkowski sum, in which each vector of one set (the rectangle of the Watcher) is added to all the vectors of another set (the rectangle of the Thunderjaw). Visually you can imagine it as if the rectangle of the Thunderjaw is being expanded by the rectangle of the Watcher. Figure 3 shows this expansion by placing the Watcher’s rectangle on each one of the vertices of the Thunderjaw’s rectangle, and then connecting all the external vertices like if we were running an elastic band around them. The elastic band conforms the perimeter of the shape resulting from the Minkowski sum.

请看图 3 所示的两只机械兽——一只**守视者（Watcher）**和一只**雷霆牙（Thunderjaw）**，它们各自使用不同尺寸与朝向的矩形作为自身的障碍物几何表示，这里假设由守视者负责躲避雷霆牙。为了生成 VO，我们首先要把“两个几何形状之间的碰撞问题”降维简化为“一个质点与一个几何形状之间的碰撞问题”。为此，我们通过一种名为**闵可夫斯基和（Minkowski sum）**的运算将两个矩形相加：把其中一个集合（守视者的矩形）中的每一个向量，分别加到另一个集合（雷霆牙的矩形）中的所有向量上。从视觉直觉上，你可以把它想象成雷霆牙的矩形被守视者的矩形向外“扩张”了一圈。图 3 直观展示了这一扩张过程：将守视者的矩形依次放到雷霆牙矩形的每一个顶点上，然后像在最外围套上一根橡皮筋那样，把所有最外侧的顶点连接起来。这根绷紧的橡皮筋所围出的周界，就是闵可夫斯基和运算所得新形状的外轮廓。

> Next, we create an infinite cone by intersecting rays from the position of the Watcher with the outer bounds of the Thunderjaw (after computing the Minkowski sum). Finally, we offset this cone by the velocity of the Thunderjaw. The resulting cone is the velocity obstacle, and its main characteristic is that any velocity vector the Watcher takes which falls inside the velocity obstacle means that the Watcher will collide at some point in time with the Thunderjaw, as long as both robots keep the same velocities. On the other hand, if the velocity vector falls outside the velocity obstacle then it’s guaranteed that there won’t be a collision, again as long as both robots keep the same velocities.

下一步，我们从守视者当前所在位置向雷霆牙（经闵可夫斯基和扩张之后）的外边界两侧发射相切射线，构造出一个无限延伸的锥体（infinite cone）。最后，我们将这个无限锥整体按雷霆牙当前的速度向量 $\vec{v}_b$ 进行平移偏移。平移后得到的锥体就是**速度障碍（VO）**，它的核心性质在于：只要两只机械兽都保持各自的速度不变，守视者所采取的任何落在该速度障碍锥**内部**的速度向量，都意味着守视者必将在未来的某个时刻与雷霆牙相撞；反之，如果速度向量落在该速度障碍锥**外部**，那么只要双方保持匀速，就绝对保证不会发生碰撞。

![Figure 3: Velocity obstacle (dark grey cone) for a Watcher induced by a Thunderjaw.](../images/12-fig3.png)
*图 3：由雷霆牙（Thunderjaw）对守视者（Watcher）所诱发生成的速度障碍（图中深灰色锥形区域，由浅色切线锥沿雷霆牙速度 $\vec{v}_b$ 平移得到）。*

> Typically when constructing a VO you perform one additional step, which consists of truncating the VO cone by an amount proportional to how far ahead in time you want to look for collisions. So, some velocity vectors that result in collisions beyond the time threshold will be considered collision free. Although we considered truncating the cones based on the size of the obstacle to avoid, at the end we found that we always wanted to start avoiding as soon as possible, so the VOs of Horizon are not truncated. Instead, we filter obstacles beyond a collision time threshold during the object selection phase.

通常在构建标准 VO 时，人们还会多执行一个附加步骤：根据你希望向前预测多长时间内的碰撞，按比例**截断（truncating）** VO 锥体的尖端。这样一来，那些虽然会导致碰撞、但碰撞发生时刻超出该时间阈值的速度向量，就会被视为“无碰撞安全速度”。尽管我们也曾考虑过根据待避让障碍物的体型大小来动态截断锥体，但最终在实践中发现，我们总是希望机械兽能够**尽早开始避障动作**，因此《地平线》中的 VO **不做任何截断**。作为替代，我们在前一节的对象筛选阶段，直接把碰撞时间超出阈值的远期障碍物过滤掉。

> This VO is specific to this Watcher-Thunderjaw pair. A specific VO has to be built for each other obstacle the Watcher has to avoid.

上面构建的这个 VO 仅针对“守视者—雷霆牙”这一对特定组合。对于守视者需要躲避的其他每一个相关障碍物，都必须分别构建一个专属的 VO。

---

### 4 Selecting the avoidance velocity ｜ 4 选择避障速度

> We now have the velocity obstacles for the most relevant obstacles. This tells us which velocities are collision free and which aren’t. At this point, we check if the desired velocity (i.e. the velocity the entity would move if there were no obstacles) falls outside all the VOs. If that’s the case then we know the entity won’t collide and we’re done.

现在，我们已经拿到了所有最相关障碍物的速度障碍（VO）。这告诉了我们哪些速度是无碰撞的安全速度，哪些不是。此时，我们先检查**期望速度（desired velocity**，即假定前方没有任何障碍物时实体本应采取的移动速度）是否落在所有 VO 锥体的外部。如果是，我们就知道实体按当前意愿前进绝不会发生碰撞，本帧避障流程直接宣告完成。

> On the other hand, if the desired velocity falls inside one of the VOs, then the entity has to choose one of the velocities outside all of the VOs in order to avoid the obstacles. Selecting the best avoidance velocity among all the ones that fall outside the VOs depends on a combination of different and highly subjective criteria, but regardless of that criteria, it makes sense to assume that this velocity will fall on the edge of one of the VOs [Guy 2009][Snape 2011]. Such a velocity will avoid the obstacle by a minimum margin, which intuitively is what you’d expect.

反之，如果期望速度落在了其中任何一个 VO 的内部，那么实体就必须在所有 VO 的外部挑选出一个新的速度，以便避开这些障碍物。究竟该如何从落在所有 VO 外部的无数安全速度中挑出“最佳避障速度”，取决于多种不同且高度主观的评判标准组合；但无论采用怎样的评判标准，一个非常合理的几何假设是：**最佳避障速度必然落在某一个 VO 的边缘（edge）上** [Guy 2009][Snape 2011]。因为落在边缘上的速度意味着以“最小必要裕度”擦着障碍物边缘避开它，这完全契合人们的直觉预期。

#### 4.1 Building the combined VO ｜ 4.1 构建联合速度障碍（Combined VO）

> Figure 4 shows the Watcher and Thunderjaw from Figure 3, and their VO ($VO_{ab}$). But now there’s a second Watcher, which the first Watcher must also avoid, and so, a VO is created for it ($VO_{ac}$). The union of the two VOs is what I call the *combined VO*, shown in thick lines in Figure 4. We need to calculate the edges of the combined VO for the next step.

图 4 展示了图 3 中的那只守视者与雷霆牙，以及它们之间的速度障碍（$VO_{ab}$）。但现在场景中又出现了第二只守视者，第一只守视者同样必须避开它，因此系统也为这第二只守视者创建了一个速度障碍（$VO_{ac}$）。这两个 VO 的并集（union）就是我所说的**联合速度障碍（combined VO）**，在图 4 中以粗黑线标出轮廓。我们需要计算出这个联合 VO 的所有外边界线段，以供下一步采样使用。

> The following steps describe how the combined VO is generated in Horizon:

以下步骤描述了《地平线》中生成联合 VO 的具体几何算法：

> 1. For each edge of a VO, find all the intersections among the edges of the other VOs.
> 2. Count how many VOs the start of the edge (the apex of the VO) is in.
> 3. After each intersection keep a count of how many VOs the edge is in.
> 4. Build a segment for each pair of consecutive intersection points outside all the VOs.
> 5. Repeat steps 1 to 4 for all the VOs.

1. 对于某个 VO 的每一条边，求出它与其他所有 VO 各条边之间的全部交点。
2. 统计该条边的起点（即该 VO 的锥顶 apex）总共落在了多少个其他 VO 的内部。
3. 沿着该边每跨过一个交点，就动态更新当前边段共处在多少个其他 VO 内部的计数。
4. 对于每一对**处于所有其他 VO 外部（即内部计数为 0）**的相邻交点（含射线无穷远端或端点），构造一条外轮廓线段。
5. 对所有 VO 重复执行第 1 步至第 4 步。

> All the segments from step 4 will form the perimeter of the combined VO, which is what we're looking for. Note that you’ll have to deal with special cases like overlapping edges, coincident intersection points and VOs with a coincident apex.

第 4 步产出的所有线段拼接在一起，就构成了我们所求的联合 VO 外周界（perimeter）。请注意，在实际编码实现时，你必须妥善处理诸如**共线重叠边（overlapping edges）、重合交点（coincident intersection points）以及多个 VO 锥顶恰好重合（VOs with a coincident apex）**等特殊几何退化情况。

![Figure 4: The combined VO (dark grey area) is the union of all the VOs.](../images/12-fig4.png)
*图 4：联合速度障碍（深灰色区域及粗黑线轮廓）是所有单个速度障碍（如 $VO_{ab}$ 与 $VO_{ac}$）的并集。*

#### 4.2 Generating the candidate velocities ｜ 4.2 生成候选速度

> Once we have the perimeter of the combined VO, we have the subset of velocities that lie along the edge of a VO, but this still gives us an infinite choice of velocities. We need to reduce this to a small subset that can be scored in the next step. In Horizon we select as candidate velocities those velocities that meet one of the following criteria:

拿到联合 VO 的外周界之后，我们就得到了所有位于 VO 边缘上的安全速度子集；但这依然是一条连续边界，包含无穷多个可选的速度向量。我们需要将其进一步缩减为一个规模很小的离散子集，以便在下一步中逐一打分评估。在《地平线》中，我们选取满足以下任一几何条件的点作为**候选速度（candidate velocities）**：

> - Any vertex of the combined VO
> - For each edge E of the combined VO:
>   - The intersection of $\vec{v}_{du} \cdot s_{\max}$ against E
>   - The closest point on E to $\vec{v}_d$
>   - The points on E whose velocity vector has a magnitude of $s_d$, $s_{\min}$ or $s_{\max}$

- 联合 VO 的**任意顶点（vertex）**；
- 对于联合 VO 的**每一条边 $E$**：
  - 向量 $\vec{v}_{du} \cdot s_{\max}$ 与边 $E$ 的交点；
  - 边 $E$ 上距离期望速度 $\vec{v}_d$ 几何距离最近的点；
  - 边 $E$ 上速度向量模长恰好等于 $s_d$、$s_{\min}$ 或 $s_{\max}$ 的点（即三个同心速率圆与边 $E$ 的交点）。

> with $\vec{v}_d$ being the desired velocity, $\vec{v}_{du}$ the unit vector of $\vec{v}_d$, $s_d$ the length of $\vec{v}_d$, and $s_{\min}$ and $s_{\max}$ the entity’s minimum and maximum movement speed respectively (see Figure 5).

其中，$\vec{v}_d$ 为期望速度，$\vec{v}_{du}$ 为 $\vec{v}_d$ 的单位方向向量，$s_d$ 为 $\vec{v}_d$ 的模长（期望速率），而 $s_{\min}$ 与 $s_{\max}$ 则分别为该实体允许的最小移动速率和最大移动速率（参见图 5）。

![Figure 5: All the candidate avoidance velocities lay on the edge of the combined VO.](../images/12-fig5.png)
*图 5：所有采样生成的候选避障速度（图中小圆圈标记处）均落在联合 VO 的粗黑边缘上；虚线同心圆分别标示了最小速率 $S_{\min}$、期望速率 $S_d$ 与最大速率 $S_{\max}$ 的运动学边界。*

> Even if there is a valid velocity that will avoid all the obstacles, entities have movement restrictions that may forbid taking that velocity. In this case we have to filter out these velocities. For example, in Figure 5 the two candidate velocities outside the allowed movement speed range of the Watcher are discarded.

即便某个速度在几何上能够避开所有障碍物，实体自身的运动学限制也可能禁止它采用该速度。在这种情况下，我们必须把这些超出运动能力限制的速度过滤掉。例如在图 5 中，落在守视者允许移动速率区间（$[S_{\min}, S_{\max}]$ 圆环）之外的那两个候选速度（右下角靠近锥顶与底边的圆圈）就会被直接剔除丢弃。

#### 4.3 Scoring the candidate velocities ｜ 4.3 为候选速度评分

> The next step is to score the candidate velocities. Equation 4 shows the exact scoring function used in Horizon, but don’t try to read too much into it. It’s not based on any mathematical proof, but rather it’s the evolution of a long story of tweaks specific to the different robot sizes in Horizon and their particular behaviors. I provide it more for inspiration than anything else, at the end you want to write your own.

下一步是为所有合法候选速度打分。公式 (4) 展示了《地平线》实际使用的精确评分函数，但请不要对它的具体系数做过度数学解读——它并非源自任何严格的数学定理证明，而是针对《地平线》中形形色色的机械兽尺寸及其特殊行为表现，历经漫长反复调参演化而来的产物。我把原式完整列在这里更多是为了给你提供启发，归根结底，你应当针对自己的游戏编写专属的评分函数。

$$\text{effort} = (1 - p_o)(400\alpha_d + 50\beta_d + 70\gamma) + 0.5(1 - p_t)(400\alpha_c + 50\beta_c) \tag{4}$$

> All parameters in Equation 4 are normalized to $[0,1]$. $\alpha_d$ is the deviation from the desired direction, $\beta_d$ is the deviation from the desired speed, $\alpha_c$ is the deviation from the current direction, $\beta_c$ is the deviation from the current speed, and $\gamma$ is a binary parameter set to $1$ when the candidate velocity turns against the current angular velocity. The equation is governed by two main parameters: the proximity to a static obstacle ($p_o$) and the proximity to the target destination ($p_t$). $p_t$ is a binary parameter set to $1$ when close to the target destination. Its purpose is to prefer velocities that take directly to the destination when almost there. $p_o$ is a linear measure of how close the entity is from colliding with the VO of a stationary obstacle, if following a linear trajectory towards the target destination. It encourages a robot to keep the same avoidance direction when avoiding much larger obstacles or groups of obstacles forming a wall. It also helps prevent a robot from getting trapped in local minima and reduces the chance of turning when next to an obstacle, which is when clipping occurs.

公式 (4) 中的所有参数均归一化到 $[0, 1]$ 区间。其中：
- $\alpha_d$ 是相对于**期望方向**的角度偏差；
- $\beta_d$ 是相对于**期望速率**的速率偏差；
- $\alpha_c$ 是相对于**当前方向**的角度偏差；
- $\beta_c$ 是相对于**当前速率**的速率偏差；
- $\gamma$ 是一个二值参数（取 `0` 或 `1`），当候选速度所要求的转向方向与当前角速度方向**相反**时置为 `1`。

整个方程由两个主控参数进行全局调节：**与静态障碍物的接近度（$p_o$）**以及**与目标目的地的接近度（$p_t$）**。其中，$p_t$ 是一个二值参数，当实体已经非常接近目标目的地时置为 `1`（此时后半项归零）；它的作用是在快要抵达终点时，优先青睐那些能直接朝目的地冲过去的速度。而 $p_o$ 则是一个线性度量值，衡量倘若实体沿着朝向目标目的地的直线轨迹前进，距离撞上某个**静止障碍物的 VO** 有多近。当躲避体型远大于自身的巨型障碍物、或是由多只障碍物排成一堵“墙”时，较大的 $p_o$ 会压低前半项权重，激励机械兽坚定维持当前的绕行方向不变。这不仅有助于防止机械兽陷入**局部极小值（local minima）**陷阱，还大幅降低了机械兽在紧挨着障碍物身旁时突然转向的概率——而那种贴障急转弯，恰恰就是发生矩形穿模（clipping）的时刻！

![Figure 6: The Watcher prefers to slow down a bit to avoid the obstacles than to turn.](../images/12-fig6.png)
*图 6：相比于大幅拐弯（代价 `31`～`97`），守视者更倾向于保持方向、稍微减速一点（最小 `effort` 代价仅为 `15`）来避开前方的障碍物。*

> The candidate velocity with best score (or least effort if using Equation 4) is the avoidance velocity the entity has to follow for this game update. In Horizon entities move following a path, not velocity vectors. To have the entity follow the avoidance velocity we modify the path to match the avoidance velocity for one update. This is quite ugly, but does the trick.

得分最优（即使用公式 4 算出的 `effort` 努力度代价最小）的那个候选速度，就是该实体在本次游戏帧更新中应当遵循的最终避障速度。在《地平线》中，实体的底层移动机制是沿着一条**路径（path）**行走，而不是直接由速度向量驱动。为了让实体遵循算出来的避障速度，我们会在单次帧更新内**临时修改路径点以匹配该避障速度**。这种做法在架构上相当丑陋（quite ugly），但在实战中确实管用（does the trick）。

> Finally, in some situations there won’t be any valid avoidance velocity. In this case a null velocity is returned, causing the robot to stop. If, after a short while, there still isn’t any valid avoidance velocity, then the desired velocity is returned instead. This is rare, but it’s a safety mechanism to ensure that the robot doesn’t get trapped in an edge case.

最后，在某些极端拥挤的情形下，可能根本找不到任何合法的候选避障速度。此时算法会返回一个零速度（null velocity），让机械兽原地停下。如果等待一小段时间之后依然没有任何合法的避障速度可用，算法就会改为直接返回原始的期望速度。这种情况极少发生，但它是不可或缺的一道**防卡死安全机制**，可确保机械兽绝不会在极端边缘情况下被永久困死。

---

### 5 Odds and ends ｜ 5 补充细节与工程拾遗

> There are a couple of additional aspects related to obstacle avoidance worth mentioning. These are not part of the obstacle avoidance algorithm itself, but they have a big impact on the final avoidance quality, and movement overall.

还有一些与避障密切相关的外围细节非常值得一提。它们虽然不属于避障核心几何算法本身，却对最终呈现的避障品质以及整体移动观感有着举足轻重的影响。

> One is the velocity of the obstacles. Instead of using the velocity of the last frame, velocities for obstacles are averaged over their last half second. This eliminates any noise in the velocity for a particular frame and also gives a more natural delayed reaction to those obstacles that suddenly change their trajectory.

第一点是**障碍物速度的取值方式**。我们没有直接使用障碍物在上一帧的瞬时速度，而是对障碍物**过去半秒钟（0.5 秒）内的速度求平均值**。这样做不仅彻底消除了特定单帧中可能出现的速度噪点，还带来了一个极其自然的“反应延迟”效果——当某个障碍物突然急转变向改变轨迹时，周围角色不会在下一帧瞬间机械地同步响应，而是展现出更符合直觉的半秒延迟反应。

> Another “trick” we use in Horizon is to have the civilians in idle behavior prolong their stops when failing to find an avoidance velocity. This is inspired by observing the civilian behavior in The Elder Scrolls: Skyrim, and gives the illusion that the civilians are relaxed, which matches well with the relaxed movement they use to move around the city.

我们在《地平线》里使用的另一个“小花招”，是让处于日常闲逛（idle）行为下的城市平民在找不到合法避障速度而被迫停步时，**主动延长停下驻足的时间**。这一设计灵感源自我们对《上古卷轴 5：天际》（*The Elder Scrolls: Skyrim*）中平民行为的观察；它能给玩家营造出一种“市民们气定神闲、毫不匆忙”的错觉，与他们在城内漫步时松弛悠闲的移动步态相得益彰。

> Also, regarding civilians, we sometimes observed them performing a 360 degree loop to avoid an obstacle. This looks very unnatural, so we detect when a civilian is potentially starting a 360 degree loop and force it to stop instead. This, when combined with the prolonged stop trick, results in more human-like behavior.

同样是针对城市平民，我们有时会观察到他们为了躲避某个障碍物而在原地走出一个 $360^\circ$ 大兜圈。这在视觉上显得极其滑稽且不自然，因此我们专门加入了检测逻辑：一旦发现某个平民有开始走 $360^\circ$ 原地兜圈的苗头，就立刻强制他停下脚步。这一招与前面提到的“延长驻足时间”技巧结合起来，让城镇平民呈现出了更具人味儿的自然表现。

> We must also point out that, despite this chapter being focused on rectangular-shaped robots, Horizon also has humans and robots that are better approximated by circles. We do perform the Minkowski sum between two circles, but when the VO involves a rectangle and a circle we just convert the circle to a rectangle first. The situations where both shapes mix is rare in Horizon, so it didn’t seem worth the extra development time to address this more precisely.

我们还必须指出，尽管本章重点探讨的是矩形包络的机械兽，但《地平线》中同样存在用圆形近似效果更好的人类角色与部分近似圆形的机械兽。在两个圆形实体之间，我们确实会直接执行双圆闵可夫斯基和；但每当构建 VO 遇到**“一个矩形与一个圆形”混合交互**的情况时，我们干脆**先把那个圆形直接转换成外接矩形**，再统一走双矩形流程。在《地平线》的实际游玩中，两种形状混杂避障的场合非常罕见，因此实在不值得为了追求那一点几何精度去耗费额外的开发时间。

> So far, no mention has been made about static geometry. Horizon uses a navmesh for path planning and constraining entities inside the navigation space. Despite this, obstacle avoidance in Horizon entirely ignores the navmesh. Due to the open nature of the world, where most of the movement occurs in open space, the extra development time required to support this was determined to be better spent in other areas. In those cases where the avoidance hits a navmesh boundary, the entity just stops. When it starts moving again the collision usually resolves itself in one of three ways: either the obstacles the entity was trying to avoid have moved and the way is now clear, the entity chooses to avoid away from the navmesh boundary, or the entity insists on avoiding towards the navmesh boundary. If the last case keeps repeating the visual effect is an entity “squishing” through an obstacle and a wall. There were concerns that this could be too noticeable in the cities, so the decision was risky, but in retrospective I think it was the right decision. Still, I wouldn’t recommend neglecting the static geometry if you can afford it - this problem will occur too frequently in games with many narrow areas. An option is the solution proposed by [Snape 2011] to handle static obstacles, where each navmesh edge would be a line static obstacle, and then a velocity obstacle would be generated for it as per usual.

到目前为止，我们只字未提**静态场景几何体（static geometry）**。《地平线》使用导航网格（navmesh）来进行全局路径规划，并将实体的位置严格约束在可行走导航空间内部。尽管如此，**《地平线》的动态避障系统却完全无视了导航网格！** 鉴于本作广袤的开放世界属性，绝大多数角色移动都发生在开阔地带，经过评估，团队认为把支持静态边界避障所需的额外开发时间花在其他刀刃上更有价值。在避障把实体推撞到导航网格边界的那些少数情况下，实体只会简单地停下来。当它随后重新开始尝试移动时，碰撞通常会通过以下三种方式之一自行化解：要么它原本试图躲避的动态障碍物已经走开、前方道路恢复畅通；要么实体在重新评分时改选了远离导航网格边界的另一侧绕行；要么实体依然固执地往导航网格边界那一侧硬挤——如果最后这种情况反复持续发生，最终呈现出的视觉效果就是该实体在动态障碍物和墙壁之间“硬生生挤过去（squishing）”。当时团队内部也曾担忧这种硬挤现象在主城街巷里会不会太过扎眼，所以这是一个颇具风险的决策；但事后复盘来看，我认为这是完全正确的取舍。话虽如此，如果你的开发预算允许，我仍然**不建议忽略静态几何体**——在包含大量狭窄走廊与室内区域的游戏里，这个问题发生的频率会高得多。一种可行的标准解法是采用 [Snape 2011] 提出的静态障碍物处理方案：将每一条导航网格边界边（navmesh edge）视作一条线段状的静态障碍物，然后照常为该线段生成对应的速度障碍（VO）。

> One last aspect worth mentioning is the performance cost of the obstacle avoidance algorithm presented in this chapter. Its implementation in Horizon takes about 60µs per entity in dense areas (e.g. a herd of 20 robots fleeing), running on a PlayStation 4. This accounts for about ⅓ of the CPU time spent in movement, excluding animation logic.

最后一个值得交代的工程指标，是本章所介绍的这套避障算法的实际性能开销。在 PlayStation 4 主机上运行时，《地平线》的这套实现在密集区域（例如一群由 20 只机械兽组成的兽群集体逃窜时），**平均每个实体每帧耗时约为 `60µs`（60 微秒）**。这大约占了除动画逻辑之外整个移动系统 CPU 耗时的三分之一（$1/3$）。

> Finally, even though Horizon uses the basic VO algorithm, it is worth mentioning variations of this algorithm which we did not use. A popular variation is ORCA [van den Berg 2011], which incorporates the knowledge that other entities are also avoiding, while also focusing on improving the performance. Then, outside the domain of velocity obstacles, some developers have favored animation driven avoidance algorithms due to the conflict of combining a steering based avoidance solution (like velocity obstacles) with an animation driven locomotion system [Anguelov 2013].

在进入结语前，尽管《地平线》采用的是基础版 VO 算法架构，但还是有必要提一下我们未曾采用的几种著名算法变体。其中最流行的一种变体是 **ORCA（最优互惠碰撞避免）** [van den Berg 2011]，它将“其他实体也正在同时主动避障”这一互惠先验知识纳入了数学模型，同时也非常注重提升大规模求解性能。而在速度障碍家族之外，也有不少开发者由于深感“将基于转向速度的避障方案（如 VO）与基于动画驱动的运动系统（animation-driven locomotion）强行结合”会产生严重冲突，转而青睐**纯动画驱动的避障算法** [Anguelov 2013]。

---

### 6 Conclusion ｜ 6 结语

> This chapter presented how Horizon Zero Dawn uses velocity obstacles for obstacle avoidance, and it shows how constructing velocity obstacles from rectangles can give good enough results for elongated obstacles, even without fully factoring in the rotation of the rectangles. All in all, I’m quite pleased when I see two long robots walking side by side without leaving any large gap, as it would have happened if we’d use circles instead of rectangles. The biggest caveat I have is that we use a velocity based system for avoidance, while our path following solution prioritizes animation over velocity vectors, meaning path following and avoidance systems are fighting against each other. Also, velocity obstacles result in vehicle-like movement, which looks, ironically, robotic, when applied to life-like entities. These two points are something that we’d like to solve in a future game.

本章完整展示了《地平线：零之曙光》是如何运用速度障碍（VO）来解决动态避障问题的，并证明了哪怕不把矩形旋转完全纳入几何推演，仅用当前朝向的矩形构建速度障碍，就能针对狭长形态的障碍物取得足够优秀的实战效果。总而言之，每当我在游戏里看到两只身躯修长的机械兽能够紧贴着并肩同行、中间不再留出采用圆形包络时那种夸张的大空隙，我都感到十分欣慰。要说这套系统令我最耿耿于怀的软肋，那就是我们用了一套**基于速度向量的系统来做避障**，而我们的底层**路径跟随系统却是动画优先于速度向量的**——这意味着路径跟随系统与避障系统在底层其实一直处于“互相较劲（fighting against each other）”的状态。此外，速度障碍算法算出来的轨迹天然带有一种**类似车辆转向（vehicle-like）**的运动质感；颇具讽刺意味的是，当把它应用在鲜活的生命体角色身上时，看起来反而显得很“机器人化（robotic）”。这两大痛点正是我们希望在未来新作中着力攻克的课题。

> After Horizon was released we concluded we were pleased with how the robots move and avoid, but not entirely with the humans, especially the crowds in the cities. It was not so much the glitches in the avoidance, but their lack of realism. Even when civilians perform a perfect avoidance, in many occasions it still looks weird for a human observer, something that doesn’t occur with the robots. Our conclusion was that this is caused by our familiarity with human avoidance in real life, while we don’t have such association with the robots. Subsequently I spent a few days looking at videos of real crowds, hoping to find patterns we could implement to improve our crowds. Looking at these videos it convinced me that stepping away from an algorithmic approach is the only way to achieve a big leap forward in obstacle avoidance realism and crowd simulation in general when it comes to humans. Too many irregular perturbations in their movements, too many gestures whose context is hard to pinpoint, too many differences among characters of the same crowd, too many differences depending on the location, mood, age, personality, social norms, goals, weather, culture, and on and on.

在《地平线》正式发售后，团队复盘认为：我们对机械兽的移动和避障表现非常满意，但对游戏里的人类角色——尤其是城镇中的人群表现——却并不完全满意。问题倒不在于避障出了什么穿帮故障，而在于**缺乏真实感**。哪怕城镇平民完成了一次几何上完美无瑕的避障，在很多场合下，落在人类观察者眼里依然显得怪怪的；而这种违和感在机械兽身上却从未出现过。我们分析认为，这是因为我们在现实生活中对真实人类的避障方式太过熟悉了，大脑有着极高的审美鉴别阈值，而对虚构的仿生机械兽则没有这种现实经验参照。随后，我专门花了好几天时间反复观看真实世界街头人群的录像，希望能从中总结出一些规律模式写进代码里来改良我们的人群系统。然而，看完这些真实录像却让我彻底确信：**涉及到人类角色时，跳出传统的纯算法规则路线，是实现人类避障真实感乃至整个人群模拟质的飞跃的唯一出路。** 真实人类的步态中存在着太多不规则的细微扰动，太多难以界定触发语境的肢体微动作，同一群人里不同个体之间的差异太大，而且还会随着所处地点、心情、年龄、性格、社交礼仪规范、出行目的、天气、文化背景等无数因素发生千变万化的差异。

> Another important conclusion from observing real crowds is that humans are not that good at avoidance. Even though we have the capability of performing perfect avoidance, in a real crowd you can observe many different levels of avoidance quality. What humans are excellent at is at recovery behavior from a late avoidance, or even a failed avoidance. Again, the set of ‘recovery’ behaviors and movement is huge, with many nuances depending on the person, context, etc.

从观察真实人群中得出的另一个极其重要的结论是：**人类其实并没有那么擅长避障！** 尽管我们生理上具备执行完美提前避障的能力，但在真实拥挤的人群里，你会观察到参差不齐的各种避障水准。**人类真正炉火纯青的，其实是在“避障启动太晚”甚至“避障失败快要撞上”之后的临场补救行为（recovery behavior）！** 同样地，这套“补救”动作与步态的集合也庞大得惊人，因人而异、因情境而异，充满了微妙的细节。

> Given the difficult nature of defining what realistic obstacle avoidance is, I feel like a better approach is try to imitate real life human avoidance. This is the field of machine learning, and it’s what we’re currently researching at Guerrilla.

鉴于用显式数学规则去定义“究竟什么是逼真的人类避障”是如此困难，我觉得一条更明智的道路是直接去**模仿现实生活中的真实人类避障数据**。这正是**机器学习（machine learning）**大显身手的领域，也是我们游骑兵工作室（Guerrilla）目前正在探索研究的方向。

---

### References ｜ 参考文献

> [Anguelov 2013] B. Anguelov. 2013. Collision Avoidance for Preplanned Locomotion, *Game AI Pro*: 297-305.

[Anguelov 2013] Bobby Anguelov. 2013.《预规划运动系统的碰撞避免》（*Collision Avoidance for Preplanned Locomotion*），收录于 *Game AI Pro*（第 1 卷），第 297–305 页。

> [Fiorini 1998] P. Fiorini, and Z. Shiller. 1998. Motion planning in dynamic environments using Velocity Obstacles. *International Journal of Robotics Research* 17, no. 7 (July): 760-772.

[Fiorini 1998] Paolo Fiorini 与 Zvi Shiller. 1998.《利用速度障碍在动态环境中进行运动规划》（*Motion planning in dynamic environments using Velocity Obstacles*），发表于《国际机器人研究杂志》（*International Journal of Robotics Research*）第 17 卷第 7 期（7 月），第 760–772 页。（速度障碍 VO 的开山奠基论文。）

> [van den Berg 2011] J. van den Berg, S. J. Guy, M. Lin, D. Manocha, C. Pradalier, R. Siegwart, and G. Hirzinger (eds.). 2011. Reciprocal n-body Collision Avoidance. *Robotics Research: The 14th International Symposium ISRR, Springer Tracts in Advanced Robotics* 70: 3-19. Springer-Verlag.

[van den Berg 2011] Jur van den Berg, Stephen J. Guy, Ming Lin, Dinesh Manocha 等. 2011.《互惠多体碰撞避免》（*Reciprocal n-body Collision Avoidance*），收录于《第 14 届国际机器人研究研讨会论文集》（*ISRR, Springer Tracts in Advanced Robotics* 第 70 卷），第 3–19 页，Springer-Verlag 出版。（即经典 ORCA 算法原论文。）

> [Karamouzas 2014] I. Karamouzas, B. Skinner, and S. J. Guy. 2014. Universal Power Law Governing Pedestrian Interactions. *Physical Review Letter* 113, no. 23 (December): 238701.

[Karamouzas 2014] Ioannis Karamouzas, Brian Skinner 与 Stephen J. Guy. 2014.《支配行人交互行为的普适幂律》（*Universal Power Law Governing Pedestrian Interactions*），发表于《物理评论快报》（*Physical Review Letters*）第 113 卷第 23 期（12 月），文章号 238701。（论证了行人避障势能取决于预计碰撞时间 TTC 而非空间距离的经典研究。）

> [Guy 2009] S. J. Guy, J. Chhugani, C. Kim, N. Satish, M. Lin, D. Manocha, and P. Dubey. 2009. ClearPath: Highly Parallel Collision Avoidance for Multi-Agent Simulation. *Proceedings of the 2009 ACM SIGGRAPH/Eurographics Symposium on Computer Animation*: 177-187.

[Guy 2009] Stephen J. Guy, Jatin Chhugani, Changkyu Kim, Nadathur Satish, Ming Lin, Dinesh Manocha 与 Pradeep Dubey. 2009.《ClearPath：面向多智能体仿真的高度并行碰撞避免》（*ClearPath: Highly Parallel Collision Avoidance for Multi-Agent Simulation*），收录于 *2009 ACM SIGGRAPH/Eurographics 计算机动画研讨会论文集*，第 177–187 页。

> [Snape 2011] J. Snape, J. van den Berg, S. J. Guy, and D. Manocha. 2011. The Hybrid Reciprocal Velocity Obstacle. *IEEE Transactions on Robotics* 27: 696-706.

[Snape 2011] Jamie Snape, Jur van den Berg, Stephen J. Guy 与 Dinesh Manocha. 2011.《混合互惠速度障碍》（*The Hybrid Reciprocal Velocity Obstacle*），发表于《IEEE 机器人学汇刊》（*IEEE Transactions on Robotics*）第 27 卷，第 696–706 页。
