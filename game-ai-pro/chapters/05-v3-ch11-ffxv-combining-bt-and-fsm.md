# [Vol.3 Ch.11] 《最终幻想 15》结合行为树与状态机的角色决策系统（A Character Decision-Making System for FINAL FANTASY XV by Combining Behavior Trees and State Machines）

> **原书出处**：*Game AI Pro 3: Collected Wisdom of Game AI Professionals* (Volume 3, Chapter 11, pp. 145–157)  
> **作者**：Youichiro Miyake（三宅阳一郎）, Youji Shirakami, Kazuya Shimokawa, Kousuke Namiki, Tomoki Komatsu, Joudan Tatsuhiro, Prasert Prasertvithyakarn, and Takanori Yokoyama（Square Enix，《最终幻想 15》AI 研发团队）  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter11_A_Character_Decision-Making_System_for_FINAL_FANTASY_XV_by_Combining_Behavior_Trees_and_State_Machines.pdf)

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文原著，**只需花 8～10 分钟读完本部分**，即可 100% 掌握 Square Enix 夜光引擎（Luminous Studio）在《最终幻想 15》中落地的 **`AI Graph` 多层混合决策系统**——包括跨范式节点复用的四接口标准、并行思考与强插打断机制、离线球体碰撞仿真自动测算招式距离、小队导演 `Meta-AI` 四人协战体系，以及 `AI -> Body -> Animation` 三层解耦架构。

### 1. 核心痛点与设计定位：为什么要把 BT 与 FSM 融为一体？

《最终幻想 15》（*FINAL FANTASY XV*）是一款无缝开放世界即时动作 RPG：主角诺克提斯与三名性格、武器截然不同的同伴（Buddies）结伴旅行，实时对抗生态各异的野生巨兽与帝国军队（甚至连玩家操控的主角自身也配有辅助行为 AI）。面对如此庞大的角色规模与动作复杂度，单一传统决策范式都会撞上明显的天花板：

| 对比维度 | 传统有限状态机（FSM） | 传统行为树（BT） | FFXV `AI Graph`（任意层嵌套混合架构） |
| :--- | :--- | :--- | :--- |
| **原始设计初衷** | 构建**稳定的角色动作循环周期**（如“待机 ↔ 警戒 ↔ 战斗”宏观闭环） | 编排**一连串丰富的角色行为序列**（如“选目标 → 逼近 → 挥击连段”） | **兼具 FSM 的严格状态跃迁控制与 BT 的行为序列编排弹性** |
| **规模膨胀痛点** | 状态细化后连线呈平方级爆炸（Spaghetti FSM），难以表达复杂微观动作链 | 状态记忆弱，跨分支严格控制宏观状态流转时需堆砌大量黑板标志位 | 用可视化托盘（`Tray`）按层拆分，**状态流转用 FSM、具体战术展开用 BT** |
| **层级组合自由度** | 仅支持子状态机（HFSM） | 仅支持子树嵌套（Sub-BT），或死板的“顶层 FSM + 底层 BT”固定两层 | **无限层任意互嵌**：FSM 节点内可套 BT 或子 FSM，BT 节点内同样可再套 FSM 或子 BT |
| **节点与资产复用** | 状态节点与行为树节点接口割裂，无法跨范式混用 | Action 节点只能在树内由父组合节点调度 | **统一节点四接口标准（100% 跨范式通用）** + 类 C++ 虚函数的资产级 **`Override` 节点重写** |

---

### 2. 全栈系统架构与运行闭环

《最终幻想 15》并非孤立地把所有逻辑塞进一张决策图，而是围绕 `AI Graph` 构建了**从顶层战局导演（`Meta-AI`）、规则分发、双扇形感知，到底层身体状态机（`Body Layer`）与动画图（`AnimGraph`）的完整工业化闭环**：

```mermaid
flowchart TD
    subgraph PerceptionAndDirector["全局感知与顶层调度"]
        Sensors["双扇形视觉传感器\n(宽扇形粗测 + 窄扇形精测)"] -- "写入候选敌人" --> TargetList["目标列表 (Target List)"]
        RuleSys["独立规则系统 (部分怪物)\n轮询可触发规则 1:1 映射模板"] -- "调用对应图模板" --> AIGraph
        MetaAI["小队战局导演 (Meta-AI / AI Director)\n实时监控战场态势与同伴险情"] -- "下达 4 类高优协战指令\n(强制挂起同伴个体 AI Graph)" --> AIGraph
    end

    subgraph IntelligenceLayer["智能决策层：AI Graph (Luminous Studio)"]
        TargetList -- "索敌节点按距离/角度/优先级筛选" --> AIGraph["AI Graph 多层嵌套决策核心\n(Tray 托盘无限层互嵌 FSM 与 BT)"]
        BB["双层黑板系统\nLocal Blackboard (托盘内) + Global Blackboard (全局)"] <--> AIGraph
        Parallel["并发与强插机制\nSTART + PSTART 并行思考 / Interrupt 跨托盘打断与恢复"] --- AIGraph
    end

    subgraph ExecutionLayers["角色三层控制解耦：身体层与动画层"]
        AIGraph -- "消息 + 黑板变量 (绝不直接调动画数据!)" --> BodyLayer["身体层 (Body Layer: FSM)\n① 拦截当前姿态禁止的非法动作 (如爬梯禁开枪)\n② 捕获受击/物理外力被动状态并向上通报"]
        BodyLayer -- "Message-handled state tagging\n(被动受击/状态变更反馈)" --> AIGraph
        BodyLayer -- "消息 + 黑板变量" --> AnimLayer["动画层 (AnimGraph: FSM + Blend Trees)\n驱动骨骼动画状态机与混合树"]
        AnimLayer -- "Messages-handled triggers\n(动画触发事件回传)" --> BodyLayer
    end
```

---

### 3. 核心数据结构、执行语义与关键机制精讲

#### （1）跨范式节点 100% 复用的秘密：节点四接口统一模型（§11.4）
在常规引擎中，状态机的 State 与行为树的 Task 无法混用，根源在于**“谁负责叫停当前节点”的机制截然不同**：
- **行为树节点**：由**内部终止条件（Internal terminate condition）**自我判定何时结束（向父节点返回成功或失败）；
- **状态机节点**：由**外部跃迁连线条件（External transition condition）**从外部强行终止并切往下一状态。

为了消除这一壁垒，`AI Graph` 规定所有节点统一实现以下 **4 个标准生命周期方法**：
1. **`Start process`（启动处理）**：节点刚被调用激活时执行一次；
2. **`Update process`（更新处理）**：节点处于激活态期间每帧执行；
3. **`Finalizing process`（收尾处理）**：节点被终止退出时执行清理；
4. **`Condition to signal termination`（终止信号条件）**：判定自身工作是否完成的内部条件接口。

```mermaid
flowchart LR
    Node["统一 AI Graph 节点\n1. Start  2. Update  3. Finalizing  4. Termination Cond"] --> InBT["置于行为树 (BT) 中运行\nStart -> Update -> 靠接口 4 内部条件自发终止 -> Finalizing"]
    Node --> InFSM["置于状态机 (FSM) 中运行\nStart -> Update -> 靠外部连线跃迁条件叫停(亦可监听接口 4) -> Finalizing"]
```

正因为同时具备了完整的生命周期钩子与统一的终止信号接口，**任何一个节点无需修改一行代码，既可以拖进 BT 当行为叶节点，也可以直接拖进 FSM 当状态节点**！

