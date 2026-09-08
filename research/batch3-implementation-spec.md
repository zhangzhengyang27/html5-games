# 第三批 20 款游戏实现规范

> 本批次在已有 43 款基础上新增 20 款，sortOrder 从 43 开始，group 为 `GitHub 示例集成-第二批`。

## 一、项目约定（所有游戏必须遵守）

### 1.1 文件与结构
- 文件位置：`src/games/<game-id>.vue`
- 单文件 Vue3 `<script setup>` + `<template>` + `<style scoped>`
- 使用 `GameShell` 组件作为外壳
- 使用 `useGameAudio` 合成音效（不引入外部音频资源）

### 1.2 GameShell 接口
```vue
<GameShell
  title="游戏名"
  :ratio="1.5"              <!-- 舞台宽高比，默认1 -->
  :show-restart="status !== 'idle'"
  :show-pause="status === 'running' || status === 'paused'"
  :paused="status === 'paused'"
  accent="#xxxxxx"           <!-- 每款不同的强调色 -->
  instructions="操作提示"
  @restart="restart"
  @toggle-pause="togglePause"
>
  <template #hud> ... </template>   <!-- 分数/生命/关卡 chips -->
  <canvas ref="canvasRef" class="game-canvas" />
  <template #info> ... </template>   <!-- 玩法说明 -->
  <template #overlay> ... </template> <!-- 开始/暂停/结束浮层 -->
</GameShell>
```

### 1.3 必备工具类（GameShell 全局提供，非 scoped）
- `.gs-chip` / `.gs-chip--accent` / `.gs-chip--life` / `.gs-chip--combo` — HUD 标签
- `.gs-info` / `.gs-info h3` / `.gs-info p` / `.gs-info ul` / `.gs-info .gs-best` / `.gs-info kbd` — 信息栏
- `.gs-overlay` / `.gs-card` / `.gs-emoji` / `.gs-title` / `.gs-title--win` / `.gs-title--lose` / `.gs-sub` / `.gs-score` / `.gs-btn` / `.gs-btn--ghost` / `.gs-btns` — 浮层

### 1.4 Canvas 规范
- 逻辑分辨率常量 `W` / `H`（如 480×320），DPR 适配：
  ```js
  const dpr = window.devicePixelRatio || 1
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ```
- 帧率归一化：`const dt = lastTs ? Math.min(ts - lastTs, 100) / 16.67 : 1`
- 生命周期：`onMounted` 中 addEventListener，`onBeforeUnmount` 中 `cancelAnimationFrame` + `removeEventListener`

### 1.5 音效
- `useGameAudio()` 返回 `{ play, unlock, muted }`
- 可用音效：`click` `start` `select` `score` `eat` `coin` `hit` `block` `shoot` `explode` `pop` `move` `jump` `gameover` `win` `error`
- 首次用户手势调用 `unlock()`
- 开始游戏调用 `play('start')`，结束调用 `play('win')` 或 `play('gameover')`

### 1.6 最高分
- localStorage key：`h5g:<game-id>-best`
- 读取/写入用 try-catch 包裹

### 1.7 状态机
- `status: 'idle' | 'running' | 'paused' | 'over' | 'won'`
- 空格：idle/over/won 时开始，running/paused 时切换暂停

### 1.8 视觉风格
- 画布深色系背景（渐变 `#0b1020` → `#05070f` 或自定义）
- 每款游戏不同 accent 色，用于 GameShell accent prop、画布元素发光、HUD 高亮
- 元素用 `ctx.shadowColor` + `ctx.shadowBlur` 做发光效果
- 全部自绘（canvas 绘图 / CSS / emoji），不使用外部图片资源

### 1.9 禁止事项
- 不引入新的 npm 依赖
- 不修改已有 43 款游戏代码
- 不直接复制开源项目源代码（参考玩法，从零重写）
- 不使用外部图片/音频资源

## 二、20 款游戏清单

