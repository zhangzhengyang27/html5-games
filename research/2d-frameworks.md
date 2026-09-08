# HTML5 2D 游戏框架 / 渲染引擎调研对比报告

> **查询时点**：2026-09-09（北京时间）｜ **调研对象**：Phaser、PixiJS、Kaplay（原 Kaboom.js）、MelonJS、Excalibur
> **数据口径**：GitHub stars / 最近 commit 来自 GitHub REST API（`api.github.com/repos/{owner}/{repo}`）；npm 周下载量来自 npm downloads API（`api.npmjs.org/downloads/point/last-week/{pkg}`，统计区间 2026-08-31 ~ 2026-09-06）；包体积为 2026-09-09 通过 jsDelivr CDN 下载对应版本主构建文件后本地 `gzip -c` 实测（方法可复现）。
> **标记约定**：`【已核证】` = 来自官方源（官网 / GitHub 仓库与 API / npm registry / 官方文档）可追溯的事实；`【观点】` = 调研者基于上述事实作出的评价与推断；`未查到` = 多方检索未获得可靠数据，明确标注，不作推测。

---

## 0. 结论速览（TL;DR）

| 框架 | 定位 | 周下载 | 体积(gzip) | 内置物理 | TS | 与 Vue3 集成 | 一句话判断 |
|---|---|---|---|---|---|---|---|
| **PixiJS** | 2D 渲染引擎（非游戏框架） | 92.0 万 | ~231 KB | 无 | 原生 TS | 无官方绑定，手动挂载 | 性能最强、生态最大，但只解决"画"，不解决"游戏系统" |
| **Phaser** | 全功能 2D 游戏框架 | 29.4 万 | ~355 KB | Arcade + Matter.js | 官方 .d.ts（源码 JS） | 无官方绑定（vue-phaser3 已休眠） | 功能最全、社区最大，适合中大型游戏，包体最重 |
| **Kaplay** | 轻量 2D 游戏库 | 6,709 | ~70 KB | 内置轻量物理 | 原生 TS | 无 | 最轻最快上手，适合小型休闲/街机，生态小 |
| **Excalibur** | TS 原生 2D 游戏引擎 | 8,665 | ~148 KB | Arcade + Realistic 双求解器 | 原生 TS | 无 | 轻量+TS 友好，文档好，适合中等规模 |
| **MelonJS** | 2.5D 游戏引擎 | 758 | 官方 ~250 KB minzipped | 内置（polygon-accurate） | 自带 .d.ts | 无 | 能力全但社区极小、学习成本偏高，WebGPU 前瞻 |

**针对「Vue3 + Vite + TS、23 款原生 H5 小游戏合集、移动端优先、2D 街机/休闲/益智」场景的核心判断（观点）**：

1. **五个框架均无官方 Vue3 绑定**（已核证：npm 检索未发现任何活跃的官方集成包；`vue-phaser3` 存在但 2022 年后再未更新；`@tsparticles/vue3` 是粒子库组件，与本主题无关）。Vue 集成一律走「手动挂载 + 生命周期管理」模式（`onMounted` 创建引擎实例挂到 canvas 容器，`onUnmounted` 销毁），这对合集项目反而是优点：**框架实例与 Vue 组件完全解耦，互不污染**。
2. 若目标是"**继续轻量、逐个游戏独立**"：**Kaplay** 体积最小（~70 KB gzip）、上手最快、对街机/休闲/益智高度对口，是当前合集场景下引入框架的最自然选择；代价是生态小、需要打包器（Vite 已满足）。
3. 若目标是"**未来做更大、更完整的游戏**"：**Phaser 4** 是唯一"开箱即全"的选择（场景/物理/音频/输入/资源/Tilemap 全内置、编辑器与插件生态成熟），代价是 ~355 KB gzip 的体积与学习成本。
4. **PixiJS** 适合"继续手写游戏逻辑但想要更优渲染性能"的折中——它不接管游戏系统，只是把渲染层升级，与你现有 23 款"原生 Canvas/少量 PixiJS 手写"的技术栈迁移成本最低（且已经用了一部分）。
5. **Excalibur / MelonJS** 处于中间地带：Excalibur TS 体验与文档最好、体积小，但渲染以 Canvas 2D 为主，海量精灵场景性能弱于 WebGL 系；MelonJS 功能完整且支持 WebGPU，但周下载仅 758、社区极小，选型风险最高。

