# [Vol.2 Ch.12] AI 与动画的关注点分离架构（Separation of Concerns Architecture for AI and Animation）

> **原书出处**：*Game AI Pro 2: Collected Wisdom of Game AI Professionals* (Volume 2, Chapter 12, pp. 101–116)  
> **作者**：Bobby Anguelov（IO Interactive，《杀手 5：赦免》AI 与动画系统工程师）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro2/GameAIPro2_Chapter12_Separation_of_Concerns_Architecture_for_AI_and_Animation.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：本章源于 IO Interactive 在研发《杀手 5：赦免》（*Hitman: Absolution*）及次世代主机作品时的核心工程沉淀。**只需读完本部分（约 8 分钟）**，即可彻底掌握如何把纠缠不清的“AI/Gameplay 决策逻辑”与“复杂现代动画图（AnimGraph）”彻底解耦，并学会工业级 **Animation Controller + Animation Behavior** 中间层的设计范式、双槽平滑合并调度机制与屏外 Root Motion 角色的动态动画 LOD 方案。

### 1. 核心痛点与设计定位：为什么 AI 与动画极易耦合成“维护噩梦”？

在现代高画质游戏中，塑造可信角色有两大支柱：**做正确的决策（AI）** 与 **以优雅的视觉表现执行决策（Animation）**。甚至可以说，**一套 AI 系统的生死直接取决于动画系统的表现质量**——无论决策多聪明，一旦动作滑步、鬼畜或切帧穿帮，沉浸感就会瞬间崩塌。

随着角色动作保真度飙升，混合树（Blend Trees）、起停步过渡、左右脚相位匹配等动画资产与控制逻辑呈指数级膨胀。传统做法往往**复用同一套高层 Gameplay 状态机（泛指玩家状态机、AI 行为树或规划器）直接驱动动画状态与混合参数**，这在规模扩大后会引爆三大致命问题：

1. **代码与数据的强耦合（Code/Data Dependency）**：混合树（AnimGraph）是运行期作为资源加载的外部**数据**，其控制参数通常是动画专用的归一化权重（如 `[0, 1]`）。如果让 Gameplay C++ 代码去负责将 `速度 3.5 m/s、左转 53°` 换算为 `speed = 0.24, direction = 0.3`，就意味着 Gameplay 代码必须硬编码知晓混合树的拓扑细节与动画量程。动画师只要改一下混合树结构，Gameplay 代码就会失效，必须程序员介入改代码并重新打包，迭代效率极低，甚至一改动画就搞崩游戏逻辑。
2. **状态生命周期异步且不存在 1:1 映射（Asynchronous Lifetimes）**：Gameplay 视角下的“移动（Locomotion）”只需 **1 个状态**；但在动画视角下，为了视觉自然，必须拆分成 `Idle → Idle to moving → Moving → Moving to idle (left foot / right foot)` 等一整套依赖左右脚触地**动画事件（Animation Events）**的子状态网。把动画子状态硬塞进 Gameplay 状态机后，再叠加跳跃（Jump）、爬梯（Ladder），连 Gameplay 状态之间的切换线都必须携带“当前来自哪个动画子状态”的上下文，复杂度彻底失控。
3. **潜伏的“第三台隐形状态机”（Hidden Animation Driver State Machine）**：即便引擎引入了独立的**动画状态机（如 Mecanim、Morpheme、UE4 AnimBP）**，如果仍由 Gameplay 直接驱动它，你会震惊地发现 Gameplay 代码里依然藏着第三台隐形状态机——**动画驱动状态机**（专门负责轮询动画图当前激活节点、判断过渡是否播完、换算控制参数、触发状态切换以及执行位移旋转后处理）。不把这个隐形驱动层彻底剥离，耦合依然存在。

| 架构演进阶段 | Gameplay / AI 层职责 | 中间执行层（Actuation Layer） | 动画系统层（AnimGraph） | 核心痛点 / 工程收益 |
| :--- | :--- | :--- | :--- | :--- |
| **阶段 1：传统大泥球耦合** | 既管战术决策，又直接嵌套管理起停步/左右脚动画子状态与权重换算 | ❌ 无（散落在 Gameplay 各状态与过渡线中） | 仅有零散的底层混合树（Blend Trees） | 改一个过渡动画要联动改 Gameplay 状态与转换代码；项目后期几乎不敢加新动作 |
| **阶段 2：仅拆出引擎动画状态机** | 虽不再嵌动画子节点，但仍需手写大量轮询图拓扑、换算 `[0,1]` 参数的驱动代码 | ❌ 隐式寄生在 Gameplay 代码内（第三台隐藏状态机） | 分层动画状态机 + 混合树 | 依然存在严重的 **Code/Data 依赖**；过场动画接管 AI 角色控制权时极难处理当前姿态 |
| **阶段 3：本章三层 SoC 架构** | 只发“发射后不管”的语义级 `Animation Order`，按需查 `Behavior Handle` | **Animation Controller**（双轨调度器）+ **Animation Behaviors**（四阶段视觉微程序）+ **AnimGraph Views** | 内置物理量到 `[0,1]` 的**参数转换与阻尼逻辑** + 分层动画状态机 | **零 Gameplay/动画耦合**；支持独立沙盒测试、运行时热替换原型、跨系统控制权移交与动态行为级 LOD |

---

### 2. 系统架构与运行闭环

作者借鉴 Russell & Norvig 经典 AI 智能体的 **“感知（Sensory）→ 决策（Decision Making）→ 执行（Actuation）”** 三层关注点分离（Separation of Concerns, SoC）思想：将 Gameplay/AI 视为**决策层**，底层骨骼动画系统视为**末端执行器（Actuators）**，并在两者之间正式建立独立的**执行层（Animation Controller + Animation Behaviors）**。在引擎模块层级上，**严格将 Animation Behaviors 置于 Gameplay 系统下层**，从物理依赖上杜绝动画行为反向访问或篡改任何 Gameplay 状态。

```mermaid
flowchart TD
    subgraph DecisionLayer ["决策层：Gameplay 系统（彼此解耦的多种指令源）"]
        AI["AI 决策系统 (行为树 / 规划器)"]
        Player["玩家控制器 (每帧摇杆输入)"]
        Cine["过场演出系统 (Cinematics)"]
    end

    subgraph ActuationLayer ["执行中间层：动画控制与行为层（位于 Gameplay 下层，严禁反向访问）"]
        AC["动画控制器 (Animation Controller)\n统一接收 Order 并按轨道调度生命周期"]
        subgraph Tracks ["双轨道行为队列 (Behavior Tracks)"]
            FB["全身行为双槽队列 (Full-Body Track: 2 Slots)\n支持同类型 Merge 更新 / 异类型双槽 Cross-fade"]
            LB["分层叠加行为队列 (Layered Track: N Slots)\n并发执行 Look-At / 换弹 / 挥手 / 脚步 IK"]
        end
        GV["动画图视图 (AnimGraph Views)\n封装特定子图拓扑知识与状态切换工具函数"]
    end

    subgraph ActuatorLayer ["底层执行器：动画系统 (AnimGraph 数据资源)"]
        TL["图内参数转换与阻尼层 (Translation Logic)\n将 m/s 与角度 Clamp 并映射为 0~1 混合权重"]
        HSM["分层动画状态机 + 混合树 + 动画事件冒泡\n(Full-Body State Machine & Blend Trees)"]
    end

    AI -- "1. 下发语义指令 (Animation Order)" --> AC
    Player -- "1. 下发 Order / 经 Handle 逐帧刷新输入" --> AC
    Cine -- "1. 无缝接管并下发同款系统无关 Order" --> AC
    AC -- "2. 返回共享所有权句柄 (Behavior Handle: shared_ptr)" --> DecisionLayer

    AC --> FB
    AC --> LB
    FB -- "调用共享工具库" --> GV
    LB -- "调用共享工具库" --> GV
    FB -- "逐帧输入物理语义参数 (m/s, 度数)" --> TL
    LB -- "逐帧驱动局部层参数" --> TL
    GV -- "触发状态机过渡与读取状态" --> HSM
    TL --> HSM
```

---

### 3. 核心组件、通信契约与双槽调度算法精讲

#### （1）低侵入第一步（项目末期救急利器）：参数转换逻辑下沉至 AnimGraph
- **做法**：不再让代码计算 `[0, 1]` 归一化混合权重，而是直接向 AnimGraph 输入高层物理语义值（如期望速度 `3.5 m/s`、转向角 `-53°`），在 AnimGraph 资源内部前置一层 **转换逻辑节点（Translation Logic）**：例如先 `Clamp to [2, 4.5]` 再线性映射 `Convert [2, 4.5] to [0, 1]`，同时把输入参数的**平滑阻尼（Dampening）**也放进图中（在 UE4 AnimBP 中极易实现；早期 Unity Mecanim 图内缺乏算术运算则较难直接做到）。
- **收益**：只要输入物理量的契约不变，动画师可以随意重构混合树甚至整图替换，无需改动一行 C++ 代码。当策划临时想加“冲刺（Sprint）”功能时，Gameplay 只需直接传入更高的 `m/s` 速度值并通知动画组，动画师即可完全独立地制作并接入冲刺动画资源。

#### （2）动画行为（Animation Behavior）的四阶段执行模型与 `AnimGraph View`
- **定义**：`Animation Behavior` 是一段**纯粹负责实现角色动作视觉表现的微型程序（Program）**。它掌握对应 `AnimGraph` 的拓扑结构与控制参数上下文，按严格的 **3 个主阶段 + 1 个后处理阶段**推进：
  1. **`Start`（启动预备阶段）**：负责让 AnimGraph 就位并完成前置准备。例如 `Move Behavior` 在此阶段先执行寻路（Pathfinding）与路径后处理，同时触发 `Idle -> Move` 状态过渡并等待过渡完成；只有确认进入 `Move` 动画状态后才推进到下一阶段。
  2. **`Execute`（核心执行阶段）**：承担主要驱动工作。例如运行路径跟随仿真（Path Following），逐帧计算并向 AnimGraph 设置 `direction` 与 `speed` 控制参数；一旦检测到抵达终点（任务完成），切入 `Stop` 阶段。
  3. **`Stop`（清理与归位阶段）**：释放路径等临时资源，并触发 `Move -> Idle` 过渡，**确保将 AnimGraph 恢复到一个干净的“中性状态（Neutral State）”**，从而让后续接手的任何其他动画行为都能从可预期的基准状态安全启动。
  4. **`Postprocess`（动画后更新阶段）**：在底层骨骼动画采样更新完毕后运行，专门用于执行**轨迹扭曲（Trajectory Warping）**或物理后/动画后的姿态修正（如逆运动学 **IK**——若底层动画引擎自身不支持在动画更新内直接结算 IK 与物理交互，则在此阶段兜底）。
- **代码复用利器 —— `AnimGraph View`（动画图视图）**：在全身状态机中，`Idle -> Locomotion` 的过渡位于外层 `Full-body` 容器状态机内，几乎所有全身动作行为都需要感知并操作这层外围拓扑。为此抽象出**不带执行流、纯作工具库（Utility Library）**使用的 `AnimGraph View`（如 `FullBodyGraphView`，提供 `SetFullBodyState(IDLE)` 等封装接口）。多个 `Animation Behavior` 共享同一个 `Graph View`，一旦动画图拓扑调整，只需修改一处视图代码。

#### （3）指令（Order）、句柄（Handle）与 `shared_ptr` 跨频生命周期管理
- **`Animation Order`（发射后不管指令）**：由 Gameplay 发出的数据包（例如 `MoveOrder` 包含目标坐标、期望速度、终点朝向等），每种强类型 Order 唯一对应并生成一个 `Animation Behavior`。Order 遵循 **Fire-and-Forget（发射后不管）** 原则：发出后 Gameplay **无权直接干预** Behavior 的生死，若要中途改目标或取消动作，唯一合法途径是**再发一条新 Order**。
- **`Animation Behavior Handle`（双向通信句柄）**：每次下发 Order 时同步返回给 Gameplay 的句柄（内含指向对应 Behavior 的指针）。Gameplay 通过 Handle 主动轮询订单执行状态（是否完成、是否失败及失败原因）；对于玩家控制角色，也可通过 Handle 每帧将手柄摇杆模拟量实时喂给运行中的 Behavior。
- **基于 `std::shared_ptr` 的共享所有权（Shared Ownership）**：由于 AI 决策更新频率（常为低频分帧 Tick）与动画更新频率（每帧 Tick）完全异步，会出现两种生命周期错位：① Behavior 已播完从控制器出队，但低频 AI 下一帧才拿着 Handle 来查完成状态；② Gameplay 状态已切走并销毁了 Handle，但 Behavior 还在播 `Stop` 收尾过渡动画。解决方案是让 **Controller 内部队列** 与 **外部返回的 Handle** 通过 `std::shared_ptr` 共享该 Behavior 的内存所有权——只要任一方仍存活，Behavior 对象就安全驻留内存，双方皆释放时自动析构。

