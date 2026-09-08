# 第三批新增游戏代码审查报告

> **审查日期**：2026-09-09
> **审查范围**：commit `3497ecb` 新增的 17 款游戏（`src/games/` 目录）
> **审查方法**：3 名审查者并行逐款 Read 完整源码，按 6 维度交叉审查
> **参考范本**：`breakout-game.vue`、`pacman-game.vue`、`GameShell.vue`、`useGameAudio.ts`、`useAnimationLoop.ts`、`main.css`
> **详细分报告**：[review-batch1-puzzle.md](./review-batch1-puzzle.md)、[review-batch2-casual.md](./review-batch2-casual.md)、[review-batch3-action.md](./review-batch3-action.md)

---

## 一、审查概述

### 1.1 审查范围（17 款游戏）

| 分类 | 游戏 | 文件 |
|------|------|------|
| 益智 | 数织 | `nonogram-game.vue` |
| 益智 | 点灯 | `lights-out-game.vue` |
| 益智 | 数字滑块 | `fifteen-puzzle.vue` |
| 益智 | 猜单词 | `wordle-game.vue` |
| 益智 | 猜数字 1A2B | `bulls-cows-game.vue` |
| 棋牌 | 井字棋 | `tic-tac-toe.vue` |
| 休闲 | 西蒙记忆 | `simon-game.vue` |
| 休闲 | 打字游戏 | `typing-game.vue` |
| 休闲 | 钓鱼 | `fishing-game.vue` |
| 休闲 | 汉堡叠叠乐 | `burger-game.vue` |
| 休闲 | 垃圾分类 | `garbage-sort-game.vue` |
| 休闲 | 接金币 | `coin-catch-game.vue` |
| 休闲 | 叠叠乐 | `stack-game.vue` |
| 休闲 | 跳房子 | `hopscotch-game.vue` |
| 动作 | 忍者跳跃 | `ninja-jump-game.vue` |
| 动作 | 躲避陨石 | `asteroid-dodge-game.vue` |
| 动作 | 涂鸦跳跃 | `doodle-jump-game.vue` |

### 1.2 总体统计

| 严重程度 | 数量 | 说明 |
|----------|------|------|
| 🔴 严重 | **11** | 6 类独立问题，涉及 8 个文件 |
| 🟡 中等 | **34** | 含 2 个跨游戏共性问题 |
| 🟢 轻微 | **44** | 代码质量、UX、约定对齐等 |
| **合计** | **89** | |

### 1.3 总体评价一览

| # | 游戏 | 评价 | 🔴 | 🟡 | 🟢 |
|---|------|------|-----|-----|-----|
| 1 | 数织 | ⚠️ 有小问题 | 0 | 2 | 3 |
| 2 | 点灯 | ⚠️ 有小问题 | 0 | 1 | 3 |
| 3 | 数字滑块 | ⚠️ 有小问题 | 0 | 2 | 2 |
| 4 | 猜单词 | ⚠️ 有小问题 | 0 | 2 | 2 |
| 5 | 猜数字 | ⚠️ 有小问题 | 0 | 2 | 2 |
| 6 | 井字棋 | ❌ 有严重问题 | 1 | 1 | 2 |
| 7 | 西蒙记忆 | ❌ 有严重问题 | 2 | 3 | 3 |
| 8 | 打字游戏 | ❌ 有严重问题 | 2 | 2 | 3 |
| 9 | 钓鱼 | ❌ 有严重问题 | 2 | 3 | 3 |
| 10 | 汉堡叠叠乐 | ❌ 有严重问题 | 1 | 3 | 3 |
| 11 | 垃圾分类 | ❌ 有严重问题 | 1 | 2 | 3 |
| 12 | 接金币 | ❌ 有严重问题 | 1 | 1 | 3 |
| 13 | 叠叠乐 | ⚠️ 有小问题 | 0 | 2 | 3 |
| 14 | 跳房子 | ❌ 有严重问题 | 1 | 2 | 2 |
| 15 | 忍者跳跃 | ⚠️ 有小问题 | 0 | 1 | 3 |
| 16 | 躲避陨石 | ⚠️ 有小问题 | 0 | 3 | 2 |
| 17 | 涂鸦跳跃 | ⚠️ 有小问题 | 0 | 1 | 2 |

