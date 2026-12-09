# StudyOS — 核心方法论与习性沉淀引擎规格（METHODOLOGY_ENGINE.md）

本文档定义 StudyOS 的核心护城河：**服务端黑盒驱动的 D-A-M-P 认知闭环状态机**、**8 大教学策略路由器**、**防伪懂与掌握度引擎**，以及**课后习性蒸馏引擎**。

---

## 1. D-A-M-P 微课堂状态机

每一节微课堂聚焦 1 个 `KnowledgeNode`，默认 5–10 轮互动，由服务端状态机严格驱动流转（不由 LLM 自由漂移）：

```mermaid
stateDiagram-v2
    [*] --> DIAGNOSE: 首次进入节点
    [*] --> ANCHOR: 已有诊断记录或复习模式
    DIAGNOSE --> ANCHOR: 发现盲区或模糊
    DIAGNOSE --> PROVE: 诊断显示已初步掌握（直接验证跳级）
    ANCHOR --> MASTER: 完成生活/兴趣锚定与核心直觉建立
    MASTER --> MASTER: 策略动态切换 / 堂内前置插补 / 费曼检验
    MASTER --> PROVE: 互动达标且通过防伪懂检验
    PROVE --> MASTER: 迁移应用失败（回炉精进）
    PROVE --> COMPLETED: 迁移应用通过 → 结算掌握度 & 蒸馏习性
```

### 硬性教学纪律（服务端代码强制执行）

1. **连续出错降维与堂内前置插补**：
   - 当 `consecutiveErrors >= 2` 时，状态机**禁止继续使用当前策略重复文字说教**；
   - 优先降维切换至 `analogy_story` 或 `contrast_boundary`；
   - 若评估判定属于前置概念缺失，设置 `inBacktrack = true`，在堂内无缝插入 1–2 轮前置补课，补完后自动将 `inBacktrack` 置回 `false` 继续原节点（并把图谱中对应前置节点标记为 `NEEDS_REVIEW`）。
2. **伪懂拦截（Anti-Pseudo-Mastery）**：
   - 学习者口头回复“懂了/明白了”或仅答对单道选择题，掌握度上限锁定在 `60`，且无法进入 `PROVE`；
   - 必须至少完成一次 `feynman_check`（用自己的话解释）或 `socratic_probe`（因果追问）且评估得分 ≥ 75，才允许进入 `PROVE` 迁移检验。
3. **分龄工作记忆负载控制**：
   - **小学模式（`CHILD`）**：每轮输出 1–2 个 block（优先 `story_card` + `tap_choice`），单块 ≤ 80 字，语言具象温暖，高频正向激励；
   - **青年模式（`TEEN` / `YOUNG_ADULT`）**：每轮输出 1–3 个 block（可组合 `explanation` / `analogy` / `formula` / `chart` + 1 个互动提问块），逻辑紧凑、直击本质。

---

## 2. 8 大教学策略路由表

| 策略代码 | 名称 | 适用触发条件 | 青年首选 Block | 小学首选 Block |
| :--- | :--- | :--- | :--- | :--- |
| `direct_explain` | 分步直讲 | 零基础首次接触结构化知识 | `explanation` + `formula` | `story_card` |
| `analogy_story` | 兴趣类比/故事 | 抽象概念、优先命中用户兴趣锚点 | `analogy` | `story_card` |
| `socratic_probe` | 苏格拉底追问 | 建立因果链条、引导自主推导 | `socratic_prompt` | `tap_choice` |
| `feynman_teachback` | 费曼反向教学 | 拦截“伪懂”、检验真实内化 | `feynman_check` | `story_card` + `feynman_check` |
| `contrast_boundary` | 相似概念对比 | 易混淆概念建立边界 | `explanation` (表格) / `analogy` | `tap_choice` |
| `counterexample_shock` | 反例冲击 | 打破错误直觉与常见误区 | `explanation` + `socratic_prompt` | `story_card` + `tap_choice` |
| `visual_chart` | 图表/可视化推导 | 数量关系、趋势与结构直观化 | `chart` / `formula` | `story_card` |
| `prerequisite_backtrack` | 堂内前置补课 | 连续出错且归因为前置知识缺失 | `explanation` + `quiz` | `story_card` + `tap_choice` |

---

## 3. 服务端 Prompt Assembly Pipeline（黑盒拼装）

每次 LLM 调用前，由服务端动态拼装 5 层上下文（绝不暴露给前端）：

1. **System Constitution**：角色边界、安全与防 Prompt 泄露守卫、严格 JSON Schema 输出约束。
2. **AgeBand & Theme Module**：根据 `LearnerProfile.ageBand` 注入对应的语气、词汇上限、互动块偏好。
3. **Learner Habit Context**：注入该学习者的 `LearnerHabitProfile`（高接受度策略、兴趣锚点如“喜欢篮球/乐高”、偏好的讲解篇幅、历史常见卡点）。
4. **D-A-M-P State & Strategy Directive**：当前所处阶段、本轮强制执行的教学策略、是否处于堂内前置补课状态。
5. **Knowledge & Session Context**：当前知识点、前后置图谱关系、本节最近对话轮次与已收集证据。

---

## 4. 掌握度与间隔复习模型（V1 轻量可解释版）

### 掌握度计算
基于该节点收集到的 `LearningEvidence` 四维加权：

$$
\text{Mastery} = 0.25 \cdot \text{Concept} + 0.30 \cdot \text{Explain} + 0.25 \cdot \text{Apply} + 0.20 \cdot \text{Transfer}
$$

- **置信度（Confidence）**：随有效证据条数增长（1 条最高 `0.45`，2 条 `0.70`，≥3 条且含 `EXPLAIN` 或 `TRANSFER` 可达 `0.90+`）。
- **达标判定**：`Mastery >= 80` 且 `Confidence >= 0.70` → 节点状态置为 `MASTERED`。

### 轻量间隔复习阶梯
节点首次 `MASTERED` 后进入复习阶梯 `reviewStage`：
- Stage 0 → `+1 天`
- Stage 1 → `+3 天`
- Stage 2 → `+7 天`
- Stage 3 → `+14 天`
- 快测通过则阶梯 +1；快测失败则退回 Stage 0 并把节点标记为 `NEEDS_REVIEW`。

---

## 5. 课后习性蒸馏（Post-Session Habit Distillation）

每节微课堂结算时，异步触发一次轻量 `FAST_MODEL` 蒸馏任务：
- **输入**：本节 `ClassroomTurn[]`、`LearningEvidence[]`、当前已有的 `LearnerHabitProfile`。
- **增量更新规则**（避免单节课推翻长期画像）：
  - 若某策略在本节直接带来显著理解提升（答错转答对、费曼高分），将其提升至 `preferredStrategies` 前列；
  - 若用户在对话中自然提及个人兴趣或某类类比效果极好，追加到 `interestAnchors`（最多保留 8 个，去重）；
  - 归纳反复出现的错因标签写入 `commonPitfalls`（最多保留 6 个）；
  - 生成一段面向用户/家长可读的 `summaryForUser`（100 字以内，温和具体）；
  - **尊重用户手动覆盖**：用户在界面手动锁定的偏好与兴趣标签存入 `userOverridesJson`，蒸馏时不可被覆盖。
