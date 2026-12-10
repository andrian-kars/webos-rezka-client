<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { t } from '../i18n';
import AppIcon from './AppIcon.vue';
type Value = string | number | boolean;
type Row = { id: string; label: string; value: Value; options: { value: Value; label: string }[] };
defineProps<{ label: string; rows: Row[] }>();
const emit = defineEmits<{ change: [id: string, value: Value]; toggle: [open: boolean] }>();
const opened = ref(false);
const trigger = ref<HTMLButtonElement>();
const popup = ref<HTMLElement>();
const position = (row: Row) => row.options.findIndex(option => option.value === row.value);
async function open() {
  opened.value = true; emit('toggle', true);
  await nextTick();
  popup.value?.querySelector<HTMLElement>('.tv-select-options > button')?.focus({ preventScroll: true });
}
async function close() {
  opened.value = false; emit('toggle', false);
  await nextTick();
  trigger.value?.focus({ preventScroll: true });
}
function isOpen() { return opened.value; }
defineExpose({ close, isOpen });
function step(row: Row, by: number) {
  const option = row.options[position(row) + by];
  if (option) emit('change', row.id, option.value);
}
function press(event: MouseEvent, row: Row) {
  // The pointer can click either arrow; OK on the remote goes through the values in a circle.
  const by = Number((event.target as HTMLElement).closest<HTMLElement>('[data-step]')?.dataset.step || 0);
  if (by) step(row, by);
  else step(row, position(row) === row.options.length - 1 ? 1 - row.options.length : 1);
}
function keydown(event: KeyboardEvent) {
  if (event.key === 'Escape' || event.key === 'Backspace' || event.keyCode === 461) {
    event.preventDefault(); event.stopPropagation(); void close();
  } else if (event.key === 'Tab') event.preventDefault();
}
function rowKeydown(event: KeyboardEvent, row: Row) {
  const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!by) return;
  event.preventDefault(); event.stopPropagation();
  step(row, by);
}
</script>
<template>
  <div class="tv-settings">
    <button ref="trigger" class="tv-settings-trigger" type="button" :aria-label="label" aria-haspopup="dialog" :aria-expanded="opened" @click="open"><AppIcon name="settings" /></button>
    <Teleport to="body">
      <div v-if="opened" class="modal-backdrop tv-select-backdrop tv-settings-backdrop" data-focus-scope @click.self="close" @keydown="keydown">
        <section ref="popup" class="dialog tv-select-dialog" role="dialog" aria-modal="true" :aria-label="label">
          <header><h2>{{ label }}</h2><button type="button" :aria-label="t('Close')" @click="close">×</button></header>
          <div class="tv-select-options">
            <button v-for="row in rows" :key="row.id" type="button" class="tv-setting" :data-setting="row.id" :aria-label="`${row.label}: ${row.options[position(row)]?.label}`" @click="press($event, row)" @keydown="rowKeydown($event, row)">
              <span>{{ row.label }}</span>
              <span class="tv-setting-value" aria-live="polite"><span data-step="-1" :class="{ unavailable: position(row) <= 0 }">‹</span><strong>{{ row.options[position(row)]?.label }}</strong><span data-step="1" :class="{ unavailable: position(row) >= row.options.length - 1 }">›</span></span>
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </div>
</template>
