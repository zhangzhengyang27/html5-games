# 第三批游戏代码审查报告（益智类 6 款）

> 审查日期：2026-09-09
> 审查范围：`src/games/` 下 6 款益智游戏
> 参考范本：`breakout-game.vue`、`GameShell.vue`、`useGameAudio.ts`、`useAnimationLoop.ts`、`main.css`

---

## 总体评价一览

| # | 游戏 | 文件 | 评价 | 🔴严重 | 🟡中等 | 🟢轻微 |
|---|------|------|------|--------|--------|--------|
| 1 | 数织 | `nonogram-game.vue` | ⚠️有小问题 | 0 | 2 | 3 |
| 2 | 点灯 | `lights-out-game.vue` | ⚠️有小问题 | 0 | 1 | 3 |
| 3 | 数字滑块 | `fifteen-puzzle.vue` | ⚠️有小问题 | 0 | 2 | 2 |
| 4 | 猜单词 | `wordle-game.vue` | ⚠️有小问题 | 0 | 2 | 2 |
| 5 | 猜数字 1A2B | `bulls-cows-game.vue` | ⚠️有小问题 | 0 | 2 | 2 |
| 6 | 井字棋 | `tic-tac-toe.vue` | ❌有严重问题 | 1 | 1 | 2 |

**🔴 严重问题总计：1 个**（井字棋 AI 定时器未清理导致的错误落子）

---

## 1. 数织（nonogram-game.vue）

**总体评价：⚠️有小问题**

核心逻辑正确，关卡生成与胜负判定无误。主要问题是触屏标记模式缺失（代码有变量但无 UI），以及提示计算每次重绘未缓存。

### 🟡 中等

#### M1. 触屏标记模式（markMode）无 UI 入口，功能不可用
- **位置**：第 72 行定义 `markMode`，第 210 行使用；模板中无任何切换按钮
- **描述**：`markMode` 变量已定义且在 `onPointerDown` 中生效（`const doMark = isRight || markMode.value`），但模板中没有任何按钮或开关来切换它。`#info` 说明文字写着"触屏可点击下方按钮切换模式"，但该按钮不存在。触屏用户只能填色，无法标记 X。
- **修复建议**：在 HUD 或画布下方添加一个"✏️填色 / ❌标记"切换按钮，绑定 `@click="markMode = !markMode; play('click')"`，并在按钮上高亮当前模式。

#### M2. 行/列提示（clues）每次 draw 都重新计算，未缓存
- **位置**：第 257-258 行，`draw()` 内调用 `computeRowClues(lv.pattern)` / `computeColClues(lv.pattern)`
- **描述**：提示数字由固定图案（pattern）决定，游戏过程中不变。但每次点击重绘都重新遍历整个二维数组计算，10x10 关卡虽开销不大，但属于不必要的重复计算。
- **修复建议**：在 `start()` 或切换关卡时计算一次 `rowClues` / `colClues` 并存为模块级变量，`draw()` 直接引用。或用 `computed` 基于 `levelIndex` 缓存。

### 🟢 轻微

#### L1. 切换关卡下拉框后画布未重绘，idle 遮罩下残留旧关卡网格
- **位置**：第 424 行 `<select @change="play('click')">`
- **描述**：在 idle 遮罩中切换关卡时，仅播放音效，不调用 `initGrid()` 或 `draw()`。虽然遮罩覆盖了画布，但遮罩有 `backdrop-filter: blur(4px)` 和 55% 透明度，旧关卡的网格轮廓隐约可见。
- **修复建议**：`@change` 绑定一个方法，同时调用 `initGrid(); draw()`。

#### L2. 关卡 2（10x10 中等）图案底行全空，视觉上图案不完整
- **位置**：第 44 行 `[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]`
- **描述**：中等关卡图案看起来是一个心形，但第 10 行全为 0，导致心形底部缺失，图案不完整。可能是设计意图（简化版），但与"中等"定位不太匹配。
- **修复建议**：补充底部两行使心形完整，或替换为其他更有辨识度的 10x10 图案。