#### （4）动画控制器（Animation Controller）：双轨分层与全身双槽合并/交叉淡入淡出

```mermaid
flowchart LR
    Order["新到达全身指令\n(New Full-Body Order)"] --> Spawn["生成新 Behavior 实例"]
    Spawn --> CheckSlot1{"主槽位 (Slot 1)\n当前是否为空？"}
    CheckSlot1 -- "是 (空闲)" --> Enqueue1["直接放入 Slot 1\n进入 Start -> Execute -> Stop"]
    CheckSlot1 -- "否 (已有运行中 Behavior)" --> CheckType{"新旧 Behavior\n是否为同一类型？"}
    CheckType -- "同类型 (如 Move A -> Move B)" --> Merge["执行订单合并 (Merge):\n将新目标参数刷入 Slot 1 原 Behavior\n随即丢弃临时新实例 (零断层续行)"]
    CheckType -- "异类型 (如 Move -> Ladder)" --> CrossFade["双槽并行交叉过渡 (Cross-fade):\n1. 强制通知 Slot 1 旧 Behavior 进入 Stop 阶段收尾\n2. 将新 Behavior 放入 Slot 2 同步启动更新\n3. 旧 Behavior 收尾完毕后自动出队腾出槽位"]
```

- **双轨道（Two Tracks）黄金配置**：实战证明，对于类人角色（Humanoid），控制器只需维护两条轨道即可满足绝大多数需求：
  1. **全身行为轨道（Full-Body Track）**：同一时刻只允许 **1 个主行为**主导全身，底层采用**容量为 2 的双槽队列（Two-Slot Queue）**。同类型新指令触发 **合并（Merge）** 原地刷新参数；异类型新指令触发旧行为强制进入 `Stop`（Terminate）并将新行为推入第 2 槽并行更新，从而在控制器层面天然实现两个全身大动作之间的平滑**交叉淡入淡出（Cross-fade）**！
  2. **分层叠加轨道（Layered Track）**：用于 `Look-At`（注视）、`Reload`（换弹）、`Wave`（挥手）、脚步 `IK` 等叠加在全身动作之上的局部动作。允许任意数量的 Behavior 同时入队并发运行（同类型同样支持 `Merge` 参数刷新，合理组合由上层 Gameplay 保证）。

---

### 4. 实战避坑指南与四大工程红利（3A 项目大师级经验）

1. **跨系统控制权无缝移交（AI $\leftrightarrow$ 过场演出 Cinematics 零耦合接管）**
   - **传统死结**：游戏运行中突然触发即时演算过场（In-game Cutscene）时，NPC 可能正处于跑步、转身、蹲伏等任意动画中间态。过场系统若想平滑接管角色，过去往往被迫去读取甚至耦合 AI 系统的内部状态。
   - **SoC 优雅解法**：因为 `Animation Order` 是**彻底系统无关（System-Agnostic）**的，过场系统接管角色时无需知道 AI 的存在，直接往该角色的 `Animation Controller` 发送过场专用的 `Animation Order`（甚至直接复用 AI 同款的 `MoveOrder` 或 `ClimbLadderOrder`）！控制器双槽机制会自动通知旧 AI 行为优雅 `Stop` 收尾并平滑过渡到过场指令，彻底省去了手 K 全程过场动画或硬写脆弱的 AI 演出脚本的巨额成本。
2. **警惕“吞掉鬼畜却掩盖 AI 震荡 Bug”的双刃剑 —— 务必实装指令刷屏检测器！**
   - **隐蔽深坑**：当上层 AI 逻辑写出 Bug 导致每帧在两个决策间反复横跳（Behavior Oscillation，高频狂发海量指令）时，控制器的双槽 `Merge / Overwrite` 机制会非常尽职地平滑合并或覆盖队列，**大幅消除传统架构下角色疯狂抽搐的视觉穿帮（Visual Glitches）**。但这带来一个危险副作用：**QA 测试人员从画面上再也看不出 AI 正在后台疯狂抽风刷指令了！**
   - **必做防御**：作者强烈建议在 `Animation Controller` 入口处实装 **动画指令刷屏检测（Animation Order Spam Detection）**（统计单位时间内的指令下发频次，异常时立即抛出警告或可视化告警）。
3. **彻底隔离的沙盒功能测试（Isolated Functional Testing）**
   - **测 AI 剥离动画**：实现一个不跑任何骨骼动画计算、仅按测试预设时机直接将 Order 标记为完成或失败的 **`Dummy Animation Controller`（桩控制器）**，让 AI 调试彻底摆脱动画资源干扰，秒级锁定 Bug 根源。
   - **测动画剥离 AI**：编写一套极简的独立测试脚本系统，向真实 `Animation Controller` 发送与 AI 一模一样的 `Animation Orders`，在纯隔离环境下做动画回归验证——哪怕期间 Gameplay 代码经历了多轮伤筋动骨的重构，动画功能测试依然坚不可摧。
4. **无损原型试错与屏外 Root Motion 角色的动态行为级 LOD（《杀手 5》人群仿真秘籍）**
   - **无损同屏对比（Nondestructive Prototyping）**：重构某个动作时，无需触碰旧 Behavior 和 Gameplay 代码，直接并排写一个新版本 Behavior，在 Controller 内加个运行时切换开关，即可在游戏运行中随时热切对比新旧两套动作的实战表现！
   - **动态行为级 LOD（Dynamic Behavior LOD Sets）**：在《杀手 5：赦免》这类包含大量长生命周期 NPC 的人工生命仿真（Artificial Life Simulation）游戏中，即使角色走到屏幕外（Offscreen），AI 依然需要持续更新移动；如果角色采用的是**动画驱动位移（Animation-Driven Displacement / Root Motion）**，传统耦合架构下关掉动画角色就会原地冻住！而在 SoC 架构下，Gameplay 完全感知不到底层 Behavior 的热替换，我们可以按角色距离动态替换轻量级 Behavior：
     - **最高 LOD（近景）**：运行完整版 `Locomotion Behavior` + 分层叠加 `Footstep IK Behavior`；
     - **中等 LOD（中景）**：保持全身移动不变，将昂贵的 `Footstep IK Behavior` 热替换为零开销的 `Dummy Behavior`；
     - **最低 LOD（屏外 Offscreen）**：将所有动画行为全部热替换为极简替身行为——对于移动，直接替换为**沿路径按时间纯数学推进坐标（Time-based path update）**并粗略估算速度与姿态标签（蹲伏/站立），彻底省掉整套 AnimGraph 求值与骨骼蒙皮开销；一旦角色重新走入镜头，瞬间无缝热切回标准高模 Behavior！
     - **进阶技巧**：为各 LOD 等级编写独立的 Behavior，组合成针对不同体型的 **“LOD 行为集（LOD Sets）”**——例如对于体型巨大的角色，中景关闭脚步 IK 比小型角色更容易穿帮，即可在其专属 `Medium LOD Set` 中单独保留脚步 IK。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Separation of Concerns (SoC)** | 关注点分离 | 让交互的各子系统仅承担单一明确职责、消除职责重叠与跨层强耦合的软件架构原则 |
| **Animation Graph (AnimGraph)** | 动画图 | 现代动画系统中将混合树（Blend Trees）与分层动画状态机结合在同一张有向图中的数据资源 |
| **Blend Tree** | 混合树 | 以动画源为叶节点、以姿态混合或选择（Select）操作为分支节点的有向无环图（DAG） |
| **Control Parameters** | 控制参数 | 驱动混合树权重或状态机过渡条件的输入变量（传统为 `0~1` 归一化值，改良后可直传物理量） |
| **Animation Events** | 动画事件 | 制作期标注在动画片段时间轴上的时序提示（如左右脚触地期），采样后沿动画图向根节点冒泡传递 |
| **Gameplay State Machine** | 游戏逻辑状态机 | 本章泛指一切高层角色决策机制（包括玩家状态机、AI 行为树、HTN/GOAP 规划器等） |
| **Code/Data Dependency** | 代码/数据依赖 | Gameplay C++ 代码因硬编码了外部动画图资源的参数换算与拓扑假设，导致改资源必改代码的耦合问题 |
| **Animation Driver State Machine** | 动画驱动状态机 | 剥离引擎动画状态机后暴露出来的“第三台隐形状态机”，负责轮询图状态、换算参数、触发过渡与后处理 |
| **Translation Logic** | 参数转换逻辑 | 将高层 Gameplay 物理量（如 `m/s`、角度）限制范围（Clamp）、平滑阻尼并线性映射为 `0~1` 混合权重的逻辑 |
| **Animation Behavior** | 动画行为 | 位于执行中间层、纯粹负责从视觉层面实现单个角色动作的四阶段（`Start/Execute/Stop/Postprocess`）微程序 |
| **AnimGraph View** | 动画图视图 | 封装动画图特定局部拓扑知识与驱动辅助函数的可复用“工具库”对象，供多个动画行为共享以降低改图成本 |
| **Animation Order** | 动画指令（订单） | Gameplay 向动画控制器发送的“发射后不管（Fire-and-forget）”请求数据包，用于生成或合并更新动画行为 |
| **Animation Behavior Handle** | 动画行为句柄 | 下发指令时返回给 Gameplay 的通信凭据（基于 `shared_ptr` 共享所有权），用于跨频查询状态或逐帧喂入摇杆输入 |
| **Animation Controller** | 动画控制器 | 管理全身双槽队列（支持同类型 `Merge` 与异类型 `Cross-fade`）与分层叠加轨道的行为调度器及唯一对外接口 |
| **Animation-Driven Displacement** | 动画驱动位移（根运动） | 角色在世界中的物理位移直接由动画数据（Root Motion）驱动生成的机制，屏外做 LOD 降级时需用时间路径推算替代 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 101–116 页）保持 **100% 逐段、逐图、逐条参考文献 1:1 严格对应**，零删减、零合并、零缩写。英文原文置于引用块中（已修复跨行连字符断词），紧随其后为贴合 3A 游戏工业界习惯的中文精译。

---

### 12.1 Introduction ｜ 12.1 引言

> There are two requirements for creating believable characters in today’s games: the first is that characters need to make the correct decisions (artificial intelligence [AI]), and the second is that they need to look good when acting on those decisions (animation). With the heavy visual focus in today’s games, it is fair to say that an AI system will live or die based on the quality of its animation system. Smart decisions won’t matter much if the animation system can’t execute them in a visually pleasing manner.

在当今的游戏中，塑造令人信服的角色有两个核心要求：第一，角色需要做出正确的决策（人工智能［AI］）；第二，角色在付诸行动执行这些决策时，视觉表现必须足够出色（动画）。鉴于现代游戏对视觉品质的高度重视，毫不夸张地说，一套 AI 系统的生死成败直接取决于其动画系统的质量。如果动画系统无法以赏心悦目的视觉方式将决策执行出来，再聪明的 AI 决策也无济于事。

> As we’ve improved the animation fidelity in our games, we’ve encountered a huge jump in the amount of content needed to achieve the required level of fidelity. This content refers to both the animation data, the data structures that reference the animation data, and the code required to control and drive those data structures. The biggest challenge facing us today is simply one of complexity, that is, how do we manage, leverage, and maintain of this new content in an efficient manner?

随着我们不断提升游戏中的动画保真度，为了达到所需的表现水准，所必需的内容量也随之出现了暴涨。这里所说的“内容”，既包括底层的动画数据本身、引用这些动画数据的数据结构，也包括用于控制和驱动这些数据结构的代码。今天摆在我们面前的最大挑战归根结底就是**复杂度（complexity）**问题——即我们该如何以高效的方式去管理、利用并维护这些庞杂的新增内容？

> We feel that traditional techniques for managing this content have already reached their limits with the content volumes present in the last generation of games. Given the order of magnitude jump in memory between the last generation and the current-gen consoles, as well as the expectations of the audience, it is not unreasonable to expect a similar jump in the content volumes. As such, we need to take the time to evaluate and adjust our workflows and architecture to better deal with this increase in content and complexity.