---

## 1. Phaser

| 字段 | 内容 |
|---|---|
| 官网 | https://phaser.io |
| GitHub | https://github.com/phaserjs/phaser（原 `photonstorm/phaser`，API 返回 301 重定向至 phaserjs/phaser，已核证） |
| GitHub stars | **40,279**（查询时点 2026-09-09，来源：https://api.github.com/repos/phaserjs/phaser） |
| 最近一次 commit | **2026-08-21**（default branch，sha `02d8931`，消息 "Create CHANGELOG-v4.3.md"，来源：https://api.github.com/repos/phaserjs/phaser/commits?per_page=1） |
| 开源协议 | **MIT**（来源：GitHub API license 字段） |
| npm 包 / 周下载 | `phaser`，周下载 **293,758**（2026-08-31~09-06，来源：https://api.npmjs.org/downloads/point/last-week/phaser）；最新版 **4.2.1**（2026-07-09 发布，来源：https://www.npmjs.com/package/phaser） |
| 渲染方式 | **Canvas + WebGL（自动选择）**。Phaser 4 对 WebGL 渲染器做了"节点式"架构重写（官方 v4.0.0 发布说明，https://github.com/phaserjs/phaser/releases/tag/v4.0.0）；实测 dist（v4.2.1）含 `getContext("webgl")/("experimental-webgl")` 与 `getContext("2d")` 回退，**webgpu 关键字 0 次**——【已核证】截至 4.2.1 无 WebGPU |
| 2D 定位 | 全功能 2D 游戏框架（官方描述 "2D game framework … desktop and mobile web browsers"，来源：GitHub API description） |
| TypeScript 支持 | npm `types` 字段指向 `./types/phaser.d.ts`（官方类型声明，已核证）；但仓库源码以 JavaScript 为主（GitHub 语言统计：JS 16.6 MB vs TS 0.06 MB，https://api.github.com/repos/phaserjs/phaser/languages）——即"**JS 源码 + 官方手写 .d.ts**"，官方模板同时提供 TS 版本【观点：类型覆盖完整但非 TS 源码，深度自定义时类型可能滞后】 |
| 核心特性 | 场景管理（Scene）、资源加载（Loader/Atlas）、精灵与动画系统、音频（WebAudio + HTML5 Audio）、输入（键盘/鼠标/触摸/手柄）、Tilemap（Tiled 工作流）、摄像机、粒子、补间、文本/九宫格 UI、滤镜与光照（Phaser 4 新增统一 Filter 系统、SpriteGPULayer 单 draw call 百万精灵、TilemapGPULayer，来源：v4.0.0 release notes） |
| 内置物理 | **Arcade Physics + Matter.js 双内置**（【已核证】仓库 `src/physics/` 含 `arcade/` 与 `matter-js/` 目录，https://github.com/phaserjs/phaser/tree/master/src/physics）；v3 时代另有 Impact（旧版本遗留，Phaser 4 未确认保留） |
| 体积定位 | **重量级**。实测 `dist/phaser.min.js`（v4.2.1）≈ 1.38 MB raw / **≈355 KB gzip**（2026-09-09 实测，https://cdn.jsdelivr.net/npm/phaser@4.2.1/dist/phaser.min.js） |
| 学习曲线 / 文档 | 【观点】学习曲线中等：概念多（场景/物理/动画/输入），但官方文档（https://docs.phaser.io）、数百个官方示例（https://phaser.io/examples）、Phaser Editor（v5 已支持 Phaser 4）与大量书籍/课程/中文教程，使上手路径最成熟。v4.0.0 发布说明还附带了 28 份官方 AI Agent Skill 文件 |
| 社区生态 | **最大**：Discord 社区活跃、第三方插件丰富（如 `phaser3-rex-plugins`，v1.80.20，2026-03 仍在更新，https://www.npmjs.com/package/phaser3-rex-plugins）、官方编辑器 Phaser Editor、大量模板与教程 |
| 移动端 / Web 适配 | 官方定位即包含 mobile web；内置触摸输入与手柄支持；Phaser 4 的 GPU 渲染对移动端性能友好【已核证】；【观点】主要负担是 ~355 KB gzip 的首屏体积与内存占用 |
| Vue3 集成 | **无官方绑定**（未查到 Phaser 官方 Vue 集成库）。`vue-phaser3` npm 包真实存在（v3.2.1）但最后更新于 **2022-09-07**（已休眠 4 年，https://www.npmjs.com/package/vue-phaser3）；`@tsparticles/vue3` 活跃（v4.4.0，2026-08 更新）但与 Phaser 无关（粒子库组件）。社区做法为手动挂载：Vue 组件内 `onMounted` 创建 Phaser.Game、`onUnmounted` 销毁【观点：对该合集项目而言手动挂载最可控】 |
| 适用场景 | 中大型 2D 游戏（动作/平台/RPG/休闲）、需要完整框架能力与编辑器支持、团队协作、希望长期迭代的正式产品 |
| 不适用场景 | 极致轻量场景（首屏体积敏感）、纯渲染层需求（杀鸡用牛刀）、每个 H5 游戏都独立引入框架的重量级合集 |