> **8 款有严重问题，9 款有小问题，0 款完全通过。** 所有 🔴 严重 Bug 已在本次审查中直接修复（见第三节）。

---

## 二、逐款游戏审查结果

### 2.1 数织（nonogram-game.vue）— ⚠️ 有小问题

核心逻辑正确，关卡生成与胜负判定无误。

**🟡 中等**
- **M1** 触屏标记模式（`markMode`）变量已定义但模板中无切换按钮，说明文字承诺的功能不可用（~L72, L210）
- **M2** 行/列提示每次 `draw()` 都重新计算未缓存，图案固定无需重算（~L257-258）

**🟢 轻微**
- 切换关卡下拉框后画布未重绘，idle 遮罩下残留旧关卡网格（~L424）
- 关卡 2（10x10）图案底行全空，心形不完整（~L44）
- 无 TypeScript 类型标注（全文件）

---

### 2.2 点灯（lights-out-game.vue）— ⚠️ 有小问题

核心逻辑正确，关卡生成保证可解。

**🟡 中等**
- **M1** 随机打乱算法仅防止连续重复点击，允许 A→B→A 抵消，困难难度（25 次随机点击）可能退化为仅需 1-2 步的极简单关（~L73-89）

**🟢 轻微**
- 无撤销（Undo）功能
- 最佳步数按难度分别存储，但切换难度时无过渡提示
- 无 TypeScript 类型标注

---

### 2.3 数字滑块（fifteen-puzzle.vue）— ⚠️ 有小问题

核心逻辑正确，打乱算法保证可解。

**🟡 中等**
- **M1** 胜利波纹动画的 `requestAnimationFrame` 未取消，重启/卸载后最多继续运行 600ms 做无用重绘（~L151-158, L280-282）
- **M2** 打乱后若恰好已解，修复移动取 `nbrs[0]`（固定上方）而非随机（~L100-105）

**🟢 轻微**
- HUD 最佳纪录仅显示步数，不显示用时（info 面板显示两者）
- 无 TypeScript 类型标注

---

### 2.4 猜单词（wordle-game.vue）— ⚠️ 有小问题

核心逻辑正确，字母评估算法（两轮法处理重复字母）无误。

**🟡 中等**
- **M1** 消息提示 `setTimeout` 未追踪/取消（2 处），连续快速触发时消息被提前清除，组件卸载后仍触发（~L115-118, L126-129）
- **M2** localStorage key 使用 `stats` 后缀（`h5g:wordle-game-stats`），偏离 `h5g:<id>-best` 约定（~L14）

**🟢 轻微**
- 词库仅 50 个单词，重复游玩时答案容易重复（~L20-30）
- 无 TypeScript 类型标注

---

### 2.5 猜数字 1A2B（bulls-cows-game.vue）— ⚠️ 有小问题

核心逻辑正确，答案生成（Fisher-Yates + 首位非零校验）和 A/B 评估无误。

**🟡 中等**
- **M1** 消息提示 `setTimeout` 未追踪/取消（3 处），同 Wordle M1（~L111-114, L123-126, L168-171）
- **M2** `drawKeyRow` 函数定义在 `draw()` 内部，每次重绘创建新闭包（~L335-357）

**🟢 轻微**
- 无难度选择，固定 4 位 / 8 次机会
- 无 TypeScript 类型标注

---

### 2.6 井字棋（tic-tac-toe.vue）— ❌ 有严重问题 ✅ 已修复

Minimax AI 算法实现正确且不可击败。