| sortOrder | id | 标题 | 分类 | accent | 核心玩法 |
|---|---|---|---|---|---|
| 43 | sokoban-game | 推箱子 | puzzle | #f59e0b | 网格推箱子到目标点，多关卡，最少步数 |
| 44 | sudoku-game | 数独 | board | #3b82f6 | 9×9 数独，生成题目，填数验证，提示功能 |
| 45 | match3-game | 消消乐 | casual | #ec4899 | 交换相邻宝石，三消+级联连击，目标分数过关 |
| 46 | lianliankan-game | 连连看 | puzzle | #10b981 | 配对相同图案，折线连接（≤2拐点），限时清空 |
| 47 | huarongdao-game | 华容道 | puzzle | #ef4444 | 滑块拼图，曹操移出出口，经典布局+最少步数 |
| 48 | pacman-game | 吃豆人 | action | #facc15 | 迷宫吃豆，4幽灵AI（追逐/散射/害怕），能量豆反击 |
| 49 | bomberman-game | 炸弹人 | action | #f97316 | 网格放炸弹，链式爆炸，消灭敌人，找出口 |
| 50 | fruit-ninja-game | 水果忍者 | action | #84cc16 | 滑动切水果，连击加分，避开炸弹，3条命 |
| 51 | slingshot-game | 弹弓小鸟 | action | #06b6d4 | 拖拽弹弓发射小鸟，物理撞击破坏结构，多关卡 |
| 52 | bullet-dodge-game | 撑过20秒 | action | #a855f7 | 弹幕闪避生存，多种弹幕模式，撑过20秒获胜 |
| 53 | dino-runner-game | 恐龙跑酷 | casual | #94a3b8 | Chrome小恐龙跑酷，跳跃/下蹲避障碍，昼夜切换 |
| 54 | bubble-shooter-game | 泡泡龙 | casual | #22d3ee | 发射彩色泡泡，三消弹出，天花板下降，清屏过关 |
| 55 | pinball-game | 弹珠台 | casual | #fb923c | 左右挡板弹球，撞击buffers得分，多球/加分道具 |
| 56 | jump-jump-game | 跳一跳 | casual | #4ade80 | 蓄力跳跃到下一个平台，精准落点加分，无尽模式 |
| 57 | suika-game | 合成大西瓜 | casual | #f472b6 | 掉落水果，相同碰撞合并升级，物理模拟，不越线 |
| 58 | piano-tiles-game | 别踩白块 | casual | #e2e8f0 | 4轨道下落黑块，点击判定，漏点/错点结束，速度递增 |
| 59 | zuma-game | 祖玛 | casual | #d97706 | 发射彩球到滚动链条，三消消除，阻止链条进洞 |
| 60 | gold-miner-game | 黄金矿工 | casual | #ca8a04 | 摆动钩子抓取金块/宝石/骨头，限时达标，多关卡 |
| 61 | air-hockey-game | 空气曲棍球 | action | #0ea5e9 | 双人/vsAI空气曲棍球，物理碰撞，先得7分获胜 |
| 62 | cloud-defense-game | 云架构塔防 | puzzle | #818cf8 | 云基础设施主题塔防，放置服务器节点抵御DDoS攻击波 |

## 三、注册规范（组织者统一处理，子代理不修改 games.ts）

子代理只需创建 `.vue` 文件。注册由组织者在 `src/config/games.ts` 中统一追加：

```ts
{
  id: '<game-id>',
  category: '<puzzle|board|action|casual>',
  engine: 'game',
  library: 'showcase',
  title: '<标题>',
  description: '<一句话玩法描述>',
  tags: ['GitHub 示例'],
  group: 'GitHub 示例集成-第二批',
  difficulty: '',
  sortOrder: <43-62>,
}
```

## 四、验收标准

1. 20 个 `.vue` 文件全部存在于 `src/games/`
2. `pnpm typecheck` 零错误
3. `pnpm lint` 零错误零告警（未使用变量必须修复）
4. `pnpm build` 成功
5. 每款游戏核心玩法可玩（开始、交互、结束/计分）
6. 无控制台报错
7. 未修改已有 43 款游戏代码，未引入新 npm 依赖