#### （2）托盘（`Tray`）层级递归执行与双层黑板（§11.2, §11.3, §11.5.1）
- **`Tray`（托盘）可视化封装**：编辑器用矩形托盘框住每一层独立的 FSM 或 BT。拖拽托盘即可整体移动整张子图，嵌套的托盘框让多层架构一目了然。
- **深度优先钻取与安全收尾跃迁**：当上层 FSM 或 BT 执行到某个包含子层托盘的节点时，**立即向下钻取执行子层，直至无法继续深入的最底层叶节点**；下层执行完毕后再逐级返回上层。**关键防撕裂规则**：当上层状态机的外部跃迁条件满足时，必须等待当前状态内部正在运行的下层子图全部收尾完毕（完成 `Finalizing`），跃迁才会正式发生（若需无视下层立即抢占，则使用下述 `Interrupt` 节点）。
- **双层黑板（`Local` + `Global Blackboard`）**：
  - **局部黑板（`Local Blackboard`）**：归属于单个 `Tray`，变量默认仅在该托盘内部可见；若在工具中将两个不同节点的黑板显式连线，即可跨层定向传递与共享变量。
  - **全局黑板（`Global Blackboard`）**：面向整个游戏运行时与全体角色 AI 共享。例如全局变量 `IS_IN_CAMERA`（角色当前是否处于摄像机画面内）可直接被任意深层托盘内的状态机引用为跃迁条件。

#### （3）并行思考（`START` + `PSTART`）与强插打断（`Interrupt`）（§11.5.2, §11.5.3）
- **并行思考（Parallel Thinking）**：角色经常需要同时思考两件事（例如一边维持主战斗行为，一边随时转头注视突然冒出的新目标）。与其硬塞进一张状态爆炸的巨型复杂图，`AI Graph` 提倡**拆成两张极简小图并发运行**：主状态机从 `START` 节点启动，并行辅助状态机从 **`PSTART` 节点**启动（既可在顶层做全局常驻并行思考 *Permanent thinking*，也可嵌套在 `Battle` 战斗托盘内做仅限战斗期的并行索敌 *Thinking only in a battle*；BT 内部同样提供 `Parallel` 并行节点）。
- **强插打断与自动恢复（`Interrupt Node`）**：遇到突发事件（如新任务开场要求所有怪物先无脑冲向玩家位置，冲到距离 `< 10m` 或跑完路线后再恢复正常 AI）时，无需污染主逻辑图。只需配置带 `Interrupt` 节点的独立托盘：当关联的打断条件触发时，**立即挂起停止当前托盘，转去执行 `Interrupt` 指向的特殊动作托盘；待特殊托盘运行结束后，执行流自动无缝退回原先被打断的思考流程**。

#### （4）资产模板继承重写（`Override`）与规则选图（§11.5.4, §11.10）
- **类 C++ 虚函数的 `Override` 节点重写**：`AI Graph` 可保存为标准资产文件。针对《最终幻想 15》种类繁多的怪物，所有怪物顶层统一复用同一份通用模板（`Common Logic` / `ActionTemplate` -> `Monster Logic`），仅针对各自独特的战斗状态节点进行逐层 **`Override`（重写）** 以定制专属的 `Monster Battle Logic`，实现了高复用与高定制的完美平衡。
- **规则系统（Rule-Based AI）+ `AI Graph` 组合**：部分怪物采用“固定顶层图 + 独立规则库”架构——规则系统持续检查哪条规则可被激发（Fired），选中后直接调用与之 **1:1 严格对应**的 `AI Graph` 模板。虽然牺牲了少许自由度，但换来了数据极度清爽、排错维护成本极低的工程收益。

#### （5）双扇形视觉传感器与参数化索敌模式（§11.9）
- **宽窄双扇形视觉区**：怪物视觉由**宽扇形区域（广角粗略感知）**与**窄扇形区域（正前方高精度侦测）**叠加而成，进入扇区的敌人自动纳入候选目标列表（`Target List`）。
- **可定制索敌节点（Targeting Mode）**：在 `AI Graph` 专用的目标选择节点中，策划可通过配置**最小/最大距离（`min/max distance`）、最小/最大角度（`min/max angle`）以及优先级策略（`priority setting`）**，灵活定制不同怪物的仇恨与锁定偏好。

---

### 4. 实战避坑指南与大师级工程巧思（3A 工业化精华！）

#### 巧思 1：告别手调“挥空”噩梦 —— 离线球体碰撞仿真自动提取攻击距离与角度（§11.7）
- **踩坑实录**：研发初期，不少怪物的攻击招式明明触发了，却根本够不着玩家（攻击距离参数配小了导致挥空）。面对海量巨兽与复杂动作位移，靠策划人工逐招试错微调距离与角度，工期根本无法承受。
- **大师级自动化解法（`Monster Attack Adviser`）**：构建离线仿真环境，在怪物四周的三维空间里密集排布大量检测球体阵列（Spheres），直接驱动怪物播放每一招攻击动画；凡是被攻击判定扫中碰撞的球体一律标记高亮，所有被标记球体便在空间中精准拼出了该招式的**真实攻击轨迹包络区（Orbit region）**。接着用球体（Sphere）、扇形体（Sector）等简单立体几何拟合该区域，**全自动推算出精确的最小/最大命中距离、水平偏航角（Yaw）与俯仰角（Pitch）范围**，直接写入 `AI Graph` 对应攻击节点的参数槽！

#### 巧思 2：用“战局导演” `Meta-AI` 统筹四人小队救援，避免同伴“见死不救”（§11.8）
- **核心矛盾**：三名同伴平时完全依靠各自的 `AI Graph` 自主战斗；但如果只靠个体视角，当玩家濒死或被群怪围死时，可能出现“三名同伴全在远处各自贪刀没人来救，或者一窝蜂全涌过来打乱阵型”的糟糕体验。
- **架构铁律**：引入凌驾于个体之上的 **`Meta-AI`（AI Director 战局导演）** 实时审视全局战况。一旦发现玩家或某名同伴陷入危机，`Meta-AI` 会智能挑选**最合适的一名同伴**（例如：**距离最近且当前未处于出招攻击状态**的同伴）单点派发救援令。**当同伴收到 `Meta-AI` 指令时，必须无条件中止自身当前的 `AI Graph` 转而服从导演指令！** 凭借四大战局指令——① 救助遇险玩家或同伴；② 玩家被包围时协助撕开缺口让玩家突围；③ 跟随撤退中的玩家；④ 服从小队战术——`Meta-AI` 牢牢把控住了整场战斗的节奏紧凑度以及玩家情绪的“紧张与松弛（Tension and Relaxation）”。

#### 巧思 3：`AI -> Body -> Animation` 三层解耦，严防决策图体积失控（§11.11）
- **为什么要夹一层 `Body Layer`（身体状态机）？** 如果让 `AI Graph` 直接控制底层动画，每次新增“爬梯子”、“浮空受击”、“左臂举枪装填”等身体姿态时，策划都不得不在上层 AI 图的无数分支里补写“爬梯子时不准开枪”的防穿帮判断，导致 `AI Graph` 迅速臃肿腐化。
- **FFXV 的三层职责切分**：
  1. **智能层（`Intelligence / AI Graph`）**：只管高层意图决策，**绝不直接触发底层动画数据**，而是发消息或写黑板通知身体层（特别是射击与受伤行为，直接调用身体层内的专用控制节点）。
  2. **身体层（`Body Layer / FSM`）**：将角色肉体抽象为跑步、跳跃、爬梯子等状态节点，承担**双向守门员**职责：
     - **向下/向内约束非法动作**：特定身体状态直接硬性禁止冲突动作（如处于“爬梯子”状态时自动禁止双手射击）；
     - **向上通报被动反应**：当角色受外力冲击或伤害产生**被动身体反应（Reactive action）**时，唯有身体层第一时间感知，立即打包消息上报给 `AI` 层（`Message-handled state tagging`）触发重新决策。
  3. **动画层（`Animation / AnimGraph`）**：纯粹由状态机与混合树（Blend Trees）负责骨骼动画平滑过渡。

