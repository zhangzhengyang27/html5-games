# H5 游戏厅 · 大厅 v2 设计（决策工具→设计→落地闭环）

> 日期：2026-09-09
> 状态：实施完成（浏览器四档实测 + lint/typecheck/build 全绿）
> 替代关系：本文替代 2026-09-05 `games-lobby-redesign-design.md`（旧版为轮播大图+侧栏布局）

## 1. 背景

`2026-09-05-games-lobby-redesign-design.md` 完成第一轮门户化改写（图即卡 + Hero 轮播 + 精选推荐 + 全部游戏），但实施后经四档视口实测发现：

1. 80 款仅 17 张 .webp 封面，明暗风格极不统一，"demo 感"明显；
2. 大图轮播在 375px 横版手机吃掉近半屏，且持续暴露封面短板；
3. Hero 轮播 / 侧栏 / 工具栏三处冗余，组件复用率低；
4. GitHub 占位外链与「19 款」硬编码与现状脱节。

经 `ui-refactor-decision/`（决策收集工具，已迁移至 `.archive/`）让用户拍板的 7 项决策推荐案均被采纳：

| # | 决策 | 推荐案 | 落地点 |
|---|---|---|---|
| 1 | 重构幅度 | B 中度重构 | 重排大厅骨架、卡片体系与游戏外壳 |
| 2 | 视觉方向 | A 延续 Linear 暗色 | 保持现有令牌体系 |
| 3 | 封面策略 | A 程序化统一封面 | `GameCover.vue`（Canvas 渲染） |
| 4 | 范围与顺序 | A 先大厅后外壳 | 本轮提交大厅 + `GameShell` 精修 |
| 5 | Hero 形态 | B 静态精选带 | `HallHero.vue`（欢迎区 + 搜索 + 精选） |
| 6 | GitHub 入口 | B 移除占位 | `AppHeader` / `SiteFooter` 改动态计数 |
| 7 | info 栏 | A 保留重设计 | `GameShell.vue` 已加窄屏折叠 + 高自适应 |

## 2. 设计范围

| 对象 | 处理 |
|---|---|
| `src/pages/GamesPage.vue` | 瘦身：移除旧轮播/侧栏/工具栏职责 |
| `src/components/games/HallHero.vue`（新） | 欢迎区 + 主搜索 + 核心精选横带 |
| `src/components/games/GameCover.vue`（新） | Canvas 程序化封面生成器 |
| `src/components/games/GameCard.vue` | 重写为「图即卡」 |
| `src/components/games/HeroSection.vue` | **删除**（被 `HallHero` 替代） |
| `src/components/layout/SearchFilterBar.vue` | **删除**（搜索下放到 `HallHero`） |
| `src/components/layout/AppHeader.vue` | 移除 GitHub 占位链接，计数动态化 |
| `src/components/layout/SiteFooter.vue` | 移除 GitHub 占位链接，计数动态化 |
| `src/assets/main.css` | 新增 5 个设计令牌 |
| `src/components/games/GameShell.vue` | P0（横版按钮裁切）+ 信息栏精修 |

## 3. 页面结构

```text
AppHeader（动态 80 GAMES）
└─ GamesPage
   ├─ HallHero
   │  ├─ eyebrow / 标题 / 描述
   │  ├─ 主搜索（v-model 绑定 + `/` 聚焦 + 清空按钮）
   │  ├─ 随机开玩 CTA（emit(random) → 新标签页跳详情）
   │  └─ 核心精选横带（4 张 GameCard，>1024px 网格 4 列 / ≤1024px 横向 snap）
   ├─ CategoryChips（全部/益智/棋牌/动作/休闲 + 计数）
   └─ 游戏结果区
      ├─ 结果头（标题 + 数量 + 排序 chips）
      ├─ games-grid（桌面 6/5/4/3/2 列阶）
      └─ Pagination
SiteFooter（动态 80 GAMES）
```

