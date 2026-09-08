# Vue3 + Vite + TypeScript 项目中是否引入 H5 游戏框架 —— 决策报告

> 报告日期：2026-09-09
> 数据采集：全部通过 npm registry API、npm downloads API、GitHub API、jsDelivr CDN 实测，采集时间 2026-09-09 凌晨（UTC+8）。凡涉及下载量 / stars / 发布时间的声明均附来源 URL；查不到的包明确标注"不存在"。
> 项目基线（来自 `package.json` 与 `src/` 目录实测）：Vue `^3.5.0` + Vite `^5` + TypeScript `^5` + vue-router `^4.3` + @vueuse/core `^14.3` + pixi.js `^8.19` + Tailwind 4；`src/games/` 下共 **23 款游戏**（扫雷、黑白棋、打地鼠、记忆翻牌、2048、贪吃蛇、五子棋、俄罗斯方块、连连看、打砖块、弹球、飞机射击、赛车、跑酷、桌球、坦克大战、flappy、video-puzzle 等），其中 **3 款使用 PixiJS**（`pixi-fireworks` / `pixi-invaders` / `pixi-pong`）；已有 `useCanvas` / `useCanvasStage` / `useAnimationLoop` / `useGameAudio` 等原生 Canvas 基建。项目移动端优先（"响应式 + 触屏适配"）。

---

## 结论先行（TL;DR）

1. **Vue3 生态里没有"成熟、活跃、有社区采用"的 Phaser / PixiJS 集成库**。叫得上名字的几个要么是 2018–2022 年就停更的个人项目（周下载 2–7 次），要么根本不存在（`@vue/phaser`、`@pixi/vue`、`phaser-nuxt` 均为 npm 404）。唯一活跃的 `vue-phaserjs` 是单维护者个人项目（周下载 191 次、23 stars），不值得作为生产依赖。
2. 因此 **"手动嵌入"是 Vue3 集成 Phaser/PixiJS 的事实标准**：`onMounted` 初始化 + `onBeforeUnmount` 销毁 + `ref` 持容器 + 与 Vue 响应式保持低频同步。只需约 30 行代码，稳定可控。
3. 你们 23 款游戏里，**真正需要框架能力（物理碰撞、补间动画、多精灵渲染、场景生命周期）的只有街机/动作类那 8–10 款**；棋盘/逻辑类（扫雷、2048、五子棋、记忆翻牌、俄罗斯方块、贪吃蛇、连连看）引入框架是纯增负。
4. **如果是我，我会选"方案 B 的务实版"**：以 **Phaser（3.90 或 4.2）** 作为未来"街机/动作/物理类"新游戏的标准，配一个约 60 行的内部薄封装；**23 款老游戏完全不迁移**；纯逻辑/棋盘类新游戏明确禁止用框架（继续原生 Canvas/DOM）；渲染特效继续用已引入的 PixiJS。理由：把收益集中在框架真正有价值的地方，把成本控制在一次性学习 + 一次封装。

---

## 一、Vue3 与游戏框架的集成方案调研

### 1.1 逐库查证结果

下表所有字段均来自 npm registry / npm downloads / GitHub API 的实时查询（2026-09-09），"不存在"表示 registry 直接返回 404。

| 包名 | npm 最新版 | 最后发布时间 | 周下载量 | GitHub stars | 是否维护中 | 集成方式 | 结论 |
|---|---|---|---|---|---|---|---|
| `vue-phaser3` | 3.2.1 | 2022-09-07 | 2 | 225 | **否**（npm 停更；仓库仅 dependabot 自动刷依赖） | 项目脚手架模板（"Template for working with Phaser in a Vue project"），非组件库 | 废弃 |
| `vue-phaser` | 0.1.9 | 2021-06-18 | 7 | 4 | 否 | Vue 2 组件封装 | 废弃 |
| `vue-pixi` | 0.1.1 | 2018-09-01 | 3 | 68 | 否（最后提交 2018-09-01） | Vue 2 响应式组件渲染 | 废弃 |
| `vue-phaserjs` | 2.39.0 | 2026-09-04 | 191 | 23（宿主 repo Esposter/Esposter） | **是**（发布频繁），但单维护者、无社区采用 | Vue 组件封装 + Pinia 响应式集成；peer 依赖锁定 `phaser ^4.2.1` + `phaser4-rex-plugins` + `pinia` | 活跃但风险高（见 1.4） |
| `@vue/phaser` | — | — | — | — | — | — | **不存在（npm 404）** |
| `@pixi/vue` | — | — | — | — | — | — | **不存在（npm 404）** |
| `phaser-nuxt` | — | — | — | — | — | — | **不存在（npm 404）** |
| `vue3-phaser` / `phaser-vue` / `phaser-vue3` / `pixi-vue` / `vue-pixijs` | — | — | — | — | — | — | **均不存在（npm 404）** |
| `@pixi/react`（对照） | 8.0.5 | 2025-12-01 | 80,527 | 2,883 | 是（官方） | React 声明式渲染器 | **官方只做了 React 绑定，没有 Vue 版** |

