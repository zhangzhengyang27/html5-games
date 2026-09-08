# HTML5 3D 引擎 / 全功能游戏引擎调研对比报告

> **调研对象**：Three.js、Babylon.js、PlayCanvas、Cocos Creator、LayaAir
> **数据查询时点**：2026-09-09（北京时间，UTC+8）
> **查询人背景**：维护 Vue3 + Vite + TypeScript 的 H5 2D 游戏合集（2D 街机/休闲/益智为主，移动端优先，目前无任何游戏框架）

---

## 0. 数据口径与标注规则

- **GitHub 数据**：通过 GitHub REST API（`api.github.com/repos/{owner}/{repo}`）实时抓取，`stars` 为查询时点快照；"最近推送"为 API 返回的 `pushed_at`（UTC 时间，表示仓库最近一次 push，含 commit 活动）。
- **npm 数据**：通过 npm downloads API（`api.npmjs.org/downloads/point/last-week/{pkg}`）抓取，统计窗口为 **2026-08-31 ~ 2026-09-06**。
- **标注规则**：
  - 【核证】= 来自官方仓库/API/官方文档/官方公告，可追溯；
  - 【观点】= 调研者基于事实的判断与评价，供决策参考；
  - 【未查到】= 未能在可追溯来源中找到，**不编造**。
- 所有外部事实均附来源 URL；来源汇总见第 5 节。

---

## 1. 逐引擎详细卡片

---

### 1.1 Three.js

| 字段 | 内容 |
|---|---|
| **1. 官方网站 / GitHub** | 官网：https://threejs.org ；仓库：https://github.com/mrdoob/three.js 【核证】 |
| **2. GitHub stars / 最近推送 / 协议** | stars：**115,282**（2026-09-09 查询时点）；最近推送：**2026-09-08T16:41:43Z**；协议：**MIT**【核证，来源：GitHub API / 仓库页】 |
| **3. npm 包与周下载量** | 包名：`three`；周下载：**14,025,392**（2026-08-31~09-06）；最新版 **0.185.1（r185）**【核证，来源：npm downloads API / registry】 |
| **4. 渲染方式 / 定位** | WebGL（默认）+ **WebGPU**（`WebGPURenderer` 自 r171/2025-09 起生产可用，r182 起被官方推荐为主渲染器）；定位为**纯 3D 渲染库**，2D 需借助 Sprite / CSS2DRenderer 等自行组织，**不是 2D 游戏引擎**【核证：threejs.org 官方 manual / 官方仓库描述 "JavaScript 3D Library"；【观点】2D 定位判断】 |
| **5. TypeScript 支持** | 官方自带完整 `.d.ts` 类型声明，TS 项目直接使用，社区广泛以 TS 编写【核证】 |
| **6. 核心特性** | 场景图（Scene/Group/Object3D）、材质（PBR 近似 `MeshStandardMaterial`/`MeshPhysicalMaterial`）、光照（多类光源+阴影）、动画（`AnimationMixer` + GLTF 动画）、粒子（Points/粒子系统扩展）、后处理（`EffectComposer` 生态）、音频（`AudioListener`）；**无内置 UI 系统、无内置物理引擎**（常用 cannon-es / rapier / Ammo.js 等第三方）【核证】 |
| **7. 可视化编辑器** | **无官方一体化编辑器**。官方示例含一个实验性 web 编辑器（非生产产品）；主流程为纯代码【核证；【观点】不构成成熟编辑器】 |
| **8. 体积与性能定位** | 体积小、按需模块化；WebGPU 渲染器在大型场景相对 WebGL 有显著性能提升（r171 官方宣称约 3 倍、内存降约 40%，为官方新闻口径）【核证（官方口径）】 |
| **9. 学习曲线 / 文档** | 入门门槛低（官方 2000+ 示例，中文社区资料极多）；文档以"示例手册"为主，系统性 API 文档一般【观点】 |
| **10. 社区生态 / 商业支持** | MIT 免费；由 mrdoob 及社区维护，无商业公司背书；生态极庞大（react-three-fiber、TresJS 等）【核证】 |
| **11. 移动端 / Web 适配** | Web 端性能优秀、兼容性好；**无原生导出**；微信小程序/小游戏需第三方适配层（如微信官方组织仓库 `wechat-miniprogram/threejs-miniprogram`、社区 `Three.js Platform Adapter`），非开箱即用【核证】 |
| **12. Vue3 集成方式** | **纯库嵌入，侵入性为零**：`npm i three` → 在 Vue 组件 `onMounted` 中创建 Renderer/Scene/Camera，`onBeforeUnmount` 释放资源；另有声明式封装 **TresJS**（`@tresjs/core`）【核证：Vue 官方讨论区 #9057、TresJS 文档】 |
| **13. 适用 / 不适用场景** | 适用：3D 可视化、产品展示、Web 3D 互动、少量 3D 场景嵌入现有前端项目。不适用：需要完整游戏工作流（编辑器、场景编排、跨端发布）的项目。【观点】**对 2D 休闲/益智小游戏"方向不匹配"而非单纯过重**：用它做 2D 要自己搭精灵/UI/物理/音频管理，收益低；但如果只想要"某个页面局部 3D 效果"，它是侵入最小的选择。 |

