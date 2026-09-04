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
      <router-view v-slot="{ Component }">
        <Transition name="page-fade" mode="out-in">
          <component :is="Component" :key="route.path" />
        </Transition>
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

.page-fade-enter-active,
.page-fade-leave-active {
  transition:
    opacity var(--duration-smooth) ease,
    transform var(--duration-smooth) ease;
}

.page-fade-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.page-fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