#### L3. 无 TypeScript 类型标注，所有变量隐式 any
- **位置**：全文件 `<script setup>` 未加 `lang="ts"`
- **描述**：`let ctx = null`、`let grid = []`、`let timer = null` 等均无类型。与 `GameShell.vue`、`useGameAudio.ts` 的 TypeScript 风格不一致（虽然 `breakout-game.vue` 范本也未加 lang="ts"，但项目整体是 TS 项目）。
- **修复建议**：添加 `lang="ts"`，为 `ctx`、`grid`、`timer` 等标注类型（`CanvasRenderingContext2D | null`、`number[][]`、`ReturnType<typeof setInterval> | null`）。

---

## 2. 点灯（lights-out-game.vue）

**总体评价：⚠️有小问题**

核心逻辑正确，关卡生成保证可解。主要问题是随机打乱算法可能导致高难度关卡实际很简单，以及缺少撤销功能。

### 🟡 中等

#### M1. 随机打乱算法未防止非连续重复点击，高难度关卡可能退化为极简单关
- **位置**：第 73-89 行 `generatePuzzle()`
- **描述**：算法用 `last` 变量仅防止**连续两次**点击同一格（`do { idx = ... } while (idx === last)`）。但允许 A→B→A 的模式，此时 A 格被切换两次等于没切换。在 5x5 共 25 格的棋盘上随机点击 25 次（困难难度），大量格子会被重复切换抵消，最终亮灯格数可能很少，导致"困难"关卡实际只需 1-2 步即可解决。
- **修复建议**：改用"从全亮状态随机选择不重复的格子集合点击"的方式生成，或在生成后校验最小步数并低于阈值时重新生成。简单方案：维护一个 `Set` 记录已点击格子，每次从未点击集合中选，直到选满 n 个或全部选完。

### 🟢 轻微

#### L1. 无撤销（Undo）功能
- **位置**：全局
- **描述**：Lights Out 类游戏常见的撤销功能未实现。误点后只能继续或重开，体验不够友好。
- **修复建议**：维护一个历史栈（`history: boolean[][][]`），每次点击前 push 当前 grid 状态，提供撤销按钮或快捷键 `Ctrl+Z`。

#### L2. 最佳步数按难度分别存储，但 HUD 仅显示当前难度，切换难度时无过渡提示
- **位置**：第 54-57 行 `bestForDiff()`，第 245 行 HUD
- **描述**：设计合理（按难度分别记录最佳），但在 idle 界面切换难度下拉框时，HUD 的"最佳"数值会立即变化，用户可能没意识到这是不同难度的记录。
- **修复建议**：在 idle 遮罩的难度选择旁标注该难度的最佳步数，或在切换时短暂高亮 HUD 变化。

#### L3. 无 TypeScript 类型标注
- **位置**：全文件
- **描述**：同数织 L3。
- **修复建议**：添加 `lang="ts"` 并标注类型。

---

## 3. 数字滑块（fifteen-puzzle.vue）

**总体评价：⚠️有小问题**

核心逻辑正确，打乱算法保证可解。主要问题是胜利动画的 requestAnimationFrame 未被取消，以及打乱后"确保非已解"的修复移动不够随机。

### 🟡 中等

#### M1. 胜利动画 requestAnimationFrame 未取消，组件销毁或重启后仍在运行
- **位置**：第 151-158 行 `finish()` 内的 `anim` 函数；第 280-282 行 `onBeforeUnmount`
- **描述**：胜利时启动一个 600ms 的 rAF 循环播放波纹高亮动画。该 rAF ID 未存储，`onBeforeUnmount` 只清理了 `timer`（setInterval），未取消此 rAF。如果用户在动画播放期间点击"再来一局"或切换页面，rAF 回调继续执行，反复调用 `draw()` 做无用重绘（最多 600ms）。组件卸载后对已脱离 DOM 的 canvas 调用 draw 虽不崩溃，但属于资源泄漏。
- **修复建议**：将 rAF ID 存为模块级变量 `let winRaf = 0`，在 `start()` 和 `onBeforeUnmount` 中调用 `cancelAnimationFrame(winRaf)`。

