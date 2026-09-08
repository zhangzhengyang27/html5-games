# 第三批新增游戏代码审查报告

> 审查范围：`src/games/` 下 6 款休闲游戏
> 审查日期：2026-09-09
> 参考范本：`breakout-game.vue`、`pacman-game.vue`、`GameShell.vue`、`useGameAudio.ts`、`useAnimationLoop.ts`、`main.css`

---

## 总体评价一览

| # | 游戏 | 评价 | 🔴严重 | 🟡中等 | 🟢轻微 |
|---|------|------|--------|--------|--------|
| 1 | simon-game.vue（西蒙记忆） | ❌ 有严重问题 | 2 | 3 | 3 |
| 2 | typing-game.vue（打字游戏） | ❌ 有严重问题 | 2 | 2 | 3 |
| 3 | fishing-game.vue（钓鱼） | ❌ 有严重问题 | 2 | 3 | 3 |
| 4 | burger-game.vue（汉堡叠叠乐） | ❌ 有严重问题 | 1 | 3 | 3 |
| 5 | garbage-sort-game.vue（垃圾分类） | ❌ 有严重问题 | 1 | 2 | 3 |
| 6 | coin-catch-game.vue（接金币） | ❌ 有严重问题 | 1 | 1 | 3 |

**🔴 严重问题总计：9 个**（其中「重启不重置状态」为 6 款共有的系统性缺陷）

---

## 跨游戏系统性问题（所有 6 款均存在）

### 🔴 S-01：游戏进行中点击「重开」不会重置状态

**问题描述**：6 款游戏的 `start()` 函数均只在 `status === 'over' || 'idle'`（部分含 `'won'`）时调用 `fullReset()`。而 `restart()`（或 `@restart="start"`）在游戏进行中（running/paused/showing/input/moving/sinking 等）被调用时，`fullReset()` 被跳过，导致分数、生命、对象数组等全部残留，游戏以旧状态继续运行，仅重置了 `lastTs` 并重播开始音效。

**触发条件**：GameShell 的 `show-restart` 绑定为 `status !== 'idle'`，因此在游戏进行中重开按钮始终可见，用户随时可触发。

**影响范围**：全部 6 款。

**修复建议**：将 `start()` 中的条件重置改为**无条件重置**，或拆分为 `start()`（首次开始，带条件）和 `restart()`（强制 `fullReset()` 后再开始）。推荐方案：

```ts
function restart() {
  cancelAnimationFrame(raf)
  fullReset()       // 强制重置
  status.value = 'running'
  lastTs = 0
  play('start')
  loop()
}
```

---

## 1. simon-game.vue（西蒙记忆）

**总体评价：❌ 有严重问题**

### 🔴 严重问题

#### S1-1：重启不重置状态（系统性问题 S-01）
- **位置**：`start()` 第 108-113 行，`@restart="start"` 第 326 行
- **详情**：在 `showing` 或 `input` 状态点击重开，`fullReset()` 不执行，`nextRound()` 直接向旧 `sequence` 追加元素并递增 `round`，状态彻底混乱。
- **修复**：见 S-01 通用方案。

#### S1-2：「正确！准备下一轮…」600ms 窗口内点击任意按钮直接 Game Over
- **位置**：`pressButton()` 第 177-187 行
- **详情**：当玩家完成本轮输入（`playerIndex >= sequence.length`）后，代码设置 600ms 延迟后调用 `nextRound()`。在此窗口内 `status` 仍为 `'input'`，用户点击按钮时执行 `id === sequence[playerIndex]`，但 `playerIndex === sequence.length`，`sequence[playerIndex]` 为 `undefined`，任意 0-3 的 id 都不等于 `undefined`，于是判定错误并触发 `gameOver()`。
- **修复**：在 `pressButton()` 开头增加守卫 `if (playerIndex >= sequence.length) return`，或在延迟窗口内将 `status` 设为过渡态（如 `'transition'`）并在 `handleClick` 中忽略。

### 🟡 中等问题