我们认为，面对上一代主机游戏的内容体量，传统的动画内容管理技术就已经触及了极限。考虑到从上世代主机跨越到本世代主机（注：指 PS3/Xbox 360 跨越至 PS4/Xbox One 世代）时内存容量出现了数量级的跃升，再加上玩家期望值的水涨船高，预计动画内容体量同样会出现同等级别的暴涨绝非危言耸听。因此，我们必须花时间重新审视并调整现有的工作流与软件架构，以便更好地应对内容量与复杂度的双重激增。

> In this chapter, we propose an architecture for managing the complexity of a modern animation system based on our experience developing for both last- and current-gen titles [Vehkala 13, Anguelov 13].

在本章中，我们将结合自身横跨上世代与本世代主机大作的实战研发经验 [Vehkala 13, Anguelov 13]，提出一套专门用于管控现代动画系统复杂度的软件架构。

---

### 12.2 Animation Graphs ｜ 12.2 动画图

> Before we discuss the higher-level architecture, it is worth giving a quick overview of modern-day animation systems. Animation graphs (animgraphs) are ubiquitous within the industry when it comes to describing the set of animations as well as the necessary chaining of these animations in performing in-game actions.

在探讨高层架构之前，有必要先快速回顾一下现代动画系统的基本运作机制。每当涉及描述动画集合以及执行游戏内动作所需的动画衔接链条时，**动画图（Animation Graphs，简称 `animgraphs`）**在当今游戏工业界可谓无处不在。

> An animgraph is, in its simplest form, a directed acyclic graph wherein the leaf nodes are the animation sources (i.e., resulting in an animation pose) and the branch nodes are animation operations (i.e., pose modification such as blending). These sorts of animgraphs are commonly referred to as blend trees since they primarily describe the blends performed on a set of animations. Animation operations contained within a blend tree are usually driven through control parameters. For example, a simple blend between two animations will require a “blend weight” control parameter to specify the contribution of each animation to the final blended result. These control parameters are our primary means of controlling (or driving) our blend trees, the second mechanism being animation events.

在最简形式下，一张动画图（`animgraph`）就是一个有向无环图（DAG）：其中的叶节点是**动画源（animation sources，即产出一个具体的动画姿态 pose）**，而分支节点则是**动画操作（animation operations，即诸如混合之类的姿态修改操作）**。这类动画图通常被称为**混合树（blend trees）**，因为它们主要描述的是在一组动画之上所执行的各种混合运算。混合树内部包含的动画操作通常由**控制参数（control parameters）**来驱动。举个例子，在两段动画之间做一次简单混合，就需要一个“混合权重（blend weight）”控制参数，用来指定每段动画对最终混合姿态的贡献比例。这些控制参数是我们控制（或驱动）混合树的首要手段，而第二种手段则是**动画事件（animation events）**。

> Animation events are additional temporal hints that are annotated onto the animation sources when authored. They provide contextual information both about the animation itself and information needed by other systems. For example, in a walking animation, we might want to mark the periods in which the left or right foot is on the ground as well as when the game should trigger footstep sounds (i.e., contact period for each foot). Animation events are sampled from each animation source and then are bubbled up through the graph to the root. As these events bubble up through the graph, they can be also used by the branch nodes in their decision making, especially within state machine transitions. A simple blend tree describing forward locomotion for a character is shown in Figure 12.1, wherein we can control the direction and the speed of a character with the control parameters: “direction” and “speed.”

动画事件是在动画资源制作阶段直接标注在动画源时间轴上的附加时序提示（temporal hints）。它们既能提供关于动画自身的上下文信息，也能提供其他外部系统所需的触发信息。例如，在一段步行动画中，我们可能希望标出左脚或右脚踩在地面上的时间段（即每只脚的触地期 contact period），以及游戏应当在何时触发脚步音效。动画事件会从各个叶节点动画源中被采样出来，随后沿着动画图一路向上**冒泡传递（bubbled up）**直至根节点。在这些事件沿图向上冒泡的过程中，图中的分支节点也可以利用它们来做判断，尤其是在状态机过渡（state machine transitions）条件判断中。图 12.1 展示了一棵描述角色前向移动（forward locomotion）的简单混合树，在其中我们可以通过 `direction`（方向）和 `speed`（速度）这两个控制参数来控制角色的移动方向与快慢。

![Figure 12.1: A simple blend tree describing forward locomotion.](../images/07-fig12-1.png)
*图 12.1：描述前向移动的简单混合树（左侧 6 个深色圆角叶节点分别为左前 45°/正前/右前 45° 的走与跑动画源；白色椭圆 `Direction` 控制两组方向混合节点，`Speed` 控制走与跑的混合节点，最终向右输出合成姿态 `Resulting pose`）。*

> In addition to blending, we also have the ability to select between two animations at branch nodes. For example, in Figure 12.1, we could replace the speed blend with a “select” node that will choose either the walk blend or the run blend based on the control parameter.

除了混合运算之外，我们还可以在分支节点处在两路动画之间进行择一选择。例如在图 12.1 中，我们完全可以把控制速度的那个 `Blend` 节点替换为一个 `Select`（选择）节点，让它根据控制参数的值直接挑选输出“步行混合分支”或“奔跑混合分支”。

> While a blend tree can perform all the necessary operations needed for a single action, it is extremely difficult to build a single blend tree to handle all the actions available to our characters. As such, we often wish to separate each action into its own blend tree and have some mechanism to switch between the actions. Often, these actions would have a predefined sequence as well as restrictions on which actions could be chained together, and so traditionally this switching mechanism between actions took the form of a state machine.

虽然一棵混合树足以完成单个动作所需的全部姿态混合运算，但要想构建一棵大一统的单一混合树来包揽角色全部可用动作，则是极其困难的。因此，我们通常希望把每个动作拆分成各自独立的混合树，并引入某种机制在不同动作之间进行切换。很多时候，这些动作之间既有预定义的先后顺序，也存在着“哪些动作允许衔接在一起”的约束限制，因此在传统上，动作之间的这种切换机制自然就采取了**状态机（state machine）**的形式。

> Within these state machines, the states would contain the blend trees, and the state transitions would result in blends from one blend tree to another. Each state transition would be based on a set of conditions which, once met, would allow the transition to occur. These conditions would also need to check animation-specific criteria like control parameter values, animation events, and time-based criteria like whether we reached the end of an animation. In addition, the states would also need to contain some logic for controlling and driving the blend trees (i.e., setting the control parameters values appropriately).

在这些状态机内部，各个**状态（states）**承载着对应的混合树，而**状态过渡（state transitions）**则负责产生从一棵混合树向另一棵混合树的平滑过渡混合。每一条状态过渡都绑定了一组触发条件，一旦条件满足，便允许执行状态切换。这些过渡条件还需要检查各种与动画强相关的判据，例如控制参数的具体数值、采样的动画事件，以及基于时间的判据（比如当前动画是否已经播放到了末尾）。除此之外，各个状态内部还需要包含一些用于控制和驱动混合树的逻辑（即合理地设置各个控制参数的数值）。

> State machines were the final tool needed to allow us to combine all our individual actions in one system and so allow our characters to perform complex behaviors by chaining these actions together. Let’s consider the simple example presented in Figure 12.1; since it only covered the forward arc of motion, we extend the direction blend to cover all directions, but we don’t have any animation for when the character is idle and not moving. So we add this animation in another blend tree, which results in us needing a state machine to switch between the two blend trees. Now we realized the transitions between moving and idle don’t look great, so we want to add some nice transition animations, which means that we need two more blend trees. Now we then realize that when stopping, it matters which foot of the character is planted, so we need two states to cover that and transitions that check the animation events in the walk animation. In the end, we end up with the state machine setup shown in Figure 12.2.

状态机是拼齐现代动画系统的最后一块拼图——它让我们得以把所有独立的单个动作整合进同一套系统中，并通过将这些动作串联衔接起来，让角色表现出复杂的行为。不妨接着看图 12.1 中的那个简单例子：由于它原先只覆盖了前向扇区的移动，我们先将方向混合扩展为覆盖全方位 360° 方向；但此时角色在原地待机不动（`Idle`）时还没有任何动画，于是我们在另一棵混合树里加上待机动画，这就迫使我们需要引入一台状态机来在“待机”和“移动”两棵混合树之间切换。紧接着我们发现，移动与待机之间直接硬切混合的效果并不好看，于是我们想加入专门制作的起步与急停过渡动画，这意味着又得新增两棵混合树。随后我们进一步意识到：在停步刹那，角色当时究竟是左脚还是右脚踩实地面至关重要（直接决定先迈哪只脚收步才不滑步），所以我们必须把急停拆成两个独立状态来分别覆盖左脚停步与右脚停步，并在过渡条件中检查步行动画抛出的触地动画事件。一番演进下来，我们最终得到了如图 12.2 所示的状态机结构。

![Figure 12.2: A simple animation state machine describing basic locomotion.](../images/07-fig12-2.png)
*图 12.2：描述基础移动的简单动画状态机（包含 `Idle`、`Idle to moving`、`Moving` 以及区分左右脚相位的 `Moving to idle right foot` 和 `Moving to idle left foot` 共 5 个状态，虚线框展示了每个状态内部各自包裹的混合树或单段过渡动画）。*

> We can already see that for even the most basic setup, there is already a large degree of complexity present. Consider the fact that each blend tree might have its own set of control parameters that the code needs to be aware of and control, as well as all of the transition logic and state setup that needs to be created and driven. Now factor in that modern-day characters have dozens of available actions, each of which may require numerous blend trees as well as state logic for each and we now have a recipe for a complexity explosion, one which, unfortunately, has already occurred, and we now find ourselves trying to move forward through the fallout.

我们不难看出，哪怕只是这样一个最最基础的移动设置，其中蕴含的复杂度就已经相当可观了。试想一下：每一棵混合树都可能拥有一整套需要程序代码去感知并驱动的控制参数，外加所有必须创建并驱动的过渡判断逻辑与状态配置；再进一步算上现代游戏角色动辄拥有数十种可用动作，而每一种动作背后又可能包含多棵混合树以及各自配套的状态逻辑——把这些因素乘在一起，简直就是引爆**复杂度大爆炸（complexity explosion）**的标准配方！更不幸的是，这场复杂度爆炸在业界其实早已发生，而今天的我们正不得不在它留下的漫天尘埃与烂摊子中艰难前行。

---

### 12.3 Complexity Explosion and the Problem of Scalability ｜ 12.3 复杂度爆炸与可扩展性危机

> To discuss the problem of scalability, we need to focus on the state machines described previously. Traditionally, a lot of developers would reuse the same state machine for driving both the animation and the gameplay state changes. This applies both to AI, where the state machine might take the form of a behavior tree or some other decision-making construct, as well as the player’s state machine setup. We used the term state machine here, but this could be any sort of AI state change mechanic (behavior trees, planners, etc.). For simplicity’s sake, from now onwards, we will use the term gameplay state machine to refer to any sort of high-level AI or player decision-making systems.

要探讨可扩展性（scalability）问题，我们必须重点审视前文提到的状态机。传统上，大量开发者习惯于**复用同一台状态机**来同时驱动“动画状态切换”与“游戏逻辑（Gameplay）状态切换”。这一现象在 AI 和玩家控制角色上都普遍存在——在 AI 端，这台状态机可能表现为行为树（behavior tree）或其他决策结构；在玩家端则是玩家角色的状态机。虽然我们这里用了“状态机”一词，但它实际上泛指任何形式的 AI 状态切换机制（行为树、规划器等）。为了表述简洁起见，从现在开始，我们将统一使用 **“游戏逻辑状态机（gameplay state machine）”** 这一术语，来指代任何形式的高层 AI 决策系统或玩家角色决策系统。

> Reusing the high-level gameplay state machines for animation purposes is problematic for a variety of reasons, but the main issue is one of code/data dependency. As the blend graphs exist outside of the code base, they can be considered data and so are loaded at runtime as resources. With these blend graph resources, it is the responsibility of the game code to drive them by setting the necessary control parameters required by the graph. As such, the code needs to have explicit knowledge of these parameters and what they are used for. It is important to note that control parameters usually represent the animation-specific values (i.e., normalized blend values [0–1]), and so desired inputs need to be converted by the gameplay code into values that the animation system understands (e.g., the direction value in Figure 12.1 needs to be converted from degrees into a 0–1 blend value). In giving our code this explicit knowledge of the control parameter conversions, we’ve created a code/data dependency from our gameplay code to the blend tree resources meaning that whenever we change the blend trees, we need to change the code as well. The code/data dependency is pretty much unavoidable, but there is a lot we can do to push it as far away from gameplay code as possible, thereby reducing the risks resulting from it as well as allowing fast iterations.

