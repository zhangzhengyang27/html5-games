# H5 游戏厅（html5-games）

> 79 款可直接游玩的 HTML5 小游戏合集 — 纯前端静态站点，解除 PC-only 限制，完整支持响应式布局与触屏操作。

[![CI](https://github.com/zhangzhengyang27/html5-games/actions/workflows/ci.yml/badge.svg)](https://github.com/zhangzhengyang27/html5-games/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE) ![技术栈](https://img.shields.io/badge/Vue-3.5-42b883) ![构建](https://img.shields.io/badge/Vite-5-646cff) ![语言](https://img.shields.io/badge/TypeScript-strict%20core-3178c6) ![样式](https://img.shields.io/badge/Tailwind-v4-06b6d4) ![引擎](https://img.shields.io/badge/PixiJS-8-e60083)

## 快速开始

```bash
pnpm install
pnpm dev        # http://localhost:5556
```

```bash
pnpm build      # 生产构建
pnpm preview    # 预览生产构建
pnpm lint       # ESLint 检查（零错误）
pnpm typecheck  # vue-tsc 类型检查
pnpm test       # vitest 单元测试
```

## 游戏目录（79 款）

| 分类 | 数量 | 代表游戏 |
|------|------|----------|
| 益智 | 20 | 接水管 · 2048 · 俄罗斯方块 · 华容道 · 推箱子 |
| 棋牌 | 7 | 五子棋（人机 + 双人）· 黑白棋 · 井字棋 |
| 动作 | 25 | 飞机大战 · 无尽跑酷 · 坦克大战 · 是男人就下 100 层 · 太空侵略者 |
| 休闲 | 27 | 贪吃蛇 · 跳一跳 · 极速飞车 · 打砖块 · 粒子烟花 |

完整目录与实时筛选直接在游戏大厅浏览（`/games`），支持搜索 / 分类 / 排序深链。65 款游戏支持键盘 + 鼠标 + 触屏操作，14 款为键盘专用（触屏虚拟按键规划中），音效为 WebAudio 实时合成（零素材依赖，全局静音开关持久化）。

## 架构

```text
src/
├── games/               # 79 款游戏 .vue（每款独立懒加载 chunk；registry.ts 经 import.meta.glob 映射）
├── pages/
│   ├── GamesPage.vue    # 大厅：搜索防抖 / 分类筛选 / 随机排序 / URL 深链 / 键盘导航
│   └── GameDetailPage.vue # 详情：import.meta.glob 静态映射，无运行时 SFC 编译器
├── components/
│   ├── ErrorFallback.vue # 详情页渲染异常降级（重试界面）
│   ├── games/           # GameShell（统一外壳）/ HallHero（首屏）/ GameCard / GameCover（程序化封面，gameCoverRender + coverEncode.worker）
│   ├── layout/          # AppHeader / Pagination / SiteFooter
│   └── common/          # AppIcon / AppButton / AppInput / CategoryChips
├── composables/         # useGameAudio / useGameBgm / useCanvas(Stage) / useAnimationLoop / 列表类
├── config/games.ts      # 游戏元数据（分类 / 分组 / 标签 / 排序）
├── router/index.ts      # /games 大厅与 /game/:id 整屏游戏页
├── types/               # 共享类型定义
├── utils/               # highScore（最高分读写）/ keyboard（输入目标判定）
└── assets/main.css      # 设计令牌（dark-first，CSS 变量 + Tailwind v4 @theme）
```

要点：

- **无后端依赖**：全部数据本地化，构建后是纯静态站点，可部署到任意静态托管。
- **静态导入代替运行时编译**：游戏组件经 `import.meta.glob` 构建期代码分割，首屏不含任何游戏代码。
- **设计令牌体系**：颜色 / 间距 / 圆角 / 动效全部走 CSS 变量，与主项目视觉语言一致。
- **响应式**：游戏网格 6/5/4/3/2 列（断点 1280 / 1024 / 768 / 480px），GameShell info 栏 <1024px 折叠到舞台下方；触控目标 ≥44px，尊重 `prefers-reduced-motion`。
- **最高分本地持久化**：绝大多数游戏使用统一的 `h5g:<id>-best` localStorage 键；少数为扩展键（记忆翻牌按棋盘尺寸、五子棋 / 井字棋计分、猜单词战绩、推箱子步数），pixi-fireworks / pixi-pong 为观赏类不持久化。

## 玩法参考来源

以下 36 个开源项目在玩法设计上为本项目提供了参考。所有 79 款游戏均为参考玩法后**从零重写**的原创实现（Canvas 2D / PixiJS / DOM），未复制任何源代码、美术素材或音频资源；名称与角色形象亦与原作无关（个别经典玩法通用名除外）。

[EvanBacon/Expo-Crossy-Road](https://github.com/EvanBacon/Expo-Crossy-Road) · [Fairy-Neko/miniRAID_melon](https://github.com/Fairy-Neko/miniRAID_melon) · [FreezingMoon/AncientBeast](https://github.com/FreezingMoon/AncientBeast) · [HasangerGames/suroi](https://github.com/HasangerGames/suroi) · [JSLegendDev/2d-portfolio-kaboom](https://github.com/JSLegendDev/2d-portfolio-kaboom) · [JSLegendDev/JavaScript-Metroidvania](https://github.com/JSLegendDev/JavaScript-Metroidvania) · [Kevin-Liu-01/Claude-of-Tanks](https://github.com/Kevin-Liu-01/Claude-of-Tanks) · [Larkenx/Rotten-Soup](https://github.com/Larkenx/Rotten-Soup) · [MattSurabian/DuckHunt-JS](https://github.com/MattSurabian/DuckHunt-JS) · [Priler/dino3d](https://github.com/Priler/dino3d) · [TheFrogThatIs/Sp-ce-Invaderz-Game](https://github.com/TheFrogThatIs/Sp-ce-Invaderz-Game) · [TiagoSilvaPereira/simple-3d-fps](https://github.com/TiagoSilvaPereira/simple-3d-fps) · [aaron5670/PokeMMO-Online-Realtime-Multiplayer-Game](https://github.com/aaron5670/PokeMMO-Online-Realtime-Multiplayer-Game) · [abdellatifAhammad/bounce_tales](https://github.com/abdellatifAhammad/bounce_tales) · [bemusic/bemuse](https://github.com/bemusic/bemuse) · [codeKonami/labyrinth](https://github.com/codeKonami/labyrinth) · [commandojs/CommandoJS](https://github.com/commandojs/CommandoJS) · [craig7351/fake-whiteout-survival](https://github.com/craig7351/fake-whiteout-survival) · [damian-pastorini/reldens](https://github.com/damian-pastorini/reldens) · [ellisonleao/clumsy-bird](https://github.com/ellisonleao/clumsy-bird) · [ertugrulcetin/enion](https://github.com/ertugrulcetin/enion) · [ertugrulcetin/wizard-masters](https://github.com/ertugrulcetin/wizard-masters) · [excaliburjs/sample-jelly-jumper](https://github.com/excaliburjs/sample-jelly-jumper) · [excaliburjs/sample-platformer](https://github.com/excaliburjs/sample-platformer) · [excaliburjs/sample-shootemup](https://github.com/excaliburjs/sample-shootemup) · [excaliburjs/sample-tactics](https://github.com/excaliburjs/sample-tactics) · [ganlvtech/phaser-catch-the-cat](https://github.com/ganlvtech/phaser-catch-the-cat) · [halftheopposite/TOSIOS](https://github.com/halftheopposite/TOSIOS) · [jelster/space-truckers](https://github.com/jelster/space-truckers) · [johannes-do/multiplayer-babylon-js-game](https://github.com/johannes-do/multiplayer-babylon-js-game) · [kubowania/mario](https://github.com/kubowania/mario) · [kubowania/zelda](https://github.com/kubowania/zelda) · [nicholas-ochoa/OpenSC2K](https://github.com/nicholas-ochoa/OpenSC2K) · [pshenok/server-survival](https://github.com/pshenok/server-survival) · [shaoruu/mine.js](https://github.com/shaoruu/mine.js) · [ulookuglynoob/HighSpeed](https://github.com/ulookuglynoob/HighSpeed)

## 路由

| 路径 | 说明 |
|------|------|
| `/games` | 游戏大厅（`?q=&cat=&sort=&page=` 深链可分享） |
| `/game/:id` | 游戏整屏页（隐藏顶栏，应用内路由跳转；卡片为真实链接，中键 / Cmd+点击可开新标签） |

## 说明

- 图标为构建期内联 SVG（`scripts/generate-icons.mjs` 从 `@material-symbols/svg-300` 生成 29 个图标的 path 映射，无字体文件、无在线 API 依赖）；设计字体经 Google Fonts 加载并带系统字体兜底。
- 79 款游戏封面由 `GameCover` 程序化生成（暗色基底 + 分类色辉光 + 确定性几何符号），零图片素材、款款不同。