---

### 1.2 Babylon.js

| 字段 | 内容 |
|---|---|
| **1. 官方网站 / GitHub** | 官网：https://www.babylonjs.com ；仓库：https://github.com/BabylonJS/Babylon.js 【核证】 |
| **2. GitHub stars / 最近推送 / 协议** | stars：**26,040**（2026-09-09）；最近推送：**2026-09-08T16:39:36Z**；协议：**Apache-2.0**【核证，来源：GitHub API / 仓库页】 |
| **3. npm 包与周下载量** | 包名：`@babylonjs/core`；周下载：**272,819**（2026-08-31~09-06）；最新版 **9.25.0**【核证，来源：npm downloads API / registry】 |
| **4. 渲染方式 / 定位** | WebGL2 + **WebGPU**（v6.0 引入 WebGPU 引擎，v8.0 起核心着色器迁移 GLSL/WGSL、原生支持 WebGPU）；定位为**功能完整的 3D 游戏/渲染引擎**；2D 仅提供 GUI 覆盖层（babylon-gui），**不是 2D 游戏引擎**【核证：官方/IT 之家报道；【观点】2D 定位判断】 |
| **5. TypeScript 支持** | 引擎本身以 TypeScript 编写，类型支持一流【核证】 |
| **6. 核心特性** | 场景图、PBR 材质（业界领先水准）、光照（含 IBL Shadows、区域光等）、内置物理（Havok/rapier/cannon 等插件化）、动画系统、粒子系统、后处理栈、音频（Sound）、**GUI 系统**（babylon-gui 2D 界面）、WebXR（AR/VR）【核证】 |
| **7. 可视化编辑器** | **无官方一体化编辑器**：有在线 **Playground**（代码沙盒）+ 社区版桌面"Babylon.js Editor"（非官方主线产品）【核证；【观点】编辑生态弱于 PlayCanvas/Cocos】 |
| **8. 体积与性能定位** | 功能比 Three.js 全，包体更大，但 npm 包按模块拆分、支持 tree-shaking；WebGPU 性能佳【观点】 |
| **9. 学习曲线 / 文档** | 概念较多（Engine/Scene 分离、材质节点等），门槛略高于 Three.js；官方文档结构化较好、教程齐全【观点】 |
| **10. 社区生态 / 商业支持** | **Microsoft 维护**；Apache-2.0 免费；社区规模小于 Three.js 但稳定【核证】 |
| **11. 移动端 / Web 适配** | Web 性能好；**无原生导出、无官方小程序/小游戏支持**（【未查到】官方微信小游戏适配方案） |
| **12. Vue3 集成方式** | **纯库嵌入可行**：`@babylonjs/core` 直接 import，在 Vue 组件生命周期内创建 Engine/Scene 即可，社区有 Vue+Babylon 实践【核证（社区实践）；【观点】与 Vue 响应式需注意避免把 3D 对象放入 reactive 拖慢帧率】 |
| **13. 适用 / 不适用场景** | 适用：中型 Web 3D 游戏、产品配置器、工业仿真、WebXR。不适用：2D 游戏、需要小程序发行、纯代码轻量 3D 展示（此时 Three.js 更轻）。【观点】**对 2D 休闲/益智小游戏过重且方向不符**——它的 2D 能力只是 UI 层，做 2D 玩法等于用错工具。 |

---

### 1.3 PlayCanvas

