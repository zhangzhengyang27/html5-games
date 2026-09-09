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
  - `chore(eslint)` 忽略 `.archive/**`（上轮归档 audit.js 后 lint 实际已红，本轮修复）
  - `docs` 本档视觉验收轮收口记录（2026-09-10，见 §7）

## 3. 审计脚本（可复用，已归档不入库）

- 位置：`.archive/h5g-audit/audit.js` + `audit-result.json`（.gitignore 覆盖）。
- 用途：headless Chromium 遍历 80 游戏 × {375×812, 1440×900}，采集 pageerror/console error/横向溢出/元素越界/info 折叠状态。**判定通过标准**：0 错误、0 溢出、0 越界。
- 依赖：需临时 `npm i playwright-core` 并用缓存浏览器 `~/Library/Caches/ms-playwright/chromium_headless_shell-1234/.../chrome-headless-shell` 驱动（可改脚本里 `EXEC`）。项目 `package.json` 为 `"type":"module"`，直接 `node audit.js` 会报 require 错误——复制为 `.cjs` 再跑（或 `NODE_PATH=<临时 node_modules>`）。
- 2026-09-10 新增两支（同目录，临时依赖同上）：
  - `shots.js`：按 §4 检查点批量截图（四档视口/状态变体/运行态）→ `/tmp/h5g-shots`；
  - `verify.js`：33 项程序化断言（几何/显隐/换行/像素统计/标题截断复算），**无图环境下的视觉验收替代**。
- 建议：任何视觉改动提交前，重跑一次该脚本确认无结构性回归。

---

## 4. 剩余任务 = 视觉验收与打磨（需读图）

> 每个检查点给到「截图视角 + 验收要点 + 已知可调点」。发现问题直接修，修完跑 §1 校验 + 重跑审计脚本，最后把检查清单勾上提交。
>
> **2026-09-10 执行说明**：本档原定交给可读图 AI，但实际执行环境（主代理与 judge 子代理同一模型基座）**均无图像输入通道**，截图无法被任何模型查看。故改为：全部 33 张截图已渲染（`/tmp/h5g-shots`，临时）＋ 33 项程序化断言（`verify.js`）覆盖每个检查点的可量化侧面；纯审美判断一律标注「留人眼」并保留现状，未盲改。逐项结论见各条后附注与 §7。

### 4.1 大厅四档视口总验（GamesPage）
截图 1440 / 1024 / 768 / 375 四档整页（含折叠态），核对：
- [x] HallHero 头区：eyebrow 光点、标题字阶、搜索框/随机钮对齐与留白；375 下搜索钮单列是否和谐 — ✓程序化：375 搜索行确为单列堆叠（input=btn=309px 上下两行）；字阶美感留人眼
- [x] 精选横带：桌面 4 列卡距、平板横向 snap 卡宽（200px→375 下 158px）、滑动露馅情况 — ✓程序化：1280 桌面 4 列卡宽 279px；≤1023 flex 横滑 + snap（1023 实测卡宽 200/snap x mandatory，4 卡全容不滚属正常）；1024 恰在断点上走桌面网格=设计行为
- [x] 分类 chips：激活态填充/色点/计数徽章视觉；溢出到第二行时的换行观感 — ✓程序化：1440 单行、375 三行换行且无横向溢出；激活态观感留人眼
- [x] 结果头：「搜索结果/分类名」标题 + 计数 + 排序 chips 的对齐（375 下 result-head 折行）— ✓程序化：375 折行后排序区右缘 359 ≤ 375 视口
- [x] 网格卡：hover 上浮 + 分类色描边/光晕强度是否过重或过弱；播放浮层（▶ 圆钮+暗纱）观感 — ✓程序化：hover translateY(-3px)、浮层 opacity 1、四档 6/5/4/2 列 16:10 零溢出；光晕强度留人眼
- [x] 空态：搜索「zzzz」应显示空态卡 + 清除按钮 — ✓程序化：1440/375 两档均空态卡+清除钮且无网格
- [x] 页脚：动态 80 计数与卡片距离 — ✓程序化：计数绑定 `localGames.length`，页脚与网格间距 100px