#### 巧思 4：独立免编译热重载 + 双视窗实时联机调试（§11.6）
- AI 品质高度依赖直到封盘前的持续高频迭代。`AI Graph` 在编辑器内即可**完全独立于其他系统 C++ 代码单独编译并在运行期秒级热重载（Reload without compiling）**。
- 调试时采用**“编辑器可视化节点调试器（实时绿色高亮当前执行节点）+ 游戏画面内嵌日志与黑板变量监控窗”**双屏联动，让任何卡状态或条件异常在测试现场无所遁形。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **AI Graph / AI Graph Editor** | AI 图 / AI 图编辑器 | Square Enix 为《最终幻想 15》研发的将行为树与状态机融合于同一层级结构的可视化决策系统及配套工具 |
| **LUMINOUS STUDIO** | 夜光引擎 | Square Enix 自研次世代游戏引擎，《最终幻想 15》及其 `AI Graph` 工具链的底层运行平台 |
| **Tray** | 托盘（层级容器） | 编辑器中框住并封装单张状态机或行为树的可视化矩形容器，支持整块拖拽移动、展现嵌套层级并界定局部黑板作用域 |
| **Local / Global Blackboard** | 局部黑板 / 全局黑板 | 归属于单个 `Tray` 的内部变量表（黑板连线后可跨层共享） / 跨整个游戏与全体角色 AI 共享的全局变量表（如 `IS_IN_CAMERA`） |
| **Start / Update / Finalizing / Termination Condition** | 节点四标准方法 | 每个 `AI Graph` 节点统一实现的四个接口（启动、更新、收尾、终止信号条件），使同一节点可无缝复用于 BT 与 FSM |
| **Parallel Thinking (`START` / `PSTART`)** | 并行思考（主入口 / 并行入口） | 允许单个角色并发运行两张简洁状态机（分别自 `START` 和 `PSTART` 启动）以同时处理主行为与注视/索敌等并发任务 |
| **Interrupt Node** | 打断节点（强插节点） | 当打断条件满足时立即停止当前 `Tray`、切入指定特殊动作 `Tray`，并在其结束后自动返回原思考流程的节点 |
| **Override** | 节点重写（模板覆写） | 类似 C++ 虚函数重写的资产定制机制，基于通用怪物顶层 AI 图模板逐层重写具体怪物的战斗状态节点 |
| **Visual Node Debugger** | 可视化节点调试器 | 与游戏运行时保持实时通信的编辑器调试视图，将当前正在激活执行的节点高亮为绿色以供实时追踪 |
| **Attack Motion Simulation / Orbit Region** | 攻击动作仿真 / 攻击轨迹包络区 | 在怪物周围布设球体阵列模拟播放攻击动作，通过标记被碰撞球体并用几何体拟合来自动提取攻击距离与角度参数的技术 |
| **Meta-AI (AI Director)** | 元 AI（战局导演 AI） | 全局监控战斗态势的顶层协调 AI，在玩家或同伴遇险时挑选最优同伴并强制中断其个体 `AI Graph` 以执行救援等四类指令 |
| **Fan-Shaped Visual Sensors** | 双扇形视觉传感器 | 由宽扇形粗测区与窄扇形精准侦测区构成的怪物视觉感知模块，将进入区域的敌人写入目标列表（`Target List`） |
| **Targeting Mode** | 索敌模式（目标选择模式） | 索敌节点中通过配置最小/最大距离、最小/最大角度及优先级策略从目标列表中筛选单一锁定目标的机制 |
| **Rule-Based AI System** | 基于规则的 AI 系统 | 部分怪物采用的顶层规则分发器，持续检查可触发规则并 1:1 调用对应的 `AI Graph` 模板以换取极简的数据维护性 |
| **Body Layer (Body State Machine)** | 身体层（身体状态机） | 位于 `AI Graph` 智能层与 `AnimGraph` 动画层之间的中间状态机层，负责限制当前身体姿态下的非法动作并向上反馈被动受击状态 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 145–157 页）保持 **100% 逐段、逐列表、逐图 1:1 严格对应**，零删减、零合并、零缩写。英文原文置于引用块中，紧随其后为中文精译与工业界术语注解。

---

### 11.1 Introduction ｜ 11.1 引言

> Behavior trees and state machines were originally separate techniques—each with their own positive and negative points. The intent behind behavior trees is to make a series of character behaviors, whereas the intent behind finite-state machines (FSMs) is to make a stable cycle of character actions (Miyake 2015a, Miyake 2015b). For *FINAL FANTASY XV* shown in Figure 11.1, we have developed a new decision-making system that combines behavior trees and state machines into a single structure using the LUMINOUS STUDIO (SQUARE ENIX’s game engine). This system has both the flexibility of behavior trees and the strict control of state machines as well as giving scalability to the development of a character decision-making system (Figure 11.2). This new decision-making system, which we call the AI Graph, extends the node formalism to enable sharing nodes between FSMs and behavior trees, provides advanced techniques for code reuse using trays that organize code reuse and behavior blackboards, and also provides many features for integrating with detailed low-level character behavior (Miyake 2016a).

行为树（Behavior Trees）与状态机（State Machines）原本是两项彼此独立的技术——它们各自都有鲜明的优缺点。行为树的设计初衷是编排**一连串丰富的角色行为序列（a series of character behaviors）**，而有限状态机（FSM）的设计初衷则是构建**稳定的角色动作循环周期（a stable cycle of character actions）**（Miyake 2015a, Miyake 2015b）。针对如图 11.1 所示的《最终幻想 15》（*FINAL FANTASY XV*），我们基于夜光引擎（`LUMINOUS STUDIO`，Square Enix 自研游戏引擎）开发了一套全新的决策系统，将行为树与状态机融合到了同一个统一结构之中。这套系统既兼具行为树的灵活性与状态机的严格控制力，又为角色决策系统的开发赋予了极佳的可扩展性（图 11.2）。我们将这套新决策系统命名为 **`AI Graph`（AI 图）**——它扩展了节点的形式化定义以支持在 FSM 与行为树之间直接共享节点，提供了利用“托盘（`Trays`）”组织逻辑复用与行为黑板的高级代码复用技术，并且配备了大量与精细底层角色行为深度集成的特性（Miyake 2016a）。

![Figure 11.1: FINAL FANTASY XV screenshot.](../images/05-fig11-1.png)
*图 11.1：《最终幻想 15》实机游戏画面截图（开放世界中主角小队与巨兽生态的实时交互与战斗）。*

> Level designers can make a multilayered decision-making system for each character by using a visual node graph tool called the AI Graph. For example, for the first step, a level designer makes a top-layer state machine with several states by setting and connecting state machine nodes. Then the level designer can make a new state machine as a substate of one or more of the top-level states, or the designer can also make a new behavior tree inside any of the top-level states. Furthermore, the level designer can then make new state machines or behavior trees inside each subsequent substates. In this way, the level designer can make a hierarchical structure of state machines and behavior trees by simply editing nodes on the tool.