| 字段 | 内容 |
|---|---|
| **1. 官方网站 / GitHub** | 官网：https://playcanvas.com ；引擎仓库：https://github.com/playcanvas/engine 【核证】 |
| **2. GitHub stars / 最近推送 / 协议** | stars：**16,669**（2026-09-09，playcanvas/engine）；最近推送：**2026-09-08T14:46:01Z**；协议：**MIT**【核证，来源：GitHub API / 仓库页】 |
| **3. npm 包与周下载量** | 包名：`playcanvas`；周下载：**55,354**（2026-08-31~09-06）；最新版 **2.22.1**【核证，来源：npm downloads API / registry】 |
| **4. 渲染方式 / 定位** | WebGL2 + **WebGPU**（官方宣称最早提供完整 WebGPU 支持的生产级引擎之一，含 compute shader，同时保持 WebGL2 兼容）；定位为**3D 游戏引擎（ECS 架构）**；复杂 2D 游戏支持有限（第三方评测亦指出 "less suited for complex 2D games"）【核证：官网；【观点】2D 定位判断】 |
| **5. TypeScript 支持** | 引擎源码 TS/JS，官方发布完整类型声明，TS 友好【核证】 |
| **6. 核心特性** | **ECS（Entity-Component-System）**、PBR 材质、光照、内置物理（ammo.js）、动画状态机、粒子系统、音频、UI（Element 组件）、glTF 2.0 加载、WebXR【核证】 |
| **7. 可视化编辑器** | **Web 端在线编辑器（SaaS）**：浏览器内实时协作编辑。免费层限公开项目（约 10 个项目/500MB）；Pro **$15/月**；Org **$50/席位/月**（私有项目、GitHub 集成等）【核证：playcanvas.com/plans】 |
| **8. 体积与性能定位** | 引擎可独立 npm 引入（不依赖编辑器），包体适中；强调"instant loading"、移动端友好【核证/观点】 |
| **9. 学习曲线 / 文档** | 编辑器+引擎双轨学习，中等门槛；官方文档（developer.playcanvas.com）较完善【观点】 |
| **10. 社区生态 / 商业支持** | 引擎 MIT 免费开源；**商业模式为编辑器订阅**（PlayCanvas 团队 2021 年被 Snap Inc. 收购，曾用于 Snapchat 3D 广告等）【核证：官网/社区资料】 |
| **11. 移动端 / Web 适配** | Web 优先、性能好；**无原生导出、无官方小程序/小游戏支持**（【未查到】官方方案） |
| **12. Vue3 集成方式** | **半侵入**：可用 npm 包以"headless"方式在 Vue 组件中自建引擎与渲染循环（纯代码）；也可以走官方 Web 编辑器工作流（此时与 Vue 工程基本解耦，靠发布产物集成）【观点】 |
| **13. 适用 / 不适用场景** | 适用：Web 3D 游戏、营销互动 3D、团队协作式 3D 内容生产。不适用：复杂 2D 游戏、离线/无编辑器环境依赖（编辑器云化）。【观点】**对 2D 休闲/益智小游戏过重**——ECS 与 3D 渲染管线对纯 2D 玩法是大材小用。 |

---

### 1.4 Cocos Creator