将高层游戏逻辑状态机直接拿来兼管动画，会引发诸多弊端，其中最核心的症结在于**代码/数据依赖（code/data dependency）**。由于混合图（blend graphs）存在于 C++ 代码库之外，它们本质上属于**数据（data）**，在运行期作为资源被加载进内存。面对这些混合图资源，游戏代码必须负责按图的需求去设置相应的控制参数以驱动它们运转。如此一来，代码就不得不显式知晓图里究竟有哪些参数、以及每个参数的具体用途。需要特别注意的是，控制参数通常表达的是动画领域的专用数值（例如归一化到 `[0–1]` 区间的混合权重值），因此 Gameplay 代码必须亲自把期望的游戏逻辑输入换算成动画系统能够理解的数值（例如，图 12.1 中的 `direction` 方向值，就得在代码里从角度度数换算成 `0–1` 的混合权重值）。一旦赋予了代码对控制参数换算规则的这种显式认知，我们就在 Gameplay 代码与外部混合树资源之间建立起了一条硬性的**代码/数据依赖**——这意味着每当我们修改了混合树资源，就必须同步修改 C++ 代码！从根本上讲，某种程度的代码/数据依赖几乎是无法彻底消灭的，但我们完全可以通过架构设计，把这种依赖推得离 Gameplay 核心代码越远越好，从而大幅降低它所带来的工程风险，并实现快速开发迭代。

> The second biggest problem with reusing gameplay state machines is the asynchronous lifetimes of states, in that there isn’t a one-to-one mapping between the gameplay states and the animation states. For example, consider a simple locomotion state from the gameplay’s standpoint: a single state is usually enough to represent that a character is in motion, but on the animation side, we require a collection of states and transitions to actually achieve that motion. This usually means that we end up having animation only state machines embedded within the gameplay state machines, and over the course of a development cycle, the line between the two state machines becomes blurred. In fact, this is the main concern with the code/data dependency, since if we are required to make significant modifications to the blend trees, then the code needs to be adjusted as well and, unfortunately, this could end up affecting or even breaking the current gameplay since the two systems are so intertwined. Even worse, when animation and gameplay are so closely coupled, it can be tempting for a programmer to make direct use of information from the blend tree or make assumptions about the structure of the blend trees for gameplay decisions, which in pathological cases requires large portions of the gameplay code having to be rewritten when animation changes.

复用游戏逻辑状态机的第二大顽疾，在于**状态生命周期的异步性（asynchronous lifetimes of states）**——也就是说，Gameplay 状态与动画状态之间根本不存在一一对应（1:1）的映射关系。举个例子，从游戏逻辑的视角来看一个简单的移动（Locomotion）状态：通常只需 **1 个状态**就足以表达“角色正在移动”；可是在动画视角下，我们却需要一整组子状态与过渡连接才能真正把这段移动表现出来。这往往导致我们最终在 Gameplay 状态机内部硬生生嵌套进了一堆“纯动画专用子状态机”；而随着项目研发周期的推进，这两套状态机之间的界限会变得越来越模糊。事实上，这也正是代码/数据依赖最令人担忧的地方：一旦我们需要对混合树做较大规模的改动，代码就不得不跟着调整；而不幸的是，由于两套系统早已死死纠缠在一起，这种调整极易波及甚至直接搞崩现有的游戏核心玩法（Gameplay）！更糟糕的是，当动画与游戏逻辑耦合得如此紧密时，程序员在赶工时很容易禁不住诱惑，直接拿混合树里的内部信息来做游戏逻辑判断，或者在 Gameplay 决策中对混合树的结构做出硬编码假设——在病态的极端案例中，一旦动画资源结构大改，竟会迫使大段大段的 Gameplay 核心代码不得不推倒重写！

> The example presented in Figure 12.2 is misleading: the idle state is a separate gameplay state. So if we were to create a simple gameplay state machine for a character with some additional abilities like jumping and climbing ladders, we might end up with a state machine setup similar to that in Figure 12.3.

其实前文图 12.2 给出的例子还有些美化了现实的误导性：在实际游戏里，`Idle`（待机）本身就是一个独立的 Gameplay 状态。因此，如果我们要为一个额外具备跳跃（Jump）和爬梯子（Ladder）能力的简单角色构建一台合并式的游戏逻辑状态机，最终得到的往往会是类似图 12.3 那样盘根错节的状态机结构。

![Figure 12.3: A combined gameplay/animation state machine for a simple character.](../images/07-fig12-3.png)
*图 12.3：一个简单角色的“游戏逻辑 + 动画”混合状态机（白色外框代表 `Idle`、`Locomotion`、`Ladder`、`Jump` 四个 Gameplay 大状态，深灰色内框则是被迫寄生在各个大状态内部的十余个起步、急停、上下梯、起跳落地等纯动画过渡子状态）。*

> There is already a significant degree of complexity in Figure 12.3, but even so, it doesn’t show the full picture, as now the transitions between the gameplay states also need to contain and drive animation transitions. For example, when we transition between the idle and jump states, we somehow need to let the jump state know which animation state we are arriving from, so that we can choose the appropriate target animation state. Changing or adding animation transitions means we now need to modify the gameplay transitions in addition to all of the actual gameplay code and animation logic. As our system grows, maintenance and debugging starts to become a nightmare. The costs and risks associated with adding new states can be so high that it becomes nearly impossible to justify such change late in the development cycle. The best way to move forward and avoid this situation is to work toward loosening the couplings between the systems, and this is where a separation of concerns (SoC) architecture comes in.

图 12.3 展现出的复杂度已经相当惊人了，但即便如此，它依然没有揭示出问题的全貌——因为此时**连 Gameplay 大状态之间的状态切换线，也不得不承载并驱动动画层的过渡逻辑**！举例来说，当我们切向 `Jump`（跳跃）状态时，我们必须想方设法让 `Jump` 状态知道当前究竟是从哪个前置动画状态（是原地 `Idle` 还是跑动 `Moving`？）切过来的，这样才能在内部挑中正确的起跳目标动画子状态（`Idle to jump` 还是 `Moving to jump`）。这意味着，哪怕只是修改或新增一条动画过渡，现在除了要改实际的 Gameplay 代码和动画逻辑之外，还得去动 Gameplay 状态机本身的过渡逻辑！随着系统规模增长，维护与调试逐渐演变成一场彻头彻尾的噩梦。到了项目研发中后期，新增状态所伴随的成本与风险会高到令人望而却步，几乎不可能再获准去做这类改动。要想打破僵局、彻底避免陷入这种泥潭，最佳出路就是着力解除各系统之间的紧耦合——而这，正是**关注点分离（Separation of Concerns，简称 SoC）**架构登场的时刻。

---

### 12.4 SoC ｜ 12.4 关注点分离（SoC）

> SoC is a principle that states that various systems that interact with one another should each have a singular purpose and thereby not have overlapping responsibilities [Greer 08]. It is already clear that this isn’t the case for the state machine presented in Figure 12.3, as we have two distinct state machines and responsibilities intertwined together. So as a first step, we want to separate the animation state logic from the gameplay state logic. This is relatively easy, and, for many developers, this is already the case, in that their animation system supports animation state machines (e.g., Morpheme, Mecanim, EmotionFX). Unfortunately, the concept of animation state machines is not as common as one would imagine, and it was only in version 4 of both the Unity and Unreal engines that animation state machines were introduced. An animation state machine is simply a state machine at the animation system level, allowing us to define and transition between animation states as described in the previous sections. From this point on, we will use the term “animgraph” to refer to the combination of blend trees and state machines in a single graph.

**关注点分离（SoC）**是一项经典的软件工程原则，它指出：彼此交互的各个子系统应当各自只服务于单一、明确的目标，从而确保职责边界清晰、绝不出现职责重叠 [Greer 08]。显然，图 12.3 所示的状态机完全违背了这一原则，因为两台截然不同的状态机与两类职责被死死拧在了一起。因此，作为解耦的第一步，我们要把**动画状态逻辑**从**游戏逻辑状态（Gameplay）**中剥离出去。这一步相对容易，而且对许多开发者而言已经是现成标配了——因为他们所使用的动画中间件或引擎本身就原生支持**动画状态机（animation state machines）**（例如 NaturalMotion 的 Morpheme、Unity 的 Mecanim、EmotionFX 等）。不过遗憾的是，动画状态机这一概念在过去并没有人们想象的那么普及，事实上无论是 Unity 还是 Unreal 引擎，都是直到第 4 代大版本（Unity 4 与 Unreal Engine 4）才正式引入了原生的动画状态机。所谓动画状态机，其实就是下沉在动画系统层级的专用状态机，允许我们按照前文所述的方式去定义动画状态以及它们之间的过渡规则。从下文开始，我们将统一使用 **`animgraph`（动画图）** 这一术语，来指代将“混合树”与“动画状态机”融合在同一张图中的完整动画资源。

> Animation state machines can also be hierarchical in that the blend trees contained within a state can also contain additional state machines as leaf nodes. This allows for easy layering of animation results on top of one another but is not a feature that is available in all animation systems. For example, Natural Motion’s Morpheme middleware is entirely built around the concept, while Unity’s Mecanim only supports a single state machine at the root of an animgraph, but allows for the layering of multiple graphs on top of one another.

动画状态机还可以做成**分层嵌套式（hierarchical）**的——也就是说，某个状态内部包裹的混合树里，还可以进一步把其他子动画状态机当作叶节点嵌套进来。这种设计让动画结果的分层叠加变得轻而易举，但并非所有动画系统都支持这一特性。例如，NaturalMotion 的 Morpheme 中间件是完全围绕这种任意层级嵌套理念构建的；而（早期的）Unity Mecanim 则只支持在单张 `animgraph` 根部放置一台状态机，不过它允许将多张图按层（Layer）上下叠加在一起。

> If we extract all the animation state machine logic from Figure 12.3, we end up with the state machine setup shown in Figure 12.4. As you can see, the animation state machine once separated out is still relatively complex but this complexity can be further simplified by making use of hierarchical state machines, with container states for each action (i.e., “jump” or “ladder”). The gameplay state machine is now free to only worry about gameplay transitions without having to deal with the animation transition, and it is now also possible, to some degree, to work on either system independently.

如果我们把所有的动画状态机逻辑从图 12.3 中抽离出来，就会得到如图 12.4 所示的状态机布局。正如你所看到的，单独剥离出来的扁平动画状态机（图 12.4 中间部分）本身依然相当复杂，但我们可以利用**分层动画状态机（hierarchical animation state machine）**（图 12.4 右侧部分）将其进一步简化——为每个大动作（如 `Jump` 或 `Ladder`）建立高层容器状态（container states），把繁琐的过渡子状态收拢进容器内部。如此一来，左侧的 Gameplay 状态机终于得以解脱，只需专注于纯粹的游戏逻辑状态切换，再也不必操心具体的动画过渡细节；同时在某种程度上，两边团队现在也可以各自独立地推进任意一侧系统的开发了。

![Figure 12.4: Separation of animation and gameplay state machines.](../images/07-fig12-4.png)
*图 12.4：将动画状态机与游戏逻辑状态机分离（左：清爽的 Gameplay 状态机通过 `Control params` 驱动动画；中：抽离出的完整扁平动画状态机；右：利用容器状态收敛复杂度后的分层动画状态机）。*

> There is still a catch. While this initial separation goes a long way to help decouple the systems, we still have a coupling between the gameplay state machine and the animation system. We still need to have explicit knowledge of the control parameters required to drive the state machine as well as explicit knowledge of the topology of the animgraph to be able to determine when states are active or when transitions have occurred/completed. This means that we still need a lot of code to drive and poll the animation system, and unfortunately this code still takes the form of some sort of state machine. It is surprising to note that only once we separated out the animation state machines from the gameplay state machines did we realize that we actually had three state machines that were intertwined: the gameplay state machine that controls character decision making, the animation state machine representing the states and possible transitions, and the animation driver state machine that acts as the interface between the gameplay and animation state machines. The fact that there was a hidden state machine goes a long way to highlight the danger posed by building monolithic systems.