---

## 2. PixiJS

| 字段 | 内容 |
|---|---|
| 官网 | https://pixijs.com |
| GitHub | https://github.com/pixijs/pixijs |
| GitHub stars | **48,137**（查询时点 2026-09-09，来源：https://api.github.com/repos/pixijs/pixijs） |
| 最近一次 commit | **2026-09-08**（sha `75865b2`，"fix: keep per-target stencil state…"，来源：https://api.github.com/repos/pixijs/pixijs/commits?per_page=1） |
| 开源协议 | **MIT**（GitHub API license 字段） |
| npm 包 / 周下载 | `pixi.js`，周下载 **920,303**（五者最高，来源：https://api.npmjs.org/downloads/point/last-week/pixi.js）；最新版 **8.20.1** |
| 渲染方式 | **WebGPU + WebGL（自动选择），Canvas 2D 回退**。官网原话 "the fastest 2D **WebGPU/WebGL** renderer"（https://pixijs.com，已核证）；实测 dist（v8.20.1）含 `getContext("webgpu")×2`、webgpu 关键字 91 处、webgl 172 处、`getContext("2d")` 回退若干 |
| 2D 定位 | 2D 渲染引擎（"HTML5 Creation Engine"），**不是游戏框架**——不提供场景/物理/音频/输入等游戏系统 |
| TypeScript 支持 | **原生 TypeScript**（源码 TS 5.9 MB 主导，https://api.github.com/repos/pixijs/pixijs/languages；npm `types: lib/index.d.ts`） |
| 核心特性 | 场景图（Container/DisplayObject）、Sprite/纹理/精灵表、动画、滤镜与混合、粒子、文本（含 BitmapFont）、图集与资源加载（Assets）、RenderTexture、九宫格；**无内置**：场景管理、物理、音频、输入抽象（需自建或第三方插件）【已核证】 |
| 内置物理 | **无**（渲染器定位；未内置物理引擎） |
| 体积定位 | **中-重量级**。实测 `dist/pixi.min.js`（v8.20.1）≈ 819 KB raw / **≈231 KB gzip**（https://cdn.jsdelivr.net/npm/pixi.js@8.20.1/dist/pixi.min.js） |
| 学习曲线 / 文档 | 【观点】中等偏低：渲染 API 简洁直观，文档（pixijs.com/tutorials）、示例（pixijs.io/examples）、官方 Discord 齐全；但因不含游戏系统，做完整游戏仍需自己补场景/循环/物理 |
| 社区生态 | **大且活跃**：数百家品牌使用（官网背书）、持续高频发版、官方与社区教程/插件众多、AI 时代官方还发布了 agent skills（官网首页） |
| 移动端 / Web 适配 | 触摸事件支持、WebGPU/WebGL 高性能渲染适合移动端【已核证】；【观点】需自行处理 DPR/缩放适配，无内置"适配层" |
| Vue3 集成 | **无官方绑定**（未查到）。`@tsparticles/vue3` 虽活跃且常被误解为 PixiJS 的 Vue 封装，实为独立粒子特效库（tsParticles）的 Vue3 组件，不基于 PixiJS。常见集成方式为手动挂载（组件生命周期内创建/销毁 `Application`） |
| 适用场景 | 高性能 2D 渲染需求（大量精灵/特效/粒子/UI 动效）、已有自研游戏逻辑只换渲染层、数据可视化、混合 H5 场景；与你当前"原生 Canvas + 少量 PixiJS 手写"的技术栈迁移成本最低 |
| 不适用场景 | 希望"开箱即用"完整游戏系统（场景/物理/音频）的快速开发；需要内置编辑器与玩法工具链的项目 |