#### M1-1：独立创建 AudioContext，未复用 useGameAudio 单例
- **位置**：`playTone()` 第 57-78 行，`audioCtx` 第 40 行
- **详情**：simon 为 4 色按钮的音高反馈自建了 `audioCtx`（`new AudioContext()`），而非通过 `useGameAudio` 的共享单例合成。虽然 `playTone` 读取了 `muted.value` 遵守静音，但存在两个问题：① 与项目「全部音效用 useGameAudio 合成」的约定不符；② `onBeforeUnmount` 中 `audioCtx.close()` 关闭的是自建实例，而 `useGameAudio` 的共享实例仍存活（这本身没问题，但双 AudioContext 浪费资源）。
- **修复**：在 `useGameAudio` 中扩展支持自定义音高的 `playTone(freq, dur)` 方法，或直接用现有 `play('select'/'click')` 配合不同频率参数。最简方案：将 `playTone` 改为接收共享 `AudioContext`（可从 useGameAudio 内部导出或新增 `getCtx()`）。

#### M1-2：`pressButton` 的按钮释放 setTimeout 未被追踪/清理
- **位置**：第 172-175 行
- **详情**：`setTimeout(() => { litButton = -1; draw() }, 200)` 未存入 `showTimers`，在 `onBeforeUnmount` 或 `fullReset` 中均不清理。组件销毁后回调仍执行 `draw()`，访问已销毁的 canvas context 可能报错；快速连点时多个 timeout 堆叠。
- **修复**：将该 timeout id 存入 `showTimers` 数组（或单独的 `pressTimer` 变量），在 `clearShowTimers()` 和 `onBeforeUnmount` 中统一清理。

#### M1-3：`nextRound` 延迟 setTimeout 未被追踪
- **位置**：第 185-187 行
- **详情**：`setTimeout(() => { if (status.value === 'input') nextRound() }, 600)` 同样未被追踪。若在此期间组件销毁或游戏重启，回调可能在错误状态下触发 `nextRound()`。
- **修复**：同 M1-2，纳入统一 timeout 管理。

### 🟢 轻微问题

#### L1-1：无键盘操作支持
- **位置**：模板仅绑定 `@pointerdown`
- **详情**：4 色按钮仅支持鼠标/触摸，不支持键盘（如 1-4 数字键或方向键）。其他游戏大多支持键盘。
- **修复**：增加 `keydown` 监听，映射 1-4 键到对应按钮。

#### L1-2：无暂停功能
- **位置**：`show-pause="false"` 第 322 行
- **详情**：状态机仅有 `idle | showing | input | over`，无 `paused`。序列播放到一半无法暂停。
- **修复**：增加 `paused` 状态，暂停时 `clearShowTimers()` 并记录剩余序列进度，恢复时续播。

#### L1-3：未使用 TypeScript 类型
- **位置**：`<script setup>` 第 1 行（无 `lang="ts"`）
- **详情**：项目为 Vue3 + TypeScript，但本文件及本批全部 6 款均使用纯 JS。`sequence`、`showTimers`、`BUTTONS` 等均无类型标注。
- **修复**：添加 `lang="ts"`，为核心数据结构补充接口定义。

---

## 2. typing-game.vue（打字游戏）

**总体评价：❌ 有严重问题**

### 🔴 严重问题

#### S2-1：重启不重置状态（系统性问题 S-01）
- **位置**：`start()` 第 70-77 行，`restart()` 第 95-98 行
- **详情**：在 `running` 或 `paused` 状态点击重开，`fullReset()` 不执行，`words` 数组、`score`、`lives`、`combo` 全部残留。
- **修复**：见 S-01 通用方案。

#### S2-2：暂停后无法用键盘恢复
- **位置**：`onKeyDown()` 第 287-307 行
- **详情**：`onKeyDown` 开头有 `if (status.value !== 'running') { ...; return }` 早返回。当状态为 `paused` 时：
  - 按 `Escape`：被早返回拦截，不执行 `togglePause()`；
  - 按 `空格`：早返回内的条件仅检查 `idle || over`，`paused` 不匹配，无操作。
  
  因此键盘用户暂停后只能用鼠标点击「继续」按钮恢复，键盘路径断裂。
