<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { t } from '../i18n';
import { lookUpRatings, posterRating, watchCard } from '../ratings';
import type { Content, ContinueItem } from '../types';
const props = defineProps<{ item: Content | ContinueItem; context: string; imdb?: boolean }>();
defineEmits<{ select: [item: Content] }>();
const card = ref<HTMLElement>();
const rating = computed(() => props.item.type === 'collection' ? '' : posterRating(props.item, !!props.imdb));
let unwatch: (() => void) | undefined;
onMounted(() => { if (props.item.type !== 'collection') unwatch = watchCard(card.value!, () => ({ id: props.item.id, url: props.item.url, imdb: !!props.imdb })); });
watch(() => props.imdb, lookUpRatings);
onBeforeUnmount(() => unwatch?.());
</script>
<template>
  <button ref="card" class="poster-card" :data-nav-id="`${context}-${item.id}`" @click="$emit('select', item)">
    <span class="poster-image">
      <img v-if="item.poster" :src="item.poster" :alt="''" width="300" height="450" loading="lazy" decoding="async" @error="($event.target as HTMLImageElement).style.display = 'none'" />
      <span class="poster-fallback" aria-hidden="true">{{ item.title.slice(0, 1) }}</span>
      <span v-if="rating" class="rating">{{ rating }}</span>
      <span v-if="'progress' in item && item.progress.position !== null" class="poster-progress"><span :style="{ width: `${Math.min(100, item.progress.position / (item.progress.duration || Infinity) * 100)}%` }" /></span>
    </span>
    <span class="poster-title">{{ item.title }}</span>
    <span v-if="!('progress' in item)" class="poster-meta">{{ item.type === 'collection' ? item.count === undefined ? '' : t('Titles: {n}', { n: item.count }) : item.meta || t(item.type === 'series' ? 'TV series' : 'Film') }}</span>
    <span v-if="'progress' in item" class="poster-meta accent">{{ item.progress.season ? t('Season {season} · Episode {episode}', { season: item.progress.season, episode: item.progress.episode ?? '' }) : t('Open') }}{{ item.progress.position === null ? '' : ` · ${t('{n} min', { n: Math.floor(item.progress.position / 60) })}` }}</span>
  </button>
</template>
