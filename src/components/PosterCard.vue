<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { t } from '../i18n';
import { posterFailed, siteMeta, sitePoster, siteTitle } from '../translate';
import type { Content, ContinueItem } from '../types';
const props = defineProps<{ item: Content | ContinueItem; context: string }>();
defineEmits<{ select: [item: Content] }>();
const card = ref<HTMLElement>();
const title = ref<HTMLElement>();
const loaded = ref(false);
const broken = ref(false);
const poster = computed(() => sitePoster(props.item));
const name = computed(() => siteTitle(props.item));
function failed(event: Event) { if (!posterFailed((event.target as HTMLImageElement).src)) broken.value = true; }
// Only a rating that came with the list. Asking the site for each title's rating costs a request per poster.
const rating = computed(() => {
  const value = props.item.type === 'collection' ? '' : props.item.rating?.trim() || '';
  const score = parseFloat(value.replace(',', '.'));
  return value ? { value, tone: !(score > 0) ? '' : score >= 7 ? 'high' : score < 5 ? 'low' : '' } : undefined;
});
/** A calm colour of its own for each title without a poster, so a row of them does not look broken. */
const fallback = computed(() => {
  let hash = 0;
  for (const char of props.item.title) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  return { background: `linear-gradient(160deg,hsl(${hue},24%,27%),hsl(${(hue + 40) % 360},22%,12%))` };
});
const year = computed(() => /\b(?:19|20)\d\d\b/.exec(props.item.meta || '')?.[0] || '');
watch(poster, () => { loaded.value = false; broken.value = false; });

// A title too long for the card scrolls by itself while the card has the focus.
let marquee: Animation | undefined, marqueeTimer = 0;
function stopMarquee() {
  clearTimeout(marqueeTimer);
  marquee?.cancel(); marquee = undefined;
  title.value?.classList.remove('marquee');
}
function startMarquee() {
  stopMarquee();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  marqueeTimer = window.setTimeout(() => {
    const box = title.value, text = box?.firstElementChild as HTMLElement | null;
    if (!box || !text || document.activeElement !== card.value || box.scrollWidth <= box.clientWidth + 1 || typeof text.animate !== 'function') return;
    box.classList.add('marquee');
    const distance = text.offsetWidth - box.clientWidth;
    if (distance <= 0) { box.classList.remove('marquee'); return; }
    const travel = distance / 45 * 1000;
    marquee = text.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(0)', offset: .2 },
      { transform: `translateX(${-distance}px)`, offset: .8 }, { transform: `translateX(${-distance}px)` },
    ], { duration: travel / .6, iterations: Infinity, direction: 'alternate', easing: 'linear' });
  }, 900);
}

onBeforeUnmount(stopMarquee);
</script>
<template>
  <button ref="card" class="poster-card" :data-nav-id="`${context}-${item.id}`" @click="$emit('select', item)" @focus="startMarquee" @blur="stopMarquee">
    <span class="poster-image">
      <img v-if="poster && !broken" class="fade" :class="{ loaded }" :src="poster" :alt="''" width="300" height="450" loading="lazy" decoding="async" @load="loaded = true" @error="failed" />
      <span class="poster-fallback poster-fallback-title" :style="fallback" aria-hidden="true"><span>{{ name }}</span><small v-if="year">{{ year }}</small></span>
      <span v-if="rating" class="rating" :class="rating.tone"><span class="rating-value">{{ rating.value }}</span></span>
      <span v-if="'progress' in item && item.progress.position !== null" class="poster-progress"><span :style="{ width: `${Math.min(100, item.progress.position / (item.progress.duration || Infinity) * 100)}%` }" /></span>
    </span>
    <span ref="title" class="poster-title"><span>{{ name }}</span></span>
    <span v-if="!('progress' in item)" class="poster-meta">{{ item.type === 'collection' ? item.count === undefined ? '' : t('Titles: {n}', { n: item.count }) : siteMeta(item.meta) || t(item.type === 'series' ? 'TV series' : 'Film') }}</span>
    <span v-if="'progress' in item" class="poster-meta accent">{{ item.progress.season ? t('Season {season} · Episode {episode}', { season: item.progress.season, episode: item.progress.episode ?? '' }) : t('Open') }}{{ item.progress.position === null ? '' : ` · ${t('{n} min', { n: Math.floor(item.progress.position / 60) })}` }}</span>
  </button>
</template>
