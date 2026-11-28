<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppHeader from '@/components/layout/AppHeader.vue'

const route = useRoute()
const router = useRouter()
const hideHeader = computed(() => !!route.meta.hideHeader)

// 启动屏（index.html 内联）：首个路由组件就绪后移除；超时兜底防止卡死不退场
onMounted(() => {
  const remove = () => document.getElementById('boot-splash')?.remove()
  router.isReady().then(remove).catch(remove)
  setTimeout(remove, 8000)
})
</script>

<template>
  <div id="app-root">
    <!-- 键盘用户跳过导航直达主内容（聚焦时才可见） -->
    <a class="skip-link" href="#main-content">跳到主内容</a>
    <AppHeader v-if="!hideHeader" />
    <main id="main-content" class="main-content" :class="{ 'main-content--no-header': hideHeader }">
      <!-- 不做路由过渡：Transition 的推进依赖 rAF，在按需出帧的环境（如内嵌面板）里
           out-in 模式会把切换冻结在半路。同步 DOM 替换在任何环境下都是即时的。 -->
      <router-view v-slot="{ Component }">
        <component :is="Component" :key="route.path" />
      </router-view>
    </main>
  </div>
</template>

<style scoped>
#app-root {
  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

.skip-link {
  position: absolute;
  top: -48px;
  left: var(--space-4);
  z-index: 100;
  padding: var(--space-2) var(--space-4);
  border-radius: 0 0 var(--radius) var(--radius);
  background: rgb(var(--color-primary-rgb));
  color: rgb(var(--color-on-accent-rgb));
  font-size: 0.875rem;
  font-weight: 600;
  text-decoration: none;
  transition: top var(--duration-fast) var(--ease-out);
}
.skip-link:focus-visible {
  top: 0;
}

.main-content {
  position: relative;
  flex: 1;
  min-height: 0;
  padding-top: var(--header-height);
}

.main-content--no-header {
  padding-top: 0;
}
</style>
