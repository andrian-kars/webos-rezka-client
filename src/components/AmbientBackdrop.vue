<script setup lang="ts">
import { reactive, watch } from 'vue';
// A blurred glow of a poster behind the page. Two layers cross-fade, and a new poster shows only once it has loaded.
// The image is blurred small and then enlarged, which costs the TV far less than blurring a whole screen.
const props = defineProps<{ src: string; strong?: boolean }>();
const layers = reactive([{ src: '', ready: false, shown: false }, { src: '', ready: false, shown: false }]);
let front = 0;
function show(index: number) {
  layers[index].shown = true;
  layers[1 - index].shown = false;
}
watch(() => props.src, src => {
  if (!src) { layers[0].shown = layers[1].shown = false; return; }
  if (layers[front].src === src) { if (layers[front].ready) show(front); return; }
  front = 1 - front;
  const layer = layers[front];
  if (layer.src === src && layer.ready) { show(front); return; }
  layer.src = src; layer.ready = false;
}, { immediate: true });
function loaded(index: number) {
  layers[index].ready = true;
  if (index === front && layers[index].src === props.src) show(index);
}
</script>
<template>
  <div class="ambient" :class="{ details: strong }" aria-hidden="true">
    <div v-for="(layer, index) in layers" :key="index" class="ambient-layer" :class="{ shown: layer.shown }"><img v-if="layer.src" :src="layer.src" alt="" decoding="async" @load="loaded(index)" /></div>
  </div>
</template>
