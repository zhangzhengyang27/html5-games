<script setup lang="ts">
/**
 * HeroSection - 大厅门户 Hero 区
 *
 * eyebrow + 大标题（渐变强调词）+ 动态描述（随分类筛选变化）+ 统计块 +
 * 随机开玩 CTA。背景双 radial 光晕（primary / secondary），
 * prefers-reduced-motion 下无动画（光晕本身为静态层）。
 */
import AppIcon from '@/components/common/AppIcon.vue'

defineProps<{
  /** 游戏总数 */
  total: number
  /** 分类总数 */
  categoryCount: number
  /** 动态描述（页面按当前筛选计算后传入） */
  description: string
}>()

const emit = defineEmits<{
  random: []
}>()
</script>

<template>
  <section class="hero">
    <div class="hero__glow hero__glow--primary" aria-hidden="true"></div>
    <div class="hero__glow hero__glow--secondary" aria-hidden="true"></div>

    <div class="hero__content">
      <p class="hero__eyebrow">
        <span class="hero__eyebrow-dot" aria-hidden="true"></span>
        HTML5 ARCADE
      </p>

      <div class="hero__row">
        <div class="hero__heading">
          <h1 class="hero__title"><span class="hero__title-accent">游戏</span>大厅</h1>
          <p class="hero__desc">{{ description }}</p>
        </div>

        <button type="button" class="hero__cta" @click="emit('random')">
          <AppIcon icon="ms:casino" :size="18" />
          随机开玩
        </button>
      </div>

      <dl class="hero__stats">
        <div class="hero__stat">
          <dd class="hero__stat-value">{{ total }}</dd>
          <dt class="hero__stat-label">款游戏</dt>
        </div>
        <div class="hero__stat">
          <dd class="hero__stat-value">{{ categoryCount }}</dd>
          <dt class="hero__stat-label">大分类</dt>
        </div>
        <div class="hero__stat">
          <dd class="hero__stat-value">100%</dd>
          <dt class="hero__stat-label">触屏可玩</dt>
        </div>
      </dl>
    </div>
  </section>
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  margin-bottom: var(--space-5);
  padding: var(--space-8) var(--space-6) var(--space-7);
  border-radius: var(--radius-xl);
  border: 1px solid rgb(var(--color-border-glass-rgb) / 0.1);
  background: linear-gradient(
    160deg,
    rgb(var(--color-surface-rgb) / 0.85),
    rgb(var(--color-surface-dim-rgb) / 0.92)
  );
  box-shadow:
    0 14px 40px rgb(var(--color-shadow-rgb) / 0.12),
    rgb(var(--color-shadow-rgb) / 0.06) 0 0 0 1px;
}

/* ─── 氛围光晕（静态层） ─── */
.hero__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(64px);
  pointer-events: none;
}

.hero__glow--primary {
  width: 440px;
  height: 440px;
  top: -200px;
  right: -120px;
  background: radial-gradient(circle, rgb(var(--color-primary-rgb) / 0.26), transparent 70%);
}

.hero__glow--secondary {
  width: 400px;
  height: 400px;
  bottom: -220px;
  left: -110px;
  background: radial-gradient(circle, rgb(var(--color-secondary-rgb) / 0.16), transparent 70%);
}

.hero__content {
  position: relative;
}

/* ─── Eyebrow ─── */
.hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: rgb(var(--color-text-secondary-rgb) / 0.7);
}

.hero__eyebrow-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--color-primary-rgb));
  box-shadow: 0 0 8px rgb(var(--color-primary-rgb) / 0.6);
}

/* ─── 标题行 ─── */
.hero__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-5);
}

.hero__heading {
  min-width: 0;
}

.hero__title {
  margin: 0 0 var(--space-2);
  font-family: var(--font-heading);
  font-size: 2.5rem;
  font-weight: 700;
  letter-spacing: -0.015em;
  line-height: 1.15;
  color: rgb(var(--color-text-rgb));
}

.hero__title-accent {
  background: linear-gradient(
    135deg,
    rgb(var(--color-primary-rgb)),
    rgb(var(--color-secondary-rgb))
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: transparent;
}

.hero__desc {
  margin: 0;
  max-width: 620px;
  font-size: 0.9375rem;
  line-height: 1.6;
  color: rgb(var(--color-text-secondary-rgb));
}

/* ─── 随机开玩 CTA ─── */
.hero__cta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  padding: 0 var(--space-5);
  flex-shrink: 0;
  border: none;
  border-radius: 999px;
  background: linear-gradient(
    135deg,
    rgb(var(--color-primary-rgb)),
    rgb(var(--color-primary-container-rgb))
  );
  color: #0b0b12;
  font-family: var(--font-body);
  font-size: 0.9375rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 20px rgb(var(--color-primary-rgb) / 0.35);
  transition:
    transform var(--duration-base) var(--ease-out),
    box-shadow var(--duration-base) var(--ease-out);
}

.hero__cta:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 28px rgb(var(--color-primary-rgb) / 0.45);
}

.hero__cta:active {
  transform: scale(0.97);
}

/* ─── 统计块 ─── */
.hero__stats {
  display: flex;
  gap: var(--space-10);
  margin: var(--space-6) 0 0;
}

.hero__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.hero__stat-value {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 1.75rem;
  font-weight: 700;
  line-height: 1.1;
  color: rgb(var(--color-text-rgb));
}

.hero__stat-label {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-text-secondary-rgb) / 0.65);
}

/* ─── Responsive ─── */
@media (max-width: 767px) {
  .hero {
    padding: var(--space-6) var(--space-4) var(--space-5);
  }

  .hero__title {
    font-size: 1.75rem;
  }

  .hero__row {
    flex-direction: column;
    gap: var(--space-4);
  }

  .hero__cta {
    align-self: stretch;
    justify-content: center;
  }

  .hero__stats {
    gap: var(--space-6);
    flex-wrap: wrap;
    margin-top: var(--space-5);
  }

  .hero__stat-value {
    font-size: 1.375rem;
  }
}

/* ─── Reduced Motion ─── */
@media (prefers-reduced-motion: reduce) {
  .hero__cta {
    transition: none;
  }

  .hero__cta:hover {
    transform: none;
  }
}
</style>