> 数据来源：npm registry（https://registry.npmjs.org/vue-phaser3 等，逐一核验）；周下载量来自 npm downloads API（https://api.npmjs.org/downloads/point/last-week/vue-phaser3 等）；stars 来自 GitHub API（https://api.github.com/repos/Sun0fABeach/vue-phaser3 等）；`vue-phaserjs` 信息来自 https://www.npmjs.com/package/vue-phaserjs 与 https://api.github.com/repos/Esposter/Esposter。

**逐条说明（不编造）：**

- **`vue-phaser3`**：npm 描述自述是"Template for working with Phaser in a Vue project"，即一个 Vue3 + Phaser3 的工程模板（webpack 时代产物），不是运行时集成库。npm 最后一次发布在 2022-09-07；仓库最近的提交全部是 dependabot 自动升级 `fast-uri` / `browserslist` / `postcss-selector-parser` 等传递依赖，**没有任何功能开发**。周下载 2 次。按任何标准都是僵尸状态。
- **`vue-pixi`**：2018-09-01 发布 0.1.1 后再无提交，Vue 2 时代项目，周下载 3 次。
- **`vue-phaser`**：SaFrMo 的 Vue 2 wrapper，2021-06 停更，4 stars，周下载 7 次。
- **`vue-phaserjs`**：唯一仍在活跃发布（2026-09-04 还发了 2.39.0）的 Vue3 + Phaser 集成库，做的是"Vue 组件封装 Phaser 的 Game/Scene/对象 + Pinia 响应式集成"，TypeScript-first。但：周下载仅 191 次；托管在个人 monorepo（23 stars、3 forks）；peer 依赖写死 `phaser ^4.2.1` + `phaser4-rex-plugins ^4.2.0` + `pinia ^4` + `vue ^3.5.42`，等于把你的 Phaser 版本、插件、状态库全部绑定到它的节奏上；dist 只有 61KB 的 `index.js` + 532KB 类型声明，属于薄封装，**它替你省掉的代码量（约 30 行手动样板）与它带来的供应链/质量风险完全不成比例**。
- **`@pixi/react`**：PixiJS 官方唯一的声明式框架绑定，只做 React（8 万+ 周下载）。官方没有 Vue 绑定，也不存在 `@pixi/vue`。这从侧面印证：**游戏框架官方生态根本不把"Vue 绑定"当回事，手动嵌入就是标准答案。**

### 1.2 结论：没有成熟集成库 → 手动嵌入是事实标准

- Phaser 官方（phaser.io / GitHub `phaserjs/phaser`，40k+ stars、29 万+ 周下载）**不提供任何框架绑定**，官方文档给的就是"普通 DOM 里建一个容器，`new Phaser.Game({ parent })`"。
- PixiJS 官方只做了 React 绑定。
- 社区里能打的 Vue 绑定一个都没有（上面已逐一证伪）。
- 所以对 Vue3 项目而言，**"手动嵌入"不是退而求其次，而是整个生态的默认姿势**。好消息是它足够简单：约 30 行、完全可控、无额外依赖。

### 1.3 手动嵌入的标准做法（最佳实践）