关卡策划可以使用名为 `AI Graph` 的可视化节点图工具，为每一个角色构建多层级（multilayered）的决策系统。举例来说，第一步，关卡策划通过放置并连接状态机节点，搭建出一个包含若干状态的顶层状态机；接着，关卡策划既可以在某一个或多个顶层状态内部新建一个子状态机作为其子状态（substate），也可以在任意顶层状态内部新建一棵行为树；更进一步地，策划还可以在后续的每一个子状态或子节点内部继续新建状态机或行为树。通过这种方式，关卡策划只需在工具上编辑节点，就能轻松搭建出由状态机与行为树自由交织而成的层级嵌套结构。

> Each layer of the AI Graph also has a blackboard system by which the designer can register variables used in the game. By connecting the blackboards of separate nodes, the different layers can share and use these variables.

`AI Graph` 的每一层还都配有一套黑板系统（blackboard system），策划可以在其中注册游戏中需要使用的各类变量。通过将不同节点的黑板相互连接，不同层级之间便能共享并使用这些变量。

![Figure 11.2: AI Graph image.](../images/05-fig11-2.png)
*图 11.2：`AI Graph` 可视化决策图示意图（展示了角色决策图中状态机 `State machine`、行为树 `Behavior tree` 与托盘容器 `Tray` 的同屏嵌套组合）。*

> The AI Graph system has a real-time debug system that connects to and communicates with the game’s run-time. Active nodes are highlighted on the decision graph tool as they are executed. During development, this makes finding any problems in the decision graph much easier. AI Graph maintains scalability, variation, and diversity in character AI design through the course of development because of its data-driven approach. In this chapter, we will explain the AI Graph structure, operation principle, and examples from *FINAL FANTASY XV*.

`AI Graph` 系统内置了一套能够与游戏运行时（run-time）实时连接并通信的实时调试系统。当节点被执行时，当前处于激活状态的节点会在决策图工具上实时高亮显示。在研发过程中，这让排查决策图中的任何逻辑问题都变得轻松得多。得益于数据驱动（data-driven）的架构方法，`AI Graph` 在整个开发周期中始终保持了角色 AI 设计的可扩展性、丰富变体与多样性。在本章中，我们将深入讲解 `AI Graph` 的结构、运作原理以及来自《最终幻想 15》的实战案例。

> *FINAL FANTASY XV* is an RPG game in which a player travels in a large open world with three buddies while they fight with monsters and enemies in real time (Figure 11.1). All characters have intelligence to make their decisions by themselves. Also for the player character, AI supports the player character’s behaviors.

《最终幻想 15》是一款角色扮演游戏（RPG），玩家将与三名同伴（buddies）一同在广袤的开放世界中旅行，并与各类怪物和敌人展开即时战斗（图 11.1）。游戏中的所有角色都具备自主做出决策的智能；甚至对于玩家所操控的主角而言，AI 也在底层为玩家角色的行为提供辅助支持。

---

### 11.2 AI Graph Structure and Operation Principles ｜ 11.2 AI 图的结构与运作原理

> AI Graph is a node-based graph system in which it is possible to make a hierarchical structure with a GUI-based node graph tool. The tool works both offline and while the game is running.

`AI Graph` 是一套基于节点的图系统，开发者可以通过图形用户界面（GUI）节点图工具构建出层次化结构。该工具既支持离线编辑，也支持在游戏运行期间实时联机工作。

> By using the AI Graph tool, a user can make a state machine or behavior tree for each layer (Figure 11.3). To make the next layer, a user can select one node and make a state machine or behavior tree in it. In this way, AI Graph makes a hierarchical nested structure. As requirements change, the hierarchical nested structure allows developers to make as many layers as they want. Finally, the AI Graph generates the data to be executed by the AI program.

使用 `AI Graph` 工具时，用户可以为每一层单独创建状态机或行为树（图 11.3）。若要创建下一层，用户只需选中其中一个节点，并在该节点内部新建状态机或行为树即可。通过这种方式，`AI Graph` 构建出了层层嵌套的层级结构。随着策划需求的演变，这种层级嵌套结构允许开发者按需扩展任意多的层级。最终，`AI Graph` 会编译生成供底层 AI 程序直接执行的数据。

![Figure 11.3: AI Graph model.](../images/05-fig11-3.png)
*图 11.3：`AI Graph` 层级嵌套模型示意（顶层 `State machine` 包含 `IDLE`、`MOVE`、`FIGHT` 三个状态；其中 `FIGHT` 状态内部展开为一层 `Behavior tree`；而该行为树的 `ATTACK` 节点内部又进一步展开为一个底层 `State machine`）。*

> The hierarchy executes in the following manner. When a node in the state machine or behavior tree contains another layer, it immediately executes that next layer. The process continues executing nodes until it cannot go to a deeper layer. It then returns to a higher layer after finishing a lower layer.

这套层级结构按如下方式执行：当状态机或行为树中的某个节点内部包含下一层级时，系统会立即向下进入并执行该下一层级；执行流程会持续向深层推进，直到无法再进入更深层级为止；待下层执行完毕后，控制流再返回到上一层级。

> When a state machine’s transition happens in an upper layer, the state currently executing lower layers must be finished. In this case, after all processing of lower layers has finished, the transition occurs. (See Section 11.5.3 for dealing with interruptions.)

当上层状态机发生状态跃迁（transition）时，当前正在执行下层逻辑的那个状态必须先完成收尾。在这种情况下，只有等所有下层逻辑的处理全部结束之后，上层的状态跃迁才会正式发生。（关于如何处理立即强插打断的情况，请参阅第 11.5.3 节。）

---

### 11.3 AI Graph Tool ｜ 11.3 AI 图编辑器工具

> AI Graph tool is one part of the SQUARE ENIX game engine used to make a character’s AI. It has three regions (Figure 11.4). The center of the screen is a field to build a state machine and behavior tree graph by connecting nodes. The left vertically long window shows variables and nodes that are already made and can be reused. The right vertically long window shows properties for customizing a node and is called the property window. A node can be connected with another node by an arc. In a state machine, a node denotes a state, and an arc indicates transition of the state. In a behavior tree, a node denotes a behavior or operator of the behavior tree, and an arc is used to express the behavior tree structure.

`AI Graph` 工具是 Square Enix 游戏引擎中专门用于制作角色 AI 的核心组件，其界面划分为三个区域（图 11.4）：屏幕中央是画布工作区，用于通过连接节点来搭建状态机与行为树图；左侧狭长的纵向窗口列出了各类变量以及已经制作好、可直接复用的节点库；右侧狭长的纵向窗口则用于展示和定制选中节点的各项属性，称为**属性窗口（property window）**。节点与节点之间通过有向连线（arc，弧线）相连：在状态机中，节点代表一个**状态（state）**，连线代表**状态之间的跃迁（transition）**；而在行为树中，节点代表一个**行为（behavior）或行为树控制算子（operator）**，连线则用于表达行为树的父子层级结构。

![Figure 11.4: AI Graph tool screenshot.](../images/05-fig11-4.png)
*图 11.4：`AI Graph` 编辑器工具完整界面截图（左栏为黑板变量与可复用节点面板，中央为支持托盘嵌套的节点图主画布，右栏为节点属性定制面板）。*

> A tray is used to enclose a state machine or a behavior tree. This enables a user to move one entire state machine or behavior tree by moving the tray, and it is also easy to see the layered architecture through the tray hierarchy.

系统使用**“托盘（`tray`）”**来框住并封装一张状态机或一棵行为树。借助托盘，用户只需拖动托盘本身就能把整张状态机或整棵行为树作为一个整体移动，同时也能够透过托盘的嵌套层次直观地看清整个多层架构。

