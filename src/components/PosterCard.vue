<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { t } from '../i18n';
import { lookUpRatings, posterRating, watchCard } from '../ratings';
import type { Content, ContinueItem } from '../types';
const props = defineProps<{ item: Content | ContinueItem; context: string; imdb?: boolean }>();
defineEmits<{ select: [item: Content] }>();
const card = ref<HTMLElement>();
const title = ref<HTMLElement>();
const loaded = ref(false);
const rating = computed(() => {
  const text = props.item.type === 'collection' ? '' : posterRating(props.item, !!props.imdb);
  const imdb = text.startsWith('IMDb ');
  const value = imdb ? text.slice(5) : text;
  const score = parseFloat(value.replace(',', '.'));
  return text ? { imdb, value, tone: !(score > 0) ? '' : score >= 7 ? 'high' : score < 5 ? 'low' : '' } : undefined;
});
/** A calm colour of its own for each title without a poster, so a row of them does not look broken. */
const fallback = computed(() => {
  let hash = 0;
  for (const char of props.item.title) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  return { background: `linear-gradient(160deg,hsl(${hue},24%,27%),hsl(${(hue + 40) % 360},22%,12%))` };
});
const year = computed(() => /\b(?:19|20)\d\d\b/.exec(props.item.meta || '')?.[0] || '');
watch(() => props.item.poster, () => { loaded.value = false; });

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

let unwatch: (() => void) | undefined;
onMounted(() => { if (props.item.type !== 'collection') unwatch = watchCard(card.value!, () => ({ id: props.item.id, url: props.item.url, imdb: !!props.imdb })); });
watch(() => props.imdb, lookUpRatings);
onBeforeUnmount(() => { unwatch?.(); stopMarquee(); });
</script>
<template>
  <button ref="card" class="poster-card" :data-nav-id="`${context}-${item.id}`" @click="$emit('select', item)" @focus="startMarquee" @blur="stopMarquee">
    <span class="poster-image">
      <img v-if="item.poster" class="fade" :class="{ loaded }" :src="item.poster" :alt="''" width="300" height="450" loading="lazy" decoding="async" @load="loaded = true" @error="($event.target as HTMLImageElement).style.display = 'none'" />
      <span class="poster-fallback poster-fallback-title" :style="fallback" aria-hidden="true"><span>{{ item.title }}</span><small v-if="year">{{ year }}</small></span>
      <span v-if="rating" class="rating" :class="rating.tone"><template v-if="rating.imdb"><span class="rating-source">IMDb</span>{{ ' ' }}</template><span class="rating-value">{{ rating.value }}</span></span>
      <span v-if="'progress' in item && item.progress.position !== null" class="poster-progress"><span :style="{ width: `${Math.min(100, item.progress.position / (item.progress.duration || Infinity) * 100)}%` }" /></span>
    </span>
    <span ref="title" class="poster-title"><span>{{ item.title }}</span></span>
    <span v-if="!('progress' in item)" class="poster-meta">{{ item.type === 'collection' ? item.count === undefined ? '' : t('Titles: {n}', { n: item.count }) : item.meta || t(item.type === 'series' ? 'TV series' : 'Film') }}</span>
    <span v-if="'progress' in item" class="poster-meta accent">{{ item.progress.season ? t('Season {season} · Episode {episode}', { season: item.progress.season, episode: item.progress.episode ?? '' }) : t('Open') }}{{ item.progress.position === null ? '' : ` · ${t('{n} min', { n: Math.floor(item.progress.position / 60) })}` }}</span>
  </button>
</template>