- **修复**：将 `Escape` 的暂停/恢复逻辑移到早返回之前，或在早返回分支中增加 `paused` 状态下 `Escape`/`空格` 恢复的处理。

### 🟡 中等问题

#### M2-1：无触屏/移动端支持
- **位置**：canvas 无 `@pointer` 事件，模板第 349-352 行
- **详情**：打字游戏完全依赖物理键盘，canvas 上没有任何输入框或虚拟键盘入口。在移动端（手机/平板）用户无法输入字母，游戏完全不可玩。项目定位支持响应式/触屏，此为明显缺失。
- **修复**：在 canvas 下方或 overlay 中增加一个隐藏的 `<input>` 元素，聚焦后接收软键盘输入；或提供屏幕虚拟键盘。

#### M2-2：accent 色与已有游戏重复
- **位置**：`accent="#22d3ee"` 第 337 行
- **详情**：`#22d3ee` 已被 `shootemup-game.vue`、`bubble-shooter-game.vue`、`flappy-people-game.vue` 使用。项目约定 accent 色应不重复且符合 Linear 主题。
- **修复**：更换为未使用的强调色，如 `#06b6d4`（slingshot 已用）、`#2dd4bf`（connect-pipe/tower-defense 已用），建议从主题色板中挑选 `--color-accent-cyan` 之外的色系，如 `#818cf8` 或 `#c084fc`（需确认未被占用）。

### 🟢 轻微问题

#### L2-1：单词生成重叠检测基准点有误
- **位置**：`spawnWord()` 第 116-126 行
- **详情**：重叠检测使用 `Math.abs(w.y - 0) < 40`，以 y=0 为基准而非新单词的实际生成位置 y=-20。虽然 y=-20 落在 [-40, 40] 范围内功能上可工作，但语义不清晰，若调整生成高度易引入 bug。
- **修复**：改为 `Math.abs(w.y - (-20)) < 40` 或定义 `SPAWN_Y` 常量。

#### L2-2：未使用 TypeScript 类型
- 同 L1-3。

#### L2-3：dt 上限为 50ms 而非约定的 100ms
- **位置**：`loop()` 第 168 行
- **详情**：`Math.min(ts - lastTs, 50)`，约定建议 cap 100ms。但参考范本 breakout 也使用 50ms，实际影响极小。
- **修复**：与范本保持一致即可，或统一调整为 100ms。

---

## 3. fishing-game.vue（钓鱼）

**总体评价：❌ 有严重问题**

### 🔴 严重问题

#### S3-1：点击「开始游戏」后开始遮罩立即重现，游戏无法进行
- **位置**：`start()` 第 87-94 行；overlay 条件第 557 行 `v-if="status === 'idle' && score === 0"`
- **详情**：`start()` 在 `fullReset()` 后**显式将 `status` 设为 `'idle'`**（第 90 行），而 `fullReset()` 将 `score` 重置为 0。于是 `status === 'idle' && score === 0` 条件成立，开始遮罩立刻重新出现，遮罩 `pointer-events: auto` 阻断 canvas 交互。用户看到的效果是：点击「开始游戏」→ 画面无变化（遮罩还在）。若再次点击「开始游戏」，`loop()` 被重复调用，**多个 requestAnimationFrame 循环堆叠**，鱼群生成和计时速度翻倍。
- **这是本批最严重的可玩性功能缺陷，游戏从第一步就无法正常进入。**
- **修复**：`start()` 不应将 status 设为 `'idle'`。建议引入独立状态区分「未开始」和「等待抛竿」，例如新增 `'ready'` 状态，或增加 `gameStarted` ref 作为 overlay 的附加条件。最简修复：将 overlay 条件改为 `v-if="status === 'idle' && score === 0 && !gameStarted"`，并在 `start()` 中设置 `gameStarted = true`。