**然而，这里依然暗藏着一个大坑！** 尽管这第一步分离在系统解耦上迈出了一大步，但在 Gameplay 状态机与动画系统之间依然残留着紧密的耦合：在 Gameplay 代码里，我们仍然必须显式知晓驱动这台动画状态机所需的全部控制参数，也仍然必须显式知晓 `animgraph` 的内部拓扑结构，才能判断某个动画状态何时处于激活态、或者某次动画过渡何时已经触发或播放完毕。这意味着我们依然要编写大批代码去驱动和轮询（poll）动画系统，而且不幸的是，这批驱动代码在形态上依然构成了某种状态机！令人警醒的是，**直到我们把动画状态机从 Gameplay 状态机里剥离出来之后，我们才恍然惊觉：原来当初死死纠缠在一起的竟然是整整三台状态机**：
1. 掌控角色决策的 **游戏逻辑状态机（gameplay state machine）**；
2. 表达动画状态及可行过渡关系的 **动画状态机（animation state machine）**；
3. 充当游戏逻辑状态机与动画状态机之间桥接接口的 **动画驱动状态机（animation driver state machine）**。

“系统里居然一直潜伏着第三台隐形状态机”这一事实，无比深刻地揭示了构建巨石型单体耦合系统（monolithic systems）所蕴含的巨大隐患。

> Coming back to the animation driver state machine, its responsibilities are to inspect the animation state machine and provide that information back to the gameplay system. It is also responsible for converting from the desired gameplay control parameter values to values the animation system understands as well as triggering the appropriate animation state transitions when needed. In many cases, this driving code would also be responsible for any animation postprocessing required, that is, post rotation/translation of the animation displacement. As such, we still have a lot of different responsibilities within one system and we haven’t really improved the maintainability or extensibility of our characters. To move forward, we need to pull all of this animation-specific code out of our gameplay systems, which will remove any remaining code/data dependencies we have between our animation data and gameplay code.

回到这台“动画驱动状态机”身上：它的职责包括检视（inspect）底层动画状态机的运行状态，并将信息反馈回 Gameplay 系统；它还负责将期望的 Gameplay 控制参数值换算成动画系统能够理解的数值，并在恰当的时机触发对应的动画状态过渡；在许多情况下，这层驱动代码甚至还要包揽所需的动画后处理工作（例如对动画根位移进行额外的后置旋转/平移修正）。正因如此，假如让它继续留在 Gameplay 系统内，就意味着同一个系统里依然混杂着大量性质截然不同的职责，角色的可维护性与可扩展性并没有得到实质性的改善。要想真正向前迈进，我们必须把所有这些与动画强绑定的驱动代码从 Gameplay 系统中连根拔出——唯有如此，才能彻底斩断动画数据与 Gameplay 代码之间残余的一切代码/数据依赖。

---

### 12.5 Separating Gameplay and Animation ｜ 12.5 彻底分离游戏逻辑与动画

> To pull out the animation driving code, there are two things we can do, the first is relatively easy and goes a long way to simplify the gameplay code, while the second is significantly more invasive and time-consuming. So if you find yourself battling code/data dependencies toward the end of a project, the first technique might prove useful.

为了把动画驱动代码彻底剥离出来，我们可以采取两项措施：第一项措施相对简单易行，且能极大简化 Gameplay 代码；而第二项措施对现有架构的侵入性要大得多，也更耗费工时。因此，如果你在项目临近尾声时正被代码/数据依赖折磨得焦头烂额，第一项技术或许能立刻派上大用场。

> We mentioned that one of the key responsibilities of the animation driving code was to convert between high-level gameplay desires such as “move at 3.5 m/s while turning 53° to left” to the animation level control parameters, which might be something like “direction = 0.3 and speed = 0.24” (i.e., the blend weight values that will result in the required visual effect). To do the conversion between the gameplay values and the animation values, it is necessary for the gameplay code to have knowledge about the animations that are available, the blends that exist, what values drive what blends, etc. Basically, the driving code needs to have full knowledge of the blend tree just to convert a value from, for example, degrees to a blend weight. This means that if an animator modifies the blend tree, then the gameplay code might be invalidated and require code changes to restore the functionality. This means that any animgraph changes require both programmer and animation resources and a potentially significant delay before a build with both the code and data changes can be rolled out to the production team.

前文提到过，动画驱动代码的一项核心职责，就是在高层 Gameplay 意图（例如“以 `3.5 m/s` 的速度移动，同时向左转向 `53°`”）与动画层控制参数（可能类似于“`direction = 0.3` 且 `speed = 0.24`”，即能够合成出所需视觉效果的归一化混合权重值）之间进行数值换算。为了完成从 Gameplay 物理量到动画权重值的换算，Gameplay 代码就不得不摸清当前有哪些可用动画、存在哪些混合节点、具体什么数值区间驱动哪组混合等等细节。说白了，仅仅为了把一个“角度度数”换算成“混合权重”，驱动代码就必须对整棵混合树了如指掌！这意味着只要动画师动手改了混合树，Gameplay 代码就可能当场失效，必须由程序员修改代码才能恢复功能。换言之，任何对 `animgraph` 的改动都必须同时消耗程序员与动画师双方的人力资源，而且在包含新代码与新数据的完整版本构建（build）重新发包推送给制作团队之前，往往会造成相当严重的研发延误。

> A simple way to get around this problem is to move all translation logic into the animgraph (i.e., directly feed in the higher-level gameplay values). Depending on your animation system, this may or not be possible. For example, in Unreal 4, this is relatively trivial to do through the use of blueprints, while on Unity, there seems to be no way to perform math operations on control parameters within the graph. The benefits of moving the translation logic into the graph are twofold: first, gameplay code does not need any knowledge of the graph or the blends; all it needs to know is that it has to send a direction and speed values in a format it understands (i.e., degrees and m/s, respectively). In removing that dependency from the code and moving it into the animgraph, animators can now make drastic changes to the animgraphs without having to modify the gameplay code; in fact, they can even swap out entire graphs just as long as the inputs are the same, taking the setup shown in Figure 12.1 and moving all translation logic to the blend tree result in the setup shown in Figure 12.5.

绕开这一难题的一个简洁妙招，就是**把所有的参数转换逻辑（translation logic）统统移进 `animgraph` 内部**（也就是说，直接向动画图喂入高层的 Gameplay 物理数值）。取决于你所使用的动画系统，这一做法可能轻而易举，也可能受限于工具——例如在 Unreal Engine 4 中，借助蓝图（Blueprints）实现图内数值换算简直易如反掌；而在（当时的）Unity 中，动画图内部似乎还没有办法直接对控制参数执行数学运算。把参数转换逻辑移入动画图有两大显著收益：首先，Gameplay 代码再也不需要知道任何关于图结构或混合节点的内部细节了，它唯一需要知道的契约就是“按我自己理解的物理单位格式发送方向和速度值即可”（即分别直接发送角度度数与米/秒 `m/s`）。把这层依赖从代码中拔除并下沉到 `animgraph` 数据资产内部之后，动画师现在可以对 `animgraph` 进行大刀阔斧的修改而无需触碰一行 Gameplay 代码——事实上，只要输入的物理参数契约保持不变，他们甚至可以把整张动画图彻底换掉！以图 12.1 的结构为例，把所有参数转换逻辑移入混合树后，便得到了如图 12.5 所示的全新结构。

![Figure 12.5: Moving control parameter translation logic to the animgraph.](../images/07-fig12-5.png)
*图 12.5：将控制参数转换逻辑移入 `animgraph` 内部（左侧虚线框 `Translation logic` 直接接收物理单位的 `Speed` 与 `Direction`，在图内自动完成 `Clamp to [2, 4.5] -> Convert to [0, 1]` 与 `Clamp to [-45, 45] -> Convert to [0, 1]` 的限幅与归一化映射，再驱动右侧混合树）。*

> In addition to the translation logic, we can also move a lot of other control parameter logic to the graph (e.g., dampening on input values so we get smooth blends to the new values instead of an instant reaction to a new value).

除了量程换算逻辑之外，我们还可以把许多其他的控制参数处理逻辑一并移进动画图中（例如，对输入数值施加**平滑阻尼［dampening］**，使参数能够平滑过渡混合到新数值，而不是在收到新数值的瞬间发生生硬的突变跳帧）。

> It is still important to note that gameplay code should probably be aware of the capabilities of the animation (i.e., roughly what the turning constraints are and what reasonable speeds for movement are, but it doesn’t have to be explicit). In fact, it is usually gameplay that defines some of these constraints. Imagine that we have the setup in Figure 12.5 and gameplay decides we need the character to sprint; the gameplay team simply feeds in the faster velocity parameter and notifies the animation team. The animation team can now create and integrate new animations independently of the gameplay team. From a technical standpoint, moving the translation logic from the code to data removes one layer of coupling and brings us closer to the final SoC architecture we’d like.

当然，这里仍有一点需要说明：Gameplay 代码大概还是应该对角色动画的物理能力范围心里有数（比如转向角速度的合理约束大致是多少、移动速度的合理区间大致是多少，但完全不必与底层动画混合树硬性显式绑定）。事实上，这些能力边界约束通常本来就是由 Gameplay 策划定义的！试想在图 12.5 的架构下，假如 Gameplay 团队决定让角色新增“冲刺（sprint）”能力：Gameplay 团队只需直接往里传入更高的移动速度参数值，然后知会一声动画团队即可；接下来，动画团队就可以完全独立于 Gameplay 团队去制作并接入全新的冲刺动画资源。从技术架构的角度来看，把参数转换逻辑从代码迁移至数据资源中，直接剥掉了一层顽固耦合，让我们离理想的终极 SoC 架构更近了一步。

> The second thing we need to do to achieve the SoC architecture is to move all the animation driver state machine code from the gameplay state machine into a new layer that exists between the animation system and the gameplay code. In the classic AI agent architecture presented in [Russel 03], the authors separate an agent into three layers: sensory, decision making, and actuation. This is in itself an SoC design and one that we can directly apply to our situation. If we think of the gameplay state machine as the decision-making layer and the animation system as the final actuators, then we need an actuation layer to transmit the commands from the decision-making system to the actuators. This new layer is comprised of an animation controller and animation behaviors. Gameplay systems will directly interface with this new layer for any animation requests they have.

为了真正达成完整的 SoC 架构，我们需要做的第二件大事，就是把所有“动画驱动状态机”代码彻底从 Gameplay 状态机里搬出来，放进一个介于动画系统与 Gameplay 代码之间的**全新独立中间层**。在 [Russel 03]（Russell 与 Norvig 的《人工智能：一种现代方法》）提出的经典 AI 智能体架构中，作者将智能体清晰地划分为三层：**感知层（sensory）**、**决策层（decision making）**与**执行层（actuation）**。这本身就是一个教科书级的关注点分离（SoC）设计，而且完全可以直接映射到我们的场景中：如果我们把 Gameplay 状态机视为**决策层**，把底层动画系统视为最终的**末端执行器（actuators）**，那么我们自然就需要一个中间的**执行层（actuation layer）**，专门负责将决策系统下达的高层指令翻译并传达给底层执行器。我们构建的这个全新中间层由两大核心构件组成：**动画控制器（animation controller）**与**动画行为（animation behaviors）**。此后，所有 Gameplay 系统只要有任何动画表现请求，都将只与这层全新的执行中间层直接打交道。

---

### 12.6 Animation Behaviors ｜ 12.6 动画行为

> An animation behavior is defined as a program that executes a specific set of actions are needed to realize a character action from a visual standpoint. As such, animation behaviors are purely concerned with the visual aspects of character actions, and they are not responsible for any gameplay state changes themselves. That is not to say they have no influence on gameplay, though. There is bidirectional flow of information between the gameplay systems and the animation behaviors, which will indirectly result in gameplay state changes, but these changes will not be performed by the behaviors themselves. In fact, we suggest the animation behaviors are layered below the gameplay systems (in your engine architecture), so that there is absolutely no way for the behaviors to even access the gameplay systems.

**动画行为（animation behavior）**的定义是：一段负责执行特定操作集合、从而单纯从视觉表现层面将某个角色动作具象化落地的程序（program）。正因如此，动画行为**纯粹只关心角色动作的视觉表现层面**，它们自身绝不负责执行任何 Gameplay 状态变更。当然，这并不是说它们对游戏逻辑毫无影响——在 Gameplay 系统与动画行为之间存在着双向的信息流动，这些反馈信息会间接促使 Gameplay 系统自己去变更状态，但状态变更绝不会由动画行为越俎代庖去直接执行。事实上，我们强烈建议在引擎的模块分层架构中，**直接将动画行为层置于 Gameplay 系统层的下方**，从物理依赖上彻底断绝动画行为访问 Gameplay 系统的任何可能性。