| 字段 | 内容 |
|---|---|
| **1. 官方网站 / GitHub** | 官网：https://www.cocos.com/creator ；引擎主仓库：https://github.com/cocos/cocos-engine （3.x 系列）；新仓库：https://github.com/cocos/cocos4 （COCOS 4）【核证】 |
| **2. GitHub stars / 最近推送 / 协议** | `cocos/cocos-engine`：stars **9,800**（2026-09-09）；最近推送 **2026-09-04T13:38:38Z**；仓库 LICENSE.md 原文为 **MIT**（GitHub 自动识别为 NOASSERTION，因仓库含多份协议类文件）。`cocos/cocos4`（COCOS 4）：stars **1,457**，最近推送 2026-09-08，**MIT**；官方于 2026-01 宣布 COCOS 4 全面开源 MIT、移除此前 Creator 中的商业条款【核证：GitHub API / LICENSE 原文 / PR Newswire 官方通稿】 |
| **3. npm 包与周下载量** | **无官方引擎 npm 包**（`@cocos/creator` 不存在；`@cocos/creator-types` 3.8.8 仅类型声明；npm 上 `cocos` 等包周下载≈29，非官方产物）。**分发方式：桌面编辑器**（Windows/macOS）通过官网下载中心分发，引擎随编辑器内置【核证：npm registry / cocos.com/creator-download】 |
| **4. 渲染方式 / 定位** | WebGL2 + **WebGPU**（v3.6.2 起实验性支持，3.8 版本 Web-Desktop 构建可开启 WebGPU 预览；COCOS 4 强化 WebGPU）；定位为**2D+3D 全功能跨平台游戏引擎**【核证：官方文档 publish-web / 官方更新日志；【观点】WebGPU 在 3.x 仍属预览性质】 |
| **5. TypeScript 支持** | 编辑器脚本与游戏逻辑均使用 TypeScript；引擎本体为 TS/JS 与 C++（原生层）混合【核证】 |
| **6. 核心特性** | 2D/3D 场景图、材质（PBR）、光照、物理（Box2D / Bullet / PhysX 后端）、动画编辑器+骨骼动画、粒子系统、音频、内置 **UI 系统**、Spine/DragonBones 支持、资源管线【核证】 |
| **7. 可视化编辑器** | **桌面端编辑器**（Windows/macOS，非 Web）；一体化：场景/UI/动画/粒子/物理编辑均在内【核证】 |
| **8. 体积与性能定位** | 官方定位"高效轻量、低功耗、流式加载"；移动端与小程序性能强；Web 构建支持引擎插件化裁剪【核证（官方口径）；【观点】为移动端/小游戏场景优化明显】 |
| **9. 学习曲线 / 文档** | 编辑器工作流需专门学习（项目结构、构建发布流程），但中文文档与教程极丰富、上手门槛对中文开发者低【观点】 |
| **10. 社区生态 / 商业支持** | **Cocos Technologies（厦门雅基/北京 Cocos）**；引擎免费开源（3.x MIT 文本 / COCOS 4 全面 MIT），企业支持与定制付费；在国内小游戏（微信/抖音等）生态渗透率高【核证】 |
| **11. 移动端 / Web 适配** | **一等公民**：直接发布微信小游戏、抖音小游戏、支付宝/淘宝/华为/OPPO/vivo/百度小游戏；原生 iOS/Android/HarmonyOS/Windows/macOS；Web 构建【核证：官方发布文档】 |
| **12. Vue3 集成方式** | **基本无法以"纯库嵌入"方式融入 Vue 组件**：游戏项目是独立工程（场景文件 + 编辑器构建），与 Vue 组件树/路由/响应式体系互不兼容；可行集成方式只有"独立游戏工程构建产物 + Vue 宿主 iframe/独立挂载"，**工作流侵入性最高**【观点】 |
| **13. 适用 / 不适用场景** | 适用：2D/3D 小游戏（微信/抖音等）、跨端原生发行、需要编辑器协作的中型团队。不适用：以"前端页面的一部分"方式嵌入现有 Web 应用。【观点】**对 2D 休闲/益智小游戏"功能富余但工作流重"**：若只做纯 2D，其 2D 能力当然够（且强），但引入整套编辑器+构建链，对"纯代码 + Vue 组件"的现有工作流侵入性很大；只有当需要多渠道小游戏发布时才值得。 |

---

### 1.5 LayaAir

