<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from '@/components/layout/AppHeader.vue'

const route = useRoute()
const hideHeader = computed(() => !!route.meta.hideHeader)
</script>

<template>
  <div id="app-root">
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