1. **生命周期**：在 `onMounted` 中创建游戏实例（此时 DOM 已就绪），在 `onBeforeUnmount` 中调用 `game.destroy(true)`（销毁渲染器、canvas、事件监听与场景，防止内存泄漏）。参考 Vue 官方生命周期文档对第三方库初始化的定位（https://vuejs.org/api/composition-api-lifecycle.html）。
2. **容器**：模板里放一个 `<div ref="container">`，把 DOM 元素直接传给 `parent` 配置（Phaser 接受 HTMLElement）。
3. **实例持有**：游戏实例用**普通变量（非响应式）**或 `shallowRef` 持有。放进 `ref`/`reactive` 会让 Vue 对整个 Phaser 对象做深层依赖追踪，而 Phaser 内部对象庞大且每帧变动，纯属浪费。
4. **响应式边界（最重要）**：游戏循环（`update`）内**不要**直接改 Vue 响应式状态——那会让每帧触发依赖收集/渲染。正确做法是**低频同步**：在游戏事件（`pointerdown`、分数变化、游戏结束）回调里更新 `shallowRef` 或 `emit` 给父组件。
5. **参数注入**：父级配置经 `defineProps` 传入，在 `onMounted` 时一次性读取；运行期如需改参数，走 `game.scene.getScene('xxx').events.emit(...)` 或 Phaser Registry，而不是让 Vue 响应式驱动游戏内部。
6. **缓存/路由**：本项目是 SPA + vue-router，离开页面 `onBeforeUnmount` 会正常销毁；若将来用 `<KeepAlive>` 缓存游戏页，需在 `onDeactivated`/`onActivated` 里 `game.loop.sleep()` / `game.loop.wake()`。
7. **移动端适配**：容器宽度自适应 + 监听 `resize`/`orientationchange` 调用 `game.scale.resize()`；`devicePixelRatio` 交给 Phaser Scale Manager 处理，不要手动乘。

### 1.4 Phaser 3 在 Vue3 中手动嵌入的最小可运行示例

基于 **Vue 3 Composition API + Phaser 3 最新稳定版 3.90.0**（`npm i phaser@3.90.0`）。Phaser 4（4.2.x）的嵌入结构完全相同（同样是 `new Phaser.Game(config)` + Scene 类），差异只在内部渲染管线与部分 API。

```vue
<!-- PhaserGame.vue：Phaser 3 手动嵌入 Vue3 的最小可运行示例 -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import Phaser from 'phaser'

const container = ref<HTMLDivElement | null>(null)
// 低频对外状态：只在游戏事件发生时更新，不在游戏循环内写
const score = shallowRef(0)

// 用普通变量持有实例，避免 Vue 对其做深层响应式追踪
let game: Phaser.Game | null = null

class DemoScene extends Phaser.Scene {
  constructor() {
    super('demo')
  }

  create() {
    this.add.text(400, 40, 'Phaser 3 in Vue 3', { fontSize: '24px', color: '#ffffff' })
    const ball = this.add.circle(400, 300, 24, 0xff6600)
    this.physics.add.existing(ball) // Arcade Physics（配置见下）
    this.add.text(400, 80, `Score: ${score.value}`, { fontSize: '16px', color: '#cccccc' })

    this.input.on('pointerdown', () => {
      score.value += 1 // 游戏事件 -> Vue 状态（低频，安全）
    })
  }

  update() {
    // 游戏循环内绝不写 score.value / 任何响应式状态
  }
}

onMounted(() => {
  if (!container.value) return
  game = new Phaser.Game({
    type: Phaser.AUTO,
    width: 800,
    height: 600,
    parent: container.value, // 直接传 DOM 元素
    backgroundColor: '#1a1a2e',
    physics: { default: 'arcade', arcade: { gravity: { y: 300 } } },
    scene: [DemoScene],
  })
})

onBeforeUnmount(() => {
  game?.destroy(true) // 销毁渲染器 / canvas / 事件监听 / 场景
  game = null
})
</script>

<template>
  <div ref="container" class="phaser-root" />
</template>

<style scoped>
.phaser-root {
  width: 100%;
  aspect-ratio: 4 / 3; /* 移动端优先：宽度自适应，按比例撑高 */
}
</style>
```