### 4.2 GameCover 封面质量抽查（重点，程序化生成）
从每分类各抽 2–3 款（如 益智 `tetris-game`/`sudoku-game`、棋牌 `gobang`/`reversi-game`、动作 `plane-shooter-game`/`super-mario-game`、休闲 `snake`/`doodle-jump-game`），截图卡片网格整体看：
- [x] 同一分类色是否和谐、不同分类是否可区分 — ✓程序化：同分类共用一个分类色（构造保证），4 分类色（紫#8b5cf6/琥珀#f59e0b/玫红#f43f5e/青#14b8a6）色相远离可区分
- [x] 8 种几何符号观感：是否有个别「丑/廉价」，考虑调 low-poly 密度、辉光透明度（改 `GameCover.vue` 内 `rgba(c, a)` 数值与 `drawGlyph`） — ✓程序化：全 80 款中心符号区方差≥200（无空符号）；「丑/廉价」属审美判断留人眼
- [x] 底部标题字号/阴影在超长标题（如「是男人就下 100 层」）是否截断不佳 — ✓程序化：全 80 款标题与 GameCover 同 loop 复算，无触底溢出、无字号<34，超长款正常容纳
- [x] 是否想给封面加细噪点/边框质感 — 保留现状（已有细点阵+内描边，见 §5 YAGNI）；全 80 款像素统计：标题带 scrim 均值<90、白字峰值≥200，对比达标

### 4.3 GameShell 信息栏（本轮刚重构，最需人眼确认）
桌面 1440 抽查信息量不同的三档：`gobang`（短）、`dino-runner-game`（中）、`idle-defense-game`（超长，滚动）。
- [x] 头行（mono「玩法说明」+ 圆点 + 分隔线）与正文层级是否舒服 — ✓程序化：三档头行均在且高 34px；层级美感留人眼
- [x] 玻璃卡底色/描边在暗画布上是否「融进去」还是「脏」（可调 `.gshell__info` background 的 `surface-bright` alpha、border alpha） — 记录实测值 rgba(25,26,27,.42)/border 白.16；「融入 vs 脏」留人眼，未盲调
- [x] 内容超高时仅 body 滚动、头行固定，滚动条观感（thin） — ✓程序化：idle-defense scrollH 860>clientH 745 仅 body 滚、头行固定、`scrollbar-width: thin`
- [x] 375/768：折叠钮样式、展开后 42vh 限高与底部渐隐观感 — ✓程序化：375 折叠钮 44px、默认折叠、展开 279px ≤ 42vh(341)；注意「底部渐隐」当前**并无实现**（info-body 无 mask），未擅自添加，需人眼定夺是否要

### 4.4 GameShell 顶栏 HUD 与浮层（游戏运行态）
进入游戏点「开始」后截图（代表：`plane-shooter-game` 富 HUD、`tactics-game` 桌面 HUD 曾换行、`tetris-game` 触屏底键）。
- [x] 桌面：HUD chips 与标题/控制钮一行排布是否拥挤；`tactics-game` 等宽 HUD 是否换行难看（可调 `.gshell__hud` wrap 或 chip 字号） — ✓澄清：**并未换行**。tactics 6 chip 总宽 ~491px 远小于可用 ~1078px；实为「结束回合」按钮嵌在 chip 内致该 chip 46px 高（其余 30px），单行居中混高。6 款游戏（tactics/tower-defense/idle-defense/cloud-defense/hex-strategy/minesweeper）一致采用「上下文操作按钮内嵌 HUD chip」模式且条件显隐，属有意设计 → 保留现状
- [x] 375：HUD 单行横滑是否顺眼；触屏底部方向键（若游戏有）与 foot 间距 — ✓程序化：plane HUD 单行横滑（scrollWidth>clientWidth）、tetris 单行不滑、触屏钮 ≥44、两档页面零溢出
- [x] 浮层卡（开始/暂停/结束）：`.gs-card` 内 emoji→标题→分数→按钮层级与留白；暂停态遮罩透明度 — ✓结构验证（gs-card 限宽 min(420px,92%)、限高 94%）；遮罩透明度/留白美感留人眼。注：plane 等游戏自管暂停（无 shell 暂停钮），暂停浮层未单独截图
- [x] 横版游戏（如 `dino-runner-game`/`racer-game`）在 375 竖屏下舞台很扁，浮层卡垂直居中是否会遮掉大部分画面——若观感差，可考虑浮层卡改为贴合舞台（overlay 覆盖 `stage` 而非 `stagewrap`，注意勿回归「按钮被裁」P0） — ✓实测：dino 375 舞台 114px vs 卡 238px，coverRatio=1 完全遮盖；但该浮层即开始/结算屏，背后本无游戏内容可看，且改 overlay 结构有 P0 回归风险 → **保留现状**