**🔴 严重（已修复）**
- **S1** AI 落子 `setTimeout`（400ms）未追踪/取消。玩家在 AI 思考期间点"再来一局"后，旧定时器触发时 `currentPlayer` 已重置为 'X'，`placePiece()` 不检查状态，导致 **AI 替玩家下 X**。组件卸载后也泄漏。`onBeforeUnmount` 中"无定时器需要清理"的注释是错误的。（~L178-184, L375-377）
  - **修复**：新增 `aiTimer` 变量管理定时器，`start()` 和 `onBeforeUnmount` 中 `clearTimeout`，`placePiece()` 入口加 `status !== 'running'` 守卫。

**🟡 中等**
- localStorage key 使用 `score` 后缀，偏离约定（~L13）

**🟢 轻微**
- `checkWinner` 中解构变量命名 `[a, c, d]` 跳过 b，令人困惑（~L71）
- 无 TypeScript 类型标注

---

### 2.7 西蒙记忆（simon-game.vue）— ❌ 有严重问题 ✅ 已修复

**🔴 严重（已修复）**
- **S1** 重启不重置状态（系统性问题，见 4.1）：`start()` 仅在 over/idle 时 `fullReset()`，showing/input 状态下点重开不重置，sequence 残留导致混乱（~L108-113）
  - **修复**：新增 `restart()` 函数先 `fullReset()` 再 `start()`，模板 `@restart` 绑定改为 `restart`。
- **S2** 玩家完成本轮输入后有 600ms 过渡窗口，期间 `status` 仍为 'input' 但 `playerIndex === sequence.length`，点击任意按钮时 `sequence[playerIndex]` 为 `undefined`，**任意点击都判定错误并 Game Over**（~L177-187）
  - **修复**：`pressButton()` 入口加守卫 `if (playerIndex >= sequence.length) return`。

**🟡 中等**
- 自建独立 `AudioContext` 合成音高，未复用 `useGameAudio` 单例，违反项目音效约定（~L57-78）
- 按钮释放 `setTimeout`（200ms）未追踪/清理（~L172-175）
- `nextRound` 延迟 `setTimeout`（600ms）未追踪（~L185-187）

**🟢 轻微**
- 无键盘操作支持（仅鼠标/触摸）
- 无暂停功能（`show-pause="false"`）
- 无 TypeScript 类型标注

---

### 2.8 打字游戏（typing-game.vue）— ❌ 有严重问题 ✅ 已修复

**🔴 严重（已修复）**
- **S1** 重启不重置状态（系统性问题，见 4.1）：running/paused 状态下点重开不 `fullReset()`，words/score/lives/combo 残留（~L70-77）
  - **修复**：`restart()` 中 `cancelAnimationFrame` 后加 `fullReset()`。
- **S2** 暂停后无法用键盘恢复：`onKeyDown` 开头 `status !== 'running'` 早返回拦截了 paused 状态下的 Escape 和空格，键盘用户暂停后只能用鼠标点继续（~L287-307）
  - **修复**：将 Escape 暂停/恢复逻辑移到早返回之前；早返回分支中增加 paused 状态下空格恢复的处理。

**🟡 中等**
- 无触屏/移动端支持，手机上无法输入字母，游戏完全不可玩
- accent 色 `#22d3ee` 与已有游戏（shootemup/bubble-shooter/flappy-people）重复

**🟢 轻微**
- 单词生成重叠检测基准点 `y=0` 而非实际生成位置 `y=-20`，语义不清晰
- 无 TypeScript 类型标注
- dt 上限 50ms 而非约定的 100ms（与范本 breakout 一致，可接受）

---

### 2.9 钓鱼（fishing-game.vue）— ❌ 有严重问题 ✅ 已修复

**本批最严重的可玩性功能缺陷。**

**🔴 严重（已修复）**
- **S1** 点击"开始游戏"后开始遮罩立即重现，**游戏从第一步就无法正常进入**。`start()` 在 `fullReset()` 后显式将 `status` 设为 `'idle'`，而 overlay 条件是 `status === 'idle' && score === 0`，遮罩立刻重现并阻断 canvas 交互。反复点击还导致**多个 rAF 循环堆叠**，鱼群和计时速度翻倍。（~L87-94, L557）
  - **修复**：新增 `gameStarted` ref，overlay 条件增加 `&& !gameStarted`，`start()` 中设 `gameStarted = true`，`fullReset()` 中重置为 `false`。
