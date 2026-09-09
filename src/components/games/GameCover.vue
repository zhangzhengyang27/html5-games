<script setup lang="ts">
/**
 * GameCover — 程序化生成的统一风格游戏封面（零素材依赖）
 *
 * 渲染管线在 gameCoverRender.ts（模块级缓存 + OffscreenCanvas 异步编码）：
 * - 同一款游戏全局只绘制一次，跨组件实例/跨页面共享；
 * - 编码异步完成，挂载时不阻塞主线程；就绪前由卡片的暗色底占位。
 */
import { ref, watch } from 'vue'
import { coverVersion, getCachedCover, renderCoverAsync } from '@/components/games/gameCoverRender'
import type { LocalGame } from '@/config/games'

const props = defineProps<{
  game: LocalGame
}>()

const coverSrc = ref('')

function load() {
  const hit = getCachedCover(props.game.id)
  if (hit !== undefined) {
    coverSrc.value = hit
    return
  }
  coverSrc.value = ''
  renderCoverAsync(props.game, (url) => {
    coverSrc.value = url
  })
}

watch(() => props.game.id, load, { immediate: true })
// 字体就绪触发全局缓存重建后，已挂载的实例跟随重绘
watch(coverVersion, load)
</script>

<template>
  <img
    v-if="coverSrc"
    class="game-cover"
    :src="coverSrc"
    :alt="`${game.title} 封面`"
    draggable="false"
  />
</template>

<style scoped>
.game-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
}
</style>