## 4. 组件契约

### 4.1 HallHero.vue

```ts
defineProps<{
  featured: LocalGame[]      // 核心精选，固定前 4 款
  total: number               // 顶部「N 款小游戏」
}>()
defineModel<string>('search', { default: '' })  // 与 useListFilter 同一状态
defineEmits<{
  open: [game: LocalGame]
  random: []
}>()
defineExpose<{ focus(): void }>()   // 供 `useListShortcuts` 的 `/` 键调用
```

行为：
- `featured` 为空时整个「核心精选」段不渲染；
- 内部搜索框通过 `v-model:search` 与 `GamesPage` 的 `filters.search` 双向绑定；防抖与 URL 同步由 `useListFilter` 负责；
- 搜索时父组件计算属性 `featuredGames` 返回空数组 → 横带自动隐藏；
- 随机开玩：emit `random` → 父组件 `openRandomGame()` → `router.resolve + window.open('_blank')`。

### 4.2 GameCover.vue

```ts
defineProps<{ game: LocalGame }>()
```

- 内部用模块级缓存 `coverCache: Map<string, string>`（同 id 只绘制一次）；
- 哈希 `id → kind` 决定几何符号；分类 `category` 取分类色；
- 640×400 离屏 Canvas → `toDataURL('image/webp', 0.9)`；
- 8 种图形（同心圆 / 三角 / 菱形 / 准星 / 九宫格 / 波浪 / 闪电 / 四叶）+ 分类色辉光 + 细点阵 + 底部压暗 scrim + 自适应字号游戏标题；
- 全 80 款即开即用，无需任何 .webp 资源。

### 4.3 GameCard.vue

```ts
withDefaults(defineProps<{
  game: LocalGame
  active?: boolean    // 键盘导航选中态
}>(), { active: false })
defineEmits<{ open: [game: LocalGame] }>()
```

- attrs 透传根元素 → `data-card-index` 等可在父级用；
- 选中态通过 `is-keyboard-active` 类切换 outline（分类色 65%）；
- `GameCover` 内嵌承载视觉信息，卡片本体只保留预览 + 选中角标 + hover 播放浮层。

### 4.4 GamesPage.vue（组合层）

保留全部现有逻辑（`useListFilter` / `usePagination` / `useListShortcuts`）+ 新增：

- `featuredGames`：固定 `localGames.filter(g => g.group === '核心精选').slice(0, 4)`；**搜索词非空或分类切到非「全部」时返回空数组**（切分类时自动收起横带，避免在分类语境下列出跨分类的全局精选）；
- `openRandomGame()`：从全量 `localGames` 随机抽一款，调用 `openGame`；
- `activeCategoryName` 等受控 CategoryChips 包装。

## 5. 视觉与响应式

### 5.1 设计令牌（`main.css` 新增）

```css
--color-on-accent-rgb: 12 12 18;     /* 彩色强调按钮/底色之上的近黑文字 */
--page-max-width: 80rem;            /* 版心最大宽度 1280px */
--grid-gap: 1rem;                   /* 游戏网格间距 16px（=space-4） */
--grid-gap-compact: 0.75rem;        /* 窄屏网格间距 12px（=space-3） */
--radius-card: 0.75rem;              /* 卡片统一圆角 12px（=radius-xl） */
--safe-bottom: env(safe-area-inset-bottom, 0px); /* 刘海屏底部安全区 */
```

### 5.2 网格断点（GameCard / GamesPage）

| 视口 | 列数 |
|---|---|
| ≥1280px | 6 列 |
| 1024–1279px | 5 列 |
| 768–1023px | 4 列 |
| 480–767px | 3 列（紧凑间距） |
| <480px | 2 列 |

### 5.3 精选带断点（HallHero）

| 视口 | 形态 |
|---|---|
| ≥1024px | `display: grid; grid-template-columns: repeat(4, 1fr)` |
| <1024px | `display: flex; overflow-x: auto; scroll-snap-type: x mandatory` |