**说明**：这是可直接运行的完整组件（约 36 行逻辑）。要点全部落实 1.3 的最佳实践：`onMounted` 初始化、`onBeforeUnmount` 销毁、模板 ref 容器、普通变量持实例、`shallowRef` 低频同步、循环内不碰响应式。生产上建议把这段封装成 `src/components/games/PhaserGame.vue` + `src/composables/usePhaserGame.ts` 复用（见第三章方案 B）。

### 1.5 补充：Phaser 版本现状（影响选型）

- **Phaser 4.0.0 于 2026-04-10 正式发布**（代号 Caladan），是"有史以来最大版本"——从零重写了 WebGL 渲染管线（新的 Render Node 架构），但保持 API 大体兼容（"keeping the API you know and love"）。来源：官方发布公告 https://github.com/phaserjs/phaser/discussions/7274 、官方 Changelog https://github.com/phaserjs/phaser/blob/v4.0.0/changelog/v4/4.0/CHANGELOG-v4.0.0.md 、GameFromScratch 报道 https://gamefromscratch.com/phaser-4-released/ 。
- 目前 npm `latest` 已是 **4.2.1**（2026-07-09），4.1.0 / 4.2.0 分别于 2026-04-30 / 2026-06-19 发布；**Phaser 3 最新版为 3.90.0**。
- v4 发布包中已包含独立构建产物（如 `phaser-arcade-physics.min.js`，1.21MB raw），说明官方在朝"按需构建"方向演进；rexrainbow 的 `phaser4-rex-plugins` 已作为 `vue-phaserjs` 的 peer 依赖出现，插件生态正在跟进。
- 对选型的影响：**今天新引入，优先考虑 Phaser 4（4.2.x）**——官方主推、渲染器重写后性能更好、避免 1–2 年后 v3 折旧再迁移一次；唯一例外是团队只想吃 v3 的存量中文教程/插件红利，那 3.90.0 也完全可用（官方仍在维护）。两者嵌入方式一致，切换成本低。

---

## 二、"原生 Canvas + Vue 组件" vs "引入游戏框架"对比

### 2.1 十二维度对比

| 维度 | 原生 Canvas + Vue 组件（现状） | 引入游戏框架（如 Phaser） |
|---|---|---|
| **开发效率** | 简单游戏起步快、零学习成本；但碰撞/动画/粒子等高频能力每次手写 | 起步有学习成本；碰撞、补间、粒子、输入、加载开箱即用，复杂功能反而快 |
| **代码复用** | 靠自制 composables（你们已有 `useCanvas`/`useAnimationLoop`），复用的是"思路"，渲染与交互细节仍要每款重写 | 框架提供场景/精灵/补间/输入/加载器，跨游戏复用度高；游戏逻辑本身仍需各自实现 |
| **物理/碰撞** | 手写 AABB/圆碰撞，边界与反弹逻辑最容易出 bug、最难测 | Arcade Physics 开箱即用（重力/反弹/分组碰撞），正好覆盖休闲街机需求 |
| **场景/状态管理** | Vue 组件即"场景"，路由天然切换；游戏内状态机（开始/暂停/结束）自己写 | Phaser Scene 管理加载/更新/销毁生命周期，多场景切换、暂停恢复免费获得 |
| **资源加载** | 手写预加载（或走 Vite import），无进度管理 | Loader + 进度事件、精灵图集/音频自动解码 |
| **动画系统** | requestAnimationFrame + 手写插值（`useAnimationLoop` 已做基础） | Tween 系统（缓动/链式/yoyo/repeat）、粒子系统 |
| **学习成本** | 无（已掌握） | 中：Phaser 概念较多（Scene/GameObject/Tween/Physics），约 1–2 周上手 |
| **包体积** | 0 增量（PixiJS 已付 225KB gzip） | +308KB gzip（Phaser 3.90 全量）/ +344KB（4.2.1），按路由懒加载可接受 |
| **性能** | Canvas 2D 足以支撑轻量小游戏；精灵/特效多时吃力 | WebGL 渲染器 + 批量绘制/纹理图集，对象多时更稳 |
| **调试工具** | 浏览器 devtools + 自制 log，无游戏专用工具 | Phaser 官方 DevTools 插件、Scene/GameObject 检查器、Phaser Editor 可视化 |
| **团队协作** | 每款游戏风格自由，约定靠自觉；新人接手靠读源码 | 统一 API/目录/样板，新人查官方文档即可；但团队多一个技能栈 |
| **长期维护** | 自制轮子越多负担越重，动画/物理/加载逻辑散落各游戏 | 底层（渲染/物理/加载）由上游维护；代价是版本升级（v3→v4）有迁移成本 |