---

### 11.4 Implementation Techniques of the AI Graph Node ｜ 11.4 AI 图节点的底层实现技术

> In the AI Graph, all nodes are reused. For example, a node that can be used in a state machine can also be used in a behavior tree. But ordinarily, the execution method of state machines and behavior trees is different. To make it possible for an AI node to be executed in both a state machine and behavior tree, each AI Graph node has four methods:
>
> 1. Start process (when a node is called)
> 2. Update process (when a node is executed)
> 3. Finalizing process (when a node is terminated)
> 4. A condition to signal termination

在 `AI Graph` 中，**所有节点都是完全通用的（reused）**。例如，一个可以用在状态机里的节点，同样可以直接放进行为树里使用。然而在常规实现中，状态机与行为树的执行机制并不相同。为了让同一个 AI 节点既能在状态机中运行、又能在行为树中运行，每一个 `AI Graph` 节点都统一实现了以下四个方法：

1. **启动处理（`Start process`）**：当节点刚被调用进入时执行；
2. **更新处理（`Update process`）**：当节点处于运行期被逐帧执行时调用；
3. **收尾处理（`Finalizing process`）**：当节点被终止退出时执行清理；
4. **终止信号条件（`A condition to signal termination`）**：用于发出终止信号的判定条件。

> For both a behavior tree and state machine, the start process, the finalizing process, and the update process are necessary to begin to execute, finalize, and execute a node. The difference between them is what causes stopping a node. For a behavior tree, a node terminates itself by judging an internal terminate condition, whereas a state machine node is terminated by an external transition condition. Thus if a node has these four components, it can be executed in both behavior trees and state machines.

无论是对于行为树还是状态机而言，开始执行节点、结束清理节点以及持续运行节点，都同样离不开“启动处理”、“收尾处理”和“更新处理”这三个阶段。**两者真正的区别在于“是什么原因导致节点停止运行”**：在行为树中，节点通过判断**内部终止条件（internal terminate condition）**来使自己终止；而在状态机中，节点则是被**外部跃迁条件（external transition condition）**所终止的。因此，只要一个节点完整具备了上述四个组成部分，它就既能放在行为树中执行，也能放在状态机中执行。

---

### 11.5 AI Graph Features ｜ 11.5 AI 图的核心特性

> The following describes features of the AI Graph.

下面逐一介绍 `AI Graph` 的各项核心功能特性。

#### 11.5.1 The Blackboard within the AI Graph ｜ 11.5.1 AI 图中的黑板系统

> Variables can be shared via a blackboard consisting of two types (Figure 11.5). One is a local blackboard, which belongs to a tray. Variables of a local blackboard can be shared only in that local blackboard. The other is the global blackboard. Variables of the global blackboard can be shared with the game and all characters’ individual AIs. In the AI Graph tool, both blackboards are shown on the left side. In Figure 11.5, you can see there are several variables listed. In the tool, two connected blackboards can share variables.

变量可以通过由两种类型组成的黑板系统进行共享（图 11.5）。第一种是**局部黑板（`local blackboard`）**，它归属于某一个具体的托盘（`tray`），局部黑板中的变量仅限在该局部黑板内部共享。第二种是**全局黑板（`global blackboard`）**，全局黑板中的变量可以与整个游戏系统以及所有角色各自的独立 AI 共同共享。在 `AI Graph` 工具界面中，这两种黑板都显示在左侧区域——在图 11.5 中，你可以看到其中列出了若干变量。此外，在工具中将两个黑板显式连接起来，它们之间也可以跨层共享变量。

> These variables are used to describe the properties of a node, the transition conditions of a state machine, and so on. For example, the global variable “IS_IN_CAMERA” means whether an actor is in camera or not, and this variable can be used to describe a transition condition inside a state machine contained in a tray.

这些黑板变量被广泛用于描述节点的配置属性、状态机的跃迁条件等等。举个例子，全局变量 `IS_IN_CAMERA` 表示某个角色当前是否处于摄像机画面之内，而这个变量可以直接拿来作为某个托盘内部状态机的一条状态跃迁条件（如图 11.5 中从 `RandomMove` 切换到 `Wait` 的跃迁条件 `1: IS_IN_CAMERA`）。

![Figure 11.5: Blackboard architecture.](../images/05-fig11-5.png)
*图 11.5：黑板架构示意图（上方及子托盘左上角为归属各托盘的 `Local blackboard` 局部黑板，支持连线传参如 `LinkFloat`；左下角为全角色共享的 `Global blackboard` 全局黑板，其中的 `IS_IN_CAMERA` 直接驱动了内部状态机的跃迁）。*

#### 11.5.2 Parallel Thinking within the AI Graph ｜ 11.5.2 AI 图中的并行思考

> For some situations, a character must think about two things at a time. The AI Graph allows a character to have two concurrent thinking processes, and it is better to make two simple graphs rather than one big complex graph (Figure 11.6).

在某些情境下，角色必须同时思考两件事情。`AI Graph` 允许单个角色同时拥有两个并发运行的思考进程——从工程实践来看，**搭建两张简洁的小图，远比硬拼出一张庞大复杂的巨型图要好得多**（图 11.6）。

> For example, one thinking process is a simple state machine to set a character behavior, and the other is a simple state to cause the character to look at a target that suddenly appears. The one state machine begins from a “START” node, and the other state machine begins from “PSTART” node.

举例来说，其中一个思考进程是负责控制角色主体行为的简单状态机，而另一个思考进程则是控制角色转头注视突然现身目标的简单状态机。第一个主状态机从 **`START` 节点**开始执行，而第二个并行状态机则从 **`PSTART` 节点**开始执行。

> The two state machines are executed concurrently. So the character can look around and search for a new target while it keeps attacking. Further, a behavior tree can execute two processes by a parallel node. For example, one behavior is to decide on a target and the other is to approach and attack.

这两个状态机是并发执行的。因此，角色可以在持续发动攻击的同时，环顾四周并搜寻新目标。更进一步地，在行为树中也可以通过**并行节点（`parallel node`）**同时执行两个行为进程——例如，一个行为分支负责选定攻击目标，另一个行为分支负责逼近并发动攻击。

![Figure 11.6: Parallel thinking.](../images/05-fig11-6.png)
*图 11.6：并行思考架构示意图（外层顶层图中，`Start` 驱动常规状态循环 `Idle -> Warning -> Battle`，右上角 `P-Start` 驱动全局常驻并行思考 `Permanent thinking: SetLookAtTarget`；而在右下角 `Battle` 战斗子托盘内部，同样同时存在 `Start` 驱动的 `Approach -> Attack` 与 `P-Start` 驱动的仅限战斗期并行思考 `Thinking only in a battle: SetTarget`）。*

#### 11.5.3 Interrupting the Thinking Process ｜ 11.5.3 思考流程的强插打断

> Often, a character will need to interrupt its current execution and execute another specific action. An interrupt node interrupts a process in the AI Graph when an interrupting condition is satisfied, and it executes the node linked to the interrupt node. For example, when a new game mission starts, monsters must rush to a player. After rushing toward a player’s position, they begin their original thinking process. In this case, two AI Graphs are prepared. One AI Graph includes an interrupt node (Figure 11.7). It causes the current tray to stop and the other tray process to start when the transition condition connected to the interrupt node is satisfied. And after the tray process finishes, the process returns to the original process.