| 字段 | 内容 |
|---|---|
| **1. 官方网站 / GitHub** | 官网：https://www.layaair.com ；引擎主仓库：https://github.com/layabox/LayaAir （注意：早期 `layaair/layaair` 为废弃仓库，当前活跃仓库在 `layabox` 组织下）【核证】 |
| **2. GitHub stars / 最近推送 / 协议** | stars：**2,130**（2026-09-09，layabox/LayaAir）；最近推送：**2026-09-08T15:02:20Z**；协议：**MIT**；当前版本线 **LayaAir 3.4.x**（3.4.1 引擎库于 2026-08-31 发布）【核证，来源：GitHub API / LICENSE / Releases】 |
| **3. npm 包与周下载量** | **无官方引擎 npm 包**（npm 上 `laya`/`layaair` 等为旧社区产物，周下载≈7~19，可忽略）。**分发方式：桌面 IDE**（官网下载，内置引擎）+ 官方 CLI（`layabox/layaair-cli`，MIT）【核证：GitHub / npm registry】 |
| **4. 渲染方式 / 定位** | WebGL / **WebGPU** / OpenGL / Vulkan 多图形 API；支持可编程渲染管线、PBR、Forward+ 渲染；定位为**2D+3D 全功能引擎**（2D 组件体系完整：文本、按钮、列表、滚动等）【核证：官方 README / 官方文档】 |
| **5. TypeScript 支持** | **TS 优先**：引擎完全 TypeScript，天然适配 TS 工程【核证】 |
| **6. 核心特性** | 2D/3D 场景图、PBR 材质、光照（ClusterLighting 多光源）、物理系统、动画编辑器、粒子、UI 组件库、蓝图编辑器、音频；自带 AIGC 框架【核证：官方 README/文档】 |
| **7. 可视化编辑器** | **桌面端 LayaAir IDE**（非 Web）：3D 场景编辑器、材质编辑器、粒子编辑器、蓝图编辑器、动画编辑器、物理编辑器、UI 编辑器；支持插件/组件商城扩展【核证】 |
| **8. 体积与性能定位** | 官方强调"轻量化、按需打包、包体最小化"；打通微信小游戏 WebGPU + 多线程架构（官方访谈口径）【核证（官方口径）】 |
| **9. 学习曲线 / 文档** | 全中文文档、IDE 流程；社区规模比 Cocos 小，问题解决渠道较少【观点】 |
| **10. 社区生态 / 商业支持** | **Layabox（雅基软件/搜游网络）** 公司维护；MIT 免费；在国内小游戏领域（尤其 3D 小游戏）有一定市场，但生态与 Cocos 差距明显【核证/观点】 |
| **11. 移动端 / Web 适配** | **小游戏适配全面**：微信小游戏、抖音小游戏、OPPO/vivo 小游戏、小米快游戏、支付宝小游戏；Native APP（Android/iOS/Mac/Windows/Linux/鸿蒙 NEXT）；HTML5 Web【核证：官方文档 miniGame/readme】 |
| **12. Vue3 集成方式** | **同 Cocos，基本无法以纯库嵌入 Vue 组件**：项目以 IDE/CLI 工程组织，与 Vue 组件树不兼容；未见官方 Vue 集成方案（【未查到】官方文档中的 Vue 集成内容）【观点】 |
| **13. 适用 / 不适用场景** | 适用：国内小游戏（尤其微信）2D/3D 开发、需要 TS + 编辑器 + 多小游戏平台发布。不适用：作为前端框架的一部分嵌入 Web 应用。【观点】**对 2D 休闲/益智小游戏同样"功能富余但工作流重"**——它的 2D 模块是完整且可用的，但对"纯代码 + Vue 组件"工作流侵入性大；除非以 LayaAir 独立工程重写游戏。 |

---

## 2. 五引擎横向对比表

| 维度 | Three.js | Babylon.js | PlayCanvas | Cocos Creator | LayaAir |
|---|---|---|---|---|---|
| 定位 | 纯 3D 渲染库 | 3D 引擎 | 3D 引擎（ECS） | 2D+3D 全功能引擎 | 2D+3D 全功能引擎 |
| GitHub stars（2026-09-09） | **115,282** | **26,040** | **16,669**（engine） | **9,800**（cocos-engine）/ 1,457（COCOS 4） | **2,130**（layabox/LayaAir） |
| 最近推送（UTC） | 2026-09-08 | 2026-09-08 | 2026-09-08 | 2026-09-04 | 2026-09-08 |
| 开源协议 | MIT | Apache-2.0 | MIT | 3.x LICENSE.md 为 MIT（API 显示 NOASSERTION）；COCOS 4 全面 MIT | MIT |
| npm 包 / 周下载 | `three` / **14,025,392** | `@babylonjs/core` / **272,819** | `playcanvas` / **55,354** | 无官方引擎包（编辑器分发） | 无官方引擎包（IDE/CLI 分发） |
| 渲染方式 | WebGL + WebGPU（r171 起生产可用） | WebGL2 + WebGPU（v8 原生） | WebGL2 + WebGPU（完整） | WebGL2 + WebGPU（3.x 预览/实验） | WebGL/WebGPU/OpenGL/Vulkan |
| 2D 能力 | 弱（需自组） | 弱（仅 GUI 层） | 弱（不擅复杂 2D） | **强（2D 一流）** | **强（2D 组件完整）** |
| 可视化编辑器 | 无（代码为主） | 无官方一体（Playground+社区桌面） | **Web 端 SaaS 编辑器**（免费层/付费） | **桌面端编辑器**（免费） | **桌面端 IDE**（免费） |
| 微信小游戏支持 | 需第三方适配层 | 【未查到】官方支持 | 【未查到】官方支持 | **官方一键发布** | **官方一键发布** |
| 原生导出 | 无 | 无 | 无 | **iOS/Android/HarmonyOS 等** | **iOS/Android/鸿蒙/桌面等** |
| Vue3 嵌入难度 | **极低（纯库）** | **低（纯库）** | 中（headless 可用） | 高（编辑器工程，仅 iframe/独立挂载） | 高（同上） |
| 对 2D 休闲小游戏 | 方向不匹配，做 2D 要自建系统 | 过重且方向不符 | 过重 | 功能富余、工作流重 | 功能富余、工作流重 |
| 体积/性能定位 | 轻、按需 | 中、模块化 | 中、Web 优先 | 移动/小游戏优化 | 小游戏优化、按需打包 |
| 学习曲线 | 低（示例海量） | 中 | 中（编辑器双轨） | 中（中文资料多） | 中（中文资料） |
| 背后公司/商业 | 社区 + mrdoob | **Microsoft** | **Snap Inc.**（订阅制） | **Cocos Technologies** | **Layabox** |
| 文档质量 | 示例导向，优秀 | 结构化，良好 | 良好 | 中文文档丰富 | 中文文档，社区小 |