---

## 3. Kaplay（原 Kaboom.js）

| 字段 | 内容 |
|---|---|
| 官网 | https://kaplayjs.com |
| GitHub | https://github.com/kaplayjs/kaplay |
| GitHub stars | **1,788**（查询时点 2026-09-09，来源：https://api.github.com/repos/kaplayjs/kaplay） |
| 最近一次 commit | **2026-09-06**（sha `fd85f0b`，"chore: make breaking changes a heading…"，来源：https://api.github.com/repos/kaplayjs/kaplay/commits?per_page=1） |
| 开源协议 | **MIT**（GitHub API license 字段） |
| npm 包 / 周下载 | `kaplay`，周下载 **6,709**（来源：https://api.npmjs.org/downloads/point/last-week/kaplay）；npm 最新版 **3001.0.19**（版本号体系非常规，2025-06 发布）；GitHub 侧已推进 **4000.0.0-alpha.27.1**（2026-05-12 发布，https://github.com/kaplayjs/kaplay/releases）——【已核证】稳定版 npm 落后于 GitHub 开发节奏 |
| 渲染方式 | **WebGL（自动检测）+ Canvas 2D 回退**。实测 dist（3001.0.19）含 `getContext("webgl")×1` 与 `getContext("2d")×5`，webgpu 0 次；master（v4000 alpha）`src/gfx/` 渲染后端正在重构（已核证目录内容：canvas.ts / draw/* 等，未见 webgl/webgpu 模块文件） |
| 2D 定位 | 2D 游戏库（官网："JavaScript and TypeScript game library … feels like a game"），组件式 API（`sprite/pos/area/body/health` 等） |
| TypeScript 支持 | **原生 TypeScript**（源码 TS 1.29 MB 主导，https://api.github.com/repos/kaplayjs/kaplay/languages）；npm 提供类型声明并支持 `import "kaplay/global"` 全局类型；官网明示 "Strong support for TypeScript included"（https://kaplayjs.com） |
| 核心特性 | 场景（`scene()`）、组件系统、精灵/动画、音频、输入（键盘/鼠标/触摸/游戏手柄）、资源加载（`loadSprite/loadSound`）、Tilemap（`level()` API，基础型）、摄像机、文本、粒子、UI 元素；自带 **KAPLAYGROUND** 网页编辑器与 **90+ 示例**（README：https://cdn.jsdelivr.net/npm/kaplay@3001.0.19/README.md） |
| 内置物理 | **内置轻量物理**（`body()`/`area()` 组件：重力、跳跃、速度、碰撞事件 `onCollide`），**非**外部物理引擎（如 Matter）【已核证，README 组件示例】 |
| 体积定位 | **轻量级**（五者最小）。实测 `dist/kaplay.js`（3001.0.19）≈ 189 KB raw / **≈70 KB gzip**（https://cdn.jsdelivr.net/npm/kaplay@3001.0.19/dist/kaplay.js） |
| 学习曲线 / 文档 | 【观点】最低：块状命令式 API 贴近自然语言，官网主打 "Easy to learn, easy to teach"，文档（kaplayjs.com/doc）、90+ 示例与 KAPLAYGROUND 即写即玩；适合初学者与快速原型 |
| 社区生态 | **中小**：Discord、官方定期发布 "State of KAPLAY" 报告与 Game Jam；存在第三方工具（如 `@stanko/kaplay-inspector`，2026-08 仍更新）；示例与教程规模明显小于 Phaser/PixiJS |
| 移动端 / Web 适配 | 内置触摸与游戏手柄支持【已核证】；体积小利于移动端首屏；README 明确需 Vite/ESBuild 等打包器（你的 Vite 项目天然满足） |
| Vue3 集成 | **无官方绑定**（npm 检索 "kaplay vue" 无任何集成包，已核证）；集成需手动挂载（组件挂载时初始化、卸载时销毁）【观点：组件式 API 与 Vue 组件模型互不冲突，手动挂载很顺】 |
| 适用场景 | 休闲/街机/益智小游戏、快速原型与 Game Jam、教学演示、**轻量 H5 游戏合集**（单游戏体积预算紧张时）、希望最快上手 |
| 不适用场景 | 大型/长线项目（生态与工具链不足）、需要精细物理模拟（如刚体堆叠）、需要成熟可视化编辑器场景编辑 |

---

## 4. MelonJS

| 字段 | 内容 |
|---|---|
| 官网 | https://melonjs.org（自动抓取被 robots.txt 拦截，但对浏览器用户可访问） |
| GitHub | https://github.com/melonjs/melonJS |
| GitHub stars | **6,389**（查询时点 2026-09-09，来源：https://api.github.com/repos/melonjs/melonJS） |
| 最近一次 commit | **2026-09-07**（sha `5ab23f5`，"Renderer: two caches that never hit, one per backend"，来源：https://api.github.com/repos/melonjs/melonJS/commits?per_page=1） |
| 开源协议 | **MIT**（GitHub API license 字段） |
| npm 包 / 周下载 | `melonjs`，周下载 **758**（五者最低，来源：https://api.npmjs.org/downloads/point/last-week/melonjs）；最新版 **20.3.0**（2026-08-31 发布） |
| 渲染方式 | **WebGPU / WebGL 2 / Canvas 2D 自动回退**（官方 README 原话："Runs on WebGPU, WebGL 2 or Canvas2D with automatic fallback … AUTO mode tries WebGPU first"；仓库含 WGSL 着色器 47 KB，https://api.github.com/repos/melonjs/melonJS/languages —— 已核证 WebGPU 支持） |
| 2D 定位 | **2.5D 游戏引擎**（正交/透视相机、GPU tilemap、后处理、自定义着色器、3D mesh 支持，README） |
| TypeScript 支持 | 官方称 "vanilla JS/TS"；npm `types: ./build/index.d.ts` 自带类型声明；源码为 JS + TS 混合（语言统计 JS 5.5 MB / TS 2.5 MB）——【观点】TS 支持可用但"TS 原生程度"弱于 Excalibur/Kaplay/PixiJS |
| 核心特性 | 场景/状态管理、实体组件、精灵与动画、音频、输入、资源加载、**Tiled 深度集成**（README："modern Tiled workflows"）、相机、粒子、补间、后处理、UI；渲染 API 采用 Canvas2D 风格（`save/restore/translate/fillRect…`，官方称"会 HTML5 Canvas 就会 melonJS"） |
| 内置物理 | **内置物理引擎**（README 称 "polygon-accurate physics"，多边形精确碰撞），非外部引擎【已核证】 |
| 体积定位 | 官方 README 口径：**~250 KB minzipped**、零依赖、可 tree-shake（https://cdn.jsdelivr.net/npm/melonjs@20.3.0/README.md）；实测：npm ESM 入口 `build/index.js`（未压缩）≈ 2.1 MB raw / ≈520 KB gzip（https://cdn.jsdelivr.net/npm/melonjs@20.3.0/build/index.js）——**两口径差异大**，实际体积取决于打包压缩效果【观点：按官方口径属轻-中量级，但需以真实打包为准】 |
| 学习曲线 / 文档 | 【观点】中等偏上：API 量大（完整引擎）、官方文档位于 melonjs.org（docs 目录）、示例较少；社区问答与教程数量明显少于 Phaser/PixiJS |
| 社区生态 | **小**：Discord 存在、GitHub 维护活跃（2026-08 连续发版 20.1/20.2/20.3），但用户规模、第三方插件、中文资料都很少 |
| 移动端 / Web 适配 | 三后端自动回退天然适配不同设备与 WebGPU 新浏览器【已核证】；【观点】无专门移动端框架级封装，性能取决于使用方式 |
| Vue3 集成 | **无官方绑定**（npm 检索 "melonjs vue" 无集成包，已核证）；需手动挂载 |
| 适用场景 | 需要完整引擎能力且接受小社区的中型 2D/2.5D 游戏、深度 Tiled 关卡工作流、希望提前站上 WebGPU 的技术团队 |
| 不适用场景 | 追求快速原型与丰富生态的项目、需要大量社区/教程支撑的团队、以休闲小游戏快速迭代为主的合集 |

---

## 5. Excalibur

| 字段 | 内容 |
|---|---|
| 官网 | https://excaliburjs.com |
| GitHub | https://github.com/excaliburjs/Excalibur |
| GitHub stars | **2,342**（查询时点 2026-09-09，来源：https://api.github.com/repos/excaliburjs/Excalibur） |
| 最近一次 commit | **2026-09-07**（sha `4a23dd1`，"perf: Better realistic collision perf + CI benches"，来源：https://api.github.com/repos/excaliburjs/Excalibur/commits?per_page=1） |
| 开源协议 | **BSD-2-Clause**（GitHub API license 字段；官网明示 "Excalibur public projects are BSD 2 Clause"） |
| npm 包 / 周下载 | `excalibur`，周下载 **8,665**（来源：https://api.npmjs.org/downloads/point/last-week/excalibur）；最新版 **0.32.0**（2025-12-23 发布） |
| 渲染方式 | **Canvas 2D 为主 + WebGL/WebGL2 路径**。实测 dist（v0.32.0）含 `getContext("2d")×21`、`getContext("webgl")×1`、`getContext("webgl2")×1`（https://cdn.jsdelivr.net/npm/excalibur@0.32.0/build/dist/excalibur.min.js）——【已核证】Canvas 2D 是主力渲染路径，WebGL 用于部分能力（后处理/高级特效，GLSL 存在于仓库）【观点：海量精灵场景性能上限低于 PixiJS/Phaser 4 的 GPU 渲染】 |
| 2D 定位 | 2D 游戏引擎（官网："Your friendly TypeScript 2D game engine for the web"，Actor/Entity-Component 架构） |
| TypeScript 支持 | **原生 TypeScript**（官网："built from the ground up for TypeScript"；语言统计 TS 3.7 MB 主导；npm `types: build/dist/excalibur.d.ts`） |
| 核心特性 | 场景（Scene）、Actor + ECS（Entity/Component）、Sprite/动画/精灵表、音频、输入（键盘/鼠标/触摸/手柄）、资源加载（Loader）、Tilemap（官方 Tiled 插件 `@excaliburjs/plugin-tiled`，v0.32.0，2025-12 更新，https://www.npmjs.com/package/@excaliburjs/plugin-tiled）、相机、粒子、后处理、UI 组件；官方 API 文档随版本自动更新 |
| 内置物理 | **内置两套求解器**：Arcade（AABB，平台/俯视角）与 Realistic（刚体，堆叠/弹球类），官方文档明确（https://excaliburjs.com/docs/physics/）；未查到官方 Matter.js 集成包（`@excaliburjs/plugin-matterjs` 不存在，已核证 npm） |
| 体积定位 | **轻-中量级**。实测 `build/dist/excalibur.min.js`（v0.32.0）≈ 574 KB raw / **≈148 KB gzip** |
| 学习曲线 / 文档 | 【观点】偏低：官网提供 10 分钟教程（https://excaliburjs.com）、API 文档全版本自动更新、示例（samples）齐全、API 命名清晰（Actor/CollisionType 等概念直观）；TS 类型体验是五者中最顺滑之一 |
| 社区生态 | **中小**：Discord、官方示例与插件集（Tiled/JSFX 等）；第三方生态与中文资料少于 Phaser/PixiJS |
| 移动端 / Web 适配 | 官网："work in the majority of browsers, including mobile"，支持触摸输入、可经 Cordova/Electron 打包【已核证】；【观点】Canvas 2D 主渲染在低端移动设备高精灵量场景需要自行优化 |
| Vue3 集成 | **无官方绑定**（npm 检索 "excalibur vue" 无集成包，已核证）；需手动挂载 |
| 适用场景 | TS 优先的中等规模 2D 游戏、ECS 架构偏好者、需要清晰文档与低上手成本、平台跳跃/俯视角/堆叠物理类 |
| 不适用场景 | 极致渲染性能需求（海量精灵/复杂滤镜）、需要国内社区资料支撑的项目 |

---

## 6. 五框架横向对比表

| 对比项 | Phaser 4 | PixiJS 8 | Kaplay | MelonJS 20 | Excalibur 0.32 |
|---|---|---|---|---|---|
| **官网** | phaser.io | pixijs.com | kaplayjs.com | melonjs.org | excaliburjs.com |
| **GitHub** | github.com/phaserjs/phaser | github.com/pixijs/pixijs | github.com/kaplayjs/kaplay | github.com/melonjs/melonJS | github.com/excaliburjs/Excalibur |
| **Stars（2026-09-09）** | 40,279 | **48,137** | 1,788 | 6,389 | 2,342 |
| **最近 commit（2026-09-09 时点）** | 2026-08-21 | **2026-09-08** | 2026-09-06 | 2026-09-07 | 2026-09-07 |
| **开源协议** | MIT | MIT | MIT | MIT | BSD-2-Clause |
| **npm 包** | phaser | pixi.js | kaplay | melonjs | excalibur |
| **周下载（08-31~09-06）** | 293,758 | **920,303** | 6,709 | 758 | 8,665 |
| **最新版（2026-09-09）** | 4.2.1 | 8.20.1 | 3001.0.19（GitHub 侧 4000 alpha） | 20.3.0 | 0.32.0 |
| **渲染** | WebGL + Canvas（无 WebGPU） | **WebGPU + WebGL + Canvas 回退** | WebGL + Canvas 回退（无 WebGPU） | **WebGPU + WebGL2 + Canvas 自动回退** | Canvas 2D 为主 + WebGL/2 |
| **定位** | 全功能 2D 游戏框架 | 2D 渲染引擎（非游戏框架） | 轻量 2D 游戏库 | 2.5D 游戏引擎 | TS 2D 游戏引擎 |
| **TS 支持** | 官方 .d.ts（源码 JS） | 原生 TS | 原生 TS | 自带 .d.ts（JS/TS 混合源码） | 原生 TS |
| **场景管理** | ✅ | ❌（无） | ✅ | ✅ | ✅ |
| **精灵/动画** | ✅ | ✅（渲染层） | ✅ | ✅ | ✅ |
| **音频** | ✅ | ❌（无） | ✅ | ✅ | ✅ |
| **输入** | ✅（键鼠/触摸/手柄） | ❌（无抽象） | ✅（键鼠/触摸/手柄） | ✅ | ✅（键鼠/触摸/手柄） |
| **资源加载** | ✅ | ✅（Assets） | ✅ | ✅ | ✅ |
| **Tilemap** | ✅（Tiled） | 需插件 | ✅（level API，基础） | ✅（Tiled 深度集成） | ✅（官方 Tiled 插件） |
| **内置物理** | **Arcade + Matter.js** | 无 | 内置轻量（body/area） | 内置（polygon-accurate） | **Arcade + Realistic 双求解器** |
| **体积（gzip，实测/官方）** | ~355 KB（重） | ~231 KB（中重） | **~70 KB（最轻）** | 官方 ~250 KB minzipped；实测 ESM 未压缩 ~520 KB | ~148 KB（轻中） |
| **学习曲线** | 中（资料最全） | 中低（仅渲染） | **低（最快上手）** | 中上（文档少） | 低（教程友好） |
| **社区生态** | **最大** | **大** | 中小 | 小 | 中小 |
| **移动端** | ✅ 良好（体积偏大） | ✅ 高性能（需自适配） | ✅ 轻量+触摸 | ✅ 三后端自适应 | ✅ 支持（Canvas 2D 为主） |
| **Vue3 集成** | 无官方（vue-phaser3 已休眠） | 无官方（@tsparticles/vue3 为粒子库组件） | 无官方 | 无官方 | 无官方 |
| **适用** | 中大型完整 2D 游戏 | 高性能 2D 渲染/自研逻辑 | 休闲/街机/益智小游戏、原型 | 中型 2.5D、Tiled 工作流、WebGPU 前瞻 | TS 中型游戏、ECS 偏好 |
| **不适用** | 极致轻量/纯渲染 | 开箱即用完整游戏系统 | 大型长线项目、精细物理 | 快速原型、小社区风险 | 海量精灵高性能渲染 |

---

## 7. 来源与方法说明

- **GitHub 数据**：`https://api.github.com/repos/{owner}/{repo}`（stars、license、pushed_at、description）与 `.../commits?per_page=1`（默认分支最近 commit）。Phaser 仓库由 `photonstorm/phaser` 301 重定向至 `phaserjs/phaser`，已跟随重定向取值。
- **npm 数据**：`https://api.npmjs.org/downloads/point/last-week/{pkg}`（周下载，区间 2026-08-31~09-06）与 `https://registry.npmjs.org/{pkg}/latest`（版本、license、types 字段）。
- **体积实测**：2026-09-09 从 jsDelivr CDN 下载各包对应版本主构建文件，`gzip -c` 计算 gzip 体积；文件与版本：phaser@4.2.1/dist/phaser.min.js、pixi.js@8.20.1/dist/pixi.min.js、kaplay@3001.0.19/dist/kaplay.js、melonjs@20.3.0/build/index.js（ESM 未压缩）、excalibur@0.32.0/build/dist/excalibur.min.js。渲染后端关键字（getContext/webgl/webgpu 计数）亦对上述 dist 文件做 grep 实证。
- **官方文档/声明**：各官网、Phaser v4.0.0 release notes、MelonJS npm README、Excalibur 官方 Physics 文档、各仓库 languages/contents API（语言构成、物理模块、gfx 目录）。
- **Vue 集成核证**：`npm search`（registry search API）与直查 `vue-phaser3`、`@tsparticles/vue3`、`@excaliburjs/plugin-tiled`、`@excaliburjs/plugin-matterjs` 等包；结论"无官方 Vue 绑定"以 2026-09-09 检索结果为准。
- **局限说明**：npm 周下载量与 stars 为时点快照，随时间变化；MelonJS 官网 robots.txt 禁止自动抓取，相关页面内容以 npm README（jsDelivr 镜像）与 GitHub 为准；Kaplay 处于 v4000 alpha 重构期，未来版本渲染后端与 API 可能变化。