#### M2. 打乱后若恰好已解，修复移动取 `nbrs[0]` 而非随机
- **位置**：第 100-105 行
- **描述**：`shuffle()` 后检查 `isSolved()`，若已解则取 `neighbors(bp)[0]` 做一次交换。`neighbors()` 返回顺序固定为 [上, 下, 左, 右]，`[0]` 总是上方邻居（存在时），不够随机。
- **修复建议**：`const pick = nbrs[Math.floor(Math.random() * nbrs.length)]`。

### 🟢 轻微

#### L1. HUD 最佳纪录仅显示步数，不显示用时；info 面板显示两者
- **位置**：第 305 行 HUD `bestForSize() ? bestForSize().moves + '步' : '—'`
- **描述**：最佳纪录同时追踪步数和用时，但 HUD 只展示步数，信息密度不一致。
- **修复建议**：HUD 可显示 `步数 + 用时` 简写，或保持现状但在 info 面板已完整展示的情况下可接受。

#### L2. 无 TypeScript 类型标注
- **位置**：全文件
- **描述**：同数织 L3。
- **修复建议**：添加 `lang="ts"` 并标注类型。

---

## 4. 猜单词（wordle-game.vue）

**总体评价：⚠️有小问题**

核心逻辑正确，字母评估算法（两轮法处理重复字母）无误。主要问题是消息提示的 setTimeout 未管理，以及 localStorage key 命名偏离约定。

### 🟡 中等

#### M1. 消息提示 setTimeout 未追踪/取消，重叠调用导致消息被提前清除
- **位置**：第 115-118 行、第 126-129 行（共两处）
- **描述**：输入校验失败时设置 `message.value` 并用 `setTimeout` 1200ms 后清除。该 timeout ID 未存储。如果用户在 1200ms 内再次触发校验失败（如快速连续提交），会创建第二个 timeout，第一个 timeout 到期时会把第二个消息也清除掉，导致消息显示时间不足 1200ms。组件卸载后 timeout 仍会触发（设置已卸载组件的 ref 并调用 draw，虽不崩溃但属泄漏）。
- **修复建议**：模块级变量 `let msgTimer = 0`，每次设置消息前 `clearTimeout(msgTimer)`，在 `onBeforeUnmount` 中也 `clearTimeout(msgTimer)`。可抽取为 `showMessage(text, dur = 1200)` 工具函数消除重复代码。

#### M2. localStorage key 使用 `stats` 后缀，偏离 `h5g:<game-id>-best` 约定
- **位置**：第 14 行 `const STATS_KEY = 'h5g:wordle-game-stats'`
- **描述**：项目约定 localStorage key 格式为 `h5g:<game-id>-best`（见 breakout 的 `h5g:breakout-game-best`）。Wordle 因存储的是统计数据而非单一最佳分，使用了 `stats` 后缀，功能上合理但命名不统一。
- **修复建议**：可接受 `stats` 后缀（因数据结构确实不同），但建议在项目约定文档中明确"统计类数据可用 `-stats` 后缀"，或统一改为 `h5g:wordle-game-best` 并在 value 中用对象存储统计。

### 🟢 轻微

#### L1. 词库仅 50 个单词，重复游玩时答案容易重复
- **位置**：第 20-30 行 `WORDS` 数组
- **描述**：50 个单词对于 Wordle 类游戏偏少，频繁游玩时答案重复率高。
- **修复建议**：扩充至 200+ 常见 5 字母单词，或从独立词库文件导入。

#### L2. 无 TypeScript 类型标注
- **位置**：全文件
- **描述**：同数织 L3。
- **修复建议**：添加 `lang="ts"` 并标注类型。

---

## 5. 猜数字 1A2B（bulls-cows-game.vue）

**总体评价：⚠️有小问题**