## 6. 数据流

```text
localGames（config，80 款）
  ├─ featuredGames（搜索时为空，否则固定 4 款核心精选）
  └─ filteredGames（search + category + sort + debounce）→ games（分页切片）
keyboardActiveIndex ── GameCard(active)
HallHero search ──── v-model ──── GamesPage filters.search
useListShortcuts(`/` 键) ──── HallHero.expose.focus()
```

## 7. 错误与边界

- 封面渲染失败：`GameCover` 返回空串 → `<img>` 自然降级为占位空；
- 核心精选组为空：横带整段不渲染（不出现空标题）；
- 搜索无结果：「搜索结果 / 0 款」+ 「清除筛选」按钮；
- 翻页越界：`watch(totalPages)` clamp 至 1..totalPages；
- 排序随机：`Fisher-Yates` 在每次 sort 切换时执行一次，不破坏其他状态。

## 8. 验证清单

- [x] `pnpm lint` / `pnpm typecheck` / `pnpm build` 零错误
- [x] 浏览器 1440 / 1024 / 768 / 375 四档：无横向滚动，HallHero/网格/精选带响应式正确
- [x] 功能：搜索（防抖 + URL + 隐藏精选 + 清空恢复）、分类切换、默认/随机排序、分页、URL 深链（q/cat/sort/page）
- [x] 键盘：`/` 聚焦搜索、`j`/`k` 上下移动、`Enter` 打开（默认 enter 在表单中需 focus 出 input）
- [x] 随机开玩 emit 后新标签页打开详情

## 9. 不做的事（YAGNI）

- 不做浅色主题（dark-first 决策 2A 维持）；
- 不改 GameShell 与游戏内部（本轮 P0 + 收纳 → 下一轮精修）；
- 不新增依赖；
- 不再保留旧 HeroSection / SearchFilterBar（已删除，避免视觉/状态语义双轨）。

## 10. 第二轮（2026-09-09 GameShell 精修 + 全量审计）

### 10.1 精选横带显隐收口

`featuredGames` 条件由「仅搜索词非空」收紧为「**搜索词非空或 `filters.category !== 'all'`**」。
语义：核心精选是「门户首屏」的全局推荐位，只在浏览全量时出现；切到单分类后横带自动收起，网格直接呈现该分类内容。

### 10.2 GameShell 信息栏重设计（决策 Q7A 落地）

桌面（≥1024px）常驻 info 栏改为「**头行 + 内容滚动区**」的玻璃卡：

- `aside.gshell__info`：`display:flex; flex-direction:column`，圆角/背景/border 视觉统一，`overflow:hidden`；
- 头行 `.gshell__info-head`：mono 大写「玩法说明」标签 + `--gaccent` 强调色圆点 + 分隔线，`header` 语义标签，桌面显示、窄屏隐藏（窄屏仍由折叠钮承担标题）；
- 内容区 `.gshell__info-body`：`flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin` —— 内容超高时独立滚动，头行保持可见（实测 idle-defense 桌面 info 781px 满高时滚动生效）；
- 窄屏（<1024px）展开态：`body max-height: calc(42vh - 44px)`，toggle `flex-shrink:0`，超高内容同样收敛为内部滚动。

### 10.3 全量布局审计

80 款游戏页 × {375×812, 1440×900} 两个视口的脚本化全量审计（headless chromium，构建产物）：
逐页采集 console/pageerror、文档横向滚动、`.gshell__stage/info/bar/foot/gs-card` 越界、info 折叠/展开状态。

结果（两轮，含本次 info 重构后）：**0 页面错误、0 console error、0 越界、0 横向溢出**。
代表深验：dino-runner（ratio=3 最扁横版）、tetris（0.56 竖版满高）、idle-defense（info 内容最长）等，桌面与 375 均健康。