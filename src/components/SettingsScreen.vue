<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { api, ApiError } from '../api';
import { language, languages, setLanguage, t, type Language } from '../i18n';
import { cardCounts, preferenceOptions, qualities } from '../preferences';
import type { Preferences } from '../types';
import { appVersion, checkForUpdate, newVersion, releasesPage } from '../updates';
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
      // The mirrors share one block, so the others are left alone.
      if (error instanceof ApiError && error.code === 'ACCESS_DENIED') break;
    }
  }
  checking.value = false;
}
const updateNote = ref('');
const updateBusy = ref(false);
async function checkUpdate() {
  if (updateBusy.value) return;
  updateBusy.value = true; updateNote.value = t('Checking…');
  try {
    const result = await checkForUpdate();
    updateNote.value = result === 'new' ? '' : t(result === 'latest' ? 'You have the latest version.' : 'No published version was found.');
  } catch { updateNote.value = t('Could not check for updates. Check your connection.'); }
  finally { updateBusy.value = false; }
}
onBeforeUnmount(() => controller?.abort());
</script>
<template>
  <div class="settings-screen">
    <section class="settings-group" :aria-label="t('Interface')"><h2>{{ t('Interface') }}</h2>
      <TvSelect class="language-select" :label="t('Language')" :model-value="language" :options="languages" @change="setLanguage($event as Language)" />
      <TvSelect :label="t('Translate from Russian')" :model-value="Number(preferences.translate)" :options="switchOptions" @change="set('translate', !!$event)" />
      <TvSelect :label="t('Cards per row')" :model-value="preferences.cards" :options="cardCounts.map(value => ({ value, label: String(value) }))" @change="set('cards', $event)" />
      <TvSelect :label="t('Backdrop from posters')" :model-value="Number(preferences.backdrop)" :options="switchOptions" @change="set('backdrop', !!$event)" />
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
    <section class="settings-group settings-about" :aria-label="t('About the app')"><h2>{{ t('About the app') }}</h2>
      <p class="app-version">{{ t('Version {version}', { version: appVersion }) }}</p>
      <div v-if="newVersion" class="update-available" role="status"><strong>{{ t('Version {version} is available', { version: newVersion }) }}</strong><p>{{ t('Install it from a computer with webOS Dev Manager, or on the TV with Homebrew Channel. Your sign-in and settings are kept.') }}</p><p>{{ releasesPage }}</p></div>
      <TvSelect :label="t('Check for updates once a day')" :model-value="Number(preferences.checkUpdates)" :options="switchOptions" @change="set('checkUpdates', !!$event)" />
      <div class="actions"><button type="button" data-nav-id="settings-update" @click="checkUpdate">{{ t('Check for updates') }}</button></div>
      <p v-if="updateNote" class="muted" role="status">{{ updateNote }}</p>
    </section>
  </div>
</template>