### 2.2 针对"23 款小游戏合集"的场景分析

把 23 款按需求画像分类（基于 `src/games/` 文件清单）：

- **纯逻辑/棋盘/UI 类（约 12–13 款）**：扫雷、黑白棋、五子棋、2048、贪吃蛇、俄罗斯方块、记忆翻牌、连连看、video-puzzle、翻牌类等。核心是状态机 + 规则 + DOM/CSS 交互，几乎无实时物理、无多精灵渲染。
- **实时动作/街机类（约 8–10 款）**：打地鼠、打砖块、弹球、飞机射击、赛车、跑酷、坦克大战、桌球、flappy 等。有重力/碰撞/高速移动/补间动画/多对象渲染。
- **渲染特效类（3 款，已用 PixiJS）**：`pixi-fireworks` / `pixi-invaders` / `pixi-pong`。

**诚实结论：**

1. **框架的场景管理/实体系统对"纯逻辑类"游戏几乎没有收益**，反而增加样板代码：Phaser 需要 Scene 类、游戏配置、canvas 容器，而这类游戏用 Vue 组件 + CSS 网格就能做，响应式布局在移动端还更好做。对这类游戏引入框架 = 纯增负。
2. **框架的收益高度集中在"实时动作/街机类"**：这些游戏最费功夫、最容易手写出 bug 的部分——碰撞检测、重力/反弹、补间动画、精灵图集、暂停恢复——恰好是 Phaser Arcade Physics + Tween + Scene 的开箱能力。
3. **"单款代码量不大"这个前提削弱了实体组件系统（ECS）的价值**：Phaser 的 GameObjects/Scene 面向"中大型游戏"设计，对小游戏是够用而非必需；真正省时间的不是 ECS，而是 **物理 + 补间 + 加载 + 输入**这四件套。
4. 因此框架的收益是**分游戏类型**的：对街机类显著，对逻辑类为负。**"全用"或"全不用"都是错的，"按类型分流"才是正解。**

---

## 三、渐进式引入路径建议

### 方案 A：维持现状，仅在需要复杂物理/动画的新游戏中局部引入

- **内容**：23 款老游戏不动；未来某款新游戏真需要物理/复杂动画时，临时引入 Phaser（或继续 PixiJS），用完即走，不做统一封装。
- **适用条件**：团队短期无 Phaser 经验；未来新游戏以逻辑/UI 类为主；不想对技术栈做承诺。
- **成本**：每款引入时写一次性样板（约半天/款）；每次重新踩坑（生命周期、销毁、响应式边界）。
- **风险**：样板代码三份四种、无沉淀；换人维护时"会的人走了就没人会"；同一个错误（如忘记 `destroy` 导致内存泄漏）在每款新游戏里重犯一次。
- **评价**：零承诺、最低成本，但**持续支付重复造轮子的税**。

### 方案 B：选定一个轻量框架作为未来新游戏的标准，老游戏不迁移 ✅（推荐）

- **内容**：
  1. 选定 **Phaser 4.2.x（或 3.90）** 为"街机/动作/物理类新游戏"的标准；
  2. 建一个内部薄封装：`PhaserGame.vue`（约 30 行，即 1.4 节示例）+ `usePhaserGame.ts` composable，把生命周期/销毁/容器/响应式边界固化下来；
  3. 制定**触发规则**（写进 README）：需要 Arcade Physics / Tween / 多精灵渲染 / 多场景切换 → 必须用 Phaser；纯逻辑/棋盘/UI 类 → 禁止用框架，继续原生 Canvas/DOM；渲染特效 → 继续 PixiJS；
  4. 23 款老游戏**不迁移**。
