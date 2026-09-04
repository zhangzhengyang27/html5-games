# H5 游戏厅 · 大厅页重构设计（门户分区式）

> 日期：2026-09-05
> 状态：已确认（用户已通过布局形态 A 与整体设计）
> 范围项目：`html5-games`（本仓库）

## 1. 背景与目标

当前大厅页（`src/pages/GamesPage.vue`）是「页头 + 工具栏 + 侧栏 + 网格」的基础列表形态，
功能完整但呈"管理后台列表"气质；约 700 行中页面逻辑、布局壳与卡片样式混杂。

重构目标：在**不改变任何现有功能行为**的前提下，把大厅页升级为专业游戏门户形态，
同时完成代码分层（组合层 / 区块组件 / 卡片组件）。

## 2. 范围

| 对象 | 处理 |
|------|------|
| `src/pages/GamesPage.vue` | 布局重构 + 瘦身为组合层（目标 ~300 行） |
| `src/components/games/GameCard.vue` | 新建（从 GamesPage 抽出并富化） |
| `src/components/games/HeroSection.vue` | 新建 |
| `src/pages/GameDetailPage.vue` | 不改（GameShell 外壳已是打磨态） |
| `src/components/layout/AppHeader.vue` / `SiteFooter.vue` | 不动结构，仅在与新视觉冲突时微调 |
| 19 款游戏 / GameShell / composables | 不动 |

## 3. 页面结构（自上而下）

```text
AppHeader（现有，64px 固定）
└─ GamesPage
   ├─ HeroSection          门户 Hero 区
   ├─ SearchFilterBar      工具栏（现有组件，行为不变）
   └─ 布局行：CategorySidebar（现有）+ 内容列
      ├─ ★ 精选推荐（条件显示）   4 张 featured GameCard
      ├─ ── 全部游戏 ──           网格（普通 GameCard）+ Pagination
      └─ SiteFooter（现有）
```

## 4. 组件契约

### 4.1 HeroSection.vue

```ts
props: {
  total: number          // 游戏总数（19）
  categoryCount: number  // 分类数（4）
  description: string    // 动态描述（随分类筛选变化，复用现有 pageDescription computed）
}
emits: { random: [] }    // 随机开玩 CTA 点击
```

内容与视觉：

- eyebrow：`✦ HTML5 ARCADE`（mono 大写小标签 + 发光圆点，同主项目 Stitch 语言）
- 标题：`游戏大厅`，其中"游戏"二字用 primary → secondary 渐变文字（bg-clip-text 手法）
- 描述：props.description
- 统计行：3 个统计块 —— `19 款游戏` / `4 大分类` / `键盘 · 触屏可玩`；数字用 `--font-mono`
  + label-caps 风格小标签
- CTA：`🎲 随机开玩` primary 药丸按钮（≥44px 触控高），点击 emit random
- 背景：两个 radial 光晕（primary 20% / secondary 12%，blur），右上 + 左下分布；
  `prefers-reduced-motion` 下无动画（静态光晕可保留）
- 响应式：统计行窄屏（<768px）折行为 wrap；标题降档为 headline-sm

### 4.2 GameCard.vue

```ts
props: {
  game: LocalGame
  featured?: boolean     // 精选变体：描述常显、卡体更大气
  active?: boolean       // 键盘导航选中态（现有 is-keyboard-active 行为）
}
emits: { open: [game: LocalGame] }
```

卡片结构（自上而下）：

- 封面：16:10，`/games/{id}.webp`，加载失败回退分类色渐变占位（现有机制整体迁入，
  brokenCovers 状态改为组件内部 ref，不再由页面管理）
- 播放浮层：hover（及 `:active` 触屏按压）时浮现 —— 半透明暗纱（`rgb(0 0 0 / 0.45)`）
  + 居中 ▶ 圆钮（accent 分类色描边）+ 底部「开玩」文案；过渡 150ms；
  `prefers-reduced-motion` 下仅透明度切换
- 信息区：标题 + 分类 pill（分类色，现有体系）+ 描述（普通卡 1 行 / featured 卡 2 行，
  均始终显示——卡片富化的核心，不依赖 hover）