> In describing animation behaviors, we feel it makes more sense to start at the animation system and slowly move back up to the gameplay system. As such, let’s take a look at the example animgraph presented in Figure 12.6. We have a full-body animation state machine that contains all the full-body actions that our characters can perform. Within that state machine, we have a state called “locomotion,” which, in turn, contains a state machine with the states necessary to perform locomotion. Each of these states represents additional blend trees/state machines.

在剖析动画行为的工作机制时，我们觉得从最底层的动画系统出发、自底向上逐步推回到 Gameplay 系统会更加清晰易懂。因此，让我们先来看图 12.6 给出的示例 `animgraph`：我们有一台顶层的**全身动画状态机（full-body animation state machine）**，里面囊括了角色所能执行的全部全身大动作；在这台状态机内部，有一个名为 `Locomotion`（移动）的容器状态，而它内部又进一步嵌套了一台包含了执行移动所需全部子状态（起步、正常移动、急停、冲刺、蹲伏移动等）的子状态机；其中的每一个子状态背后又各自代表着更深一层的混合树或子状态机。

![Figure 12.6: An example of a full-body animation state machine.](../images/07-fig12-6.png)
*图 12.6：全身动画状态机示例（外层 `Full-body animation state machine` 包含 `Idle`、`Ladder`、`Jump` 以及容器状态 `Locomotion`；`Locomotion` 内部嵌套了站立/蹲伏的起步、移动、停步与 `Sprint` 冲刺状态，其中 `Move` 状态展开后即为右侧的走/跑方向速度混合树）。*

> Let’s say that we wish to build a “move” animation behavior. For this behavior to function, it will need to have knowledge of the animgraph (especially the “locomotion” state machine), all the states contained within it, and the contents of each state. Once we’ve given the animation behavior all the necessary graph topological information, it will need to drive the state machine, which implies it requires knowledge about the needed control parameters and context thereof. With this knowledge, the animation behavior is ready to perform its task. This is achieved in three stages: “start,” “execute,” and “stop.”

假设现在我们希望编写一个 `Move`（移动）动画行为。为了让这个动画行为能够正常运作，它需要知晓这张 `animgraph`（尤其是其中的 `Locomotion` 子状态机）、里面包含的所有状态以及每个状态内部的具体内容。一旦我们赋予了该动画行为所需的全部动画图拓扑结构信息，它接下来就要去驱动这台状态机，这意味着它还需要知晓所需的控制参数及其语义上下文。具备了这些知识后，该动画行为就可以开始执行任务了。整个执行生命周期分为三个核心阶段：**`start`（启动）**、**`execute`（执行）**与 **`stop`（停止）**。

> The “start” stage is responsible for ensuring that the animgraph is in a state in which the execute stage can proceed. For example, when starting to move from idle, we need to trigger the “idle to move” transition and wait for it to complete; only once that transition is complete and we are in the “move” state, we can move onto the “execute” stage. In the case of path following, we may also need to perform some pathfinding and path postprocessing here before the behavior can continue.

**`start`（启动）阶段**负责确保 `animgraph` 已经顺利进入可以让 `execute` 阶段接手推进的就绪状态。例如，当角色从原地待机开始起步移动时，我们需要在 `start` 阶段触发 `Idle to move`（待机转移动）过渡，并在此等待该过渡动画完成；只有当过渡彻底完成、动画图确切处于 `Move` 状态之后，我们才能正式推进到 `execute` 阶段。在路径跟随（path following）场景下，我们可能还需要在这一阶段预先完成寻路求解（pathfinding）以及路径平滑等路径后处理工作，随后行为才能继续往下推进。

> The “execute” stage is responsible for all the heavy lifting. It is responsible for driving the animgraph to generate the required visual result. In the context of locomotion, we would perform the path following simulation and set the direction and speed parameters needed to follow a given path. Once we detect that we have completed our task, we will transition over to the “stop” stage.

**`execute`（执行）阶段**承担着所有核心的重头戏工作。它负责持续驱动 `animgraph` 以生成所需的视觉表现结果。放在移动（locomotion）的语境下，我们会在该阶段每帧运行路径跟随仿真，并实时设置沿着给定路径行进所需的 `direction`（方向）与 `speed`（速度）控制参数。一旦检测到既定移动任务已经完成（如抵达目标点），行为便会切换到 `stop` 阶段。

> The “stop” stage is responsible for any cleanup we need to do as well as transitioning the animgraph to a neutral state from which other animation behaviors can continue. With our locomotion example, we would free the path and then trigger the “move to idle” transition in this stage and complete our behavior.

**`stop`（停止）阶段**负责执行一切必要的资源清理工作，同时负责将 `animgraph` 平滑过渡回一个**中性基准状态（neutral state）**，以便后续任何其他动画行为都能从这个干净的状态无缝接力。在我们的移动示例中，我们会在此阶段释放路径数据内存，并触发 `Move to idle`（移动转待机）状态过渡，待其收尾完毕后宣告整个动画行为执行完成。

> It is important to note that in the example given in Figure 12.6, the actual transition between “idle” and the “locomotion” state exists within the “full-body” state machine. This implies that both “idle” and “locomotion” need to know about the “full-body” state machine. Well, in fact, it turns out that all states in the “full-body” state machine need to know about it. This brings us to the concept of animgraph views. An animgraph view is an object that has knowledge of a specific portion of the graph as well as utility functions to drive that portion of the graph. From that description, animation behaviors are in fact animgraph views themselves with the exception that they have an execution flow. It is better to think of graph views as utility libraries and the animation behaviors as programs. Multiple behaviors can share and make use of a single graph view, allowing us a greater level of code reuse and helping to reduce the cost incurred when the animgraph changes. In our example, we would have a “full-body graph view” that would know about the topology of the “full-body state machine” and offer functions to help trigger the transitions between the states, for example, set full-body state (IDLE).

需要特别留意的是：在图 12.6 给出的示例中，`Idle` 与 `Locomotion` 状态之间的那条实际过渡连线，其实是存在于外层的 `Full-body`（全身）状态机之中的。这意味着无论是处理 `Idle` 还是处理 `Locomotion`，都需要知晓外层这台 `Full-body` 状态机的结构——事实上，`Full-body` 状态机底下的所有动作状态都需要知晓它！这就引出了我们的另一个重要概念：**动画图视图（`animgraph views`）**。所谓 `animgraph view`，是一个封装了“对动画图某一特定局部区域的拓扑认知”以及“用于驱动该局部图的辅助工具函数”的对象。按此描述来看，动画行为（animation behaviors）本身其实也算是一种带有执行流（execution flow）的 `animgraph view`；但更恰当的理解方式是：**把“图视图（graph views）”看作静态的工具函数库（utility libraries），而把“动画行为（animation behaviors）”看作调用这些库的执行程序（programs）**。多个不同的动画行为可以共享并复用同一个图视图，从而赋予我们更高程度的代码复用率，并大幅降低当 `animgraph` 结构发生变动时的代码维护成本。在我们的例子中，我们可以编写一个 `Full-body graph view`（全身图视图），由它集中掌握 `Full-body state machine` 的拓扑结构，并对外提供诸如 `set full-body state (IDLE)` 这样简洁的辅助函数来帮助触发各全身状态之间的切换。

> To execute a given task, animation behaviors require some instruction and direction. This direction comes in the form of an animation order. Animation orders are sent from the gameplay systems and contain all the necessary data to execute a given behavior. For example, if the gameplay systems want to move a character to a specific point, they would issue a “move order” with the target point, the desired movement speed, the character’s end orientation, and so on. Each animation order has a type and will result in a single animation behavior (e.g., a “move order” will result in a “move behavior”). Animation orders are fire-and-forget, in that once an order is issued, the gameplay system doesn’t have any control over the lifetime of the animation behavior. The only way that behaviors can be cancelled or have their orders updated is by issuing additional orders, as detailed in the next section.

要想执行特定任务，动画行为需要接收来自上层的指令与目标指引。这种指引采取的数据载体就是**动画指令（`animation order`，亦译动画订单）**。动画指令由上层 Gameplay 系统发出，内部打包了执行特定动画行为所需的全部参数数据。例如，如果 Gameplay 系统想让角色移动到某个指定坐标点，就会下发一条携带了目标点坐标、期望移动速度、角色抵达终点时的朝向等信息的 `Move Order`（移动指令）。每一条动画指令都具有明确的类型，并会唯一对应生成单个动画行为实例（例如，一条 `Move Order` 会生成一个 `Move Behavior`）。**动画指令遵循“发射后不管（fire-and-forget）”的设计契约**：指令一旦发出，Gameplay 系统对底层动画行为的生命周期就没有任何直接控制权了。想要取消正在运行的动画行为、或者中途修改更新其指令参数，**唯一合法的途径就是继续下发新的动画指令**（具体调度机制将在下一节详述）。

> In addition to the animation orders, we have the concept of animation behavior handles that are returned for each order issued. These handles are a mechanism through which the animation behaviors and gameplay systems can communicate with one another. Primarily, the handles are a way for the gameplay systems to check on the status of an issued animation order (i.e., has the order completed, has it failed, and, if so, why?). An animation handle contains a pointer to the animation behavior through which it can perform necessary queries on the state of the behavior. In some cases, for example, a player character, it is useful to be able to update a given program on a per frame basis (i.e., with the controller analog stick inputs that will be translated into animation control parameter settings by the behavior each frame).

除了动画指令之外，我们还引入了**动画行为句柄（`animation behavior handles`）**的概念——每当上层下发一条指令时，系统都会同步返回一个对应的行为句柄。这些句柄构成了动画行为与 Gameplay 系统之间相互通信的唯一桥梁。句柄最主要的用途，是供 Gameplay 系统随时查询已下发动画指令的执行状态（例如：该指令是否已经完成？是否执行失败了？如果失败了，具体原因是什么？）。一个动画行为句柄内部持有一个指向对应动画行为实例的指针，通过它可以对行为当前的状态执行必要的只读查询。在某些特殊场景下——例如对于玩家直接操控的主角（player character）——句柄还可用于以逐帧（per-frame）为单位向正在运行的动画行为程序刷新实时输入（比如每帧把玩家手柄模拟摇杆的输入量传进去，再由该动画行为每帧将其转化为对应的动画控制参数设置）。

> We show a simple timeline representing the interaction between a gameplay system and an animation behavior for a simple “move” order in Figure 12.7. It is important to note how all communication between the animation behavior and the gameplay system occur through the animation handle.

图 12.7 给出了一条直观的时间轴，展示了在执行一条简单的 `Move`（移动）指令全过程中，Gameplay 系统与动画行为之间的完整交互时序。请特别留意图中**动画行为与 Gameplay 系统之间的所有后续通信是如何完全经由 `Move behavior handle`（移动行为句柄）这根唯一纽带完成的**。

![Figure 12.7: Timeline for an animation behavior.](../images/07-fig12-7.png)
*图 12.7：动画行为的运行时间轴（自下而上阅读时间线或自左向右看分层交互：上层 `Gameplay` 下发 `Move order` 后获得 `Move behavior handle`；中间层生成 `Move animation behavior`，依次经历 `Start`［执行寻路 + 触发转入移动过渡］、`Execute`［连续多帧路径跟随并向底层 `Animation system` 喂入 `Control params`］以及 `Stop`［触发转回待机过渡］；期间 `Gameplay` 持续通过句柄执行 `Check completion status` 轮询完成状态，直至收到完成信号后才执行自身的 `Switch state` 状态切换）。*

> In addition to the three update stages, animation behaviors also feature a post-animation update “postprocess” stage. This stage is mainly used to perform animation postprocessing such as trajectory warping but can also be used for post-physics/post-animation pose modification (i.e., inverse kinematics [IK]). As a note, IK and physics/animation interactions should ideally be performed as part of the animation update but not all animation systems support this.

除了 `start`、`execute`、`stop` 这三个常规逻辑更新阶段外，动画行为还配有一个在底层骨骼动画更新完毕之后运行的 **`postprocess`（后处理）阶段**。该阶段主要用于执行诸如**轨迹扭曲（trajectory warping）**之类的动画后处理修正，但同样也可以用于执行物理结算后/动画采样后的骨骼姿态修正（例如逆运动学［**IK**］）。顺带一提，理想情况下 IK 以及物理与动画的交互解算本应作为底层动画系统自身更新管线的一部分直接完成，但并非所有动画系统都原生支持这一点（因此在行为层提供 `postprocess` 阶段能起到极佳的工程兜底作用）。

> Since we will have multiple animation behaviors covering all of a character’s actions, we need some mechanism to schedule and execute them. This is where the animation controller comes in.