- **S2** 重启不重置状态（系统性问题，见 4.1）：casting/sinking/reeling 状态下点重开不重置（~L87-94）
  - **修复**：`restart()` 中加 `fullReset()`。

**🟡 中等**
- `castHook` 抛竿动画 `setTimeout`（300ms）未追踪（~L121-123）
- 状态 `idle` 语义过载：同时表示"游戏未开始"和"两竿之间等待抛竿"，导致 overlay 条件不得不叠加 `score === 0` 来区分（这也是 S1 的根源）
- accent 色 `#0ea5e9` 与 air-hockey 重复

**🟢 轻微**
- `onKeyDown` 中 start 条件含死代码：`'idle'` 分支永远不会被命中（前面已拦截）
- 无暂停功能（60 秒限时游戏无法暂停）
- 无 TypeScript 类型标注

---

### 2.10 汉堡叠叠乐（burger-game.vue）— ❌ 有严重问题 ✅ 已修复

**🔴 严重（已修复）**
- **S1** 重启不重置状态（系统性问题，见 4.1）：moving/dropping/levelup 状态下点重开不重置，stack/current/combo 残留（~L86-94）
  - **修复**：`restart()` 中加 `fullReset()`。

**🟡 中等**
- `failBurger` 恢复 `setTimeout`（500ms）未追踪（~L173-177）
- 干扰食材安全通过 `setTimeout`（300ms）未追踪（~L240-244）
- accent 色 `#f97316` 与 bomberman/racer 重复

**🟢 轻微**
- 无暂停功能
- `feedback.value` 永不清空（仅靠 timer 控制显示）
- 无 TypeScript 类型标注

---

### 2.11 垃圾分类（garbage-sort-game.vue）— ❌ 有严重问题 ✅ 已修复

**🔴 严重（已修复）**
- **S1** 重启不重置状态（系统性问题，见 4.1）：running/feedback 状态下点重开不重置，currentItem/sortedCount/itemTimeLimit 残留（~L102-110）
  - **修复**：`restart()` 中加 `fullReset()`。

**🟡 中等**
- accent 色 `#84cc16` 与 fruit-ninja 重复
- 无暂停功能（60 秒限时 + 单件限时，无法暂停）

**🟢 轻微**
- `binRects` 每帧在 `draw()` 中重新计算并写入模块级变量，垃圾桶位置是静态的
- 总计时（毫秒）与单件计时（帧计数）单位混用在同一函数
- 无 TypeScript 类型标注

---

### 2.12 接金币（coin-catch-game.vue）— ❌ 有严重问题 ✅ 已修复

**🔴 严重（已修复）**
- **S1** 重启不重置状态（系统性问题，见 4.1）：running/paused 状态下点重开不重置，items/score/lives 残留（~L82-89）
  - **修复**：`restart()` 中加 `fullReset()`。

**🟡 中等**
- 时钟道具会降低游戏难度：难度公式基于 `60 - timeLeft`，时钟加时后 `timeLeft > 60` 导致下落速度和生成频率**反而比开局更慢**，奖励道具变成降难度（~L173-174）

**🟢 轻微**
- 掉落物数组无上限保护（实际风险低）
- `popupText.value` 永不清空
- 无 TypeScript 类型标注

---

### 2.13 叠叠乐（stack-game.vue）— ⚠️ 有小问题

**🟡 中等**
- HUD 标"层数"但完美对齐得 6 分（含 +5 奖励），`score ≠ 实际层数`，标签有误导性（~L346, L103）
- 键盘无法暂停：空格键在 running 时用于 drop，无独立暂停键（与躲避陨石/涂鸦跳跃不一致）

**🟢 轻微**
- `lighten()` 是空实现（直接返回 hex），方块顶部高光渐变无效果（~L288-291）
- 完全落空时方块直接消失，无掉落动画
- 粒子系统无数量上限（风险极低）

---

### 2.14 跳房子（hopscotch-game.vue）— ❌ 有严重问题 ✅ 已修复