#### S3-2：重启不重置状态（系统性问题 S-01）
- **位置**：`start()` 第 87-94 行，`restart()` 第 95-98 行
- **详情**：在 `casting`/`sinking`/`reeling`/`levelup` 状态点击重开，`fullReset()` 条件（`over || won || idle`）不匹配，状态不重置。
- **修复**：见 S-01 通用方案。

### 🟡 中等问题

#### M3-1：`castHook` 的抛竿动画 setTimeout 未被追踪
- **位置**：第 121-123 行
- **详情**：`setTimeout(() => { if (status.value === 'casting') status.value = 'sinking' }, 300)` 未被任何变量追踪，`onBeforeUnmount` 和 `fullReset` 中不清理。组件销毁后回调仍可能修改已销毁组件的状态。
- **修复**：保存 timeout id，在 `onBeforeUnmount` 中 `clearTimeout`。

#### M3-2：状态 `idle` 语义过载
- **位置**：状态机定义第 42 行
- **详情**：`idle` 同时表示「游戏未开始」和「两竿之间等待抛竿」，导致 overlay 条件不得不叠加 `score === 0` 来区分（而这又引发了 S3-1）。`castHook`、`onKeyDown`、`onPointerDown` 均以 `status === 'idle'` 作为「可抛竿」的判断，游戏未开始时也满足此条件，逻辑上容易混淆。
- **修复**：拆分状态，如 `'ready'`（等待抛竿）与 `'idle'`（未开始）分离。

#### M3-3：accent 色与已有游戏重复
- **位置**：`accent="#0ea5e9"` 第 516 行
- **详情**：`#0ea5e9` 已被 `air-hockey-game.vue` 使用。
- **修复**：更换为未使用的蓝色系，如 `#38bdf8`（已被 memory-match/plane-shooter/shot-ball/maze-survival 使用，需另选）或 `#0284c7`。

### 🟢 轻微问题

#### L3-1：`onKeyDown` 中 start 条件含死代码
- **位置**：第 478-482 行
- **详情**：`else if (status.value === 'over' || status.value === 'won' || status.value === 'idle') start()` 中的 `'idle'` 永远不会命中，因为前面的 `if (status.value === 'idle') castHook()` 已经拦截了 idle 状态。
- **修复**：移除 `'idle'`，仅保留 `'over' || 'won'`。

#### L3-2：无暂停功能
- **位置**：`show-pause="false"` 第 514 行
- **详情**：60 秒限时游戏无法暂停，计时持续运行。
- **修复**：增加 `paused` 状态，暂停时停止计时和鱼群移动。

#### L3-3：未使用 TypeScript 类型
- 同 L1-3。

---

## 4. burger-game.vue（汉堡叠叠乐）

**总体评价：❌ 有严重问题**

### 🔴 严重问题

#### S4-1：重启不重置状态（系统性问题 S-01）
- **位置**：`start()` 第 86-94 行，`restart()` 第 95-98 行
- **详情**：在 `moving`/`dropping`/`levelup` 状态点击重开，`fullReset()` 条件（`over || won || idle`）不匹配，`stack`、`current`、`combo` 等残留。
- **修复**：见 S-01 通用方案。

### 🟡 中等问题

#### M4-1：`failBurger` 的恢复 setTimeout 未被追踪
- **位置**：第 173-177 行
- **详情**：`setTimeout(() => { if (status !== 'over' && status !== 'won') spawnIngredient() }, 500)` 未被追踪。若在此 500ms 内游戏结束或组件销毁，回调仍可能执行 `spawnIngredient()`，在错误状态下生成食材。
- **修复**：保存 timeout id，在 `onBeforeUnmount` 和 `finish()` 中清理。

#### M4-2：干扰食材安全通过的 setTimeout 未被追踪
- **位置**：第 240-244 行
- **详情**：`setTimeout(() => { ... spawnIngredient() }, 300)` 同样未被追踪，风险同 M4-1。
- **修复**：同 M4-1，建议统一用一个 `spawnTimer` 变量管理所有延迟生成。