核心逻辑正确，答案生成（Fisher-Yates + 首位非零校验）和 A/B 评估无误。主要问题与 Wordle 类似：消息 setTimeout 未管理，以及 draw 内部定义函数。

### 🟡 中等

#### M1. 消息提示 setTimeout 未追踪/取消，存在重叠与泄漏问题
- **位置**：第 111-114 行、第 123-126 行、第 168-171 行（共三处）
- **描述**：与 Wordle M1 完全相同的模式。三处校验失败（长度不足、数字重复、输入时重复数字）均使用未追踪的 setTimeout。重叠调用导致消息被提前清除，组件卸载后仍触发。
- **修复建议**：同 Wordle M1，用模块级 `msgTimer` 管理，抽取 `showMessage()` 函数。

#### M2. `drawKeyRow` 函数定义在 `draw()` 内部，每次重绘创建新闭包
- **位置**：第 335-357 行
- **描述**：`drawKeyRow` 是 `draw()` 的内部函数，每次调用 `draw()` 都会重新创建该函数闭包。虽然性能影响极小（绘制频率低），但不符合代码整洁原则。
- **修复建议**：将 `drawKeyRow` 提升为模块级函数，通过参数传入 `ctx`、`keyRects` 等依赖。

### 🟢 轻微

#### L1. 无难度选择，固定 4 位 / 8 次机会
- **位置**：全局
- **描述**：其他益智游戏（数织、点灯、滑块）都有难度/规格选择，猜数字固定为单一模式， replayability 稍弱。
- **修复建议**：可增加 3 位/4 位/5 位或 6 次/8 次/10 次的难度选项。

#### L2. 无 TypeScript 类型标注
- **位置**：全文件
- **描述**：同数织 L3。
- **修复建议**：添加 `lang="ts"` 并标注类型。

---

## 6. 井字棋（tic-tac-toe.vue）

**总体评价：❌有严重问题**

Minimax AI 算法实现正确且不可击败。但存在一个严重的定时器管理缺陷：AI 落子的 setTimeout 未被追踪和取消，在重启或组件销毁后会触发错误落子（甚至用错误的棋方落子）。

### 🔴 严重

#### S1. AI 落子 setTimeout 未追踪/取消，重启后旧定时器触发导致错误落子（可能用错误棋方）
- **位置**：第 178-184 行 `setTimeout`；第 375-377 行 `onBeforeUnmount`（注释称"无定时器需要清理"，实际有误）
- **描述**：玩家落子后若轮到 AI，通过 `setTimeout(() => { aiThinking.value = false; aiMove(); }, 400)` 延迟 400ms 落子。该 timeout ID 未存储，无法取消。存在以下问题链：

  1. **重启后错误棋方落子**：用户在 AI 思考期间（400ms 内）点击"再来一局"→ `start()` 重置 `currentPlayer.value = 'X'`、`status.value = 'running'`，但旧 timeout 仍在倒计时。400ms 后 timeout 触发 → `aiMove()` → `placePiece(move)`。`placePiece()` **不检查 game status 也不检查当前轮次**，直接用 `currentPlayer.value`（此时是 'X'）落子 → AI 替玩家下了一个 X！

  2. **游戏结束后仍落子**：若玩家在 AI 思考前的最后一步已经获胜（理论上不可能，因为玩家落子后 checkWinner 会结束游戏，不会进入 AI 分支），但在 PvP 模式下无此问题。主要风险在场景 1。

  3. **组件卸载后泄漏**：切换到其他游戏页面时，timeout 仍持有组件闭包引用，触发后调用 `placePiece()` 操作已卸载组件的 ref，属内存泄漏。

  4. **`onBeforeUnmount` 注释错误**：第 376 行写着"无定时器需要清理（setTimeout 由游戏状态控制）"，但 setTimeout 并不受游戏状态控制——它一旦设定就一定会触发，除非被 clearTimeout。