---

## 3. 针对"Vue3 + Vite + TS 2D 游戏合集"场景的专项分析

> 以下为【观点】性质的分析，事实依据见各卡片与来源清单。

### 3.1 是否值得为"少量 3D 需求"引入重型引擎？

- **不值得引入 Cocos Creator / LayaAir / PlayCanvas 这类编辑器型引擎**。理由：① 你的 2D 合集目前无任何框架，若仅为局部 3D 效果引入一套编辑器+工程体系，等于为 10% 的需求承担 100% 的工作流迁移成本；② 它们与 Vue3 组件体系不兼容，集成只能"独立工程 + iframe/独立挂载"，路由、状态、组件复用全部断裂。
- **可局部引入 Three.js（或 Babylon.js）作为纯库**。它们以 npm 包形式存在，可以像用其他前端库一样封装成 `<ThreeScene />` 这类 Vue 组件，只服务于需要的页面/场景，其余页面零影响。

### 3.2 工作流侵入性排序（由低到高）

1. **Three.js / Babylon.js**：零侵入，纯 npm 依赖，Vue 生命周期内初始化/销毁即可。
2. **PlayCanvas**：引擎包可 headless 使用（低侵入）；若用其 Web 编辑器则变为独立工作流（高侵入）。
3. **Cocos Creator / LayaAir**：必须进入编辑器工程与构建链，与现有 Vue+Vite 工程彻底分离，侵入性最高。

### 3.3 Vue3 嵌入可行性总结

| 引擎 | Vue3 嵌入 | 说明 |
|---|---|---|
| Three.js | ✅ 推荐 | `npm i three`；`onMounted` 建场景、`onBeforeUnmount` 释放；可选 TresJS 声明式 |
| Babylon.js | ✅ 可行 | 同理纯库嵌入；注意勿把 3D 对象塞进 Vue reactive |
| PlayCanvas | ⚠️ 可行但少见 | 用 npm 包自建引擎循环；官方主推编辑器 |
| Cocos Creator | ❌ 不兼容 | 编辑器工程；仅能整包 iframe/独立部署 |
| LayaAir | ❌ 不兼容 | 同上 |

### 3.4 对现有 2D 休闲/益智游戏合集的结论建议

- **继续 2D 不需要任何 3D 引擎**：2D 街机/休闲/益智在移动端 Web 上，Canvas 2D 或轻量 2D 方案（如 PixiJS，若需框架）都远比以上 5 个更合适；本次调研的引擎中，**只有 Cocos/LayaAir 的 2D 能力可用，但它们的工作流与你的 Vue 工程不兼容**。
- **若出现"少量 3D 需求"（如 3D 转场、3D 展示页、3D 模型预览）**：首选 **Three.js 按需嵌入**（体积可控、TS 友好、Vue 零侵入）；对渲染品质与 WebXR 有更高要求时考虑 **Babylon.js**。
- **若未来需要把游戏发布到微信/抖音小游戏并接受编辑器工作流**：届时再评估 Cocos Creator（生态更大、2D/3D 兼备），当前阶段不引入。