#### M4-3：accent 色与已有游戏重复
- **位置**：`accent="#f97316"` 第 441 行
- **详情**：`#f97316` 已被 `bomberman-game.vue` 和 `racer-game.vue` 使用。
- **修复**：更换为未使用的橙色系，如 `#fb923c`（pinball/commando 已用）或 `#f97316` 之外的 `#ea580c`。

### 🟢 轻微问题

#### L4-1：无暂停功能
- **位置**：`show-pause="false"` 第 439 行
- **详情**：食材横移过程中无法暂停。
- **修复**：增加 `paused` 状态。

#### L4-2：`feedback.value` 永不清空
- **位置**：`failBurger()` 第 163 行
- **详情**：`feedback.value` 设置后仅靠 `feedbackTimer` 控制显示，文字本身从未重置为空字符串。虽然显示上无影响（draw 中 gated by timer），但状态不够干净。
- **修复**：在 `feedbackTimer` 归零时将 `feedback.value = ''`。

#### L4-3：未使用 TypeScript 类型
- 同 L1-3。

---

## 5. garbage-sort-game.vue（垃圾分类）

**总体评价：❌ 有严重问题**

### 🔴 严重问题

#### S5-1：重启不重置状态（系统性问题 S-01）
- **位置**：`start()` 第 102-110 行，`restart()` 第 111-114 行
- **详情**：在 `running`/`feedback` 状态点击重开，`fullReset()` 条件（`over || idle`）不匹配，`currentItem`、`sortedCount`、`itemTimeLimit` 等残留。
- **修复**：见 S-01 通用方案。

### 🟡 中等问题

#### M5-1：accent 色与已有游戏重复
- **位置**：`accent="#84cc16"` 第 384 行
- **详情**：`#84cc16` 已被 `fruit-ninja-game.vue` 使用。
- **修复**：更换为未使用的绿色系，如 `#a3e635`（roguelike-dungeon 已用）或 `#65a30d`。

#### M5-2：无暂停功能
- **位置**：`show-pause="false"` 第 382 行
- **详情**：60 秒限时 + 单件限时，无法暂停。
- **修复**：增加 `paused` 状态，暂停时冻结总计时和单件计时。

### 🟢 轻微问题

#### L5-1：`binRects` 每帧在 draw() 中重新计算并写入模块级变量
- **位置**：`draw()` 第 289 行 `binRects = []`
- **详情**：垃圾桶位置是静态的（仅依赖 W/H 和布局常量），但每帧 draw 都重新计算并覆盖 `binRects`。虽然计算量极小，但将可变状态写入操作放在渲染函数中不符合职责分离原则，且若未来布局改为动态可能引发点击检测与渲染不一致。
- **修复**：将 `binRects` 的计算移到 `onMounted`（DPR 适配后）或单独的 `layoutBins()` 函数，仅在尺寸变化时重算。

#### L5-2：总计时与单件计时共用 `elapsed` 变量但单位不同
- **位置**：`update()` 第 187-201 行
- **详情**：`elapsed` 以毫秒累加（`deltaMs = dt * 16.67`），用于总倒计时；而 `feedbackTimer` 以帧计数（`feedbackTimer += dt`）。两种时间计量方式混用在同一函数中，阅读时容易混淆。
- **修复**：统一为毫秒或帧计数，或为变量添加清晰的单位后缀（如 `elapsedMs`、`feedbackFrames`）。

#### L5-3：未使用 TypeScript 类型
- 同 L1-3。

---

## 6. coin-catch-game.vue（接金币）

**总体评价：❌ 有严重问题**

### 🔴 严重问题

#### S6-1：重启不重置状态（系统性问题 S-01）
- **位置**：`start()` 第 82-89 行，`restart()` 第 107-110 行
- **详情**：在 `running`/`paused` 状态点击重开，`fullReset()` 条件（`over || idle`）不匹配，`items`、`score`、`lives` 等残留。
- **修复**：见 S-01 通用方案。

### 🟡 中等问题