- **适用条件**：后续确有街机/动作类新游戏规划（从你现在的游戏构成看，这类是重要组成部分）；团队愿意投入一次性学习。
- **成本**：学习 1–2 周；封装模板 0.5–1 天；首批 1–2 款新游戏试点（各 2–4 天，含踩坑）。
- **风险**：① 过度采用（简单游戏也顺手引入）→ 用触发规则 + Code Review 规避；② Phaser 3→4 切换期版本选择 → 锁死一个版本并随官方升级节奏走；③ 移动端包体积 → 按路由懒加载 Phaser 包，只对用到的游戏生效。
- **评价**：一次性成本换长期标准化，收益集中在框架真正有价值的游戏类型上，是**性价比最高**的路径。

### 方案 C：全面迁移到某框架

- **内容**：23 款全部用某框架重写（含 3 款已用 PixiJS 的游戏）。
- **适用条件**：仅当合集要合并为单一"大世界"（共享存档/角色/跨游戏道具/统一世界坐标系）时才有意义；当前没有此类需求。
- **成本**：每款重写 2–5 天 × 23 ≈ 1.5–3 人月以上，另加回归测试与移动端适配返工。
- **风险**：高。用户对 23 款游戏"看起来没变"，**零用户可感知收益**；期间还会破坏当前可用的产品。
- **评价**：**明确不推荐**。除非产品方向发生根本变化（合并成大游戏），否则这是纯成本无收益的工程。

### 三方案对比

| | 方案 A（现状+局部引入） | 方案 B（标准+不迁移） | 方案 C（全面迁移） |
|---|---|---|---|
| 一次性成本 | 低（每次临时引入） | 中（学习 1–2 周 + 封装 1 天） | 高（1.5–3 人月+） |
| 长期维护税 | 持续重复造轮子 | 低（封装沉淀 + 框架兜底） | 低但无必要 |
| 风险 | 低（不动现状） | 中（版本选择、过度采用） | 高（破坏现有产品） |
| 收益 | 每次救急 | 街机类新游戏长期提速 | 无用户感知收益 |
| **结论** | 可接受但短视 | **推荐** | 不推荐 |

---

## 四、针对 2D 休闲/益智/街机类游戏的框架推荐排序

（数据均为 2026-09-09 实测，包体积 = jsDelivr CDN 上生产 min 文件 + 实测 gzip。）

### Top 1：Phaser（3.90 或 4.2）—— 综合最优，首选

- **理由**：2D 休闲/街机领域最成熟的"电池全含"框架。Scene 管理、Arcade Physics、Tween、Loader、输入管理、WebGL 渲染一应俱全；生态最大（GitHub 40,279 stars、周下载 293,758；`phaser3-rex-plugins` 周下载 21,883，插件生态仍在跟进 v4）；官方文档/教程/编辑器（Phaser Editor）体量碾压其他选项。
- **最适合**：街机/动作/物理类——正是你们"打砖块、弹球、飞机射击、坦克大战、桌球、打地鼠、跑酷"这类。
- **引入成本**：包体积 +308KB gzip（3.90.0）/ +344KB（4.2.1，另有 arcade-physics 独立构建可进一步按需），按路由懒加载后只影响用到它的游戏；学习 1–2 周；内部薄封装半天。
- **版本建议**：新引入用 4.2.x（官方主推、渲染器重写、避免二次迁移）；团队想躺 v3 教程红利则 3.90.0，嵌入方式一致、切换成本低。
- 来源：https://api.github.com/repos/phaserjs/phaser 、https://registry.npmjs.org/phaser 、https://github.com/phaserjs/phaser/discussions/7274

### Top 2：PixiJS 8（已引入）—— 继续作为渲染层，不升级为"框架"

- **理由**：项目已在用（3 款游戏），8.20.1 周下载 920,303、48,137 stars，渲染性能顶级；+225KB gzip 已经付过。但它是**渲染引擎不是游戏框架**——游戏循环、碰撞、场景都要自己搭。
- **最适合**：渲染特效/粒子/高帧率绘制类（烟花、弹幕、粒子背景），不负责游戏逻辑。
- **引入成本**：0（已引入）。
- **注意**：不要试图把 PixiJS 包成"完整框架"——那等于自己写一个简化版 Phaser，维护税全在自己身上。PixiJS 官方也只做了 React 绑定（`@pixi/react`，80,527 周下载），Vue 侧没有官方声明式方案。
- 来源：https://api.github.com/repos/pixijs/pixijs 、https://www.npmjs.com/package/@pixi/react