**🔴 严重（已修复）**
- **S1** 空格键在双格行触发即时游戏结束：`onGlobalKey` 中空格调用 `tryJump('center')`，但双格行只有 `left`/`right` 两个格子，`find(c => c.lane === 'center')` 返回 `undefined`，直接进入 `gameOver()` 分支。**键盘玩家在双格行按空格 = 秒死**，触屏不受影响。（~L353-362, L150-208）
  - **修复**：`tryJump` 中当 `side === 'center'` 且目标为双格行时，比较角色当前位置到左右两格的距离，自动选择更近的格子落地。

**🟡 中等**
- 金币 +50 分使速度公式 `1.6 + score * 0.012` 骤增 0.6，金币变相成为惩罚（玩家可能刻意避开金币）（~L194-196）
- 键盘无法暂停（同叠叠乐）

**🟢 轻微**
- `tryJump` 目标选择可能选中已部分越过命中线的行
- 角色白色圆形身体被 emoji 完全覆盖，属无效绘制
- 无 TypeScript 类型标注

---

### 2.15 忍者跳跃（ninja-jump-game.vue）— ⚠️ 有小问题

**🟡 中等**
- 键盘无法暂停（同叠叠乐/跳房子）

**🟢 轻微**
- 金币收集中 `score.value += 50` 为冗余代码：`update()` 每帧执行 `score = Math.floor(height / 10)`，`height += 500` 已等价于 +50 分，该赋值下一帧被覆盖（~L233-234）
- 尖刺碰撞检测在跳跃中完全跳过，可能导致"穿墙"错觉（设计意图，但建议在说明中明确）
- `side` 变量三态混用（left/right/jumping），可读性欠佳

---

### 2.16 躲避陨石（asteroid-dodge-game.vue）— ⚠️ 有小问题

**🟡 中等**
- 存活得分 `Math.floor(dt * 0.5)` 在 60fps 下恒为 0，且帧率越低得分越高——与"存活越久分数越高"设计相悖（~L333）
- 慢动作 `timeScale` 只减速陨石移动，不影响生成计时器、道具下落、难度递增，导致慢动作期间陨石堆积（~L226, L244-256）
- 大陨石分裂时小陨石在原点生成且初速度向下，接近飞船时可能 1-2 帧内碰撞（~L117-133）

**🟢 轻微**
- `useBomb()` 不重置 spawnTimer，清屏后立即生成新陨石，喘息空间极短
- 飞船尾焰使用 `Math.random()` 每帧重绘，高刷新率屏幕上可能过于细碎

---

### 2.17 涂鸦跳跃（doodle-jump-game.vue）— ⚠️ 有小问题

**🟡 中等**
- 无终端速度上限，低帧率高下落速度时 `prevBottom` 估算可能穿透平台（~L233-266）

**🟢 轻微**
- 易碎平台断裂后仍保留在数组中直到滚出屏幕，每次 update/draw 需遍历无效平台
- 螺旋桨动画使用 `Date.now()` 而非游戏内时间，暂停时仍在旋转（画面不刷新所以不可见，但不够规范）

---

## 三、已修复的严重 Bug 列表

所有 🔴 严重 Bug 已在本次审查中直接修复，修复后 `pnpm typecheck` + `pnpm lint` + `pnpm build` 全部通过。

