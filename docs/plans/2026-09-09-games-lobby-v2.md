# 大厅 v2 重构 · 实施计划与验收

> **For agentic workers:** 本计划与 2026-09-05 计划同体例，但范围与决策依据以 `docs/specs/2026-09-09-games-lobby-v2-design.md` 为准（已替代旧 spec）。
> **状态：** 全部任务已落地；浏览器四档 + lint/typecheck/build 零错误。

**目标：** 把大厅从「轮播 Hero + 侧栏 + 工具栏」升级为「程序化封面 + HallHero 静态精选带 + 6/5/4/3/2 列网格」，同时清掉两个零引用旧组件、更新设计令牌、修正 `GameShell` P0。

**架构：** 新增 `HallHero` / `GameCover`，重写 `GameCard`，瘦身 `GamesPage`；保留并复用 `useListFilter` / `usePagination` / `useListShortcuts`；不新增依赖。

**Tech Stack:** Vue 3.5 `<script setup lang="ts">`、现有 CSS 变量设计令牌、Canvas 2D（封面生成）、无新增依赖。

---

### Task 1: GameCover.vue（程序化统一封面）

**Files:**
- Create: `src/components/games/GameCover.vue`

- [x] props `{ game: LocalGame }`；模块级缓存 `coverCache: Map<string, string>`
- [x] 哈希 `id → kind (0..7)` 决定几何符号（同心圆 / 三角 / 菱形 / 准星 / 九宫格 / 波浪 / 闪电 / 四叶）
- [x] 640×400 离屏 Canvas → `toDataURL('image/webp', 0.9)` 输出
- [x] 视觉层次：暗色基底 + 分类色双层辉光 + 细点阵纹理 + 主几何 + 分类 pill + 底部 scrim 压暗 + 自适应字号游戏标题 + 内描边
- [x] 全 80 款即开即用：首次 mount 后所有 GameCover 一次绘齐（缓存命中）
- Commit: `feat(games): 程序化生成统一封面（GameCover Canvas）`

### Task 2: GameCard.vue 重写（图即卡）

**Files:**
- Modify: `src/components/games/GameCard.vue`

- [x] props `{ game; active?: boolean }`；emits `open(game)`
- [x] 内嵌 `<GameCover>` 承载视觉（替代 `.webp` 引用与 brokenCovers）
- [x] 选中态：`.is-keyboard-active` 配分类色 outline 2px + offset 3px
- [x] hover/`:active` 播放浮层：暗纱 + 居中 ▶ 圆钮（52×52，分类色描边），120ms opacity
- [x] 精简角标「精选」：当 `game.group === '核心精选'` 时右上展示
- [x] `prefers-reduced-motion` 关闭位移
- Commit: `refactor(games): GameCard 改为图即卡（封面由 GameCover 程序化生成）`

### Task 3: HallHero.vue（欢迎区 + 主搜索 + 核心精选横带）

**Files:**
- Create: `src/components/games/HallHero.vue`

- [x] props `{ featured: LocalGame[]; total: number }`；`v-model:search`；emits `open`、`random`
- [x] `defineExpose({ focus })` 供 `useListShortcuts` 的 `/` 键
- [x] 桌面 ≥1024px：精选横带 `grid 4 列`；<1024px：横向 snap 滚动
- [x] 随机开玩按钮 `ms:casino` 图标 + 边框 hover
- Commit: `feat(games): 新建 HallHero 欢迎区 + 主搜索 + 核心精选横带`

### Task 4: GamesPage.vue 组合层瘦身

**Files:**
- Modify: `src/pages/GamesPage.vue`

- [x] 移除：旧 HeroSection / SearchFilterBar / 侧栏 / 工具栏相关 imports & 数据
- [x] 新增：`featuredGames`（搜索词空时取 4 款核心精选，否则 `[]`）、`openRandomGame()`
- [x] `activeCategoryName` 供分类导航受控
- [x] 网格列阶：6/5/4/3/2（断点 1279 / 1023 / 767 / 479）
- [x] 卡片间距 `var(--grid-gap)` / `var(--grid-gap-compact)`；卡片圆角 `var(--radius-card)`
- Commit: `refactor(games): GamesPage 瘦身为组合层（HallHero + 网格 + 分页）`

### Task 5: 清理与令牌

**Files:**
- Delete: `src/components/games/HeroSection.vue`
- Delete: `src/components/layout/SearchFilterBar.vue`
- Modify: `src/assets/main.css`
- Modify: `src/components/layout/AppHeader.vue`、`SiteFooter.vue`

- [x] 删除两个零引用组件
- [x] AppHeader / SiteFooter：移除 GitHub 占位链接，计数由 `localGames.length` 动态化
- [x] main.css 新增 `--color-on-accent-rgb` / `--page-max-width` / `--grid-gap` / `--grid-gap-compact` / `--radius-card` / `--safe-bottom`
- Commit: `refactor(layout): 清理废弃 HeroSection/SearchFilterBar，AppHeader/SiteFooter 动态计数`
- Commit: `style(design): 新增 on-accent / 版心 / 网格间距 / 卡片圆角 / 安全区令牌`