### Top 3：Excalibur（0.32）—— 想要框架但嫌 Phaser 重时的备选

- **理由**：TypeScript 优先（正合你们全 TS 项目）、API 比 Phaser 更克制（Scenes + Actors + 内置物理 + Tween）、体积小（+144KB gzip，不到 Phaser 一半）、维护活跃（2026-09-08 仍有提交，2,342 stars、周下载 8,665）。
- **最适合**：中轻量动作游戏；团队想要框架但不想背 Phaser 的全套概念。
- **引入成本**：+144KB gzip；学习 1 周内；**生态/教程远少于 Phaser**，踩坑主要靠官方文档。
- 来源：https://api.github.com/repos/excaliburjs/Excalibur 、https://raw.githubusercontent.com/excaliburjs/Excalibur/main/README.md

### 其他候选（明确不推荐作团队标准）

- **Kaplay**（原 Kaboom.js）：包最小（+66KB gzip）、上手最爽，适合 Game Jam 与原型；但 npm 最后发布停在 2025-06-15（已停摆 15 个月，尽管 GitHub 仍在提交）、2024 年经历维护者出走风波，**发布节奏不可预测，不适合作为团队生产标准**。
- **melonJS**：仍活跃（20.3.0，2026-08-31），但周下载仅 758、社区过小，生态与资料远不及 Phaser。

### 什么情况下"不引入框架、继续原生 Canvas"反而是最优解

以下条件**同时**满足时，原生 Canvas/DOM 就是最优解，引入框架反而更差：

1. **游戏本质是棋盘/状态/UI**：扫雷、2048、五子棋、黑白棋、记忆翻牌、俄罗斯方块、贪吃蛇、连连看——无实时物理、无多精灵动画；
2. **单款代码量小**（约 <300–500 行逻辑）且没有碰撞/补间/图集需求；
3. **移动端响应式布局是硬需求**：DOM/CSS 网格的适配成本显著低于在 canvas 里做自适应（你们已有成熟实践）；
4. **包体积/首屏敏感**：游戏确实用不到框架能力，没必要为它付 144–344KB gzip；
5. **团队对框架零经验，且短期没有动作类新游戏规划**。

**对照现状**：你们 23 款里约一半以上命中 1+2+3，继续原生 Canvas 是正确的；剩下 8–10 款街机类命中反向条件，正是框架收益区。

---

## 五、最终决策（我的判断）

> **如果是我，我会选：方案 B 的务实版。**
>
> - 引入 **Phaser 4.2.x**（若团队坚持吃 v3 资料红利则 3.90.0）作为"街机/动作/物理类新游戏"的标准；
> - 花 0.5–1 天做一个约 60 行的内部封装（`PhaserGame.vue` + `usePhaserGame.ts`），把生命周期、销毁、容器、响应式边界一次固化；
> - 写一条触发规则：**需要物理/补间/多精灵/多场景 → 用 Phaser；纯逻辑/棋盘 → 禁止用框架；渲染特效 → PixiJS**；
> - **23 款老游戏一个字都不改**；
> - 不采用 `vue-phaserjs` 这类社区绑定（单维护者 + 191 下载/周 + 强制绑定 Phaser4/pinia 版本，风险收益比极差）；手动嵌入 30 行且完全可控。

**为什么是 B 而不是 A 或 C：**
- **不做 C**：23 款重写是 1.5–3 人月纯成本，用户零感知，且会破坏在跑的产品。
- **不选 A**：你们游戏池里街机/动作类是重要组成部分，继续"每次临时引入"意味着每个新动作游戏都重新踩一遍生命周期/销毁/响应式的坑；一次封装 + 触发规则能把这些坑填平。
- **选 B 的理由（Y）**：这个项目的框架收益高度集中在"实时动作类"那 8–10 款上，Phaser 把其中最易手写出 bug 的碰撞、重力、补间、加载变成配置级能力；而用触发规则守住"逻辑类禁用框架"，既拿到框架的最大收益，又不为它付全量成本。这是三方案里**成本/收益比最优**的选择。

---

## 附录：数据来源汇总

