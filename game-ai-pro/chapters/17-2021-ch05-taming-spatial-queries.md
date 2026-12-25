# [2021 Ch.05] 驯服空间查询：实现自然位置选择的实战技巧（Taming Spatial Queries – Tips for Natural Position Selection）

> **原书出处**：*Game AI Pro – Online Edition 2021* (Chapter 5, pp. 1–13)  
> **作者**：Eric Johnson  
> **原版 PDF**：[官方原版英文 PDF ↗](http://www.gameaipro.com/GameAIProOnlineEdition2021/GameAIProOnlineEdition2021_Chapter05_Taming_Spatial_Queries_Tips_for_Natural_Position_Selection.pdf)  
> **工程延伸**：本章提炼的四大调优技术直接适用于 Unreal Engine 的 **EQS（Environment Query System）**、CryEngine 的 **TPS（Tactical Point System）** 以及各类自研战术选点与空间查询框架。

---

## 第一部分：核心知识点精粹总结（免精读速通版）

> [!TIP]
> **速读说明**：如果你时间有限或不想逐段阅读英文，**只需读完本部分（约 10 分钟）**，即可 100% 掌握空间查询系统在工业级实战中最棘手的 **四大失真病灶** 及其对应的标准工程解法：终点防抖迟滞、测试权重多层连续混合、防优先级倒置的归一化选型，以及基于图像形态学与空间划分加速的空间特征恢复后处理。

### 1. 核心痛点与设计定位：空间查询系统的“四大隐蔽病灶”

空间查询系统（Spatial Query Systems）是现代游戏 AI 战术移动的基石。其标准管线为：**生成候选采样点 $\rightarrow$ 执行多项测试打分 $\rightarrow$ 分数归一化与加权求和 $\rightarrow$ 选出最高分位置作为移动终点**。然而，当这套看似严谨的数学管线置于动态变化的游戏世界中高频运行时，极易暴露出 **四类严重破坏沉浸感的位置选择病灶**：

| 典型病灶 | 游戏内穿帮表现 | 底层架构 / 数学根因 | 本章核心解法 |
| :--- | :--- | :--- | :--- |
| **1. 终点振荡与失稳**<br>*(Oscillation & Instability)* | AI 在左右两侧包抄点之间反复横跳走“S 形蛇皮走位”，甚至放弃绕侧变成迎头直冲；或在两个高分点间来回折返永远无法落位 | 对称测试平分秋色、竞争性测试（如“靠近玩家”与“远离友军”）拉锯、或移动改变朝向导致另一侧得分反超 | **非对称微偏置**打破对称平局；**前次终点距离偏置**支持局部漂移；**显式迟滞（Hysteresis）**重评当前终点并设置切换阈值 |
| **2. 生硬的人为行为边界**<br>*(Artificial Behavior Boundaries)* | 玩家刚停顿一瞬间，全场怪物齐刷刷扑上来；玩家连续跑满 5.0 秒整，怪物又瞬间集体放弃追击散开，机械感极强 | 将走位意图切换硬编码在行为树的 `if/else` 装饰器分支里，在两个独立查询之间做非黑即白的硬切换 | 将过渡逻辑下沉至**单一通用查询**内部：引入**连续置信度（向量速度滑动平均）$\rightarrow$ 响应曲线 $\rightarrow$ 测试效用动态权重**平滑混合 |
| **3. 归一化引发的优先级倒置**<br>*(Priority Inversion via Normalization)* | 远程兵面对落单敌人时能谨慎保持安全距离，但当 **3 名敌人抱团重叠时，远程兵反而大摇大摆走进单名敌人的射程内送死** | 盲目使用默认的**相对归一化（Relative）**：3 敌重叠区的峰值稀释了单敌射程区的相对危险分（从 `100%` 暴跌至 `33%`），被视线加分反超 | 按测试语义对齐归一化方法：区分主观排序（**Relative**）、有界客观效用（**Clamped**）、极端风险无上限放大（**Unclamped**）与理想距离锚定（**Targeted**） |
| **4. 孤立评估与人为空间边界**<br>*(Artificial Spatial Boundaries)* | AI 躲进太窄的掩体只遮住中心点而露出半边身子；贴着毒圈边缘走因惯性冲进毒区；找不到完美掩体时彻底躺平乱跑 | 传统查询对每个采样点**孤立打分**，完全丢失了邻域拓扑、掩体纵深大小与边界距离等空间结构信息 | 借用图像处理**形态学后处理算子**（腐蚀、膨胀、梯度、高斯模糊）及算子串联，并利用**四叉树/八叉树**将 $O(n^2)$ 邻域查找降至实用级开销 |

---

### 2. 系统架构与增强型空间查询管线闭环

本章并非推翻现有空间查询架构，而是在标准管线的**权重输入端、归一化层、邻域后处理层与结果输出端**分别注入了精密的控制环节。完整运行闭环如下：

```mermaid
flowchart TD
    subgraph Indirection["外部多层间接控制链 (运行期动态连续混合)"]
        World["外部世界与玩家状态\n(如玩家实时速度向量)"] --> Conf["连续置信度计算\n(如速度向量滑动平均 / 最大速度)"]
        Conf --> Curve["响应曲线重映射\n(Sigmoid 磁吸 / Cubic 宽容度 / 难度曲线)"]
        Curve --> Util["测试效用因子 U_i in [0, 1]\n(通过黑板传入，0 即动态禁用该测试)"]
    end

    Gen["1. 生成候选采样点集\n(若启用显式迟滞，重插入当前终点 p_curr)"] --> RawScore["2. 单项测试独立原始打分 T_i(p)"]
    RawScore --> Norm["3. 意图对齐的测试归一化\n(Relative / Clamped / Unclamped / Targeted)"]
    Norm --> PostTest["4. 单测试/子集形态学后处理 (四叉树/八叉树加速)\n(腐蚀 Erosion / 膨胀 Dilation / 梯度 Gradient / 高斯模糊 Blur)"]
    PostTest --> WeightSum["5. 动态加权求和\nScore(p) = Sum( Post_i(Norm_i(T_i(p))) * W_base * U_i )"]
    Util --> WeightSum
    WeightSum --> GlobalPost["6. 可选：全局形态学后处理与结果排序\n选出新最高分位置 p_best"]
    GlobalPost --> Hyst{"7. 显式迟滞校验 (Hysteresis)\nScore(p_best) > (1 + theta) * Score(p_curr) ?"}
    Hyst -- "是：优势超过阈值" --> UpdateDest["更新移动终点 p_curr = p_best"]
    Hyst -- "否：忽略微小波动" --> KeepDest["保持原移动终点 p_curr"]
```

---

### 3. 核心算法、数学公式与四大模块精讲

#### 模块一：抑制终点振荡与失稳的三大技术选型

以“绕侧接近目标（Orbiting Approach）”为例：在目标周围生成一圈采样点，用向量点乘测试评估“直接程度”：

$$D(p) = \hat{\mathbf{v}}_{\text{agent}\to p} \cdot \hat{\mathbf{v}}_{\text{agent}\to\text{target}}$$

分值越小代表切入角度越迂回。但由于左右两侧完全对称，AI 稍向左偏会导致右侧得分反超，稍向右偏又导致左侧反超，高频重查询下最终左右摇摆着迎头撞向目标（图 1）。针对不同成因的振荡，有三种递进解法：

1. **非对称微偏置（Symmetry Tiebreaker）**
   - **做法**：额外增加一项极低权重的点乘测试，对目标某一侧的所有点施加微小常数加分（例如 $+5\%$），在两侧原本平局时充当决胜局（Tiebreaker）。
   - **适用与局限**：专治**纯几何对称**引起的振荡；但对“靠近玩家 vs 远离同伴”等**多测试竞争振荡**或“偏好身后位置”等**运动方向强耦合振荡**无效。
2. **前次终点距离偏置测试（Low-Weighted Distance Bias Test）**
   - **做法**：把迟滞当作一项普通的低权重距离测试加入查询，优先奖励靠近当前终点（上一次查询获胜点 $p_{\text{prev}}$）的区域。
   - **优缺点剖析**：
     - **优点**：① 可通过调节距离衰减半径自由控制“局部微调自由度 vs 全局方向稳定性”；② 偏置覆盖一片区域而非死锁单点，**极其适合最优位置随时间平滑漂移的场景**（如跟随移动中的玩家保持编队相对站位）。
     - **致命短板（偏置比例不可控）**：假设查询有 3 项权重各为 `1.0` 的主测试，根据战局不同，获胜点总分可能在 `1.0`（仅一项满分、其余两项零分）到 `3.0`（三项全满）之间大幅波动。此时若叠加强度为 `0.1` 的终点距离偏置测试，它在总分 `1.0` 时提供了 **$10\%$** 的决策动量，而在总分 `3.0` 时仅提供 **$3.3\%$** 的动量，稳定性随战况忽强忽弱。
3. **显式迟滞机制（Explicit Hysteresis / Decision Momentum）**
   - **算法流程**：每次执行查询时，**强制将当前终点 $p_{\text{curr}}$ 重新插入候选采样点集**，用最新环境状态重算其得分 $S(p_{\text{curr}})$，再与本次新选出的第一名 $S(p_{\text{best}})$ 比较。仅当满足相对优势阈值 $\theta$（如 $\theta = 10\%$ 或 $20\%$）：
     $$S(p_{\text{best}}) > (1 + \theta) \cdot S(p_{\text{curr}})$$
     时才替换终点；否则直接丢弃本次查询结果，坚守 $p_{\text{curr}}$。
   - **优缺点剖析**：行为表现极其“粘滞（Sticky）”，坚决抗拒任何微小挪动，**最适合评估预生成固定掩体点等静态点集**；但若阈值 $\theta$ 过高会死守过时的次优点。此外，在采样点随目标频繁移动的非对称振荡中，一旦目标逼近导致 $p_{\text{curr}}$ 掉分突破阈值，重选新点时依然可能随机跳到另一侧——此时它**只是降低了振荡频率，并未根除振荡**。

#### 模块二：运行期测试动态增删与多层间接控制链

传统做法常在行为树里用时间条件硬切 `moveToSwarmPlayer()`（围剿挂机玩家）与 `moveToSpreadOut()`（散开给移动玩家点杀）。若两个查询的唯一区别只是前者多了一项“偏好靠近玩家”的距离测试，我们可以将过渡逻辑彻底移入**同一个空间查询**内，通过层层递进的**间接控制链（Levels of Indirection）**驱动该测试的实时权重：

$$W_{\text{effective}} = W_{\text{base}} \times U_{\text{test}}, \quad U_{\text{test}} = R\big(C(\text{PlayerState})\big)$$

1. **第一层：带双边容错的离散效用（Discrete Utility）**
   - 当 $U_{\text{test}} = 0.0$ 时测试被动态禁用（散开）；当 $U_{\text{test}} = 1.0$ 时测试全权重激活（围剿）。通过设置双阈值（脱离静止满 5 秒才置 `0.0`，停止移动满 5 秒才置 `1.0`），可过滤短暂急停与小幅挪动。
2. **第二层：基于速度向量滑动平均的连续置信度（Continuous Confidence）**
   - 摒弃生硬的计时器开关，改用对玩家活跃度的连续估计：在时间窗口内计算**玩家速度向量的滑动平均值（Rolling Average of Velocity Vector）** $\overline{\mathbf{v}}$，再与玩家最大移速 $v_{\max}$ 比对：
     $$C_{\text{active}} = \frac{\|\overline{\mathbf{v}}\|}{v_{\max}} \in [0, 1], \quad C_{\text{idle}} = 1 - C_{\text{active}}$$
   - **大师级细节**：注意这里是先对**带方向的速度向量**求平均再取模长，而不是对速率标量求平均！因此当玩家直线冲刺时 $C_{\text{active}} \to 1.0$；而当玩家**原地停驻、无头苍蝇般前后乱晃、或原地打转画圈**时，不同方向的速度向量在滑动窗口内相互抵消，$C_{\text{active}}$ 都会自然趋近于 `0.0`，从而无缝推高围剿权重！
3. **第三层与横向扩展：响应曲线（Response Curves）与高层抽象意图**
   - 如同动画系统中的缓动函数（Easing Functions），对置信度套上一层响应曲线 $R(x)$ 即可精细雕刻过渡手感：
     - **Sigmoid（S 型曲线）**：创造“磁吸/粘滞”过渡——在两端极值附近缓慢拉扯，越过临界区后迅速吸附到另一端；
     - **Cubic（三次多项式曲线）**：调节宽容度——玩家短暂停留时怪物保持温顺，久留后猛烈合围，且一旦玩家重新跑起来就迅速解除合围。
   - **纵向与横向无限扩展**：纵向可叠加多条响应曲线控制前中后期**动态难度与侵略性**；横向可在同一查询内配置多个由不同效用驱动的测试，直接编码“伴随玩家推进（Travel with Player）”或“施加压迫（Apply Pressure）”等高维战术概念。

#### 模块三：四种测试归一化方法的数学本质与选型铁律

在混合不同量纲的测试前必须进行归一化，但**怎么归一化（How we normalize）直接定义了“适应度（Fitness）”的物理语义**。以原书经典案例对照：**视线测试 `LoS`（权重 `+1.0`）+ 敌人射程暴露数测试 `Attack Exposure`（统计该点同时处于几名敌人的射程内，权重 `-2.0`，意图是“躲开射程的重要性永远是拥有视线的两倍”）**：

| 归一化方法 | 数学变换公式（以越大越危险为例） | 3 敌射程重叠时，仅暴露于 **1 名敌人**射程且有视线点的最终总分 | 核心适用场景与致命隐患 |
| :--- | :--- | :--- | :--- |
| **1. 相对归一化**<br>*(Relative)* | $u = \dfrac{x - x_{\min}}{x_{\max} - x_{\min}} \in [0, 1]$ | $x_{\max}=3 \Rightarrow u(1) = \frac{1}{3}$<br>总分 $= +1.0 - 2.0 \times \frac{1}{3} = \mathbf{+0.33}$<br>❌ **优先级倒置！正分诱使远程兵冲进单敌射程！** | **无需领域知识**，仅表达“越大越好/越差”的主观相对偏好；**隐患**：极值跨度变大时会严重稀释固定绝对数值的权重影响力 |
| **2. 钳制归一化**<br>*(Clamped)* | $u = \text{clamp}\left(\dfrac{x - x_0}{x_1 - x_0}, 0, 1\right)$<br>*（例：设 $x_0=0, x_1=2$ 封顶）* | $u(1) = 0.5$，若权重按满额折算或设 $x_1=1$：图中设 `[0, 2]` 对应 `[0, -4.0]`，则 1 敌扣 `-2.0`、2 敌扣 `-4.0`、**3 敌封顶仍扣 `-4.0`** | 赋予测试**客观绝对标准**（如 `0~20m` 掩体距离评分）；**隐患**：需要领域知识调参，且**超出上下界后完全丧失区分度**（`21m` 与 `100m` 掩体同为 `0` 分，引发随机乱跑） |
| **3. 非钳制归一化**<br>*(Unclamped)* | $u = \dfrac{x - x_0}{x_1 - x_0} \in (-\infty, +\infty)$<br>*（锚定 `0` 与 `1` 基准但不截断）* | 1 敌扣 `-2.0`（总分 `-1.0`）<br>2 敌扣 `-4.0`（总分 `-3.0`）<br>3 敌扣 **`-6.0`**（总分 `-5.0`）<br>✅ **完美符合战术直觉！** | 既保证特定绝对值永远输出恒定客观效用，又允许**罕见或极端条件突破 100% 权重上限**主导决策（如多重火力交叉区危险度无上限增长） |
| **4. 目标值归一化**<br>*(Targeted)* | $u = 1 - \dfrac{\lvert x - x_{\text{ideal}} \rvert}{k}$<br>*（常结合 Clamped 限制归零半径）* | 若设定理想值为 `2`（或偏离理想值越远效用越低），低于或高于理想值两侧对称衰减（如图 3 底部 `1` 与 `3` 同为 `-2.0`，`2` 处峰值 `-4.0`） | 专用于存在**最佳黄金数值**的指标（如理想交战射程 `30m`，太近或太远效用均下降） |

#### 模块四：通过图像形态学后处理（Morphological Post-Processing）恢复空间结构

单点测试（如一条可见性射线）只知道“该点中心是否被遮挡”，不知道“这块掩体有多宽、离暴露边缘有多近”。将采样点集连同其世界坐标视为一张**离散空间图像**，在打分后应用形态学算子查看每个点半径 `range` 内的邻居，即可找回丢失的空间结构特征：

1. **腐蚀（Erosion，二值收缩）**：若点 $p_i$ 自身通过测试，但在距离 $\le r$ 范围内**存在至少一个未通过测试的邻居**，则将 $p_i$ 判定为未通过：
   $$\text{passed}'(p_i) = \bigwedge_{\|p_i - p_j\| \le r} \text{passed}(p_j)$$
   - **实战妙用**：① 剔除过小或过浅的掩体边缘点（防止角色中心藏住但半边身子露在外面）；② 在毒雾伤害触发器外围自动剥离出一圈**防移动冲过头（Overshoot）的安全缓冲带**。
2. **膨胀（Dilation，二值扩张）**：与腐蚀相反，只要半径 $r$ 内有任何一个邻居通过测试，就将原本失败的点转为通过（扩大有效点群面积，常作组合互补算子）。
3. **梯度（Gradient，边界提取）**：同时对测试集执行膨胀与腐蚀，**仅保留“被膨胀新增的点”或“被腐蚀剔除的点”**（即区域的内外轮廓边界）。
   - **实战妙用**：探索影响力热力图的前沿阵地（Frontier），或将野生动物的活动范围精准约束在湖泊周围的沙滩与浅水环带。
4. **高斯模糊（Gaussian Blur，连续柔化——最实用算子）**：作用于连续分值，按正态分布概率密度函数 $G(d, r)$ 对邻域内所有采样点分数做距离加权平均：
   $$S'(p_i) = \frac{\sum_{\|p_i - p_j\| \le r} w_{ij} \cdot S(p_j)}{\sum_{\|p_i - p_j\| \le r} w_{ij}}, \quad w_{ij} = \frac{1}{\sqrt{2\pi} r} \exp\left(-\frac{\|p_i - p_j\|^2}{2 r^2}\right)$$
   - **实战妙用**：① 柔化生硬的区域边界，鼓励 AI **往掩体内部纵深站稳**而非卡在危险边缘；② **韧性降级（Resilient Fallback）**：腐蚀会把狭小掩体一刀切删光，而高斯模糊只是降低狭小掩体的得分——当战场上实在没有大掩体时，AI 依然能退而求其次利用小掩体尽力隐蔽！
5. **算子串联（Chaining）与多级作用域（Scoping）**：
   - **`可见性测试 → 腐蚀 → 梯度`（程序化刷怪神技）**：先腐蚀掉浅表边缘，再取梯度轮廓——得到的点集**既严密处于玩家视野盲区，又紧贴视线交界处，刷出的新敌人只需迈出一步就能立刻与玩家接战**！
   - **`危险区 → 膨胀 → 高斯模糊`**：构建带平滑衰减过渡的软性危险缓冲带。
   - **三级作用域**：算子既可挂载在**单个测试**上，也可作用于**部分测试子集**，还能作为**全局后处理（Global Post-Processing）**作用于整次查询合并后的最终总分。

---

### 4. 实战避坑指南与大师级工程巧思

1. **性能红线：绝对不要在生产环境直接跑 $O(n^2)$ 朴素邻域循环！**
   - 原书 Listing 1 和 Listing 2 为了教学清晰使用了双重 `for` 循环遍历点集，时间复杂度为 $O(n^2)$，采样点稍多就会拖垮帧率。在正式项目中，**必须先将测试结果点集插入四叉树（Quadtree）或八叉树（Octree）等空间划分数据结构**，再执行球形范围最近邻搜索（可将后处理耗时压缩至查询总耗时中微不足道的一小部分；若采样点本身由规则网格生成器产出，甚至可直接按二维网格下标 $O(k^2)$ 寻址）。
2. **排查原书 Listing 2 伪代码的两处工程边界细节**：
   - 原书 Listing 2 第 4 行初始化变量写成了 `weightedScores = 0.0`，而第 10 行累加和第 12 行相除写的是 `totalWeightedScore`（原书排版笔误，落地编码时应统一命名为 `totalWeightedScore = 0.0`）；此外务必校验 `range > 0`，且由于循环包含采样点自身（`other == result`，距离为 `0`），`totalWeight` 必大于 `0`，不会发生除零异常，但若优化为“仅遍历邻居”则需记得把自身权重一并计入。
3. **诊断“人少很聪明、人多变弱智”的第一怀疑对象**：
   - 只要在项目里看到 AI 在单挑时走位极佳，一旦场上刷出大量敌人、爆炸物或高威胁区域就突然做出贴脸送死等反常举动，**90% 以上是因为某个安全/危险类测试误用了默认的 `Relative Normalization`（相对归一化）**！立刻将其替换为 `Clamped` 或 `Unclamped` 归一化锚定客观危险度。
4. **固定采样点 vs 动态跟随采样点的迟滞选型口诀**：
   - 采样点是**场景固定点（如手工摆放或预烘焙的掩体点）** $\rightarrow$ 首选**显式迟滞（Explicit Hysteresis，阈值 `10%~20%`）**，坚决防抖；
   - 采样点是**围绕移动目标实时生成的动态环/网格** $\rightarrow$ 首选**低权重前次终点距离偏置**（若叠加上对称测试，再辅以 `5%` 的单侧微偏置破除平局），既防左右抽搐又能顺滑跟随目标漂移。
5. **用“向量滑动平均”识别真正的“消极原地徘徊”**：
   - 很多玩家会通过快速左右晃动摇杆（ADAD 小碎步）或原地转圈来欺骗基于“当前速率是否为 0”的挂机检测。使用**速度向量的时间窗口滑动平均** $\overline{\mathbf{v}}$ 可以天然识破这种伪装——因为往返移动的位移向量在窗口内正负抵消，无需写任何复杂的防作弊逻辑就能精准触发围剿机制。

---

## 第二部分：本章核心术语中英对照表

| 英文原词 | 中文标准译名 | 在本章中的精确含义 |
| :--- | :--- | :--- |
| **Spatial Query System** | 空间查询系统 | 通过生成空间采样点并运行多项评分测试，为 AI 动态挑选最佳战术位置的系统（如 UE EQS） |
| **Destination / Goal Oscillation** | 终点振荡（目标抖动） | 多个候选点竞争最高分，导致高频重查询时移动终点在两处或多处之间反复横跳失稳的现象 |
| **Hysteresis / Decision Momentum** | 迟滞（决策动量） | 一旦选定目标就倾向于坚持该选择，除非新候选点比当前终点优秀程度超过明确阈值才允许切换 |
| **Test Utility** | 测试效用 | 运行期动态衡量某项测试与当前意图相关程度的乘数（`0.0` 为禁用，`1.0` 为满权重启用） |
| **Rolling Average (of Velocity)** | （速度）滑动平均值 | 在近期时间窗口内对玩家速度向量求均值，用于平滑估算玩家真实有效位移活跃度的连续指标 |
| **Response Curve** | 响应曲线 | 将输入置信度按非线性函数（如 Sigmoid、三次曲线）重映射为输出权重，以精细控制行为过渡手感 |
| **Levels of Indirection** | 间接层（多层间接控制） | 通过“置信度 $\rightarrow$ 响应曲线 $\rightarrow$ 测试效用 $\rightarrow$ 测试权重”逐层解耦，在更高抽象层级调控查询行为 |
| **Priority Inversion (via Normalization)** | （归一化引发的）优先级倒置 | 因相对归一化上限随环境极值膨胀，导致原本高优先级的绝对危险分被压缩，反被低优先级加分压过的错误 |
| **Relative Normalization** | 相对归一化 | 将当次查询最低分映射为 `0.0`、最高分映射为 `1.0` 的无领域知识主观归一化方式 |
| **Clamped Normalization** | 钳制归一化 | 预设客观零效用与满效用数值边界，超出边界的测量值一律截断钳制在 `[0.0, 1.0]` 内的归一化方式 |
| **Unclamped Normalization** | 非钳制归一化 | 锚定零效用与满效用对应的客观数值，但不限制超界值，允许输出小于 `0%` 或大于 `100%` 效用以应对极端战况 |
| **Targeted Normalization** | 目标值归一化 | 指定提供满效用的最佳理想目标值（如最佳射程），按测量值与理想值的绝对偏差向两侧衰减效用 |
| **Morphological Operations** | 形态学运算（算子） | 借用自图像处理、结合每个采样点及其空间邻域结果来提取区域形状、边界与纵深特征的后处理操作 |
| **Erosion / Dilation / Gradient** | 腐蚀 / 膨胀 / 梯度 | 收缩有效点群剔除危险边缘（腐蚀）、扩张有效点群（膨胀）、以及提取点群内外边界轮廓（梯度）的算子 |
| **Gaussian Blur (Post-Processing)** | 高斯模糊（后处理） | 按正态分布距离权重混合邻域分数的连续值算子，用于柔化空间边界并保留次优位置以增强环境适应韧性 |

---

## 第三部分：1:1 逐段“上英下中”完整对照译文

> [!NOTE]
> **对照阅读说明**：以下内容与原书 PDF（第 1–13 页）保持 **100% 逐段、逐代码块、逐图 1:1 严格对应**，无任何缩写、合并或删减。英文原文置于引用块中，紧随其后为中文精译与工程注释。

---

### 1 Introduction ｜ 1 引言

> Spatial query systems are powerful tools when leveraged effectively, giving developers the ability to craft sophisticated, complex movement behaviors quickly and concisely, while giving agents the power to move with intelligence and respond to changes with resilience. Even so, a query system brings with it unique challenges that can make it difficult to realize its full potential. In this chapter, we cover four specific position selection issues that can manifest themselves in spatial queries: Oscillation, artificial behavior boundaries, artificial spatial boundaries, and priority inversion via normalization. By recognizing and handling these cases, we can prevent several common classes of unnatural or immersion-breaking behavior, as well as improve existing behaviors with subtle nuances that make movement feel more natural and organic.

空间查询系统（spatial query systems）一旦运用得当，便是威力强大的利器——它不仅能让开发者以敏捷、凝练的方式打造出精妙复杂的移动行为，还能赋予智能体（agents）充满智慧的走位能力以及面对环境变化时的强大适应韧性（resilience）。尽管如此，空间查询系统也伴随着诸多特有的挑战，使得开发者往往难以充分发挥它的全部潜能。在本章中，我们将深入探讨空间查询中容易暴露出的四类具体的位置选择难题：**振荡（oscillation）**、**人为行为边界（artificial behavior boundaries）**、**人为空间边界（artificial spatial boundaries）**，以及**由归一化引发的优先级倒置（priority inversion via normalization）**。通过识别并妥善处理这些情况，我们不仅能根除几类常见的生硬失真、破坏沉浸感的反常行为，还能为现有行为注入细腻的微操质感，让角色的移动显得更加自然、鲜活且富有生机。

> Note that this chapter assumes a basic understanding of spatial query systems and query-based movement behaviors. For additional information, please refer to chapters 26 and 33 in Game AI Pro, and chapter 26 in Game AI Pro 3 (Jack 13, Zielinsky 13, Johnson 17).

请注意，本章假定读者已对空间查询系统以及基于查询的移动行为具备基本的了解。如需查阅更多背景基础知识，请参阅《Game AI Pro》第 26 章与第 33 章，以及《Game AI Pro 3》第 26 章（Jack 13, Zielinsky 13, Johnson 17）。

---

### 2 Preventing Destination Oscillation and Instability ｜ 2 防止终点振荡与失稳

> Because the purpose of a spatial query is to evaluate multiple positions around the game world and return the best location for a specific behavior, it is reasonable to expect that by executing the same query again, an agent can detect if it is out of position and reposition if needed. Further, by executing the same query repeatedly, agents can automatically maintain an ideal position for their behavior as the environment changes. Most of the time, this works as expected, and allows agents to move fluidly through a space over time. If the ideal destination is ambiguously defined, however, multiple locations can compete for the highest score, resulting in a destination that oscillates or moves erratically every time the test is updated. As a result, as we re-run the query, instead of staying in an optimal location, the agent continuously changes course, moving between two or more high-scoring locations but never arriving at either.

由于空间查询的初衷是评估游戏世界中的多个候选位置，并为特定行为返回最佳地点，因此我们很自然地会期望：再次执行同一个查询，智能体就能检测出自己是否偏离了理想站位，并在必要时重新调整位置；更进一步说，只要周期性地重复执行同一查询，智能体就能在环境不断变化时自动维持适合当前行为的理想站位。在大多数情况下，这一机制确实如预期般运转良好，能让智能体随时间推移在空间中流畅地穿行游走。然而，**如果理想终点（ideal destination）的定义存在模糊性或多解性，就会有多个位置同时竞争最高分，导致每次更新测试时，选出的终点都在来回振荡（oscillates）或无规律地乱跳**。其结果便是：随着我们不断重新运行查询，智能体非但没有停留在最优位置上，反而会不停地改变航向，在两个或多个高分位置之间来回折返，却永远也抵达不了其中任何一个。

> Consider the task of creating a simple query that directs an agent to approach a target at an angle as the start of an orbiting behavior. We might start by generating a ring of points around the target, then rank them by directness using the dot product *(agent → sample position) · (agent → target)*. The locations with the smallest scores will give us the most indirect approach angle. However, the results of this query will be symmetric: Approaching from the left is just as good as approaching from the right. Which direction will our agent prioritize?

不妨设想这样一个任务：我们要编写一个简单的空间查询，引导智能体以一定偏角斜向接近目标，作为环绕走位行为（orbiting behavior）的起手阶段。我们可能会先围绕目标生成一圈环状采样点，然后利用点乘 `*(agent → sample position) · (agent → target)*`（即“智能体指向采样点的向量”与“智能体指向目标的向量”的点积）按路径的直接程度对它们进行排序。得分最小的位置对应的就是最迂回（偏角最大）的切入角度。然而，这个查询的结果将是**左右对称的**：从左侧迂回接近与从右侧迂回接近同样优秀。那么，我们的智能体究竟会优先选择哪一侧呢？

> In practice, it will prioritize neither. As the agent moves, slight changes in the angle to the target can cause the opposite side to be favored, and if the query is executed at a high enough frequency, every time we move left the right-hand side will gain value, and every time we move right the left-hand side will gain value. As the agent continuously changes its approach direction, it ultimately commits to neither and approaches the target head on. As a result, the behavior we intended to create fails to materialize entirely.

在实际运行中，它哪一侧都不会坚持。随着智能体开始移动，它与目标之间夹角的微小变化就会导致另一侧的采样点得分反超；如果该查询的执行频率足够高，那么每当我们向左迈出一步，右侧的位置就会涨分并夺走第一名；而每当我们向右迈出一步，左侧的位置又会涨分并夺回第一名。由于智能体在不停地左右切换接近方向，它最终哪一侧都没能贯彻到底，而是左右扭动着径直迎头撞向目标。结果，我们原本想要打造的绕侧切入行为彻头彻尾地落空了。

![Figure 1: Oscillation between two flanking positions on the left and right of a target cause an agent to approach the target head on while weaving back and forth.](../images/17-fig1.png)
*图 1：在目标左右两侧的两个侧翼包抄点（上方最高分 `1.00` 与下方次高分 `0.99` 交替反超）之间发生终点振荡，导致智能体在左右来回扭动（蛇皮走位）的同时，最终径直迎头冲向了目标。*

> There are several techniques we can use to reduce goal oscillation. First, if a query suffers from oscillation due to symmetry, we can eliminate it by establishing a very small preference for one side. Adding a dot product test that applies a constant score to all positions on one side of the target acts as a tiebreaker when both sides would otherwise be equal. However, symmetry is responsible for only some types of oscillation; queries with competing tests, such as “get close to the player, but stay away from other agents”, or queries with tests that are strongly affected by movement or direction, such as “prefer positions behind me” will require other approaches.

我们可以使用好几种技术来抑制目标振荡。首先，如果查询是由**对称性（symmetry）**引发的振荡，我们可以通过对其中一侧建立极微小的偏好来彻底消除它。具体来说，额外添加一项点乘测试，为目标某一侧的所有位置赋予一个微小的固定加分——当两侧得分原本不分伯仲时，这项加分就能充当打破平局的决胜项（tiebreaker）。然而，对称性只是引发振荡的部分原因；那些包含**相互竞争的测试**的查询（例如“既要靠近玩家，又要远离其他同伴智能体”），或是包含**受自身移动或朝向强烈影响的测试**的查询（例如“优先选择位于我身后的位置”），则需要采用其他解法。

> As a general-purpose solution, we can add hysteresis to the result to stabilize a fickle query. Hysteresis, or decision momentum, is the idea that once we have made a choice, we want to stick with it until we have a strong motivation to abandon it. When the top-ranking locations in a query all have similar scores, but are in wildly different locations, this will ensure that our agent ignores small fluctuations in the results and continues moving towards a goal as long as it remains one of the best locations in the query. However, there is more than one way to implement hysteresis in a query system, and each one brings with it different benefits and caveats.

作为一种通用解决方案，我们可以为查询结果引入**迟滞（hysteresis）**来稳住摇摆不定的查询。迟滞——又称**决策动量（decision momentum）**——其核心思想是：一旦我们做出了某个选择，就应当坚持下去，直到出现足够强烈的动机迫使我们放弃它为止。当一次查询中排名前列的几个位置得分全都相差无几、但空间方位却天差地别时，迟滞机制能够确保智能体忽略结果中的微小波动，只要当前目标点依然位列查询的最佳梯队之中，就继续坚定地朝它移动。不过，在空间查询系统中实现迟滞的方式不止一种，每种方式都各有其独特的优势与注意事项。

> The most basic approach is to simply add a low-weighted distance test that prioritizes locations near our current destination (the previous winning location), creating a preference to keep moving towards the same general area. This method has two primary advantages: The size of this area can be tuned to give the agent more freedom to reposition locally while still maintaining overall global stability, and secondly, because it can add bias over an area, it works well in queries where the local optimal position can drift over time (for example, maintaining a position relative to a moving player). However, since this method implements hysteresis as simply another test, we are unable to precisely control the actual amount of bias. For example, if we have three tests, each with a weight of 1.0, the winning sample position can have a value anywhere between 1.0 (highest utility in one test, lowest in the other two) and 3.0 (highest utility in all tests), depending on the state of the world when the test was executed. If we then add a destination bias test with a weight of 0.1, our current destination will receive a variable amount of decision momentum: 10% score bonus in the former case, but only 3% in the latter.

最基础的做法是直接添加一项**低权重的距离测试**，优先青睐靠近当前移动终点（即上一次查询的获胜位置）的采样点，从而营造出一种“继续朝同一片大致区域移动”的偏好。这种方法有两个主要优点：第一，我们可以自由调整这片偏置区域的大小，在维持宏观全局稳定性的同时，赋予智能体在局部范围内灵活微调站位的自由度；第二，由于它是在一片区域上施加偏置，因此在**局部最优位置会随时间平滑漂移**的查询中表现极佳（例如，相对于不断移动的玩家维持某个伴随站位）。然而，正因为这种方法仅仅是把迟滞实现成了另一项普通测试，**我们无法精确控制它实际施加的偏置比例**。举个例子：假设查询中有三项测试，每项权重均为 `1.0`，那么取决于执行测试时的世界状态，获胜采样点的总得分可能落在 `1.0`（在一项测试中拿到最高效用，而在另外两项中拿到最低效用）到 `3.0`（在所有三项测试中均拿到最高效用）之间的任何数值上。此时如果我们添加一项权重为 `0.1` 的终点偏置测试，当前终点获得的决策动量就是浮动不定的：在前一种情况下能获得 **10%** 的分数加成，而在后一种情况下却只剩下区区 **3%**（`0.1 / 3.0`）。

> A more consistent method is to implement hysteresis explicitly, comparing the fitness of our current destination against the new winning position in the query. To do this, we must modify our query to re-insert our current destination into the generated set of sample positions in order to recalculate its score when the query is executed. We then compare its updated score against the score of the winning position. If the top-ranking location is better than our current destination by more than some threshold (say, 10%), we abandon our current destination and update it with the new highest scoring position, otherwise we discard the results, keeping our current destination. Compared to score biasing methods, which allow the destination to move freely within a localized area, hysteresis tends to create “sticky” destinations that resist any repositioning at all. This has the benefit of strong stability, and works especially well for queries that evaluate fixed locations such as pre-generated cover points, but the tradeoff is that we may hold on to stale, suboptimal positions if the hysteresis threshold is too high. Additionally, for queries where generated points may change position frequently, it is poorly suited to removing asymmetric oscillation: In our toy example, if the player moving towards us causes our current destination to lose enough value to be replaced by a new winner, it isn’t certain which side the agent will pick; instead of eliminating oscillation, we’ve only reduced its frequency by discarding the results of some of the query updates.

一种表现更一致的做法是**显式地实现迟滞机制（explicit hysteresis）**，直接拿当前终点的适应度（fitness）与本次查询新选出的获胜位置正面比对。为此，我们必须改造查询流程：**在生成候选采样点集时，将当前正在前往的终点重新插入采样点集中，以便在每次执行查询时按最新局势重算它的得分**。随后，我们将它更新后的得分与本次查询第一名位置的得分进行比较。只有当排名第一的新位置比当前终点高出某个设定阈值（比如 **10%**）以上时，我们才放弃当前终点，将其更新为新的最高分位置；否则我们直接丢弃本次查询结果，继续保持当前终点不变。与允许终点在局部区域内自由微调的分数偏置法相比，显式迟滞往往会制造出“**粘滞（sticky）**”的终点，抗拒一切位置调整。这带来了极强的稳定性优势，尤其适合评估**固定位置**（如预先生成的掩体点）的查询；但其代价是，如果迟滞阈值设得过高，智能体可能会死守着早已过时的次优位置不放。此外，对于那些生成点坐标会频繁变动的查询，显式迟滞并不擅长消除非对称振荡：回到我们前面的简化示例，如果玩家朝我们走来，导致当前终点掉分过多而被新获胜者取代，那么智能体接下来究竟会挑选哪一侧依然是不确定的——我们并没有真正消除振荡，而只是通过丢弃部分查询更新结果**降低了振荡发生的频率**而已。

![Figure 2: Oscillation mitigated by biasing points on one side of a symmetric test by 5% (left), by biasing points by their distance from the previous winning location the last time the query was executed (center), and by using hysteresis to require a new destination to be at least 20% better than our current one (right).](../images/17-fig2.png)
*图 2：三种缓解终点振荡的手段对比——（左）对对称测试一侧的采样点施加 `5%` 的固定偏置（上方升至 `1.04`，压过下方 `1.00`）；（中）按采样点与上一次查询获胜位置的距离施加区域加分偏置（阴影同心圆区域将右上侧推升至 `1.02`）；（右）使用显式迟滞机制，要求新终点（`0.99`）必须比当前重评后的旧终点（`0.83`）至少优秀 `20%`（即需超过 `0.83 × 1.20 = 0.996`）才允许切换，从而稳住当前终点。*

> Oscillation and instability are commonly occurring problems in both simple and complex query-based movement behaviors, leading to chaotic character movement and interfering with an agent’s ability to execute important behaviors reliably. Even when we identify oscillation in a behavior, eliminating it is not always straightforward: The techniques described above are each effective at preventing a specific type of instability, but none will work in all cases. Used appropriately, however, they are indispensable tools that give us the means to express high quality, elegant behavior that would otherwise be unachievable.

无论是简单的还是复杂的基于查询的移动行为，振荡与失稳都是屡见不鲜的顽疾；它们会导致角色走位混乱不堪，严重干扰智能体可靠地执行关键战术行为。即便我们已经定位到了某项行为中的振荡现象，想要彻底根除它也往往并非易事：上文介绍的几种技术各自擅长防范特定类型的失稳，但没有任何一种是包治百病的银弹。不过，只要因地制宜地恰当选用，它们就是不可或缺的利器，能帮助我们呈现出原本根本无法企及的高水准、优雅自然的走位表现。

---

### 3 Adding and Removing Tests at Runtime ｜ 3 在运行期动态启用与移除测试

> When creating a spatial query, our workflow is focused on how to best balance a group of tests that measure different aspects of a position to accurately determine the utility of different locations with respect to a specific goal: Finding suitable cover, surrounding a target, retreating from danger and so on. As the environment changes, the utility of a specific location increases or decreases accordingly. While robust and responsive, it limits us to a single definition of fitness for a specific goal: We will always find the same type of cover, settle into the same type of formation, retreat to the same type of safe spot. In this section, we will see how enabling and disabling tests at runtime allows a single query to switch between two or more definitions of fitness dynamically, how we can manipulate test weight to blend between these states seamlessly, and how to use increasing levels of indirection to manage the blend transitions themselves.

在编写空间查询时，我们的常规工作流主要聚焦于：如何巧妙地平衡一组衡量位置不同维度特征的测试，从而针对某个特定目标（例如寻找合适掩体、包围目标、撤离危险区等）精准判定各个地点的效用（utility）。随着环境变化，特定地点的效用也会相应升降。这套机制虽然稳健且响应迅速，但它也将我们限制在了“**单一目标只能对应单一适应度定义**”的框架里：我们永远只会找同一种类型的掩体、摆出同一种类型的阵型、撤往同一种类型的安全点。在本节中，我们将看到：如何在运行期动态启用与禁用测试，从而让**单个查询**能够在两套甚至多套适应度定义之间动态切换；如何通过操控测试权重在这些状态之间实现无缝平滑混合（blend）；以及如何利用逐层递进的**间接层（levels of indirection）**来优雅地管理混合过渡过程本身。

#### 3.1 Controlling Test Weight with Test Utility ｜ 3.1 用测试效用控制测试权重

> Let’s start with a hypothetical movement behavior for a group of low-level enemies designed to encourage a fast-paced, active playstyle: When the player is actively moving around the scene, they should spread out around the level, giving the player easy targets to pick off one by one. However, when the player lingers too long in one area, they should close in, descending on the location aggressively to punish idling. It does this with two separate queries, one that prefers locations away from other agents of the same type, and another that prefers locations near the player.

让我们从一群低阶杂兵的假想移动行为入手——该设计旨在鼓励玩家采取快节奏、积极游走的战斗风格：当玩家在场景中积极跑动时，这群敌人应当在关卡各处分散开来，成为方便玩家逐个点杀的活靶子；然而，一旦玩家在某片区域逗留太久，它们就应当迅速合围逼近，凶猛地扑向该位置以惩罚原地挂机（idling）行为。最初，这一逻辑是通过**两个独立的空间查询**实现的：一个查询偏好远离同类型其他敌人的位置，另一个查询则额外偏好靠近玩家的位置。

> Traditionally, we would implement these as separate branches in a behavior tree, using a decorator condition to determine which behavior to run. Expressed as code, it might read something like the following:

按照传统做法，我们会把这两个查询实现为行为树（behavior tree）中的两个独立分支，并用一个装饰器条件（decorator condition）来决定当前该运行哪一个分支。如果用代码表达，它看起来大概如下所示：

```python
# 传统行为树装饰器硬切换逻辑：脱离静止状态未满 5 秒则围剿，否则散开
if time_since_player_stopped_idling < 5.0:
  moveToSwarmPlayer()
else:
  moveToSpreadOut()
```

> In this example, the decorator condition causes agents to give up chasing a moving player after a short while, but the boundary condition is easily visible to players: Enemies begin swarming instantly after even the slightest pause, but give up entirely if the player can continue running for exactly five seconds. Without increasing the complexity of the behavior tree, how can we make this transition look more natural?

在这个例子中，装饰器条件会让智能体在追逐移动玩家一小段时间后放弃追击，但**这道生硬的边界条件在玩家眼里简直一目了然**：哪怕玩家只是稍微停顿一瞬间，所有敌人就会立刻一拥而上；而只要玩家能咬牙连续奔跑满整整 5 秒钟，所有敌人又会瞬间彻底放弃围剿。在不增加行为树结构复杂度的前提下，我们该如何让这种行为过渡看起来更自然呢？

> To begin, let’s move the transition logic out of the behavior tree entirely, and into the query itself. If the only difference between our two query behaviors is that one has an additional test that prefers locations near the player, then by enabling or disabling this test at runtime we could author a single common query that activates this test only when it is relevant. In doing so, we can simplify our behavior tree to a single node that simply updates our position. We can accomplish this by assigning the distance test a measure of utility tied to the current movement goal, and multiply the test’s weight by this value. When it set to zero, a test has no utility and is disabled, while setting it to 1.0 enables the test, applying its full weight to the query:

第一步，让我们把过渡逻辑从行为树中彻底剥离出来，下沉到空间查询自身内部。既然这两个查询行为之间的唯一区别，仅仅是其中一个多了一项“偏好靠近玩家位置”的测试，那么只要能在运行期动态启用或禁用这项测试，我们就可以只编写**一个通用的单一查询**，仅在该测试与当前局势相关时才激活它。这样一来，我们的行为树就能简化为仅仅负责更新走位终点的单个节点。具体实现方式是：为这项玩家距离测试赋予一个与当前移动目标挂钩的**效用度量（measure of utility）**，并将该测试的权重乘以这个效用值。当效用值设为 `0` 时，该测试没有任何效用，等效于被禁用；而将其设为 `1.0` 时则会启用该测试，将其完整权重施加到查询之中：

```python
# 将分支切换转化为单一查询内“接近玩家测试”的动态重要性（效用乘数）
if time_since_player_stopped_idling < 5.0:
  approachPlayerTestImportance = 1.0  # 满权重激活靠近玩家测试（表现为围剿）
else:
  approachPlayerTestImportance = 0.0  # 权重归零禁用该测试（仅剩排斥同伴测试，表现为散开）
```

> By calculating this value in advance and assigning our test’s weight to this external variable (for example, via a blackboard key in the behavior tree), we can create queries that activate a test only when it is relevant, changing their behavior dynamically in response to the environment. We can now start to improve our behavior by changing the transition logic to be a bit more forgiving:

通过预先计算好这个数值，并将查询测试的权重绑定到这个外部变量上（例如通过行为树中的黑板键 Blackboard Key 传入），我们就能构建出“仅在相关时激活特定测试、随环境变化动态改变自身行为”的空间查询。现在，我们可以着手改进过渡逻辑，让它的触发条件变得更宽容、更平滑一些：

```python
# 引入双边时间迟滞缓冲：持续跑动超过 5 秒才解除围剿，持续静止超过 5 秒才触发围剿
if time_since_player_stopped_idling > 5.0:
  approachPlayerTestImportance = 0.0
elif time_since_player_stopped_moving > 5.0:
  approachPlayerTestImportance = 1.0
```

> This is a good start. Now the player must remain still for several seconds before enemies begin to swarm, and must remain in motion for the same amount of time to get relief. Short bursts of movement and small pauses will both be ignored, adding some degree of stability to the transition between behaviors.

这是一个很好的开端。现在，玩家必须原地静止好几秒钟，敌人才会开始合围；同样地，玩家也必须持续保持移动相同的时间才能摆脱围剿。无论是短促的突然挪动还是微小的停顿都会被忽略掉，从而为两种行为之间的切换增添了一定程度的稳定性。

#### 3.2 Discrete Utility vs Continuous Utility ｜ 3.2 离散效用与连续效用

> Now that we can use test utility to change query behavior on the fly, we can continue to improve the quality of the transition by replacing the abrupt events that enable or disable the test with a continuous measure of utility that increases or decreases the test weight based on our confidence that the player is idling or in motion. One way to estimate this is to take a rolling average of the player’s current velocity, then compare the length of this vector against the player’s maximum speed. When the player is moving in a straight line, this value will approach 1.0, but when the player is stopped, moving erratically, or spinning in circles, this value will decrease and approach zero. Now, instead of a query that can toggle between the two different behaviors, we now can seamlessly fade between them by setting our test weight to this value, adjusting the relative strength of one or the other to match to the player’s perceived level of activity. In our example, the longer a player idles, the stronger the swarm behavior will become, and the longer a player moves, the stronger the scattering behavior will become.

既然我们已经能够利用测试效用在运行期即时改变查询行为，接下来就可以进一步提升过渡品质：用一种**连续的效用度量（continuous measure of utility）**去取代原先那种非开即关的突兀切换事件，根据我们对“玩家究竟是在挂机还是在移动”的**置信度（confidence）**，连续地调高或调低测试权重。估算这一置信度的一种巧妙方法是：计算**玩家当前速度向量的滑动平均值（rolling average of the player's current velocity）**，然后将该平均向量的模长与玩家的最大速率进行比较。当玩家沿直线全速奔跑时，该比值会趋近于 `1.0`；而当玩家停下脚步、杂乱无章地来回乱晃、或是在原地打转画圈时，该向量模长就会下降并趋近于 `0`（*译注：因为相反方向的速度向量在滑动窗口内相互抵消了；用于控制围剿测试时取 `1.0 - 该比值` 即可*）。如此一来，我们的查询不再是在两种截然不同的行为之间生硬切换，而是通过将测试权重关联到这一连续数值，在两种行为之间实现**无缝的淡入淡出（seamlessly fade）**——根据感知到的玩家活跃程度，动态调节两种倾向的相对强弱。在我们的例子中，玩家原地逗留得越久，敌人的合围倾向就越强烈；玩家持续跑动得越久，敌人的分散倾向就越占主导。

#### 3.3 Tuning Results with Response Curves ｜ 3.3 利用响应曲线精调过渡效果

> While our behavior is far more natural and responsive than when we started, it can still be improved further. As we control a test’s final score by multiplying it by a weight, and control a test’s weight by multiplying it by a measure of test utility, and control test’s utility by multiplying it by a measure of confidence such as a rolling average, so can we control the measure of confidence by multiplying it with a response curve.

虽然此时的角色行为已经比最初自然、灵敏太多了，但它依然还有百尺竿头更进一步的空间。正如我们通过乘以“权重”来控制测试的最终得分、通过乘以“测试效用”来控制测试的权重、又通过关联“滑动平均值等置信度指标”来控制测试效用一样，我们同样可以通过**作用一条响应曲线（response curve）**来进一步塑形和控制这个置信度指标。

> Similar to how easing functions are used in animation to express different types of natural movement, adjusting the rate at which we blend in and out of different query behaviors lets us fine tune how our agents react to a changing environment. For example, by applying a sigmoid to the results, we can create a sticky or magnetic transition, where a test is slowly pulled away from zero or full utility, then quickly snaps to the other extreme. For our swarm behavior, we might want to use a cubic curve to adjust the leniency of the behavior, keeping enemies docile until the player stays in the same spot for a long time, while also quickly abandoning the swarm behavior once the player begins moving again.

这就好比动画系统中利用缓动函数（easing functions）来表现不同质感的自然运动一样，调整我们在不同查询行为之间混入与混出（blend in and out）的变化速率，能让我们精细入微地调校智能体对环境变化的反应方式。举例来说，对置信度结果应用一条 **Sigmoid（S 型）曲线**，我们可以创造出一种带有“粘滞感”或“磁吸感（magnetic）”的过渡效果：测试效用起初只会缓慢地脱离零效用或满效用状态，一旦越过临界区便迅速吸附到另一端极值。而对于我们前面的围剿行为，我们或许会想使用一条**三次曲线（cubic curve）**来调节该机制的宽容度（leniency）：在玩家于同一地点逗留相当长一段时间之前，让敌人们一直保持温顺克制；而一旦玩家重新开始移动，又让敌人们迅速放弃合围行为。

> In this way, we can continue adding indirection indefinitely to control an agent’s behavior at increasingly higher levels of abstraction. For example, if we wanted our enemies to behave more aggressively later in the game, there is no reason why we can’t use multiple response curves to produce different levels of difficulty. We might then add yet another response curve to continuously tune the level of aggression at every point in the game. We can also continue expanding indirection laterally, creating queries with more than one utility-weighted test to encode increasingly broad or abstract goals like “travel with player” or “apply pressure”, allowing us to create much more powerful and expressive behaviors than would be possible with fixed test weights.

沿着这一思路，我们可以不受限制地继续向上叠加**间接层（indirection）**，在越来越高的抽象层级上掌控智能体的行为。例如，如果我们希望敌人在游戏后期表现得更具侵略性，完全可以使用多条不同的响应曲线来生成不同的难度档位；随后甚至还可以再套上一条响应曲线，在游戏进程的每一个时间节点上连续不断地平滑调校敌人的侵略性水平。与此同时，我们还可以**横向（laterally）**扩展这种间接控制机制——构建包含多项由效用加权驱动的测试的复合查询，用以编码诸如“与玩家同行推进（travel with player）”或“施加战术压迫（apply pressure）”这样更宏大、更抽象的高层目标，从而打造出远比固定测试权重强大得多、表现力丰富得多的智能行为。

---

### 4 Selecting the Appropriate Test Normalization Method ｜ 4 选择恰当的测试归一化方法

> Spatial query systems generally process a request in the following order: First, sample points are generated to evaluate. Next, for each test in the query, each item is scored, the results of the test are normalized, and then each result is multiplied by a test weight. Finally, for each position, the query calculates the sum of weighted scores from each test, sorts the results and returns the highest-ranking location.

空间查询系统通常按照如下顺序处理一次查询请求：首先，生成一组待评估的候选采样点；接着，针对查询中的每一项测试，依次为每个采样点打分、将该测试的所有结果进行**归一化（normalized）**，再将归一化后的每个结果乘以该测试的权重；最后，系统为每个位置汇总各项测试的加权得分总和，对结果进行排序，并返回排名最高的位置。

> While test normalization is necessary to compare the relative importance of different aspects of a position, *how* we normalize is just as important as performing normalization itself. The normalization method we choose defines how our original measurements should be transformed into a degree of fitness, and by changing the method, we can change the definition. Should a specific value decrease in fitness if better candidates appear? Is there a minimum, ideal, or maximum level of fitness? By aligning the normalization method with the purpose of the test, we can ensure our test results match our intent.

虽说为了横向比较一个位置不同维度特征的相对重要性，测试归一化是必不可少的步骤，但我们**如何（*how*）进行归一化**，其重要性丝毫不亚于执行归一化本身。我们所选用的归一化方法，直接定义了应当如何将原始物理测量值转化为“适应度（degree of fitness）”；换一种归一化方法，适应度的定义也随之改变。当场上出现更优秀的候选点时，原本某个具体测量值的适应度是否应该随之贬值？这项特征究竟是否存在适应度的下限、理想最优值或是上限？唯有让归一化方法与测试的真实意图严格对齐，我们才能确保测试结果真正符合我们的设计初衷。

#### 4.1 Relative Normalization ｜ 4.1 相对归一化

> Relative normalization is the easiest method to implement as it requires no domain knowledge about the data it receives. Test values are simply shifted and scaled such that the lowest-ranking sample position is assigned zero utility (0.0), while the highest-ranking position is given full utility (1.0). This is the default method to apply when we don’t have a specific value or range of values in mind that represents a good or ideal result, and only want to express the subjective idea that larger values are better than smaller ones (or vice versa). However, as a consequence of this definition, as the range of values becomes larger the influence of a specific quantity diminishes.

**相对归一化（relative normalization）**是最容易实现的方法，因为它对所接收的数据不需要任何游戏领域先验知识（domain knowledge）。它只是简单地对当次测试分值进行平移与缩放，使得排名最低的采样点被赋予零效用（`0.0`），而排名最高的位置被赋予满效用（`1.0`）。当我们脑海中并没有一个明确代表“合格”或“理想结果”的具体数值或数值区间，仅仅想表达“数值越大越好（或越小越好）”这种主观偏好时，相对归一化便是默认首选方法。然而，这种定义也带来了一个必然的副作用：**随着当次采样数据极值跨度的扩大，某个特定绝对数值的影响力会被稀释削弱**。

> For example, say we have a ranged attacker that wants to position itself to have line of sight to its enemies, while also staying out of their attack range. Further, to prioritize safety, we would like the amount of danger at a particular location to reflect the number of enemies able to attack the agent at that position. With relative normalization, the most dangerous location will thus always be ranked “100% dangerous”, while less dangerous locations will receive a lower value. In practice, this means that when only one enemy is present, the area around it will be 100% dangerous, but when the attack range of multiple enemies overlap, the overlapping areas are technically the most dangerous location, and positions in attack range of only one enemy become relatively less dangerous by comparison. As seen in Figure 3, when two enemies overlap, positions in range of only one enemy are considered 50% dangerous, and when three enemies overlap, positions that once had a danger rating of 100% are now (relatively speaking) only 33% dangerous in the current environment.

举个例子：假设我们有一名远程攻击型智能体，它希望选一个既能对敌人拥有视线（line of sight，简称 LoS）、又能保持在敌人攻击范围之外的位置。此外，为了优先保障自身安全，我们希望某个特定位置的危险程度能够反映“在该位置上能攻击到智能体的敌人数量”。在相对归一化机制下，全场最危险的位置永远会被评定为“**100% 危险**”，而没那么危险的位置则会分到较低的比值。落到实际战局中，这意味着：当场上只有 **1 名**敌人时，它周围的攻击范围就是 `100%` 危险；可一旦**多名敌人的攻击范围发生重叠**，重叠区域在数值上就成了全场最危险的地点，相比之下，那些仅仅处于单名敌人攻击范围内的位置就显得“没那么危险”了。正如图 3 所示：当两名敌人的射程重叠时，仅处于单名敌人射程内的位置只会被视为 **50% 危险**；而当三名敌人的射程重叠时，那些曾经危险度高达 `100%` 的位置，在当前环境下（相对而言）竟然只剩下 **33% 危险**了！

> As a result, the perceived importance of an absolute value can diminish suddenly and unexpectedly as conditions changes, affecting the behavior of the query itself in turn. In our example, once three enemies gather in the same location, the importance of having line of sight to the target outweighs the danger of being in attack range of a single enemy, resulting in a ranged agent that correctly keeps its distance from isolated targets, but is happy to approach enemies when they cluster together.

这样一来，某个绝对物理量的感知重要性就会随着战况变化而突然发生意料之外的缩水，进而扭曲整个查询的行为表现。在我们的例子中（*译注：参看图 3 第一行，视线测试权重 `+1.0`，射程危险测试权重 `-2.0`*），一旦有三名敌人聚拢在同一处，拥有目标视线的重要性（`+1.0`）就会彻底压过踏入单名敌人攻击范围的危险扣分（`-2.0 × 1/3 = -0.67`，净总分变为 `+0.33`）——最终造就出一个滑稽的反常现象：**这名远程智能体在面对落单目标时懂得谨慎保持安全距离，可一旦敌人们抱成一团，它反而乐呵呵地主动贴上去送死！**

#### 4.2 Clamped Normalization ｜ 4.2 钳制归一化

> Clamped normalization defines the best and worst values possible for a test; anything beyond these ranges will be clamped to zero or 100% utility. For example, if we are looking for nearby cover positions, but all available cover is far away, then a distance test should return low scores for all positions to reflect that not even the closest among them are effective at satisfying our goal of being close to the agent. By using clamped normalization with a range of 0 to 20 meters, a query with two nearby cover positions at one and two meters away will assign them 95% and 90% utility, respectively, while one with two distant cover positions at 19 and 20 meters away will be assigned 5% and 0% utility. In this way, where relative normalization is a subjective measure of quality, by specifying in advance the desired best and worst case for a test we can ensure that the strength of a sample position’s score is objective and grounded to a concrete definition of utility.

**钳制归一化（clamped normalization）**为一项测试明确规定了可能出现的最佳值与最差值边界；任何超出该区间范围的数据都会被截断钳制（clamped）为 `0%` 或 `100%` 效用。举个例子：假设我们正在寻找附近的掩体位置，但当前场上所有可用掩体都在很远的地方，那么距离测试理应为所有候选点都返回低分，以如实反映“哪怕其中最近的那个掩体，也无法有效满足靠近智能体这一目标”。通过使用区间设为 `0` 到 `20` 米的钳制归一化，当周围 `1` 米和 `2` 米处有两个近处掩体时，查询会分别赋予它们 **95%** 和 **90%** 的效用；而当只有 `19` 米和 `20` 米外的两个远处掩体时，它们就只会分到 **5%** 和 **0%** 的效用。通过这种方式——如果说相对归一化是一种主观的品质衡量，那么预先为测试指明期望的最佳与最差基准，就能确保采样点的得分强度是**客观的（objective）**，并且牢牢扎根于具体的物理效用定义之上。

> The caveat to this method is that determining a suitable range requires domain knowledge about the game, and even when tuned carefully may still not return viable results in all cases. In our example above, because all values outside this range will be treated equally (either zero or 100% utility), a cover point 21 meters away will appear just as desirable as one that is 100 meters away. If we add a new encounter where enemies stream in from the distance before entering cover, all cover points in the encounter area may appear to be equally valid, causing agents to attempt to take cover in seemingly random locations around the stage.

使用这种方法的注意事项在于：确定一个恰当的数值区间需要具备针对该游戏的领域知识，而且即便经过悉心调校，也未必能在所有战况下都返回合理的结果。在上面的掩体例子中，由于落在该区间以外的所有数值都会被一视同仁（统统钳制为 `0%` 或 `100%` 效用），一个位于 **21 米**外的掩体点，在系统看来竟然与一个位于 **100 米**外的掩体点具有完全相同的吸引力（均为 `0%` 效用）。倘若我们在关卡中新增了一场遭遇战，让敌人们先从远方源源不断地涌入战场再去寻找掩体，那么交战区内的所有掩体点在距离测试上可能全都得分为零、看起来同等有效——结果导致智能体们在场地各处看似毫无章法地随机挑掩体乱跑。

#### 4.3 Unclamped Normalization ｜ 4.3 非钳制归一化

> Like clamped normalization, unclamped normalization defines values of zero and full utility, but does not restrict the utility of positions that exceed these limits. As a result, not only will a specific value always return the same amount of utility, its utility can be less than 0% or greater than 100%. This is especially useful when we want to allow a test to exert more influence than usual over the query results to respond to rare or extreme conditions.

与钳制归一化类似，**非钳制归一化（unclamped normalization）**同样定义了对应零效用与满效用的基准数值，但**不会对超出这些界限的位置效用加以封顶限制**。其结果是：不仅任意特定的测量值永远会返回恒定一致的客观效用，而且当数值超界时，其效用还可以低于 `0%` 或高于 `100%`。当我们希望允许某项测试在面对罕见或极端战况时对查询结果施加比平时更强的决定性话语权，这种特性就显得尤为实用。

> In our example, by using unclamped normalization we can express the idea that staying out of attack range of an enemy is always twice as important as having line of sight, but if a position can be attacked by more than one enemy, it is even more important to avoid that location. Further, this importance should grow without limit as the number of enemies in range increases to reflect the greater danger of the position.

回到我们之前的远程兵示例：使用非钳制归一化，我们就能精准表达出这样的战术意图——“避开单名敌人的攻击范围（`-2.0`），永远比拥有视线（`+1.0`）重要两倍；而如果某个位置会同时遭到不止一名敌人的攻击，避开该位置的重要性就会进一步倍增”。不仅如此，随着射程覆盖该点的敌人数量增加，这种规避重要性还会**无上限地持续增长**（1 名敌人扣 `-2.0`、2 名扣 `-4.0`、3 名扣 `-6.0`……），从而如实反映该位置愈发险恶的危险程度。

![Figure 3: Comparison of different normalization methods, and their effect on a location’s final test score relative to other tests. Each query has a line-of-sight test with a weight of 1.0, and an enemy attack range test with a weight of -2.0. The normalization method used changes the perceived importance of a particular level of danger relative to the importance of maintaining line of sight. From top to bottom: Relative normalization, clamped normalization, unclamped normalization, and targeted normalization.](../images/17-fig3.png)
*图 3：不同归一化方法及其对位置最终加权得分（相对于其他测试）影响的直观对比。每个查询都包含一项权重为 `1.0` 的视线测试（`LoS`），以及一项权重为 `-2.0` 的敌人攻击范围暴露测试（`attack exposure`）。所选用的归一化方法改变了特定危险等级相对于维持视线重要性的感知权重。从上到下依次为：**相对归一化（relative）**（3 敌重叠时 1 敌暴露仅扣 `-2.0 × 1/3`，被 `LoS` 反超）、**钳制归一化（clamped）**（在 2 敌 `-4.0` 处封顶，3 敌不再增加扣分）、**非钳制归一化（unclamped）**（随敌数线性增长至 `-6.0` 无上限）、以及**目标值归一化（targeted）**（以 `2` 为峰值 `-4.0`，两侧 `1` 与 `3` 对称衰减为 `-2.0`）。*

#### 4.4 Targeted Normalization ｜ 4.4 目标值归一化

> Targeted normalization defines an ideal value for a test that provides maximum utility, scaling the utility of locations based on the absolute difference between a location’s score and this optimal target. For example, if an agent’s ideal attack range is thirty meters, we can use targeted normalization to decrease the utility of areas both closer and farther than this distance from the target. This can also be combined with clamped normalization, if we want to specify a maximum distance from the ideal value at which the utility should drop to zero.

**目标值归一化（targeted normalization）**为测试定义一个能够提供最大效用的**理想目标值（ideal value）**，并根据候选位置的原始分值与该最优目标值之间的**绝对差值**来按比例缩放其效用。例如，如果某智能体的理想交战射程是 `30` 米，我们就可以利用目标值归一化，让距离目标比 `30` 米更近以及比 `30` 米更远的区域效用双双递减。如果我们还希望指定一个偏离理想值的最大容忍距离、使得超出该偏差后效用直接跌至零，也可以将目标值归一化与钳制归一化结合使用。

---

### 5 Recovering Spatial Information Via Post Processing ｜ 5 通过后处理恢复空间结构信息

> In any query system, each location is examined in isolation; each test measures the quantity of some particular quality without any knowledge about other locations in the query. For concepts that are inherently spatial, such as visibility, the lack of knowledge about neighboring positions causes us to lose information about the structure of the environment such as the size of a hiding spot or the distance to an exposed area. Without this awareness, a query is unable to recognize positions inappropriate for the intended behavior, such as hiding locations that are too small, or are not deep enough in cover and only hide the agent’s center, leaving half of its body exposed (Isla 09).

在任何常规空间查询系统中，每个候选位置都是被**孤立地（in isolation）**检视的：每一项测试都只顾测量当前点某项特定属性的数值，对查询中其他采样点的情况一无所知。然而，对于像“可见性（visibility）”这样本质上具有空间延展属性的概念而言，对相邻位置缺乏了解会导致我们丢失有关环境空间结构的关键信息——例如一处藏身点的面积大小，或是当前点距离暴露区域的远近。由于缺乏这种空间结构感知力，查询系统便无法识别出那些实际上并不适合预期行为的位置：比如面积过于狭小的藏身处，或是掩体纵深太浅、仅仅遮住了智能体的中心点却让它半边身子都露在外面的伪掩体点（Isla 09）。

> Once our set of sample positions has been scored, however, we can use the location of each result to recover these spatial features from the environment, allowing us to produce a more realistic evaluation of a position and even to test for entirely new concepts.

不过，一旦候选采样点集完成了初步打分，我们就可以利用每个结果点的空间坐标，从环境中重新找回这些空间结构特征——这不仅能让我们对候选位置做出更贴合实际的评估，甚至还能用来检测以前根本无法表达的全新空间概念。

> To recover this spatial information, let us borrow techniques from image processing, applying morphological operations such as blur, erosion, dilation, and gradient to find rough area boundaries and the distance from those boundaries, then manipulate those discovered features. The basic premise is simple: We first gather the set of results from a test, then we apply a morphological operation against it, looking at each position and its neighbors to compute a transformed score. Finally, we apply the results of the operation back to the original test set, overwriting it.

为了恢复这些空间信息，让我们向**图像处理（image processing）**领域借取灵感：应用诸如**模糊（blur）**、**腐蚀（erosion）**、**膨胀（dilation）**与**梯度（gradient）**等**形态学运算（morphological operations）**，去探测大致的区域边界以及各点到边界的距离，进而对提取出的这些空间特征加以操控。其基本原理非常直观：首先，收集某项测试产出的结果集；接着，对该结果集执行形态学运算——遍历每个位置及其周围邻居，计算出一个变换后的新分值；最后，将运算结果写回原测试结果集并覆盖原值。

> The first and most basic operation is **erosion**: shrinking the size of a valid group of positions, so that potentially inappropriate locations near the edge of the group are removed from consideration. To apply this to a pass/fail test, such as a visibility raycast, we discard any successful position in the result set if there is at least one failed neighbor within a specified range. When complete, only locations that were completely surrounded by positions that passed the test will remain. As an alternative example, if we want to avoid a collision volume that applies poison damage to agents inside, after filtering out positions inside the volume itself we might use this operation to create a safe buffer zone around it by eroding away locations that are outside the volume, but close enough to the boundary to be dangerous if the agent were to overshoot its destination.

第一种也是最基础的运算是**腐蚀（erosion）**：收缩有效位置群组的范围，从而将靠近群组边缘那些潜在不合适的位置从候选名单中剔除。若将其应用于二值“通过/失败（pass/fail）”类测试（例如可见性射线检测），规则非常简单：对于结果集中任何一个原本通过测试的位置，只要在指定半径范围（`range`）内**存在至少一个未通过测试的邻居**，我们就将该位置丢弃（判为未通过）。当腐蚀运算完成时，只有那些四周完全被同样通过测试的点所包围的纵深位置才会保留下来。再举一个不同场景的例子：假设我们想避开一个会对内部智能体施加毒雾伤害的碰撞体积（collision volume），在先过滤掉位于毒雾体积内部的采样点之后，我们便可以利用腐蚀运算在毒雾外围开辟出一圈**安全缓冲带（safe buffer zone）**——把那些虽然位于毒雾体积之外、但离边界太近以至于智能体一旦移动冲过头（overshoot）就会陷入危险的位置统统腐蚀剔除掉。

**Listing 1** Pseudocode implementation of the erosion operator over the results of a test.  
**代码清单 1**：在测试结果集上执行腐蚀（Erosion）算子的伪代码实现。

```python
# 形态学腐蚀后处理：仅保留指定半径 range 内所有邻居均通过测试的内部纵深点
def postProcess(results, range):
  processedResults = results.copy()
  for index, result in enumerate(results):
    for other in results:
      # 若邻居在指定空间半径范围内，只要有一个邻居 failed，当前点即被腐蚀为 False
      if (result.pos - other.pos).length() <= range:
        processedResults[index].passed = \
          processedResults[index].passed and other.passed

  return processedResults
```

> **Dilation** works in reverse, converting a failed item to a passing one if any of its neighbors in range have also passed the test filter. This expands the size of a group of positions, making it useful as a complementary operation.

**膨胀（dilation）**的运作方式则刚好相反：对于一个原本未通过测试的采样点，只要在它指定半径范围内的邻居中**有任何一个通过了测试过滤**，就将该失败点转化为通过状态。这会向外扩张有效位置群组的面积，使其成为一个非常实用的互补算子。

> **The gradient** is the intersection of erosion and dilation. We apply both operations to the test set, and keep only those positions which were added by dilation or removed by erosion. This leaves us with points that define the border of the original area, helping us perform tasks such as exploring the frontier of a heatmap, or restricting wildlife to the beach and shallows surrounding a lake.

**梯度（gradient）**是腐蚀与膨胀的组合交界运算（*译注：原文表述为“intersection”，但紧接着给出了精确算法定义——从集合论严格来说即膨胀集与腐蚀集的差集 `Dilation \ Erosion`*）。我们对测试结果集同时执行膨胀与腐蚀这两种操作，并且**仅保留那些“被膨胀操作新增进来的位置”或“被腐蚀操作剔除掉的位置”**。这样留给我们的，就是勾勒出原始区域**边界轮廓（border）**的那一圈采样点，能帮助我们轻松完成诸如“探索热力图的前沿交界带（frontier of a heatmap）”，或是“将野生动物的活动范围精准限制在湖泊四周的沙滩与浅水区”之类的任务。

> Finally—but arguably most useful—is **the blur** operation. By blending the score of a position with its neighbors, we soften the edges of the area defined by a group of points, creating a smooth transition from desirable to undesirable areas. Not only does this encourage agents to move more definitively inside an area instead of holding positions at the boundary, it allows suboptimal positions to remain in the set but with reduced utility, allowing the agent to adapt resiliently to poor environmental conditions. A small hiding spot might be undesirable in most cases, but when nothing else is available an agent would still be able to perform a best-effort attempt.

最后一种——但毫不夸张地说也是最实用的一种——是**模糊（blur）**运算。通过将每个位置的得分与其周围邻居的得分进行混合，我们柔化了由点群所界定的区域边缘，在理想区域与不理想区域之间营造出平滑的过渡梯度。这不仅能鼓励智能体更果断地往区域内部纵深走位、而不是卡在危险的边缘地带驻留，更重要的是：**它允许那些次优位置（suboptimal positions）继续保留在候选集中，只是赋予它们较低的效用分，从而让智能体在面对恶劣环境条件时依然具备极强的适应韧性**。一处狭小的藏身点在绝大多数情况下或许并不理想，但当周围实在无处可躲时，智能体依然能够退而求其次，做出尽最大努力（best-effort）的隐蔽尝试。

> Blur differs from the previous tests in that it is not a binary operation and treats results as continuous values. To implement it, we weight the contribution of each point in range proportionally by their distance to the target point, then calculate a final blurred score as a fraction of the total possible contribution. The following is a pseudocode implementation of a Gaussian blur that performs this operation:

模糊算子与前面几种运算的区别在于：它不是二值布尔运算，而是将测试结果视为**连续数值（continuous values）**来处理。在具体实现时，我们按照范围内每个邻居点到目标点的距离远近，按比例对各点的分数贡献进行加权，随后计算加权得分占总权重可能贡献的比值（即归一化加权平均值），作为最终模糊化后的得分。下面是执行这一操作的**高斯模糊（Gaussian blur）**伪代码实现：

**Listing 2** Pseudocode implementation of a gaussian blur operator over the results of a test.  
**代码清单 2**：在测试结果集上执行高斯模糊（Gaussian Blur）算子的伪代码实现。

```python
# 形态学高斯模糊后处理：按正态分布距离权重混合邻域内的连续得分
def postProcess(results, range):
  processedResults = results.copy()
  for index, result in enumerate(results):
    # 译注：原书此处变量名写作 weightedScores，下方累加写作 totalWeightedScore；
    # 实际工程编码时应统一命名为 totalWeightedScore = 0.0
    weightedScores = 0.0
    totalWeight = 0.0
    for other in results:
      if (result.pos - other.pos).length() <= range:
        weight = gaussian_pdf(result.pos, other.pos, range)
        totalWeight += weight
        totalWeightedScore += weight * other.score

    # 归一化加权平均，防止边缘采样点稀疏导致总分偏低
    processedResults[index].score = totalWeightedScore / totalWeight

  return processedResults

// Normal distribution probability density function
// 正态分布（高斯分布）概率密度函数：以目标点 m 为均值中心、range 为标准差 s
def gaussian_pdf(x, m, s):
  return exp(-0.5 * pow(((x - m).length() / s), 2)) * (1 / (sqrt(2 * PI) * s))
```

> Adding a post process operation to a spatial query exposes new spatial information, allowing us to add new types of subtlety and robustness to movement behaviors. However, we can go even further, chaining them together and applying multiple operations to a test in sequence. Following erosion with a gradient operation on a visibility test can produce a shrunken border representing all locations that are solidly hidden, but able to move into a location with line of sight easily—for example, when developing a procedural spawning system that should place new enemies not only out of view, but also where they can quickly engage the player. Following dilation with blur can produce buffer zones with a smooth falloff, giving agents the flexibility to position themselves closer to dangerous areas when no other suitable position is available.

为空间查询加入一道后处理运算能够揭示出全新的空间结构信息，让我们得以赋予移动行为前所未有的细腻度与鲁棒性。但我们完全可以更进一步——**将多个形态学算子串联（chaining）起来，对同一项测试按顺序连续施加多道后处理操作**！举例来说，在可见性测试结果上**先执行腐蚀（erosion）、紧接着再执行梯度（gradient）运算**，就能生成一条向掩体内部收缩了一圈的内侧边界——它精准代表了所有“**本身严密隐藏在视野盲区内，但只需迈出一步就能轻松跨入拥有玩家视线位置**”的黄金战术点；比如在开发程序化刷怪系统（procedural spawning system）时，利用这一组合算子就能把新刷出的敌人既安置在玩家视野之外避免凭空刷脸穿帮，又能确保它们刷出后能立刻快速接敌参战！又如，**先执行膨胀（dilation）、再紧跟一道模糊（blur）运算**，就能在危险区外围生成带有平滑衰减过渡（smooth falloff）的软性缓冲带，让智能体在周围实在没有其他合适落脚点时，也能灵活地略微靠近危险区边缘站位。

> Finally, we can apply morphological operations at different scopes to gain additional flexibility over how spatial areas are manipulated. The examples above operate on a single test, but are also powerful when executed over the results of a subset of tests in a query, or over the final results of the entire query, acting as a global post-processing step.

最后，我们还可以在**不同的作用域（different scopes）**上应用形态学运算，从而在操控空间区域时获得更大的灵活性。上文所举的例子都是针对**单项测试**独立运作的；但如果我们将其作用于查询中**某几个测试构成的子集结果**之上，或者将其作为一道**全局后处理步骤（global post-processing step）**直接作用于整个查询汇总后的最终总分之上，它同样能发挥出极为强大的威力。

![Figure 4: Post-processing operators applied to the results of a visibility test that scores locations hidden from the player. From left to right: Original data, post processing with erosion, dilation, gradient, and Gaussian blur operations.](../images/17-fig4.png)
*图 4：将不同形态学后处理算子应用于一项可见性测试（黑色圆点代表被障碍物遮挡、躲开左侧玩家视锥的高分隐蔽位置）的效果对比。从左到右依次为：**原始数据（Original data）**、**腐蚀（Erosion，收缩剔除视锥边缘的浅表暴露点）**、**膨胀（Dilation，向外扩张隐蔽区）**、**梯度（Gradient，提取视线明暗交界轮廓带）**，以及**高斯模糊（Gaussian blur，柔化边缘形成从边缘浅灰到纵深纯黑的平滑连续过渡）**。*

#### 5.1 Performance and Optimization ｜ 5.1 性能与优化

> In order to identify all points in range of each sample point in the query, the naïve implementations in Listings 1 and 2 execute in O(n²) time, and as a result will be too slow to use in practice for all but the smallest queries. For a production-ready implementation, it is necessary to minimize this lookup time by first placing the test results a spatial partitioning data structure such as a quadtree or octree, then perform nearest neighbor search over the partitioned space. Even for queries that span large areas, by taking this step the cost of performing a post processing operation can be reduced to a small fraction of the total execution time.

为了找出查询中每个采样点周围指定半径内的所有邻近点，代码清单 1 与代码清单 2 中的朴素双重循环实现需要耗费 $O(n^2)$ 的时间复杂度；因此除了规模极小的微型查询外，直接照搬这种朴素写法在实际游戏运行中都会慢得无法接受。要想达到可投入正式生产环境的工业级标准（production-ready implementation），必须最大限度地压缩这一邻域查找耗时：**首先将测试结果点集插入四叉树（quadtree）或八叉树（octree）等空间划分数据结构（spatial partitioning data structure）中，然后再在划分好的空间索引上执行最近邻范围搜索（nearest neighbor search）**。只要加上这一步优化，哪怕面对跨越广阔区域的巨型空间查询，执行形态学后处理运算的 CPU 开销也能被压缩到整次查询总执行时间中微不足道的一小部分。

---

### 6 Conclusion ｜ 6 结语

> A query is more than a collection of tests. Every component, from test weights to normalization to result selection plays an important part in producing rich, nuanced movement behavior, and by knowing when to adjust each piece we can leverage the full expressive power a query system provides. In this article, we learned how to prevent goal instability with hysteresis, blend between multiple query behaviors using test utility, ensure that our test scores are weighted correctly by selecting different normalization methods, and extract additional spatial information from tests to make decisions based on the shape of the results using post processing operators. In this way, by tuning individual components to ensure that the results reflect our intentions, we can make finicky behaviors reliable, good results even better, and put complex, sophisticated behaviors within practical reach.

一个空间查询绝非仅仅是一堆测试的简单拼凑。从测试权重、归一化方式到最终的结果遴选，管线中的每一个组件都在塑造丰富、细腻的走位行为过程中扮演着至关重要的角色；唯有懂得何时该调校哪一块拼图，我们才能真正释放出空间查询系统所蕴藏的全部表现力。在本文中，我们学习了：如何利用**迟滞（hysteresis）**防止目标终点失稳抖动；如何借助**测试效用（test utility）**在多种查询行为之间平滑混合；如何通过选用恰当的**归一化方法（normalization methods）**确保各项测试得分获得正确无误的权重比例；以及如何使用**形态学后处理算子（post processing operators）**从孤立测试中提炼出额外的空间拓扑信息，从而基于结果区域的几何形态做出明智决策。循此之道，通过精细调校每一个独立环节以使查询结果精准映射我们的设计意图，我们便能让原本娇气易碎的行为变得稳健可靠，让优秀的表现更臻完美，并让种种复杂精妙的高阶 AI 战术行为真正触手可及。

---

### 7 References ｜ 7 参考文献

> - **[Isla 09]** Isla, D., Dill, K., Champandard, A. 2009. Lay of the Land: Smarter AI Through Influence Maps. GDC 2009.（GDC 2009 经典演讲《洞察地形：利用影响力图打造更聪明的 AI》，探讨了空间拓扑与孤立点掩体评估局限）
> - **[Jack 13]** Jack, M. 2013. Tactical Position Selection: An Architecture and Query Language. In *Game AI Pro*, ed. Steve Rabin, 337-359. CRC Press.（《Game AI Pro》第 26 章：Matthew Jack 详解 CryEngine 战术选点系统 TPS 的架构与查询语言）
> - **[Johnson 17]** Johnson, E. 2017. Guide to Effective Autogenerated Spatial Queries. In *Game AI Pro 3*, ed. Steve Rabin, 309-325. CRC Press.（《Game AI Pro 3》第 26 章：本文作者 Eric Johnson 撰写的《高效自动生成空间查询指南》）
> - **[Zielinsky 13]** Zielinski, M. 2013. Asking the Environment Smart Questions. In *Game AI Pro*, ed. Steve Rabin, 423-431. CRC Press.（《Game AI Pro》第 33 章：Mieszko Zielinski 详解向环境提出聪明问题的空间查询设计思想，即 Unreal Engine EQS 的核心理念前身）