- **修复建议**：
  1. 模块级变量 `let aiTimer = 0`
  2. 设定时：`aiTimer = setTimeout(() => { ... }, 400)`
  3. `start()` 中：`if (aiTimer) { clearTimeout(aiTimer); aiTimer = 0 }`
  4. `onBeforeUnmount` 中：`if (aiTimer) clearTimeout(aiTimer)`
  5. `placePiece()` 入口增加守卫：`if (status.value !== 'running') return`
  6. 删除 `onBeforeUnmount` 中的错误注释

### 🟡 中等

#### M1. localStorage key 使用 `score` 后缀，偏离 `h5g:<game-id>-best` 约定
- **位置**：第 13 行 `const SCORE_KEY = 'h5g:tic-tac-toe-score'`
- **描述**：与 Wordle M2 类似，因存储的是累计比分而非单一最佳分，使用了 `score` 后缀。
- **修复建议**：同 Wordle M2，可接受但建议统一约定。

### 🟢 轻微

#### L1. `checkWinner` 中解构变量命名 `[a, c, d]` 令人困惑
- **位置**：第 71 行 `const [a, c, d] = line`
- **描述**：三元组用 `a, c, d` 命名（跳过了 b），不符合常规命名习惯，阅读时需要额外确认。
- **修复建议**：改为 `const [i, j, k] = line` 或 `const [p1, p2, p3] = line`。

#### L2. 无 TypeScript 类型标注
- **位置**：全文件
- **描述**：同数织 L3。Minimax 函数参数 `b: string[]`、`player: 'X' | 'O'`、`depth: number` 等有明确类型语义，标注后可提升可维护性。
- **修复建议**：添加 `lang="ts"` 并标注类型。

---

## 跨游戏共性问题

### 1. 所有 6 款均未使用 `<script setup lang="ts">`
项目是 Vue3 + TypeScript 工程，`GameShell.vue` 和 `useGameAudio.ts` 均有完整类型。虽然范本 `breakout-game.vue` 也未加 `lang="ts"`，但建议后续统一为游戏文件也添加 TypeScript 类型，至少为 `ctx`、游戏状态、定时器等核心变量标注类型。

### 2. `roundRect` 辅助函数在 6 款游戏中完全重复
每款游戏都定义了：
```js
function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}
```
建议抽取到 `src/utils/canvas.ts` 共享工具中，或直接使用 `ctx.roundRect`（现代浏览器已原生支持，无需包装）。

### 3. Accent 色接近冲突
- 数织：`#f59e0b`（amber-500）
- 点灯：`#fbbf24`（amber-400）

两款游戏的强调色同为琥珀色系，视觉区分度低。建议将其中一款调整为其他色系（如青色 `#22d3ee` 或玫红 `#fb7185`），保持 6 款游戏 accent 色互不重复且覆盖不同色相。

### 4. 消息提示 setTimeout 模式重复（Wordle + Bulls&Cows）
两款文字输入类游戏都有 2-3 处未管理的 setTimeout 用于清除错误提示。建议抽取共享 composable `useAutoClearMessage` 或统一的 `showMessage()` 模式。

### 5. 所有游戏均禁用暂停（`show-pause="false"`）
6 款益智游戏均未实现暂停功能，统一传 `@toggle-pause="() => {}"`。对于回合制益智游戏这是合理的设计选择，但建议在项目约定中明确"回合制游戏可不实现暂停"，避免后续开发者疑惑。

---

## 修复优先级建议

| 优先级 | 问题 | 涉及游戏 |
|--------|------|----------|
| P0 立即修复 | AI setTimeout 未取消导致错误落子 | 井字棋 |
| P1 尽快修复 | 消息 setTimeout 重叠/泄漏 | 猜单词、猜数字 |
| P1 尽快修复 | 胜利动画 rAF 未取消 | 数字滑块 |
| P2 计划修复 | 触屏标记模式缺失 | 数织 |
| P2 计划修复 | 打乱算法可能生成过简单关卡 | 点灯 |
| P3 后续优化 | TypeScript 类型标注 | 全部 6 款 |
| P3 后续优化 | roundRect 抽取共享 | 全部 6 款 |
| P3 后续优化 | accent 色去重 | 数织/点灯 |