**集成库存在性与元数据（npm registry，逐一查询）**
- https://registry.npmjs.org/vue-phaser3 、https://registry.npmjs.org/vue-phaser 、https://registry.npmjs.org/vue-pixi 、https://registry.npmjs.org/vue-phaserjs
- https://registry.npmjs.org/@vue%2Fphaser 、https://registry.npmjs.org/@pixi%2Fvue 、https://registry.npmjs.org/phaser-nuxt 、https://registry.npmjs.org/pixi-vue 、https://registry.npmjs.org/phaser-vue3 —— 均为 404（不存在）
- npm 搜索："phaser vue" / "pixi vue" / "phaser nuxt"：https://registry.npmjs.org/-/v1/search?text=phaser%20vue&size=15

**周下载量（npm downloads API）**
- https://api.npmjs.org/downloads/point/last-week/phaser 、https://api.npmjs.org/downloads/point/last-week/pixi.js 、https://api.npmjs.org/downloads/point/last-week/vue-phaser3 、https://api.npmjs.org/downloads/point/last-week/vue-phaserjs 、https://api.npmjs.org/downloads/point/last-week/@pixi/react 、https://api.npmjs.org/downloads/point/last-week/kaplay 、https://api.npmjs.org/downloads/point/last-week/excalibur 、https://api.npmjs.org/downloads/point/last-week/melonjs 、https://api.npmjs.org/downloads/point/last-week/phaser3-rex-plugins

**GitHub stars / 活跃度（GitHub API）**
- https://api.github.com/repos/phaserjs/phaser 、https://api.github.com/repos/pixijs/pixijs 、https://api.github.com/repos/pixijs/pixi-react 、https://api.github.com/repos/Sun0fABeach/vue-phaser3 、https://api.github.com/repos/SaFrMo/vue-phaser 、https://api.github.com/repos/Granipouss/vue-pixi 、https://api.github.com/repos/Esposter/Esposter 、https://api.github.com/repos/kaplayjs/kaplay 、https://api.github.com/repos/excaliburjs/Excalibur 、https://api.github.com/repos/melonjs/melonJS
- 提交活跃度核验：https://api.github.com/repos/Sun0fABeach/vue-phaser3/commits （近 6 次提交均为 dependabot 自动依赖升级）、https://api.github.com/repos/Granipouss/vue-pixi/commits （最后提交 2018-09-01）

**包体积（jsDelivr 文件清单 + 本地实测 gzip）**
- https://data.jsdelivr.com/v1/packages/npm/phaser@3.90.0 、https://data.jsdelivr.com/v1/packages/npm/phaser@4.2.1 、https://data.jsdelivr.com/v1/packages/npm/pixi.js@8.20.1 、https://data.jsdelivr.com/v1/packages/npm/excalibur@0.32.0 、https://data.jsdelivr.com/v1/packages/npm/kaplay@3001.0.19
- 实测结果（CDN 下载 + Python zlib gzip level 9）：phaser 3.90.0 = 1,196,122 B → **308 KB**；phaser 4.2.1 = 1,375,976 B → **344 KB**；pixi.js 8.20.1 = 818,871 B → **225 KB**；excalibur 0.32.0 = 573,827 B → **144 KB**；kaplay 3001.0.19 = 186,194 B → **66 KB**

**Phaser 4 发布信息**
- 官方公告：https://github.com/phaserjs/phaser/discussions/7274
- 官方 Changelog：https://github.com/phaserjs/phaser/blob/v4.0.0/changelog/v4/4.0/CHANGELOG-v4.0.0.md
- 第三方报道：https://gamefromscratch.com/phaser-4-released/

**手动嵌入最佳实践参考**
- Vue 官方生命周期文档：https://vuejs.org/api/composition-api-lifecycle.html
- Vue3 集成 Phaser3 的典型流程（onMounted 初始化 / onBeforeUnmount 销毁）：https://ask.csdn.net/questions/8745287

**项目基线**
- /Users/zhangzhengyang/Desktop/html5-games/package.json（Vue 3.5 / Vite 5 / TS 5 / pixi.js 8.19 / vue-router 4 / @vueuse/core 14）
- /Users/zhangzhengyang/Desktop/html5-games/src/games/（23 个游戏组件，3 个 PixiJS 游戏）