角色经常需要中断当前正在执行的动作，转而去执行另一个特定的突发动作。在 `AI Graph` 中，当打断条件满足时，**打断节点（`interrupt node`）**会立即中断当前执行流，并跳转执行与该打断节点相连的目标节点。举个例子，当一个新的游戏任务刚开始时，怪物们必须先全力冲向玩家；等到冲至玩家所在位置附近后，它们才开始各自原本的常规思考流程。针对这种需求，我们会准备两张 `AI Graph`，其中一张包含一个 `Interrupt` 打断节点（图 11.7）：当连接到该打断节点的跃迁条件（如图中 `1: PLAYER_GetDistance < 10`）得到满足时，它会令当前正在运行的托盘立即停止，并启动另一个托盘的处理流程；而当那个切入的托盘流程执行完毕后，系统又会自动退回至原先被打断的思考流程继续运行。

![Figure 11.7: Interrupting an AI Graph.](../images/05-fig11-7.png)
*图 11.7：`AI Graph` 的强插打断示意图（`Rush` 托盘内同时包含常规 `Start -> Route Move` 沿路径冲锋流程与右侧的 `Interrupt` 打断节点，当全局变量满足 `PLAYER_GetDistance < 10` 时立即触发打断跃迁）。*

#### 11.5.4 Data and Overrides ｜ 11.5.4 数据资产与节点重写（Override）

> An AI Graph can be saved as an asset file. If an AI Graph is fundamental for a character, it is repeatedly called and used. But an AI Graph often requires changes, because it needs to be specialized for each character. For example, when a state machine is saved as an asset file, a user might change a state of the state machine to customize the behavior. In this case, a function to change a node is called an “override,” much like in C++.

每一张 `AI Graph` 都可以保存为独立的资产文件（asset file）。如果某张 `AI Graph` 承载的是角色的基础通用逻辑，它就会被反复调用和复用。然而在实际开发中，`AI Graph` 往往又需要做差异化修改，因为必须针对每个具体角色进行专门定制。例如，当一张状态机被保存为资产文件后，用户可能希望替换掉该状态机里的某一个状态来定制专属行为。在这种情况下，这种替换修改特定节点的功能就被称为 **`override`（重写/覆写）**，其理念与 C++ 中的虚函数重写如出一辙。

> In *FINAL FANTASY XV*, there are many different types of monsters. For all monsters, the top layer is set through a common template, but their fighting states are different. Therefore, the fighting state is overridden for each monster. Furthermore, a monster’s AI Graph can be created by overriding the graph repeatedly from the common logic to monster battle logic (Figure 11.8). In this way, overriding methods make the AI Graph development easier and more effective.

在《最终幻想 15》中存在着种类极其繁多的怪物。对于所有怪物而言，其顶层逻辑都是通过同一套通用模板统一设定的，但它们各自的战斗状态（fighting states）却千差万别。因此，我们会针对每一种怪物专门重写其战斗状态节点。更进一步地，通过从最底层的通用逻辑（`Common Logic` / `ActionTemplate`）到怪物通用逻辑（`Monster Logic`）、再到具体怪物战斗逻辑（`Monster Battle Logic`）进行逐级多次重写，即可高效派生出任意新怪物的完整 `AI Graph`（图 11.8）。通过这种方式，重写机制让 `AI Graph` 的大规模量产开发变得更加轻松高效。

![Figure 11.8: Overriding a monster’s AI Graph.](../images/05-fig11-8.png)
*图 11.8：怪物 `AI Graph` 的多层模板继承与节点重写示意图（从 `Common Logic` 与 `ActionTemplate` 出发，逐层派生并重写 `Monster Logic` 与专属的 `Monster Battle Logic`）。*

---

### 11.6 Debugging with the AI Graph ｜ 11.6 使用 AI 图进行实时调试

> For AI development, fast iteration is one of the most important features to keep the AI improving until the end of development. As such, a user should be able to reload an AI Graph without compiling when they want to make a change. In our AI Graph Editor, an AI Graph can be compiled in the Editor independently from other systems’ code. This is an example of a data-driven system.

对于游戏 AI 开发而言，**快速迭代（fast iteration）**是确保 AI 品质能够一直持续打磨提升直至开发收尾的最重要特性之一。正因如此，当用户希望修改逻辑时，应当无需重新编译游戏工程就能直接热重载（reload）一张 `AI Graph`。在我们的 `AI Graph Editor` 中，单张 `AI Graph` 可以完全独立于其他游戏系统的代码，直接在编辑器内部单独完成编译。这正是数据驱动（data-driven）系统的一大典型体现。

> There are two debug windows (Figure 11.9). While a game program runs, an AI Graph keeps a connection with the program. This is called the visual node debugger. In this debugger, the active node currently being executed is highlighted in green. This enables a user to trace the active node in real time.

系统提供了两个联动调试窗口（图 11.9）。当游戏程序运行时，`AI Graph` 会与游戏进程保持实时连接，这一视图称为**可视化节点调试器（`visual node debugger`）**。在该调试器中，当前正在激活执行的节点会以绿色高亮显示，使用户能够实时追踪激活节点的流转轨迹。

> The other debug window is in a game window. The window displays detailed logs that are generated from a character’s AI Graph and AI Graph variables.

另一个调试窗口则直接内嵌在游戏运行画面中（局内调试窗口，`in-game debug window`）。该窗口会实时滚动显示由目标角色的 `AI Graph` 生成的详细执行日志以及各项 `AI Graph` 黑板变量的当前数值。

![Figure 11.9: Visual node debugger (a) and in-game debug window (b).](../images/05-fig11-9.png)
*图 11.9：可视化节点调试器（左上，实时高亮显示节点当前执行状态）与游戏画面内嵌调试窗口（右下，同步输出角色 AI 图详细执行日志与黑板变量快照）。*

---

### 11.7 Extracting Animation Parameters through Simulation ｜ 11.7 通过动作仿真自动提取动画攻击参数

> In the early stages of development, some monsters’ attacks could not reach a player because the attack distance was not large enough. Our solution was to simulate a monster’s attack motion, measuring and storing the exact attack distance for each move.

在研发早期阶段，经常出现部分怪物的攻击打不到玩家（挥空）的问题，原因是为它们配置的攻击触发距离不够大。针对这一痛点，我们的解决方案是对怪物的攻击动作进行仿真模拟，自动测量并存储每一个招式的精确攻击距离。

> During development, many spheres were distributed around a monster to find the orbit of the monster’s attack motion (Figure 11.10). If the motion hits a sphere, the sphere is marked. All marked spheres show the orbit region of the monster’s motion. Then the region can be approximated by simple solid figures such as a sphere and sector, and parameters such as the attack distance and attack angles are extracted. These parameters are assigned to an attack node of the AI Graph as the attack parameters. When the node is executed, these new parameters are used when a monster attacks a player.

在研发工具中，我们在怪物周围的三维空间内密集分布了大量检测球体（spheres），用来探测怪物攻击动作的挥击轨迹（图 11.10）。一旦攻击动作碰撞到了某个球体，该球体就会被标记高亮；所有被标记球体的集合，便直观呈现出了该怪物招式的真实**攻击轨迹包络区域（orbit region）**。随后，系统会用球体（sphere）、扇柱体（sector）等简单立体几何图形去近似拟合这片轨迹区域，并从中自动提取出**攻击距离（attack distance）**与**攻击角度（attack angles）**等精确参数。这些提取出的参数会被直接赋给 `AI Graph` 中的对应攻击节点作为出招判定参数；当该节点在实战中执行时，怪物就会依据这套精准的新参数向玩家发动攻击。