---

## 4. 事实与观点区分声明

- **已核证事实**：stars/推送时间/协议（GitHub API）、npm 周下载与最新版本（npm API）、编辑器形态与分发方式、小程序发布能力、WebGPU 支持时间点、许可证原文——均来自官方仓库、官方文档、官方公告，附来源。
- **观点/评价**：学习曲线难易、适用性判断、"过重/侵入性"等结论，属于调研者的分析意见，已用【观点】标注。
- **未查到项**：Babylon.js 与 PlayCanvas 的官方微信小游戏适配、Cocos/LayaAir 的官方 npm 引擎包、LayaAir 官方 Vue 集成方案——均如实标注，未编造。

---

## 5. 数据来源清单

**官方站点与文档**
- Three.js 官网 / 手册：https://threejs.org 、https://threejs.org/manual/en/webgpurenderer.html
- Babylon.js 官网：https://www.babylonjs.com
- PlayCanvas 官网 / 定价：https://playcanvas.com 、https://playcanvas.com/plans
- Cocos Creator 官网：https://www.cocos.com/creator ；下载：https://www.cocos.com/creator-download
- Cocos 发布到微信小游戏文档：https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-wechatgame.html
- Cocos 发布到小游戏平台文档：https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-mini-game.html
- Cocos Web 平台（WebGPU）文档：https://docs.cocos.com/creator/3.8/manual/zh/editor/publish/publish-web.html
- Cocos 更新日志（WebGPU 实验性）：https://www.cocos.com/update
- LayaAir 官网：https://www.layaair.com ；下载：https://layaair.com/#/engineDownload
- LayaAir 小游戏发布文档：https://layaair.com/3.0/doc/released/miniGame/readme.html 、https://layaair.com/3.0/doc/released/miniGame/wechat/readme.html
- LayaAir 3 引擎功能概览：https://layaair.com/3.0/doc-en/basics/readme.html

**GitHub 仓库（数据经 GitHub REST API 于 2026-09-09 核证）**
- https://github.com/mrdoob/three.js
- https://github.com/BabylonJS/Babylon.js
- https://github.com/playcanvas/engine
- https://github.com/cocos/cocos-engine （LICENSE.md：https://github.com/cocos/cocos-engine/blob/v3.8.9/LICENSE.md）
- https://github.com/cocos/cocos4
- https://github.com/layabox/LayaAir （LICENSE：https://github.com/layabox/LayaAir/blob/LayaAir_3.4/LICENSE）
- https://github.com/layabox/layaair-cli
- https://github.com/wechat-miniprogram/threejs-miniprogram （Three.js 小程序适配）

**npm（下载量经 npm downloads API 于 2026-09-06 统计窗口核证）**
- https://www.npmjs.com/package/three
- https://www.npmjs.com/package/@babylonjs/core
- https://www.npmjs.com/package/playcanvas

**新闻与社区资料**
- COCOS 4 全面开源 MIT（PR Newswire 官方通稿）：https://www.prnewswire.com/apac/news-releases/cocos-4-is-here-fully-open-source-302652633.html
- Three.js WebGPURenderer 生产可用（r171 起，2025-09）：https://juejin.cn/post/7628520551067025459 ；https://www.utsubo.com/blog/threejs-2026-what-changed
- Three.js 微信小游戏环境搭建：https://juejin.cn/post/7611432097543192603
- Vue3 + Three.js 集成实践：https://github.com/vuejs/core/discussions/9057 ；https://blog.csdn.net/ocalmound/article/details/144704660
- TresJS（Vue3 声明式 Three.js）：https://docs.tresjs.org/
- PlayCanvas 背景与定价（第三方资料）：https://www.hivebook.wiki/wiki/playcanvas-web-first-webgl-webgpu-game-engine ；https://gitcode.csdn.net/6a094b57662f9a54cb751279.html
- Cocos Creator 3.8 WebGPU 状态（社区评测）：https://www.engineranked.com/article/cocos-creator-review-2026/
- LayaAir 微信小游戏 WebGPU/多线程（官方访谈）：http://news.yxrb.net/2026/0528/7003.html
