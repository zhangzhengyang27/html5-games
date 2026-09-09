# 交接文档 · 视觉验收轮（给可读图的 AI）

> 日期：2026-09-09
> 交接原因：前几轮在「无图像输入」环境下完成结构重构 + 数值化全量审计（80 游戏 × 2 视口 0 错误/0 溢出/0 越界），但**像素级审美/视觉验收**依赖人眼与截图。本档交给可读图 AI 做视觉验收与收尾。
> 前置文档：`docs/specs/2026-09-09-games-lobby-v2-design.md`（v2 设计总纲，含 §10 第二轮）与 `docs/plans/2026-09-09-games-lobby-v2.md`（实施计划，最后新增第二轮）。

---

## 1. 给接手的 AI：工作流速览

```bash
cd /Users/zhangzhengyang/Desktop/html5-games
pnpm dev                    # dev server → http://localhost:5556
# 或 pnpm build && pnpm preview --port 5599   （构建产物，速度快、稳定性好）

pnpm typecheck && pnpm lint && pnpm build     # 改完代码后必跑
```

- 技术栈：Vue 3.5 `<script setup lang="ts">` + Vite + Tailwind v4（令牌）+ 原生 Canvas 游戏（80 款）。
- 设计令牌全在 `src/assets/main.css`（dark-first，暗色画布 `#08090a`，品牌 `--color-primary` 靛紫）。
- **视觉分层文件索引**（本轮最可能改动的地方）：

| 页面/层 | 文件 |
|---|---|
| 大厅组合层 | `src/pages/GamesPage.vue` |
| 大厅首屏（欢迎+搜索+精选带） | `src/components/games/HallHero.vue` |
| 程序化封面 | `src/components/games/GameCover.vue` |
| 游戏卡片（图即卡） | `src/components/games/GameCard.vue` |
| 游戏舞台外壳 | `src/components/games/GameShell.vue` |
| 详情容器/返回钮 | `src/pages/GameDetailPage.vue` |
| 全局令牌 | `src/assets/main.css` |

- 游戏源码在 `src/games/*.vue`（80 个，一律外层套 GameShell，只传 slots：`hud / info / overlay`，可选 `actions`）。

---

## 2. 已完成的（无需再做）

- 大厅 v2：程序化封面 GameCover（80 款全覆盖）、HallHero 欢迎区 + 主搜索 + 核心精选横带、GameCard「图即卡」、GamesPage 瘦身、6/5/4/3/2 列网格。
- GameShell：overlay 移出 stage 修「横版开始按钮裁切」P0；HUD 窄屏单行横滑；触屏按钮 ≥44px；底部安全区；info 折叠。
- 第二轮：精选横带「搜索词/切分类自动收起」；info 栏玻璃卡化（桌面头行 + 内容区独立滚动）；80×2 视口数值审计 0 问题。
- 提交基线（本轮 HEAD 之上后续改动可 diff）：
  - `2973449` docs 第二轮
  - `0cb1ebf` GameShell 信息栏玻璃卡化
  - `a3f270d` GamesPage 精选显隐收口
  - 更早 v2 提交见 plan 文档。

## 3. 审计脚本（可复用，已归档不入库）

- 位置：`.archive/h5g-audit/audit.js` + `audit-result.json`（.gitignore 覆盖）。
- 用途：headless Chromium 遍历 80 游戏 × {375×812, 1440×900}，采集 pageerror/console error/横向溢出/元素越界/info 折叠状态。**判定通过标准**：0 错误、0 溢出、0 越界。
- 依赖：需临时 `npm i playwright-core` 并用缓存浏览器 `~/Library/Caches/ms-playwright/chromium_headless_shell-1234/.../chrome-headless-shell` 驱动（可改脚本里 `EXEC`）。
- 建议：任何视觉改动提交前，重跑一次该脚本确认无结构性回归。

---

## 4. 剩余任务 = 视觉验收与打磨（需读图）

> 每个检查点给到「截图视角 + 验收要点 + 已知可调点」。发现问题直接修，修完跑 §1 校验 + 重跑审计脚本，最后把检查清单勾上提交。

### 4.1 大厅四档视口总验（GamesPage）
截图 1440 / 1024 / 768 / 375 四档整页（含折叠态），核对：
- [ ] HallHero 头区：eyebrow 光点、标题字阶、搜索框/随机钮对齐与留白；375 下搜索钮单列是否和谐
- [ ] 精选横带：桌面 4 列卡距、平板横向 snap 卡宽（200px→375 下 158px）、滑动露馅情况
- [ ] 分类 chips：激活态填充/色点/计数徽章视觉；溢出到第二行时的换行观感
- [ ] 结果头：「搜索结果/分类名」标题 + 计数 + 排序 chips 的对齐（375 下 result-head 折行）
- [ ] 网格卡：hover 上浮 + 分类色描边/光晕强度是否过重或过弱；播放浮层（▶ 圆钮+暗纱）观感
- [ ] 空态：搜索「zzzz」应显示空态卡 + 清除按钮
- [ ] 页脚：动态 80 计数与卡片距离

