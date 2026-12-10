<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { api } from '../api';
import { language, languages, setLanguage, t, type Language } from '../i18n';
import { cardCounts, preferenceOptions, qualities } from '../preferences';
import type { Preferences } from '../types';
import TvSelect from './TvSelect.vue';
const props = defineProps<{ preferences: Preferences; mirror: string; mirrors: { value: string; label: string }[]; error: string }>();
const emit = defineEmits<{ preferences: [value: Preferences]; mirror: [value: string]; retry: [] }>();
const options = computed(preferenceOptions);
const qualityOptions = computed(() => {
  const known = [...qualities], saved = props.preferences.quality;
  if (saved !== 'max' && !known.includes(saved)) known.unshift(saved);
  return [{ value: 'max', label: t('Highest available') }, ...known.map(value => ({ value, label: value }))];
});
const switchOptions = computed(() => [{ value: 1, label: t('On') }, { value: 0, label: t('Off') }]);
function set(key: keyof Preferences, value: string | number | boolean) { emit('preferences', { ...props.preferences, [key]: value }); }

type Check = { state: 'busy' | 'works' | 'fails'; text: string };
const checks = ref<Record<string, Check>>({});
const checking = ref(false);
const results = ref<HTMLElement>();
let controller: AbortController | undefined;
// One at a time: each mirror may first make the TV pass its access check.
async function checkMirrors() {
  if (checking.value) return;
  controller = new AbortController();
  const { signal } = controller;
  checking.value = true; checks.value = {};
  for (const { value } of props.mirrors) {
    checks.value[value] = { state: 'busy', text: t('Checking…') };
    // Nothing in the list takes focus, so the remote could not scroll down to it.
    await nextTick(); results.value?.scrollIntoView({ block: 'nearest' });
    try {
      const { signInRequired } = await api.call('checkMirror', { mirror: value }, { signal });
      checks.value[value] = { state: 'works', text: t(signInRequired ? 'Works after sign-in' : 'Works') };
    } catch (error) {
      if (signal.aborted) return;
      checks.value[value] = { state: 'fails', text: error instanceof Error ? error.message : String(error) };
    }
  }
  checking.value = false;
}
onBeforeUnmount(() => controller?.abort());
</script>
<template>
  <div class="settings-screen">
    <section class="settings-group" :aria-label="t('Interface')"><h2>{{ t('Interface') }}</h2>
      <TvSelect class="language-select" :label="t('Language')" :model-value="language" :options="languages" @change="setLanguage($event as Language)" />
      <TvSelect :label="t('Cards per row')" :model-value="preferences.cards" :options="cardCounts.map(value => ({ value, label: String(value) }))" @change="set('cards', $event)" />
      <TvSelect :label="t('Clock')" :model-value="Number(preferences.clock)" :options="switchOptions" @change="set('clock', !!$event)" />
    </section>
    <section class="settings-group" :aria-label="t('Playback')"><h2>{{ t('Playback') }}</h2>
      <TvSelect :label="t('Default quality')" :model-value="preferences.quality" :options="qualityOptions" @change="set('quality', $event)" />
      <TvSelect :label="t('Seek step')" :model-value="preferences.seekStep" :options="options.seekStep" @change="set('seekStep', $event)" />
      <TvSelect :label="t('Play the next episode')" :model-value="Number(preferences.autoNext)" :options="switchOptions" @change="set('autoNext', !!$event)" />
      <TvSelect :label="t('Subtitle size')" :model-value="preferences.subtitleSize" :options="options.subtitleSize" @change="set('subtitleSize', $event)" />
      <TvSelect :label="t('Subtitle position')" :model-value="preferences.subtitlePosition" :options="options.subtitlePosition" @change="set('subtitlePosition', $event)" />
    </section>
    <section class="settings-group" :aria-label="t('Connection')"><h2>{{ t('Connection') }}</h2>
      <p v-if="error" class="error-box" role="alert">{{ error }}</p>
      <TvSelect :label="t('Mirror')" :model-value="mirror" :options="mirrors" @change="emit('mirror', String($event))" />
      <div class="actions"><button type="button" data-nav-id="settings-check" @click="checkMirrors">{{ t('Check the mirrors') }}</button><button type="button" data-nav-id="settings-retry" @click="emit('retry')">{{ t('Try connecting again') }}</button></div>
      <ul v-if="Object.keys(checks).length" ref="results" class="mirror-checks" role="status"><li v-for="(check, value) in checks" :key="value" :class="check.state"><span>{{ value.replace('https://', '') }}</span><span>{{ check.text }}</span></li></ul>
    </section>
  </div>
</template>