#### M6-1：时钟道具会降低游戏难度
- **位置**：`update()` 第 173-174 行
- **详情**：难度递增公式基于 `(60 - timeLeft.value)`：
  ```
  baseSpeed = 2.0 + Math.min((60 - timeLeft.value) / 20, 2.5)
  spawnInterval = Math.max(30, 60 - Math.floor((60 - timeLeft.value) / 10) * 5)
  ```
  当时钟道具将 `timeLeft` 增加到 60 以上时，`60 - timeLeft` 变为负数，导致 `baseSpeed < 2.0`（下落变慢）、`spawnInterval > 60`（生成变慢），游戏反而比开局更简单。时钟作为奖励道具不应降低难度。
- **修复**：将难度基准改为已进行时间（如 `elapsedTotal`），而非 `60 - timeLeft`，或对 `timeLeft` 取 `Math.min(timeLeft, 60)` 后再计算。

### 🟢 轻微问题

#### L6-1：掉落物数组无上限保护
- **位置**：`spawnItem()` 第 133-142 行，`update()` 第 182-186 行
- **详情**：`items` 数组没有最大长度限制。虽然正常游戏中下落物会掉出屏幕被回收，但若后期 `spawnInterval` 降至 30 帧且下落速度因时钟变慢，理论上可能堆积。实际风险低。
- **修复**：增加 `if (items.length >= 20) return` 之类的上限保护。

#### L6-2：`popupText.value` 永不清空
- **位置**：`showPopup()` 第 144-149 行
- **详情**：同 L4-2，`popupText` 仅靠 `popupTimer` 控制显示，文字本身不重置。
- **修复**：`popupTimer` 归零时清空 `popupText.value`。

#### L6-3：未使用 TypeScript 类型
- 同 L1-3。

---

## 项目约定对齐汇总

| 约定项 | simon | typing | fishing | burger | garbage-sort | coin-catch |
|--------|-------|--------|---------|--------|-------------|------------|
| GameShell 外壳 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| #hud/#info/#overlay 插槽 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| useGameAudio 合成音效 | ⚠️ 自建AudioContext | ✅ | ✅ | ✅ | ✅ | ✅ |
| DPR 适配（width*dpr + setTransform） | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| localStorage key `h5g:<id>-best` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| accent 色不重复 | ✅ #8b5cf6 | ❌ #22d3ee 重复 | ❌ #0ea5e9 重复 | ❌ #f97316 重复 | ❌ #84cc16 重复 | ✅ #eab308 |
| 游戏 id 英文短横线命名 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 帧率归一化 dt=delta/16.67 | N/A（无循环） | ✅ cap50 | ✅ cap50 | ✅ cap50 | ✅ cap50 | ✅ cap50 |
| onBeforeUnmount 清理资源 | ⚠️ 缺timeout | ✅ | ⚠️ 缺timeout | ⚠️ 缺timeout | ✅ | ✅ |
| 暂停功能 | ❌ | ✅（但键盘无法恢复） | ❌ | ❌ | ❌ | ✅ |
| TypeScript 类型 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## 修复优先级建议

### P0（必须修复，影响游戏可玩）
1. **fishing-game S3-1**：开始遮罩重现 + RAF 循环堆叠 — 游戏完全无法进入
2. **全部 6 款 S-01**：重启不重置状态 — 用户高频操作路径失效
3. **simon S1-2**：正确后过渡窗口点击即 Game Over — 随机误触导致不公平失败

### P1（应当修复，影响体验/稳定性）
4. **typing S2-2**：暂停后键盘无法恢复
5. **全部未追踪的 setTimeout**（simon M1-2/M1-3、fishing M3-1、burger M4-1/M4-2）— 内存泄漏与销毁后回调
6. **simon M1-1**：独立 AudioContext 不符合约定
7. **coin-catch M6-1**：时钟道具降低难度

### P2（建议修复，约定对齐/代码质量）
8. 4 款 accent 色重复（typing/fishing/burger/garbage-sort）
9. 4 款缺少暂停功能（simon/fishing/burger/garbage-sort）
10. typing 无移动端支持
11. 全部 6 款补充 TypeScript 类型
12. 各轻微问题（变量清理、死代码、注释等）
