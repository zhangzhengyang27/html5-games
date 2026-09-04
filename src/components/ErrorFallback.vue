<script setup lang="ts">
/**
 * ErrorFallback — 游戏/页面渲染失败的兜底展示（错误信息 + 重试按钮）
 *
 * 从主项目 VisualDemoFallback 简化而来：去掉源码查看 / HTML 备用预览
 * 等依赖后端能力的动作，仅保留错误展示与重试。
 */
import AppIcon from '@/components/common/AppIcon.vue'
import AppButton from '@/components/common/AppButton.vue'

defineProps<{
  error: string
}>()

const emit = defineEmits<{
  retry: []
}>()
</script>

<template>
  <div class="error-fallback" role="alert">
    <div class="error-fallback__icon">
      <AppIcon icon="ms:error" :size="28" />
    </div>
    <h4 class="error-fallback__title">游戏加载失败</h4>
    <p class="error-fallback__desc">{{ error }}</p>
    <AppButton variant="primary" @click="emit('retry')">重试</AppButton>
  </div>
</template>

<style scoped>
.error-fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  height: 100%;
  min-height: 200px;
  padding: 24px;
  text-align: center;
  background: rgb(var(--color-surface-bright-rgb));
  color: rgb(var(--color-text-secondary-rgb));
}

.error-fallback__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: rgb(var(--color-tertiary-rgb) / 0.1);
  color: rgb(var(--color-tertiary-rgb));
}

.error-fallback__title {
  margin: 0;
  font-family: var(--font-heading);
  font-size: 1rem;
  font-weight: 600;
  color: rgb(var(--color-text-rgb));
}

.error-fallback__desc {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.5;
  max-width: 420px;
  word-break: break-all;
}
</style>