| # | 文件 | 问题 | 修复方式 |
|---|------|------|----------|
| 1 | `tic-tac-toe.vue` | AI 定时器未管理，重启后错误落子 | 新增 `aiTimer` 变量，`start()`/`onBeforeUnmount` 中 `clearTimeout`，`placePiece()` 加状态守卫 |
| 2 | `simon-game.vue` | 重启不重置状态 | 新增 `restart()` 先 `fullReset()` 再 `start()` |
| 3 | `simon-game.vue` | 过渡窗口误触即 Game Over | `pressButton()` 入口加 `playerIndex >= sequence.length` 守卫 |
| 4 | `typing-game.vue` | 重启不重置状态 | `restart()` 中加 `fullReset()` |
| 5 | `typing-game.vue` | 暂停后键盘无法恢复 | Escape 逻辑移到早返回之前，paused 状态下空格可恢复 |
| 6 | `fishing-game.vue` | **游戏无法进入**（遮罩重现 + rAF 堆叠） | 新增 `gameStarted` ref，overlay 条件增加 `&& !gameStarted` |
| 7 | `fishing-game.vue` | 重启不重置状态 | `restart()` 中加 `fullReset()` |
| 8 | `burger-game.vue` | 重启不重置状态 | `restart()` 中加 `fullReset()` |
| 9 | `garbage-sort-game.vue` | 重启不重置状态 | `restart()` 中加 `fullReset()` |
| 10 | `coin-catch-game.vue` | 重启不重置状态 | `restart()` 中加 `fullReset()` |
| 11 | `hopscotch-game.vue` | 空格键双格行秒死 | `tryJump` 中 center + 双格行时自动选更近的格子 |

---

## 四、跨游戏共性问题总结

### 4.1 🔴→✅ 系统性：游戏进行中点击"重开"不重置状态（已修复）

**涉及游戏**：simon、typing、fishing、burger、garbage-sort、coin-catch（共 6 款）

**根因**：所有游戏的 `start()` 函数均只在 `status === 'over' || 'idle'`（部分含 `'won'`）时调用 `fullReset()`。而 GameShell 的 `show-restart` 绑定为 `status !== 'idle'`，重开按钮在游戏进行中始终可见。用户在 running/paused/showing/input 等状态点重开时，`fullReset()` 被跳过，分数/生命/对象数组全部残留。

**修复**：统一在 `restart()` 中先 `cancelAnimationFrame(raf)` + `fullReset()` 再启动。

**遗留**：批次 3 的 5 款游戏（stack/hopscotch/ninja/asteroid/doodle）存在类似问题但仅在 **paused** 状态下触发（从 running 状态重启正常），被评为 🟡 中等，本次未自动修复。建议后续统一处理。

### 4.2 🟡 setTimeout 未追踪/清理（未修复，建议后续处理）

**涉及游戏**：wordle（2 处）、bulls-cows（3 处）、simon（2 处）、fishing（1 处）、burger（2 处）、fifteen-puzzle（rAF 1 处）

**模式**：用于消息提示自动清除、按钮释放还原、动画过渡、状态切换的 `setTimeout`/`requestAnimationFrame` 未存储 ID，无法在组件卸载或游戏重启时取消。重叠调用导致状态污染，组件销毁后回调仍执行。

**建议**：统一用模块级变量或数组管理所有定时器，在 `onBeforeUnmount` 和 `fullReset()` 中集中清理。可抽取 `useTimerManager` composable。

### 4.3 🟡 accent 色与已有游戏重复（未修复）

**涉及游戏**：typing（`#22d3ee`）、fishing（`#0ea5e9`）、burger（`#f97316`）、garbage-sort（`#84cc16`）

**说明**：4 款游戏的 accent 色与项目中已有游戏撞色。批次 3 的 stack/hopscotch/ninja 也与已有游戏撞色，但全项目范围内 accent 重复普遍存在（如 `#f472b6` 出现 4 次），说明全项目唯一性未被严格执行。建议后续建立 accent 色分配表。

### 4.4 🟢 全部 17 款均未使用 TypeScript 类型

所有 17 款游戏的 `<script setup>` 均未加 `lang="ts"`，变量隐式 any。虽然范本 `breakout-game.vue` 也未加，但项目整体是 TypeScript 工程，`GameShell.vue` 和 `useGameAudio.ts` 均有完整类型。建议后续逐步补充。

### 4.5 🟢 `roundRect` 辅助函数在多款游戏中完全重复

每款 canvas 游戏都定义了相同的 `roundRect(x, y, w, h, r)` 包装函数。建议抽取到 `src/utils/canvas.ts` 共享工具，或直接使用原生 `ctx.roundRect`（现代浏览器已支持）。

### 4.6 🟡 多款游戏缺少暂停功能