- 标签 chips：取 `game.tags` 前 2 个，mono 小字 chip
- 键盘选中：`active` 时 outline 3px 分类色（现有样式迁移）；根元素透传
  `data-card-index`（仅全部游戏网格的卡片接收，供 useListShortcuts 的
  `scrollIntoView` 定位；精选区卡片不参与键盘导航索引）
- 分类色继续通过 `--cat-color` CSS 变量注入（localGameCategoryMap 数据源不变）

### 4.3 GamesPage.vue（组合层）

保留全部现有逻辑（逐项不动）：

- `useListFilter`（search/category/sort + 300ms 防抖 + URL 同步 q/cat/sort）
- `usePagination`（page 深链同步 + clamp）
- `useListShortcuts`（j/k/Enter/`/` 键盘导航，data-card-index 与 activeIndex 接线到 GameCard）
- 随机排序（Fisher-Yates）、筛选重置回第 1 页、空态与「清除筛选」

新增：

- `openRandomGame()`：`localGames[Math.floor(Math.random() * localGames.length)]`
  → 复用 handleGameClick 的 `router.resolve + window.open('_blank')` 模式
- `spotlightGames` computed：`localGames.filter(g => g.group === '核心精选')`
  按 `sortOrder` 排序取前 4（当前为：五子棋 / 极速飞车 / 泡泡风暴 / 贪吃蛇）

**精选区显示条件**：`filters.category === 'all' && !debouncedFilters.search.trim() && page === 1`。
理由：搜索或随机排序时精选区是噪音；翻页后顶部内容应直接对齐网格。

## 5. 视觉与响应式规范

- 设计令牌全部走现有 CSS 变量（`--color-*-rgb` / `--space-*` / `--radius-*` /
  `--duration-*` / `--ease-out`），禁止新增硬编码色值（分类色数据源 localGameCategories 除外）
- 区块标题：`★ 精选推荐` / `全部游戏` 用 mono 大写小标签风（label-caps）+ 计数徽章
- 断点行为与现有一致：
  - ≥1280px：240px 侧栏 + 内容列
  - 768–1279px：侧栏隐藏，chips 承担分类
  - <768px：网格 min-column 160px、页边距收紧、Hero 统计折行、精选区 2 列
- 触控目标 ≥44px；hover 不承载唯一信息（播放浮层在 `:active` 同样生效）
- `prefers-reduced-motion`：Hero 光晕静止、卡片浮层仅透明度过渡、无位移缩放

## 6. 数据流

```text
localGames（config，静态）
  → filteredGames（筛选+排序 computed，不变）
  → games（分页切片，不变）→ GameCard 列表
  → spotlightGames（group 过滤 computed，新增）→ GameCard(featured) 列表
键盘导航 activeIndex → GameCard(active)
openRandomGame() / handleGameClick() → router.resolve → window.open 新标签页
```

无后端、无 Store，纯前端 computed 管道保持不变。

## 7. 错误与边界

- 封面缺失回退：迁入 GameCard 内部，行为与现状一致（3 款 pixi 游戏走渐变占位）
- 搜索空态：保留现有空态卡片与「清除筛选」
- 随机开玩：19 款恒有数据，无空态路径
- 精选区显隐切换由 computed 驱动，无闪烁（首帧即正确）

## 8. 验证清单

- [ ] `pnpm lint` / `pnpm typecheck`（vue-tsc）/ `pnpm build` 零错误
- [ ] 浏览器 1440 / 1024 / 768 / 375 四档：无横向滚动、Hero 折行正常、精选区列数正确
- [ ] 功能回归：搜索防抖过滤、分类筛选、随机排序、分页、URL 深链（q/cat/sort/page）、
      键盘导航（j/k/Enter 高亮与打开）、随机开玩 CTA 新标签页
- [ ] 精选区显隐：默认显示；输入搜索词 / 切分类 / 翻页后隐藏；清除后恢复
- [ ] hover 播放浮层桌面可见，触屏 `:active` 可见
- [ ] reduced-motion 模拟下无位移动画

## 9. 不做的事（YAGNI）

- 不引入轮播 / banner 图（无素材，静态门户分区足够）
- 不做浅色主题（P0 阶段维持 dark-first，与既定决策一致）
- 不改 GameShell 与游戏内部
- 不新增依赖