既然一个角色名下会有覆盖其全部动作的众多动画行为，我们就需要一套统一的机制来对它们进行排期调度与驱动执行——而这，正是**动画控制器（animation controller）**的职责所在。

---

### 12.7 Animation Controller ｜ 12.7 动画控制器

> The animation controller’s main role is that of a scheduler for the animation behaviors. It is the primary interface used by the higher-level gameplay systems to issue requests to the animation system through the use of animation orders. It is responsible for creating and executing the animation behaviors. The animation controller also features animation behavior tracks (queues) used for layering of animation behaviors. For example, actions such as “look at,” “reload,” or “wave” can be performed on top of other full-body animations (e.g., “idle” or “walk”), and, as such, we can layer those actions on top of full-body actions at the controller level. In previous games, we found it sufficient (at least for humanoid characters) to have only two layers: one for full-body actions and one for layered actions [Anguelov 13, Vehkala 13]. We also had different scheduling rules for each track. We only allowed a single full-body behavior to be active at any given time, whereas we allowed multiple layered behaviors to be active simultaneously.

**动画控制器（animation controller）**的核心角色，就是充当所有动画行为的**调度器（scheduler）**。它是高层 Gameplay 系统通过发送“动画指令（animation orders）”向底层动画系统发起请求的首要对外接口，全权负责动画行为实例的创建与每帧驱动执行。此外，动画控制器内部还设有用于实现动作分层叠加的**动画行为轨道（`animation behavior tracks`，即行为队列 queues）**。举例来说，像 `look at`（注视目标）、`reload`（换弹）或 `wave`（挥手）这类局部动作，完全可以叠加在其他全身动作（如 `idle` 待机或 `walk` 步行）之上同时进行；因此，我们直接在控制器层级就把这类动作分层叠加到全身动作之上。在过往的几款实战游戏项目（注：如《杀手 5：赦免》）中，我们发现（至少对于类人角色 humanoid characters 而言）**只需划分两条轨道层就已经绰绰有余了：一层专管全身动作（full-body actions），另一层专管分层叠加动作（layered actions）** [Anguelov 13, Vehkala 13]。同时，我们还为这两条轨道制定了截然不同的调度规则：在任意时刻，我们只允许**单个**全身主行为处于主导激活状态；而对于分层叠加行为，则允许**多个**行为同时处于并发激活状态。

> For the full-body behaviors, we had a queue with two open slots. Once a full-body animation order was issued, we would enqueue an animation behavior into the primary slot. If another full-body order was received, we would create the new animation behavior and first try to merge the two behaviors. Merging of animation behavior is simply a mechanism through which an animation order can be updated for a behavior. For example, if we issue a move order to point A, we would spawn a move animation behavior with the target A. If we then decided that point B is actually a better final position, we would issue another move order with point B as the target. This will result in another move animation behavior being spawned and merged with the original move behavior thereby updating its order; the second behavior is then discarded. Once the merge process completes, the behavior will then detect the updated order and respond accordingly. If an animation order results in a full-body animation behavior of a different type than the already queued behavior, we would have queued the new behavior to the second slot and updated it, but we would have also notified the original behavior to terminate. Terminating a behavior forces it to enter the stopping stage and complete. Once an animation behavior completes, it is dequeued and is not updated any more. This means that we can in essence cross-fade between two full-body actions allowing us to achieve greater visual fidelity during the transition.

针对**全身行为轨道**，我们设计了一个拥有**两个开放槽位（two open slots）**的定长队列。当第一条全身动画指令下达时，我们会生成对应的动画行为并将其排入主槽位（第 1 槽）。如果在它运行期间控制器又收到了另一条全身指令，我们会先创建出新的动画行为实例，并首先尝试将新旧两个行为进行**合并（merge）**。所谓“动画行为合并”，其实就是一套用来**动态刷新运行中行为的指令参数**的机制。举个例子：如果我们先下发了一条前往目标点 `A` 的移动指令，系统会生成一个以 `A` 为目标的 `Move` 动画行为；紧接着如果 AI 决策认为点 `B` 其实是更优的落脚点，Gameplay 只需直接再下发一条以 `B` 为目标的移动指令即可。控制器收到后会先生成第二个 `Move` 动画行为，发现它与主槽位正在跑的行为类型一致，便立即将其与原 `Move` 行为执行合并（从而把原行为内部的订单目标点无缝刷新为 `B`），随后直接丢弃刚刚生成的第二个临时行为实例；合并一结束，原行为就会检测到自身订单已更新并平滑地做出转向响应。反之，**如果新指令生成的全身动画行为与队列中正在运行的行为属于不同类型**（例如正在 `Move` 时收到了 `ClimbLadder`），控制器就会把这个新行为排入**第二个槽位（第 2 槽）**并开始更新它，同时立即向第 1 槽的原行为发送**终止通知（terminate）**。终止一个行为会强制它立刻切入 `stop`（停止）阶段去执行收尾归位；一旦原动画行为收尾完毕，它就会被移出队列（dequeued），不再接受后续更新。这种双槽并行交替机制意味着，我们实质上可以在两个全身大动作之间实现控制器级别的平滑**交叉淡入淡出（cross-fade）**，从而在动作切换过渡期间达成更高的视觉保真度！

> The merging mechanism does have the requirement that all behaviors be built in a manner that supports order updating. While this manner of updating animation behaviors might seem strange at first, it has significant benefits for the gameplay code. The main one is that gameplay no longer needs to worry about stopping and waiting for animations to complete or how to transition between the different animation states, as this is all handled at the controller/behavior level. This transition micromanagement at the gameplay level is also extremely problematic when trying to delegate animation control between different systems, for example, when triggering an in-game cut scene, the cinematics system requires animation control of the character. When control is requested, the character could be in any animation state. The cinematic system needs to resolve that state in a sensible way, and this has been extremely difficult to achieve in the past without coupling unrelated systems (i.e., giving knowledge of the AI system to the cinematics system). With our approach, we can now delegate control to various systems without having to create any coupling between unrelated systems. For example, animation behaviors could be written for cinematics, and when the cinematics code takes control, it could issue those orders that would terminate existing orders and result in sensible transitions between orders. In fact, the cinematics system can even reuse the same locomotion orders that the AI is using, since they are entirely system agnostic. Imagine we needed to have an nonplayable character (NPC) climb a ladder in a cut scene. Instead of fully animating the cut scene, or trying to script the AI to climb the ladder, we could simply issue the animation order directly in the cinematics system without any knowledge of the AI or the current state of an NPC.

当然，合并机制确实提出了一项实现要求：所有动画行为在编写时都必须原生支持运行期订单参数刷新（order updating）。初看之下，这种通过“再发一条新指令去合并”来更新动画行为的方式或许显得有些奇特，但它能为 Gameplay 代码带来巨大的工程红利！最核心的一点在于：**Gameplay 层从此再也不必操心“先停下当前动作、苦等收尾动画播完、再盘算怎么从当前动画状态切往下一个状态”这类繁琐微操了**——因为所有这一切都已经在控制器与行为层被全自动妥善接管了！在传统架构中，把这类过渡微操（transition micromanagement）留给 Gameplay 层，在跨系统移交角色动画控制权时尤其会酿成大麻烦。举个典型场景：当游戏运行中触发一段即时演算过场动画（in-game cut scene）时，过场演出系统（cinematics system）需要临时接管角色的动画控制权；可是在请求接管的那一瞬间，该角色可能正处于任意一种动画状态（奔跑、蹲伏、上下梯等）。过场系统必须以合理自然的方式把角色当前姿态收束并衔接进过场动作——在过去，如果不把两个原本风马牛不相及的系统强行耦合在一起（比如迫使过场演出系统去读取并理解 AI 系统的内部状态），这几乎是不可能完成的任务！而采用本章提出的架构后，我们现在可以在完全不相关的各个高层系统之间自由移交角色控制权，且保持**零耦合**！例如，我们可以为过场演出编写专属的动画行为；当过场代码接管角色时，只需直接下发过场指令，控制器便会自动终止先前残留的 AI 指令，并在新旧指令之间产生自然合理的姿态过渡。更妙的是，由于所有动画指令都是**彻底系统无关（system agnostic）**的，过场演出系统甚至可以直接复用 AI 平时使用的同款移动指令！试想一下：假如我们需要让某个 NPC 在一段过场演出里爬上梯子——现在我们既不需要让动画师从头到尾手 K 整段过场动画，也不需要费尽周折去写脆弱的 AI 脚本逼着 AI 去爬梯子，而只需在过场演出系统里直接向该 NPC 的动画控制器发一条现成的“爬梯子动画指令”即可，全程根本不需要知道 AI 系统的存在，也完全无需关心该 NPC 前一秒正处于什么状态！

> There is also an additional benefit of this approach on the animation side. If for whatever reason we have a barrage of orders from the gameplay systems, that is, behavior oscillation, our full-body queuing mechanism will simply overwrite/merge the queued behavior with whatever new behaviors it is ordered to perform. This greatly reduces the visual glitches that traditionally arise from these kind of gameplay bugs. On the downside, it does make those bugs harder to detect from a quality assurance (QA) perspective, as there is no visual feedback now, so we greatly recommend that you implement some sort of animation order spam detection.

这种设计在动画表现端还附带了一项额外好处：假如上层 Gameplay 系统因为某种 Bug 突然在短时间内倾泻出铺天盖地的密集指令流——即经典的 **AI 行为震荡（behavior oscillation，每帧在两个决策间反复横跳）**——我们的全身双槽队列机制会冷静地用最新收到的指令去覆盖或合并队列中的行为，从而**极大地消除了传统架构下由这类 Gameplay Bug 直接引发的角色画面抽搐与鬼畜穿帮（visual glitches）**。不过硬币的另一面是，这确实会让此类逻辑 Bug 从质量保证（QA）测试的视角变得更难被肉眼发现，因为现在画面上已经看不出明显的抽搐反馈了；因此，**我们强烈建议你在控制器中专门实装一套“动画指令刷屏检测（animation order spam detection）”告警机制**。

> When it comes to the layered behaviors, we can have any number of behaviors queued, and it is up to gameplay code to ensure that the combination makes sense. We also merge layered behaviors in the same manner as for the full-body behavior, giving us the same set of update capabilities.

至于**分层叠加行为轨道（layered behaviors）**，我们允许任意数量的行为同时入队运行，并交由上层 Gameplay 代码来保证所叠加的局部动作组合在语义上是合乎情理的（比如不要同时既换弹又挥手）。我们同样按照与全身行为完全一致的规则对同类型的分层叠加行为执行合并（merge），从而赋予局部叠加动作同等顺滑的运行期参数刷新能力。

> There is one last thing to discuss when it comes to the scheduling of animation behaviors: behavior lifetimes. The lifetime of a behavior is not synchronous with that of the gameplay state that issued the original order. Once a behavior completes, it is dequeued, but we may need to keep the behavior since the handle may still be checked by gameplay code, which updates at a different frequency. The opposite may also be true, wherein a gameplay state issues an animation order that then completes without waiting for the order to complete. As such we decided to control animation behavior lifetime through the concept of shared ownership. A behavior is kept alive (in memory), while either a handle to it still exists or it is still on one of the animation controller update queues. This can be easily achieved through the use of an STL shared_ptr smart pointer. The final architecture across all system layers is presented in Figure 12.8. For more details on the controller/behavior architecture, readers are referred to [Anguelov 13].

关于动画行为的调度，还有最后一项关键议题需要探讨：**行为对象的内存生命周期（behavior lifetimes）**。一个动画行为的生命周期，与当初下发该指令的那个 Gameplay 状态的生命周期**并不是同步的**。一方面，当某个动画行为执行完毕后，它会立刻从控制器的更新队列中出队（dequeued），但此时我们可能还不能销毁该行为对象——因为以不同频率（如低频分帧）更新的 Gameplay 代码手里还握着行为句柄（handle），稍后可能还要通过句柄来查询它的最终完成状态；另一方面，反过来的情形也完全可能发生：某个 Gameplay 状态发出一条动画指令后，根本不等动画播完自己就先一步结束并销毁了手头的句柄，而此时该动画行为仍在控制器队列中继续播放过渡收尾。有鉴于此，我们决定采用**共享所有权（shared ownership）**机制来管控动画行为对象的内存生命周期：**只要外部仍存在指向该行为的句柄（handle），或者该行为仍挂载在动画控制器的任一更新队列中，该行为对象就一直保持存活（驻留内存）**。借助 C++ 标准模板库（STL）中的 `shared_ptr` 智能指针，这一机制实现起来可谓轻而易举。横跨所有系统层级的最终完整 SoC 架构如图 12.8 所示。欲了解有关控制器/行为架构的更多底层实现细节，读者可进一步参阅 [Anguelov 13]。