![Figure 11.10: Attack motion analysis in simulation.](../images/05-fig11-10.png)
*图 11.10：仿真环境中的怪物攻击动作轨迹分析（即引擎内置的 `Monster Attack Adviser` 工具：左侧在怪物如长须豹 `COEUR` 周围三维网格中布设球体阵列，碰撞命中的球体勾勒出真实挥击包络；右侧面板自动拟合并输出最小/最大命中距离、最小/最大水平偏航角 Yaw、俯仰角 Pitch 以及攻击判定生效起止百分比参数）。*

> Manually adjusting AI parameters would have taken too much time during development. This method of analyzing the motion through simulation adjusts the AI parameters automatically and reduces development time.

如果全靠人工在开发过程中逐招试错微调这些 AI 参数，将会耗费极其庞大的工时。这种通过仿真自动分析动作轨迹的方法实现了 AI 攻击参数的自动化校准，大幅缩短了研发周期。

---

### 11.8 Cooperation of Characters via “Meta-AI” ｜ 11.8 基于“元 AI（Meta-AI）”的多角色协同作战

> Our meta-AI (more commonly called an AI Director) is an AI that monitors the game and dynamically changes the situation by giving characters orders (Miyake 2016b).

我们的**元 AI（`meta-AI`）**——在欧美游戏工业界通常更常被称为 **AI 导演（`AI Director`）**——是一套负责全局监控游戏战局、并通过向各个角色动态下达指令来调控战场态势的顶层 AI 系统（Miyake 2016b）。

> In *FINAL FANTASY XV*, the meta-AI arranges battle sequences. It monitors a battle situation and each character’s behavior. When a player or the buddies get into danger, the meta-AI will select one of the buddies who is most appropriate to help (e.g., the nearest buddy who is not attacking). The meta-AI gives the selected character an order to go help the character in danger (Figure 11.11). Buddies’ decision-making always depends on the AI Graph. But when a buddy receives an order from the meta-AI, it must stop its AI Graph and obey the meta-AI’s order.

在《最终幻想 15》中，`meta-AI` 负责统筹编排整场战斗的协同桥段。它会实时监控全局战斗态势以及每一个角色的当前行为。每当玩家或某名同伴陷入险境时，`meta-AI` 就会从同伴中挑选出**当下最适合前去救援的一人**（例如：距离遇险者最近、且当前并未处于出招攻击状态的那名同伴），并向这名被选中的角色下达前往救助遇险角色的指令（图 11.11）。平时，同伴们的自主决策完全依赖于各自的 `AI Graph`；**然而一旦某名同伴收到了来自 `meta-AI` 的指令，他就必须立即挂起停止自身的 `AI Graph`，无条件服从 `meta-AI` 的调度指令。**

![Figure 11.11: Meta-AI gives an order to save a player to a buddy.](../images/05-fig11-11.png)
*图 11.11：`Meta-AI` 向最合适的同伴下达救助遇险玩家指令的实机战斗画面（主角诺克提斯被巨兽扑倒陷入危机时，同伴格拉迪欧拉斯中断自身常规攻击循环，赶来挥巨剑解围）。*

> In a battle, the meta-AI can give four kinds of orders as follows:
>
> 1. Save a player or a buddy in danger.
> 2. When a player is surrounded by enemies, allow a player to escape.
> 3. Follow an escaping player.
> 4. Obey the team tactics.

在一场战斗中，`meta-AI` 一共可以下达以下四类协同指令：

1. **救援遇险角色**：救助处于危机状态的玩家或同伴；
2. **掩护被围玩家突围**：当玩家被敌群重重包围时，协助打开缺口掩护玩家脱身；
3. **跟随撤退玩家**：紧跟正在脱离战场逃跑的玩家一同撤离；
4. **执行小队战术**：服从并配合全队统一的战术协同行动。

> By using these orders, a meta-AI can tighten a battle flow and can control a player’s tension and relaxation.

通过灵活运用这四类指令，`meta-AI` 能够让战斗节奏更加紧凑有致，并精准把控玩家在战斗心流中的**紧张感与松弛感（tension and relaxation）**。

---

### 11.9 Sensors ｜ 11.9 传感器与索敌系统

> A monster’s visual sensors consist of two fan-shaped regions (Figure 11.12). One is a wide fan-shaped region, and the other is a narrow fan-shaped region to detect enemies more precisely. When enemies are in these regions, they will be assigned to a target list.

怪物的视觉传感器由**两个扇形区域**组合而成（图 11.12）：一个是广角的**宽扇形区域（wide fan-shaped region）**，另一个则是用于更精确侦测敌人的正前方**窄扇形区域（narrow fan-shaped region）**。当敌人进入这些扇形感知区域时，就会被登记加入该怪物的**目标列表（`target list`）**。

![Figure 11.12: Monster sensor system consisting of two fan-shaped regions.](../images/05-fig11-12.png)
*图 11.12：由宽扇形粗测区与窄扇形精准侦测区共同构成的怪物双扇形视觉传感器调试视图。*

> There is a node to select a target in the AI Graph. In this node, a user can select a targeting mode which is a way to select one target from a target list. Such a target mode can be customized by parameters such as min distance, max distance, min angle, max angle, and priority setting. A priority setting is the parameter type used to decide an enemy’s priority in a target list.

在 `AI Graph` 中专门设有一个负责选定目标的索敌节点。在该节点中，用户可以选择一种**索敌模式（`targeting mode`）**，即规定如何从候选目标列表中筛选出最终锁定的单一目标。这种索敌模式可以通过一系列参数灵活定制，包括**最小距离（`min distance`）**、**最大距离（`max distance`）**、**最小角度（`min angle`）**、**最大角度（`max angle`）**以及**优先级设置（`priority setting`）**——其中，优先级设置正是用于决定目标列表中各个敌人优先锁定顺位的参数类型。

---

### 11.10 Rule-Based AI System and the AI Graph ｜ 11.10 基于规则的 AI 系统与 AI 图的结合

> For some monsters, a rule-based system and AI Graph are combined. For these monsters, an AI Graph for the top layer is fixed. But there is an independent rule-based system, which includes many rules. It always checks which rule can be fired. Then it selects one of the rules, which calls a corresponding AI Graph template. This is a very simple system with the benefit that one rule condition perfectly corresponds to a single AI Graph to be executed. Although the degree of freedom is partly limited, simplicity of data and the ease of maintenance are clear benefits in our case.

针对游戏中的一部分怪物，我们将**基于规则的系统（`rule-based system`）**与 `AI Graph` 结合起来使用。对于这类怪物而言，其顶层 `AI Graph` 是固定不变的；但与此同时外挂了一套包含多条规则的独立规则系统。该规则系统会持续检查当前有哪些规则满足条件可以被激发（fired），随后从中选出一条规则，并直接调用与该规则相对应的 `AI Graph` 模板。这套机制非常简洁，其最大优势在于**“每一条规则条件都与一张待执行的单一 `AI Graph` 完美地一一对应”**。尽管这种做法在一定程度上限制了自由度，但在我们的项目实践中，**数据的极度简洁性**与**极低的维护成本**带来了实实在在的工程收益。

---

### 11.11 Body State Machine and the AI Graph ｜ 11.11 身体状态机（Body Layer）与 AI 图的三层解耦

> In our game, a character system consists of three layers: an AI layer, a body layer, and an animation layer. These three modules send messages to each other and share variables via blackboards. The AI Graph does not directly initiate animation data. The AI Graph sends a message to the animation layer via a body layer, which consists of a state machine. Especially for shooting and damage behavior, the AI Graph calls the special control nodes within the body layer.