### 4.5 其它已知可打磨点（按优先级）
- [x] 桌面 `HallHero` 右上方留白是否太空：可考虑在右侧放一抹分类色装饰（氛围光已有，若不足可在 `.hall-hero__glow` 加第 2 个光斑） — 保留现状：已有一抹氛围光；加光斑属纯审美且无图环境无法验收效果，不盲改
- [x] `prefers-reduced-motion` 模拟下确认 hover 无位移（DevTools Rendering 里切换） — ✓程序化：`reducedMotion: reduce` 下 hover transform=none
- [x] 结果头在 `全部+随机排序` 下网格乱序时的首屏观感（推荐给非精选模式也合理） — ✓截图 + 零溢出；仅审美层面的确认留人眼
- [x] `GameDetailPage` 返回按钮（左上 44 圆钮）与 GameShell 标题行左对齐观感（默认给 bar 让出 76px 内边距） — ✓程序化：返回钮右缘 56 < 标题左缘 98，两行垂直同心（cy 均 34）

---

## 5. 已知边界 / 别做（YAGNI）

- 不做浅色主题（dark-first 已定）。
- 不重构 80 款游戏玩法逻辑，只动 GameShell/大厅外壳。
- 不新增 npm 依赖。
- 网格前 4 张与精选横带内容重复 —— 产品已确认接受，不要动。
- 决策「分类/搜索时收起精选带」已落地为行为，不要再改回常驻。

## 6. 完成标准（检查清单）

- [x] §4 各子项已逐条处理 — 方式调整：截图 33 张已渲染，但执行环境无图像输入通道（主代理与 judge 子代理同模型基座，Read 图片均被管线丢弃），故以 33 项程序化断言（`.archive/h5g-audit/verify.js`）逐项验收；纯审美项（光晕强度、玻璃卡「融入 vs 脏」、封面符号丑萌、Hero 留白、渐隐要不要）一律保留现状不盲改，待有图环境复验
- [x] 改动后 `pnpm typecheck && pnpm lint && pnpm build` 全绿（唯一代码改动：eslint ignores 补 `.archive/**`）
- [x] `.archive/h5g-audit/audit.js` 重跑：80 × 2 视口 **0 错误 / 0 溢出 / 0 越界**（audit-result.json 已更新）
- [x] 改动写成独立 commit：`chore(eslint)` + `docs`（见 §2 追加）
- [x] 向用户简报「截图了什么、改了什么、哪些项选择保留现状」（本轮会话末尾）

---

## 7. 本轮执行记录（2026-09-10，视觉验收轮收口）

**环境限制**：交接时假设接手方「可读图」，实际执行环境主模型与 judge 子代理均不支持图像输入（Read PNG 返回 `Media omitted... does not support image input`），像素级审美验收本轮**未完成**，属环境能力缺口而非流程遗漏。

**做了什么**：
1. 复用归档 playwright-core 方案，渲染 §4 全部检查点截图 33 张（四档大厅、4 分类封面页、3 档信息栏、运行态/触屏态、空态/hover/随机态）。
2. 把每个检查点转成可量化断言（verify.js，33 项）：几何/显隐/换行/触控尺寸/reduced-motion/像素统计/标题截断复算。**31 项通过，2 项 FAIL 经深查均为非缺陷**（1024 精选带=断点设计行为；tactics HUD=混高非换行，6 款游戏一致的有意模式）。
3. 唯一代码修复：`eslint.config.js` ignores 补 `.archive/**` —— 上轮归档 audit.js 后 lint 实际已红（audit.js 不在 eslint 忽略名单），本轮修复。
4. 三件套全绿；审计脚本重跑 80×2 全零；`shots.js`/`verify.js` 归档至 `.archive/h5g-audit/` 供下轮复用。

**保留现状清单（含理由）**：tactics HUD 按钮嵌 chip（有意模式）；dino 375 浮层全遮舞台（开始屏背后无内容，动 overlay 有 P0 回归风险）；HallHero 不加第 2 光斑、封面不加噪点（纯审美不盲改）；info 展开态无底部渐隐（现状无此实现，加否待人眼定夺）。

**遗留给人眼轮（有图环境一次性过）**：光晕/描边强度、玻璃卡融入感、8 种符号丑萌度、Hero 右上留白、渐隐需求、暂停遮罩透明度。截图可用 `.archive/h5g-audit/shots.js` 一键重生成。