### Task 6: GameShell.vue P0 + 精修

**Files:**
- Modify: `src/components/games/GameShell.vue`

- [x] overlay 移到 stage 外（修横版手游「开始按钮被裁切」）
- [x] HUD 在 <1024px 单行横滑 + `justify-content: flex-start`（避免首项被顶出）
- [x] info 栏 `align-self: flex-start` + `max-height: 100%`（高度随内容，不再被空盒子占位）
- [x] 触屏 `(hover: none)` 下控制按钮扩到 44×44
- [x] footer padding 加 `var(--safe-bottom)`，文案颜色 `--color-on-accent-rgb`
- Commit: `fix(gameshell): 浮层移到 stage 外修横版按钮裁切 + HUD/触屏/底部安全区精修`

### Task 7: 文档落档

**Files:**
- Create: `docs/specs/2026-09-09-games-lobby-v2-design.md`
- Create: `docs/plans/2026-09-09-games-lobby-v2.md`（本文件）

### Task 8: 验证与提交

- [x] `pnpm typecheck` / `pnpm lint` / `pnpm build` 零错误
- [x] 浏览器四档回归（1440/1024/768/375）—— 无横向滚动，HallHero/网格/精选带响应式正常
- [x] 功能回归：搜索防抖、分类切换、随机排序、分页、URL 深链（q/cat/sort/page）、键盘 `/` `j` `k` `Enter`、随机开玩新标签页
- [x] 分组提交（按组件维度拆分 commit，便于回滚）

## 分组提交方案

| # | Commit | 文件 |
|---|---|---|
| 1 | `style(design): 新增 on-accent / 版心 / 网格间距 / 卡片圆角 / 安全区令牌` | `main.css` |
| 2 | `feat(games): 程序化生成统一封面（GameCover Canvas）` | `GameCover.vue` |
| 3 | `refactor(games): GameCard 改为图即卡（封面由 GameCover 程序化生成）` | `GameCard.vue` |
| 4 | `feat(games): 新建 HallHero 欢迎区 + 主搜索 + 核心精选横带` | `HallHero.vue` |
| 5 | `refactor(games): GamesPage 瘦身为组合层（HallHero + 网格 + 分页）` | `GamesPage.vue` |
| 6 | `refactor(layout): AppHeader / SiteFooter 动态计数 + 移除 GitHub 占位链接` | `AppHeader.vue` / `SiteFooter.vue` |
| 7 | `fix(gameshell): 浮层移到 stage 外修横版按钮裁切 + HUD/触屏/底部安全区精修` | `GameShell.vue` |
| 8 | `chore: 删除零引用的 HeroSection 与 SearchFilterBar` | 两个 `.vue` 删除 |
| 9 | `docs: 大厅 v2 重构设计与实施计划落档` | `docs/specs/...` / `docs/plans/...` |

## 第二轮（2026-09-09 GameShell 精修 + 全量审计）

### Task 9: 精选横带显隐收口
- [x] `GamesPage.featuredGames`：`searchKeyword` 或 `category !== 'all'` 时返回 `[]` → 切分类横带自动收起
- Commit: `fix(games): 切到非「全部」分类时收起核心精选横带`

### Task 10: GameShell 信息栏重设计
- [x] 桌面 info 玻璃卡重构：`aside` flex column + `header` 头行（mono 玩法说明 + gaccent 圆点 + 分隔线）
- [x] 内容超高时仅 `.gshell__info-body` 滚动，头行固定（实测 idle-defense 桌面 781px 满高滚动生效）
- [x] 窄屏展开 `max-height: calc(42vh - 44px)` + toggle `flex-shrink:0`；头行窄屏隐藏
- Commit: `feat(gameshell): 信息栏玻璃卡化（桌面头行 + 内容区独立滚动）`

### Task 11: 80 款全量布局审计
- [x] headless chromium 脚本遍历 80 款 × {375×812, 1440×900}，采集 console/pageerror、横向溢出、stage/info/bar/foot/card 越界
- [x] 两轮审计（含 info 重构后）均 **0 问题**
- [x] 浏览器深验代表游戏：dino-runner（ratio 3 横版）、tetris（ratio 0.56 竖版）、idle-defense（info 超长）
- Commit: `test(gameshell): 全量布局审计脚本（80 游戏 × 2 视口，0 问题）`（脚本归档 .archive，不入库）

## 验证（第二轮）
- [x] `pnpm typecheck` / `pnpm lint` / `pnpm build` 零错误
- [x] GamesPage 375 / 768 / 1024 / 1440 四档；精选带「全部显示 / 分类收起 / 搜索收起 / 清空恢复」切换正确
- [x] GameShell 桌面 info 头行 + 滚动、窄屏折叠/展开滚动均正常

## 已知边界 / 留给下一轮

- 网格中前 4 张会与精选横带重复（前几款恰好是 `sortOrder` 最小的核心精选），用户已确认接受
- 后续如要切换到浅色主题，`GameCover` 与 `HallHero` / `GameShell` 的硬编码 rgba 需要二次令牌化
- GameShell 头行/浮层等视觉打磨依赖人眼验收（自动化已覆盖结构、溢出、错误面）