在《最终幻想 15》中，整个角色控制系统划分为三个层级：**AI 层（`AI layer`）**、**身体层（`body layer`）**以及**动画层（`animation layer`）**。这三个模块彼此之间通过发送消息进行通信，并通过黑板共享变量。**`AI Graph` 绝不会直接启动底层动画数据**；相反，`AI Graph` 会通过由状态机构成的“身体层”中转，间接向动画层发送消息。特别是对于射击行为与受击受伤行为，`AI Graph` 会直接调用封装在身体层内部的专用控制节点。

> This three-layered architecture separates the roles to control a character, separating concerns between intelligence and animation. It also avoids increasing the size of an AI Graph (Figure 11.13).

这套三层架构将控制角色的不同职责清晰剥离，实现了**高层智能（intelligence）与底层动画（animation）之间的关注点分离（separation of concerns）**；与此同时，它也有效避免了 `AI Graph` 因掺杂琐碎身体姿态判断而导致图规模无限膨胀（图 11.13）。

![Figure 11.13: Three-layered character system.](../images/05-fig11-13.png)
*图 11.13：三层角色控制系统架构图（左侧展示了 `Intelligence (AI Graph: FSM + BT)` ↔ `Body (Body layer: FSM)` ↔ `Animation (AnimGraph: FSM + Blend Trees)` 三层之间下行传递消息/黑板变量、上行回传动画触发器与身体状态标记的双向闭环；右侧展示了身体层内部管理左臂举枪射击的子状态机实例：`Waiting -> Start -> Aiming -> Shot / Reload -> End`）。*

> A body layer represents a character’s body as a node of a state machine. For example, a character’s body state is expressed as running, jumping, or climbing a ladder.

身体层将角色当下的肉体姿态表示为状态机中的一个状态节点——例如，角色的身体状态可以被表达为“奔跑中（running）”、“跳跃中（jumping）”或“爬梯子中（climbing a ladder）”。

> A body layer has two roles:
>
> 1. Restricting character’s actions, a body state can prohibit some actions in this state. For example, while a character is climbing a ladder, it cannot shoot using its hands.
> 2. Informing a change of body state to the AI layer. Sometimes a character body takes a reactive action to external force or damage. When a reactive action happens, only the body layer knows the information. Then it must send the information by a message to the AI layer. The AI layer will use it for decision-making.

身体层承担着以下两项核心职责：

1. **约束限制角色动作（`Restricting character's actions`）**：特定的身体状态可以硬性禁止在该姿态下不合法的动作。例如，当角色正处于“爬梯子”身体状态时，身体层会直接禁止其腾出双手开枪射击。
2. **向 AI 层通报身体状态变更（`Informing a change of body state to the AI layer`）**：有时角色的身体会因为受到外部冲击力或伤害而产生**被动反应动作（reactive action，如硬直、击飞）**。当这类被动反应发生时，只有身体层第一时间知晓该信息；此时身体层必须通过消息将该状态变化向上通报给 AI 层，供 AI 层据此调整后续决策。

---

### 11.12 Conclusion ｜ 11.12 结语

> As game environments and rules become more complex, a character is required to behave more smoothly and intelligently. When development for a next-gen AI began, we realized that it was critical to improve our AI tools. After many discussions within the team, the idea to combine state machines and behavior trees was agreed upon. This allows our developers to leverage both techniques in a nested hierarchical node structure, enabling a very flexible architecture. We called this tool the AI Graph Editor, and it was critical to completing *FINAL FANTASY XV*, which was released in 2016. Additional videos for each technical topic are available in PDF form (Shirakami et al. 2015).

随着现代游戏环境与交互规则变得日益复杂，游戏角色也被要求展现出更加自然流畅且富有智慧的行为表现。当我们启动次世代游戏 AI 的研发工作时，团队深刻意识到改进升级 AI 工具链至关重要。经过团队内部的反复深入探讨，我们最终达成了“将状态机与行为树融为一体”的架构共识。这一设计使开发者得以在嵌套的层级节点结构中同时发挥两项技术的所长，成就了一套高度灵活的决策架构。我们将这款配套工具命名为 **`AI Graph Editor`**，它对于顺利完成 2016 年正式发售的《最终幻想 15》（*FINAL FANTASY XV*）起到了至关重要的支撑作用。本章所涉各个技术专题的配套演示视频说明均可在公开的 CEDEC 演讲 PDF 资料中获取（Shirakami et al. 2015）。

> All figures ©2016 SQUARE ENIX CO., LTD. All Rights Reserved. Main character design by TETSUYA NOMURA. All other trademarks are the property of their respective owners.

本章所有插图版权均归 ©2016 SQUARE ENIX CO., LTD. 所有，保留所有权利。主要角色设计：野村哲也（TETSUYA NOMURA）。所有其他商标均归其各自所有者所有。

---

### References ｜ 参考文献

> - **Miyake, Y., 2016a.** A multilayered model for artificial intelligence of game characters as agent architecture, in *Mathematical Progress in Expressive Image Synthesis III*, Volume 24 of the series *Mathematics for Industry*, pp. 57–60. http://link.springer.com/chapter/10.1007/978-981-10-1076-7_7.

- **Miyake, Y., 2016a.** 《作为智能体架构的游戏角色人工智能多层模型》，收录于《表现力图像合成的数学进展 III》（《工业数学》丛书第 24 卷），第 57–60 页（三宅阳一郎关于本章角色多层 Agent 架构的学术形式化论文）。

> - **Miyake, Y., 2016b.** Current status of applying artificial intelligence in digital games, in *Handbook of Digital Games and Entertainment Technologies*, Springer, 2016, http://link.springer.com/referenceworkentry/10.1007/978-981-4560-52-8_70-1.

- **Miyake, Y., 2016b.** 《人工智能在数字游戏中的应用现状》，收录于 Springer《数字游戏与娱乐技术手册》，2016 年（涵盖个体 Agent AI 与全局战局导演 `Meta-AI` 协同体系的综述文献）。

> - **Miyake, Y., 2015a.** Current status of applying artificial intelligence for digital games, *The Japanese Society of Artificial Intelligence*, 30(1), 45–64. doi:10.1007/978-981-4560-52-8_70-1.

- **Miyake, Y., 2015a.** 《数字游戏人工智能应用现状》，发表于《日本人工智能学会志》第 30 卷第 1 期，第 45–64 页。

> - **Miyake, Y., 2015b.** AI techniques for contemporary digital games, *SA ’15: SIGGRAPH Asia 2015 Courses*, November 2015, http://dl.acm.org/citation.cfm?id=2818164.

- **Miyake, Y., 2015b.** 《当代数字游戏中的 AI 技术》，SIGGRAPH Asia 2015 课程讲义，2015 年 11 月。

> - **Shirakami, Y., 2015.** Miyake, Y., Namiki, K., and Yokoyama, T., Character Decision Making System for FINAL FANTASY XV -EPISODE DUSCAE-, *CEDEC 2015*, In SQUARE ENIX PUBLICATIAONS, http://www.jp.square-enix.com/tech/publications.html, http://www.jp.square-enix.com/tech/library/pdf/2015cedec_FFXV_AI_English_part1.pdf, http://www.jp.square-enix.com/tech/library/pdf/2015cedec_FFXV_AI_English_part2.pdf

- **Shirakami, Y., Miyake, Y., Namiki, K., and Yokoyama, T., 2015.** 《〈最终幻想 15：黄昏之章体验版〉的角色决策系统》，日本游戏开发者大会（CEDEC 2015）官方英文版公开技术讲义（Part 1 & Part 2），收录于 Square Enix 技术出版物库。