![Figure 12.8: The final SoC architecture.](../images/07-fig12-8.png)
*图 12.8：最终的关注点分离（SoC）三层总架构图（顶层 `Gameplay systems` 向下单向发送 `Animation order`，并通过双向 `Behavior handle` 查询状态；中间层 `Animation controller` 分设左侧双槽 `Full-body behaviors` 与右侧多槽 `Layered behaviors` 两条轨道管理各个 `Anim Behavior` 实例；各行为实例统一向下驱动最底层的 `Animation system`）。*

---

### 12.8 Benefits of an SoC Animation Architecture ｜ 12.8 SoC 动画架构的工程附加红利

> Up until this point, we have discussed the SoC as a means to solving some existing problems. However, it is important to mention that there are some additional benefits in moving to an SoC architecture, which might not be immediately clear, and so we would like to highlight a few of them.

到目前为止，我们一直是将关注点分离（SoC）作为解决既有耦合顽疾的手段来讨论的。然而必须指出的是，转向 SoC 架构还会带来一系列初看之下未必显而易见、但在实际工程中价值连城的附加红利，下面我们将重点提炼其中最具代表性的三项。

#### 12.8.1 Functional Testing ｜ 12.8.1 隔离式功能测试

> The first clear benefit from this architecture is that systems can now be functionally tested in isolation. For example, if we wish to create some tests for the AI system, we can create a dummy animation controller that will receive orders and complete/fail them as desired without actually running any animation code. This will greatly simplify the task of debugging AI issues, as the animation code can be entirely removed from the equation. In the past with all the intertwined systems, we would never really be sure what the root cause of a bug was. This is also very true for animation testing. On a past project, we had built a stand-alone scripting system for testing the animation layer. This scripting system would issue the exact same orders as the AI, but allows us to build animation function tests in complete isolation. This was a massive win for us on previous projects when maintaining and verifying animation functionality, even across multiple refactoring phases of the gameplay code.

这套架构带来的第一个立竿见影的红利，就是各个子系统现在都可以**在完全隔离的环境下独立进行功能测试（functionally tested in isolation）**。举例来说，如果我们想为 AI 系统编写自动化测试，只需实现一个**虚拟桩动画控制器（dummy animation controller）**——它照常接收 AI 发来的各类指令，并按照测试用例的预设意图直接将指令标记为“完成”或“失败”，全程根本不运行任何一行真实的骨骼动画代码。把庞大的动画系统从排查方程中彻底剔除后，调试 AI 逻辑 Bug 的工作变得前所未有地清爽简单；而在过去各系统死死纠缠的年代，出了问题我们永远拿不准 Bug 的真正根源到底是在 AI 还是在动画。反过来，这一优势对动画系统的专项测试也同样成立！在过往的一个项目中，我们曾专门为测试动画中间层搭建了一套轻量级独立脚本系统：这套测试脚本发出的 `Animation Orders` 与真实 AI 发出的指令一模一样，却让我们得以在彻底剥离 AI 与游戏玩法的纯净沙盒中构建全套动画功能回归测试。在之前的项目中，即便上层 Gameplay 代码先后经历了多轮大刀阔斧的重构，这套隔离测试体系依然让我们在维护和验证动画功能正确性时稳如泰山，堪称一次巨大的工程胜利。

#### 12.8.2 System Refactoring ｜ 12.8.2 安全系统重构与无损原型开发

> Another huge benefit of this approach is that when we wish to make significant animation changes, it is much safer and easier to do so. This architecture allows us to replace character actions, one by one, without any risk of breaking the gameplay code. Furthermore, this approach allows us to perform nondestructive prototyping. When building a new version of an action, we can simply build a new behavior alongside the existing one and have a runtime switch to select between the two within the controller. The beauty of this approach is that we can swap out behaviors at runtime without the gameplay code even being aware. If we combine this technique with the function testing mentioned earlier, it allows us to build a new version of an action and compare the two actions side by side (which alone is priceless), without having modified neither the original action nor the gameplay code. This allows us to rapidly prototype features with bare minimum functionality and expose them to the gameplay systems early on, all while building the final versions alongside them, allowing us to experiment and break actions without affecting the build.

这套架构的另一大巨额红利在于：每当我们希望对动画表现进行大改时，整个过程变得既安全又轻松。该架构允许我们**逐个动作、渐进式地替换角色行为**，而丝毫不用担心会搞崩上层的 Gameplay 代码。更进一步说，这种模式让我们能够开展**无损原型开发（nondestructive prototyping）**：在为某个动作开发新版实现时，我们完全不必改动旧代码，只需在原有动画行为旁边并排新建一个新版动画行为类，然后在动画控制器内部加一个运行时切换开关（runtime switch）来决定实例化哪一个即可。这种做法最迷人的地方在于，**我们可以在游戏运行期间随时动态热替换底层动画行为，而上层 Gameplay 代码对此甚至浑然不觉**！如果把这项热替换技术与前一节提到的隔离功能测试结合起来，我们就能在不修改原版动作一行代码、也不触碰 Gameplay 一行代码的前提下，把同一个动作的新旧两个版本在屏幕上**同屏并排直观对比（side by side，光这一项能力就已是无价之宝！）**。这不仅让我们在功能开发初期可以用最精简的保底实现快速搭出动作原型、尽早暴露给 Gameplay 团队联调使用，同时还能在旁边放开手脚并行打磨最终高品质版本——即便在试验新方案时把新动作彻底搞坏了，也绝不会污染或阻碍团队的主干版本构建（build）。

#### 12.8.3 Level of Detail ｜ 12.8.3 动态动画行为级细节层次（LOD）

> Being able to switch between behaviors at runtime without affecting gameplay allows us to leverage this to build a dynamic level of detail (LOD) system for the animation. In scenario’s where the lifetime of characters is significant and AI updates are required even for offscreen characters (i.e., artificial life simulations), we require some mechanism to reduce or remove the cost of animation updates. If NPC locomotion was based on the animation (animation driven displacement), then this becomes relatively complex to achieve without a clear separation of the animation and gameplay systems.

“能够在运行期动态切换不同动画行为实现且丝毫不影响上层 Gameplay”这一特性，还为我们顺理成章地解锁了另一项杀手级应用——构建一套**动态动画细节层次（Level of Detail，简称 LOD）系统**。在那些角色存活周期很长、即便是处于屏幕视野之外（offscreen）的大量角色也必须持续运行 AI 更新的游戏场景中（例如《杀手 5：赦免》这类具有“人工生命仿真［artificial life simulations］”性质的沙盒人群关卡），我们迫切需要某种机制来大幅削减乃至彻底省去远景与屏外角色的动画更新开销。假如游戏中的 NPC 移动是依赖动画根运动驱动的（即**动画驱动位移［animation-driven displacement / Root Motion］**），那么在没有将动画系统与 Gameplay 系统彻底解耦的前提下，要想在关掉动画的同时还不让屏外角色停在原地卡死，实现起来就会异常棘手。

> With our approach, we can build several sets of cheap animation behaviors that can be dynamically swapped out at runtime based on a character’s LOD level [Anguelov 13]. When we have an NPC at the highest LOD, we would want to run our default animation behaviors. As the character moves away and drops in LOD, we could exchange out some of the expensive layered behaviors with lightweight ones so as to reduce the cost. Once the character moves offscreen, then we can replace all animation behaviors with dummy behaviors that simply track the animation state needed to resume a high LOD behavior when needed.

而借助本章的架构，我们可以预先编写好几套不同开销等级的廉价动画行为（cheap animation behaviors），在运行期根据角色当前的 LOD 等级动态执行热替换 [Anguelov 13]。当某个 NPC 处于最高 LOD（近景）时，我们正常运行默认的全功能动画行为；随着该角色逐渐走远、LOD 等级下调，我们可以先把一些计算昂贵的分层叠加行为热替换成轻量级版本以降低开销；而一旦该角色彻底移出屏幕视野（offscreen），我们就可以把它的所有动画行为统统替换成**极简替身行为（dummy behaviors）**——这些替身行为完全不跑骨骼动画图求值，仅仅在内存中用极低开销追踪记录“未来一旦角色重回视野、需要恢复高 LOD 动画行为时所必需的最小动画状态上下文”。

> For example, with locomotion, at the highest LOD, we would run the animation locomotion fully as well as having a layered footstep IK behavior enabled. At a medium LOD, we would replace the footstep IK behavior with a dummy behavior while keeping locomotion untouched. At the lowest LOD (offscreen), we would replace the locomotion with a simple time-based update on the given path, as well as estimating the velocity and state of the character (crouched, standing, etc.). Once this character comes back into view, we would simply swap back to the standard locomotion behavior and continue seamlessly. We suggest that you build separate behaviors for the different LODs, as this allows you to create “LOD sets” for different characters using various combinations of the behaviors. For example, you might not want to disable the footstep IK for huge characters even at medium LOD, since it may be more visible than for smaller characters.

不妨以移动（locomotion）为例具体拆解这三级降级策略：
- **最高 LOD（近景）**：完整运行全套动画驱动的移动行为，同时开启分层叠加的脚步 IK 行为（`footstep IK behavior`）；
- **中等 LOD（中景）**：保持全身移动动画行为不动，但将昂贵的脚步 IK 行为热替换为一个空操作的替身行为（`dummy behavior`）；
- **最低 LOD（屏外 Offscreen）**：连全身移动动画行为也一并换掉，直接替换为一个**在给定路径上仅做简单基于时间坐标推算（simple time-based update）的纯数学替身行为**，并顺带粗略估算角色的速度与姿态标记（如当前是蹲伏还是站立等）。一旦该角色重新走回摄像机视野内，控制器只需瞬间把它热切回标准的移动动画行为，即可无缝接力继续表现！

在工程落地时，我们建议大家为不同的 LOD 等级编写各自独立的动画行为类，因为这样你就可以通过自由组合不同的行为类，为不同类型的角色量身定制专属的 **“LOD 行为集（LOD sets）”**。举个很实际的例子：对于体型巨大的角色，哪怕在中等距离（Medium LOD）下，关闭脚步 IK 造成的脚底悬空或穿地也会比小型角色显眼得多——有了灵活配置的 `LOD sets`，你就可以专门为巨型角色在中等 LOD 集合中依然保留开启脚步 IK，做到精细化的性能与画质平衡。

---

### 12.9 Conclusion ｜ 12.9 结语

> In this chapter, we have presented an approach for decoupling your gameplay systems from your animation systems. We discussed the potential improvements to productivity and maintenance offered by this approach as well as provided advice on how to move toward a similar architecture.

在本章中，我们系统呈现了一套将游戏逻辑（Gameplay/AI）系统与底层动画系统彻底解耦的关注点分离（SoC）架构方案。我们深入探讨了该架构在团队研发生产力与长期代码可维护性方面所带来的显著提升，并为希望向类似解耦架构演进的研发团队提供了循序渐进的实战落地建议。

---

### References ｜ 参考文献

> - **[Anguelov 13]** Anguelov, B. and Sunshine-Hill, B. 2013. Managing the movement: Getting your animation behaviors to behave better. *Game Developers Conference*. http://www.gdcvault.com (accessed May 11, 2014).（Bobby Anguelov 与 Ben Sunshine-Hill 在 GDC 2013 上的经典演讲，深入讲解了《杀手 5：赦免》中动画控制器、动画行为与移动管理的底层实现细节）
> - **[Greer 08]** Greer, D. 2008. The art of separation of concerns. Online article: *The aspiring craftsman*. http://aspiringcraftsman.com/2008/01/03/art-of-separation-of-concerns/ (accessed May 11, 2014).（阐述软件工程中“关注点分离［SoC］”设计哲学的经典技术文章）
> - **[Russel 03]** Russel, S.J. and Norvig, P. 2003. *Artificial Intelligence: A Modern Approach*, 2nd edn. Pearson Education, Englewood Cliffs, NJ.（人工智能权威教材《人工智能：一种现代方法》第 2 版，提出了经典的“感知—决策—执行”三层智能体解耦模型）
> - **[Vehkala 13]** Vehkala, M. and De Pascale, M. 2013. Creating the AI for the living, breathing world of hitman: Absolution. *Game Developers Conference*. http://www.gdcvault.com (accessed May 11, 2014).（IO Interactive 团队在 GDC 2013 上关于构建《杀手 5：赦免》鲜活高密度人群 AI 世界的架构分享）
