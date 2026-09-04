# 大厅页门户分区式重构 · 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将大厅页从基础列表形态重构为门户分区式（Hero + 精选推荐 + 全部游戏网格），同时完成组件分层。

**Architecture:** 新建 `HeroSection` / `GameCard` 两个展示组件，`GamesPage` 瘦身为组合层；全部筛选/分页/键盘导航/URL 同步逻辑原样保留。设计细节见 `docs/specs/2026-09-05-games-lobby-redesign-design.md`（已确认）。

**Tech Stack:** Vue 3.5 `<script setup lang="ts">`、现有 CSS 变量设计令牌、无新增依赖、无测试框架（以 vue-tsc / lint / build / 浏览器回归代替）。

---

### Task 1: GameCard.vue（抽出 + 富化）

**Files:**
- Create: `src/components/games/GameCard.vue`

- [ ] 按实现组件：props `{ game: LocalGame; featured?: boolean; active?: boolean }`，emits `open(game)`；封面缺图回退（组件内部 `broken` ref）、hover/:active 播放浮层（AppIcon `ms:play_arrow`，`pointer-events:none` 不拦截卡片点击）、标题+分类 pill+描述（普通 1 行 / featured 2 行）+标签 chips（≤2）、键盘选中 outline；`--cat-color` 注入；attrs（含 `data-card-index`）透传根元素
- [ ] 样式从现 GamesPage `.game-card*` 迁入并扩充；`prefers-reduced-motion` 关闭位移
- [ ] Commit: `refactor(games): 抽出 GameCard 组件并富化（播放浮层/描述/标签）`

### Task 2: HeroSection.vue（新建）

**Files:**
- Create: `src/components/games/HeroSection.vue`

- [ ] 按实现组件：props `{ total: number; categoryCount: number; description: string }`，emits `random`；eyebrow（mono + 发光点）、大标题（「游戏」渐变强调词）、动态描述、3 统计块（19 款游戏 / 4 大分类 / 100% 触屏可玩，mono 数值）、🎲 随机开玩 CTA（primary 渐变药丸 ≥44px，icon `ms:casino`）；双 radial 光晕背景
- [ ] 响应式：<768px 标题降档、统计折行、CTA 不挤压标题
- [ ] Commit: `feat(games): 新增门户 Hero 区组件（统计 + 随机开玩 CTA）`

### Task 3: GamesPage.vue 门户化改写

**Files:**
- Modify: `src/pages/GamesPage.vue`

- [ ] 模板改为：HeroSection → SearchFilterBar（不变）→ 侧栏 + 内容列（精选推荐 section + 全部游戏 section）
- [ ] 新增逻辑：`openRandomGame()`、`spotlightGames`（group=核心精选，sortOrder 前 4）、`showSpotlight`（category=all && 无搜索词 && page===1）、`activeCategoryName`
- [ ] 移除：旧页头标记、coverUrl/brokenCovers/categoryName/categoryColor（已入 GameCard）、全部 `.game-card*` 样式
- [ ] 键盘导航接线：网格卡片 `:active="keyboardActiveIndex === index"` + `:data-card-index="index"`
- [ ] Commit: `feat(games): 大厅页门户分区式布局（Hero + 精选 + 全部游戏）`

### Task 4: 验证与收尾

- [ ] `pnpm typecheck` / `pnpm lint` / `pnpm build` 零错误
- [ ] 浏览器（dev 5556 已运行）：四档宽度（1440/1024/768/375）无横向滚动、Hero 折行、精选列数正确；截图核对视觉
- [ ] 功能回归：搜索防抖 / 分类 / 随机排序 / 分页 / URL 深链 / 键盘导航 / 随机开玩 CTA 新标签页 / 精选显隐条件（搜索词、切分类、翻页隐藏，清除恢复）
- [ ] 修复回归中发现的问题（若有），最终 Commit（含 spec/plan 路径引用）