simon、fishing、burger、garbage-sort 均设置 `show-pause="false"`，无 paused 状态。对于限时类游戏（fishing 60 秒、garbage-sort 60 秒），无法暂停体验较差。回合制益智游戏（nonogram/lights-out/fifteen/wordle/bulls-cows/tic-tac-toe）不实现暂停是合理的。

---

## 五、改进建议（优先级排序）

### P0 — 已完成 ✅
- [x] 修复全部 11 个 🔴 严重 Bug
- [x] 修复后 typecheck + lint + build 全通过

### P1 — 建议尽快修复（🟡 中等中影响较大的）

| 优先级 | 问题 | 涉及游戏 | 建议 |
|--------|------|----------|------|
| P1 | setTimeout/rAF 未追踪清理 | wordle、bulls-cows、simon、fishing、burger、fifteen-puzzle | 统一定时器管理，onBeforeUnmount 集中清理 |
| P1 | paused 状态重启不重置 | stack、hopscotch、ninja、asteroid、doodle | 同 4.1 修复方案 |
| P1 | 时钟道具降低难度 | coin-catch | 难度基准改为已进行时间而非 `60 - timeLeft` |
| P1 | 存活得分 60fps 下为 0 | asteroid-dodge | 改用累加器而非 `Math.floor` |
| P1 | 慢动作效果不一致 | asteroid-dodge | timeScale 统一应用到生成/道具/难度 |
| P1 | 打字游戏无移动端支持 | typing | 增加隐藏 input 接收软键盘输入 |
| P1 | 独立 AudioContext 违反约定 | simon | 扩展 useGameAudio 支持自定义音高 |

### P2 — 计划修复（🟡 中等 + 重要 🟢）

| 问题 | 涉及游戏 |
|------|----------|
| 触屏标记模式缺失 | nonogram |
| 打乱算法可能生成过简单关卡 | lights-out |
| 胜利动画 rAF 未取消 | fifteen-puzzle |
| 金币导致速度骤增 | hopscotch |
| HUD"层数"标签与计分不一致 | stack |
| 大陨石分裂位置重叠 | asteroid-dodge |
| 高速度下平台穿透风险 | doodle-jump |
| 键盘无法暂停 | stack、hopscotch、ninja |
| accent 色重复 | typing、fishing、burger、garbage-sort |

### P3 — 后续优化（🟢 轻微）

- 全部 17 款补充 TypeScript 类型标注
- `roundRect` 抽取共享工具
- 各款代码质量细节（命名、冗余代码、注释、死代码等）
- 扩充 wordle 词库
- 增加 simon 键盘操作支持
- 建立全项目 accent 色分配表

---

## 六、项目约定对齐总评

| 约定项 | 符合情况 |
|--------|----------|
| GameShell 外壳（title/ratio/accent/instructions/show-restart） | ✅ 17/17 全部符合 |
| #hud/#info/#overlay 插槽使用 | ✅ 17/17 全部符合 |
| useGameAudio 合成音效 | ⚠️ 16/17 符合，simon 自建 AudioContext |
| DPR 适配（width*dpr + setTransform） | ✅ 所有 canvas 游戏均符合 |
| localStorage key `h5g:<id>-best` 前缀 | ⚠️ 15/17 符合，wordle 用 `-stats`、tic-tac-toe 用 `-score`（因数据结构不同，可接受） |
| 游戏 id 英文短横线命名 | ✅ 17/17 全部符合 |
| 帧率归一化 dt=delta/16.67 | ✅ 所有有循环的游戏均符合 |
| onBeforeUnmount 清理资源 | ⚠️ 大部分符合，但多款 setTimeout 未纳入清理 |
| TypeScript 类型 | ❌ 0/17（全部未加 lang="ts"） |

**总体结论**：17 款游戏在项目核心约定（GameShell、useGameAudio、DPR、localStorage、帧率归一化）上对齐度很高，主要问题集中在**生命周期管理（定时器清理）**和**状态机完整性（重启/暂停）**两个方面。所有严重 Bug 已修复，游戏可正常游玩。