### 4.2 GameCover 封面质量抽查（重点，程序化生成）
从每分类各抽 2–3 款（如 益智 `tetris-game`/`sudoku-game`、棋牌 `gobang`/`reversi-game`、动作 `plane-shooter-game`/`super-mario-game`、休闲 `snake`/`doodle-jump-game`），截图卡片网格整体看：
- [ ] 同一分类色是否和谐、不同分类是否可区分
- [ ] 8 种几何符号观感：是否有个别「丑/廉价」，考虑调 low-poly 密度、辉光透明度（改 `GameCover.vue` 内 `rgba(c, a)` 数值与 `drawGlyph`）
- [ ] 底部标题字号/阴影在超长标题（如「是男人就下 100 层」）是否截断不佳
- [ ] 是否想给封面加细噪点/边框质感

### 4.3 GameShell 信息栏（本轮刚重构，最需人眼确认）
桌面 1440 抽查信息量不同的三档：`gobang`（短）、`dino-runner-game`（中）、`idle-defense-game`（超长，滚动）。
- [ ] 头行（mono「玩法说明」+ 圆点 + 分隔线）与正文层级是否舒服
- [ ] 玻璃卡底色/描边在暗画布上是否「融进去」还是「脏」（可调 `.gshell__info` background 的 `surface-bright` alpha、border alpha）
- [ ] 内容超高时仅 body 滚动、头行固定，滚动条观感（thin）
- [ ] 375/768：折叠钮样式、展开后 42vh 限高与底部渐隐观感

### 4.4 GameShell 顶栏 HUD 与浮层（游戏运行态）
进入游戏点「开始」后截图（代表：`plane-shooter-game` 富 HUD、`tactics-game` 桌面 HUD 曾换行、`tetris-game` 触屏底键）。
- [ ] 桌面：HUD chips 与标题/控制钮一行排布是否拥挤；`tactics-game` 等宽 HUD 是否换行难看（可调 `.gshell__hud` wrap 或 chip 字号）
- [ ] 375：HUD 单行横滑是否顺眼；触屏底部方向键（若游戏有）与 foot 间距
- [ ] 浮层卡（开始/暂停/结束）：`.gs-card` 内 emoji→标题→分数→按钮层级与留白；暂停态遮罩透明度
- [ ] 横版游戏（如 `dino-runner-game`/`racer-game`）在 375 竖屏下舞台很扁，浮层卡垂直居中是否会遮掉大部分画面——若观感差，可考虑浮层卡改为贴合舞台（overlay 覆盖 `stage` 而非 `stagewrap`，注意勿回归「按钮被裁」P0）

### 4.5 其它已知可打磨点（按优先级）
- [ ] 桌面 `HallHero` 右上方留白是否太空：可考虑在右侧放一抹分类色装饰（氛围光已有，若不足可在 `.hall-hero__glow` 加第 2 个光斑）
- [ ] `prefers-reduced-motion` 模拟下确认 hover 无位移（DevTools Rendering 里切换）
- [ ] 结果头在 `全部+随机排序` 下网格乱序时的首屏观感（推荐给非精选模式也合理）
- [ ] `GameDetailPage` 返回按钮（左上 44 圆钮）与 GameShell 标题行左对齐观感（默认给 bar 让出 76px 内边距）

---

## 5. 已知边界 / 别做（YAGNI）

- 不做浅色主题（dark-first 已定）。
- 不重构 80 款游戏玩法逻辑，只动 GameShell/大厅外壳。
- 不新增 npm 依赖。
- 网格前 4 张与精选横带内容重复 —— 产品已确认接受，不要动。
- 决策「分类/搜索时收起精选带」已落地为行为，不要再改回常驻。

## 6. 完成标准（检查清单）

- [ ] §4 各子项已逐条截图上脑并修完可修项
- [ ] 改动后 `pnpm typecheck && pnpm lint && pnpm build` 全绿
- [ ] `.archive/h5g-audit/audit.js` 重跑：80 × 2 视口 0 错误 / 0 溢出 / 0 越界
- [ ] 若改了 GamesPage/GameShell 等共享文件，把改动写成独立 commit，并在本档「§2 提交基线」后追加本轮 commit
- [ ] 勾完本档后，向用户简报「截图了什么、改了什么、哪些项选择保留现状」
