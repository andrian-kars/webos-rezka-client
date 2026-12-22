<script setup lang="ts">
import { nextTick, onBeforeUnmount, reactive, ref } from 'vue';
import { api } from '../api';
import { t } from '../i18n';
import { siteText } from '../translate';
import type { Comment } from '../types';
import AppIcon from './AppIcon.vue';
const props = defineProps<{ id: string; url: string; count?: number }>();
// Closed until asked for: comments can contain spoilers, and loading them is a request to the site.
const open = ref(false);
const items = ref<Comment[]>();
const page = ref(0);
const hasMore = ref(false);
const loading = ref(false);
const error = ref('');
const expanded = reactive(new Set<string>());
const section = ref<HTMLElement>();
const controller = new AbortController();
const isLong = (item: Comment) => item.text.reduce((length, piece) => length + piece.text.length + 60 * piece.text.split('\n').length, 0) > 480;
const hasSpoiler = (item: Comment) => item.text.some(piece => piece.spoiler);
async function load() {
  if (loading.value) return;
  loading.value = true; error.value = '';
  const known = new Set(items.value?.map(item => item.id));
  const focused = document.activeElement;
  try {
    const result = await api.call('comments', { id: props.id, url: props.url, page: page.value + 1 }, { signal: controller.signal });
    const added = result.items.filter(item => !known.has(item.id));
    items.value = [...items.value || [], ...added]; page.value = result.page; hasMore.value = result.hasMore && added.length > 0;
    if (!open.value) return;
    await nextTick();
    // Only when the button that asked for them is still focused, or is gone.
    if (document.activeElement !== focused && document.activeElement !== document.body) return;
    const first = added[0] && section.value?.querySelector<HTMLElement>(`[data-nav-id="comment-${added[0].id}"]`);
    (first || section.value?.querySelector<HTMLElement>('.comments-toggle'))?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'nearest' });
  } catch (cause) { if (!controller.signal.aborted) error.value = cause instanceof Error ? cause.message : String(cause); }
  finally {
    loading.value = false;
    await nextTick();
    // The button that was pressed may be gone, and the remote needs something focused.
    if (document.activeElement === document.body) section.value?.querySelector<HTMLElement>('.pagination-error button,.comments-toggle')?.focus({ preventScroll: true });
  }
}
function toggle() { open.value = !open.value; if (open.value && !items.value) void load(); }
async function toggleComment(item: Comment, event: MouseEvent) {
  const row = event.currentTarget as HTMLElement;
  if (!expanded.delete(item.id)) expanded.add(item.id);
  await nextTick(); row.scrollIntoView({ block: 'nearest' });
}
onBeforeUnmount(() => controller.abort());
</script>
<template>
  <section ref="section" class="detail-comments" role="region" :aria-label="t('Comments')">
    <div class="comments-heading"><h2>{{ t('Comments') }}</h2><button class="comments-toggle" type="button" data-nav-id="detail-comments" :aria-expanded="open" @click="toggle"><AppIcon name="comments" />{{ open ? t('Hide comments') : count ? t('Show comments ({n})', { n: count }) : t('Show comments') }}</button><span v-if="!open" class="muted">{{ t('They can give away the story.') }}</span></div>
    <template v-if="open">
      <p v-if="items && !items.length && !loading" class="empty-message" role="status">{{ t('There are no comments yet.') }}</p>
      <div v-if="items?.length" class="comment-list"><button v-for="item in items" :key="item.id" class="comment" type="button" :class="{ expanded: expanded.has(item.id) }" :style="{ '--level': Math.min(item.level, 3) }" :data-nav-id="`comment-${item.id}`" :aria-expanded="isLong(item) || hasSpoiler(item) ? expanded.has(item.id) : undefined" @click="toggleComment(item, $event)"><span class="comment-heading"><strong>{{ item.author || t('Guest') }}</strong><span v-if="item.date">{{ siteText(item.date) }}</span><span v-if="item.likes" class="comment-likes">{{ t('Likes: {n}', { n: item.likes }) }}</span></span><span class="comment-text"><template v-for="(piece, index) in item.text" :key="index"><br v-if="index"><span v-if="piece.spoiler && !expanded.has(item.id)" class="comment-spoiler">{{ t('Spoiler') }}</span><span v-else :class="{ 'comment-spoiler-text': piece.spoiler }">{{ siteText(piece.text) }}</span></template></span><span v-if="!expanded.has(item.id) && (hasSpoiler(item) || isLong(item))" class="comment-hint">{{ t(hasSpoiler(item) ? 'Press OK to show the spoiler' : 'Press OK to read in full') }}</span></button></div>
      <p v-if="loading" class="muted comments-loading" role="status">{{ t('Loading comments…') }}</p>
      <div v-if="error" class="pagination-error" role="alert"><span>{{ error }}</span><button type="button" @click="load">{{ t('Retry') }}</button></div>
      <button v-else-if="hasMore" class="quiet comments-more" type="button" data-nav-id="comments-more" @click="load">{{ t('More comments') }}</button>
    </template>
  </section>
</template>
<style scoped>
.detail-comments{margin-top:1.8rem;padding-top:1.35rem}
.comments-heading{display:flex;align-items:center;flex-wrap:wrap;gap:.8rem 1.2rem;margin-bottom:1rem}
.comments-heading h2{font-size:1.5rem}
.comments-toggle{display:inline-flex;align-items:center;gap:.6rem;min-height:2.6rem;padding:.5rem .9rem;font-size:.82rem}
.comments-heading .muted{font-size:.78rem}
.comment-list{border-block:1px solid #30363c}
.comment{display:block;width:calc(100% - var(--level)*2.2rem);margin-left:calc(var(--level)*2.2rem);padding:.85rem .9rem;border:0;border-bottom:1px solid #2b3137;border-radius:0;background:transparent;text-align:left}
.comment:last-child{border-bottom:0}
.comment:hover{background:#20262b}
.comment:focus-visible{outline:3px solid var(--accent);outline-offset:-3px;background:#20262b}
.comment-heading{display:flex;align-items:baseline;gap:.9rem;font-size:.7rem;color:var(--muted)}
.comment-heading strong{font-size:.85rem;font-weight:600;color:#e8ebe8}
.comment-likes{margin-left:auto}
.comment-text{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;margin-top:.45rem;font-size:.86rem;line-height:1.55;color:#c7cbd0;white-space:pre-line;overflow-wrap:anywhere}
.comment.expanded .comment-text{display:block}
.comment-spoiler{padding:.1rem .5rem;border-radius:.3rem;background:#30363c;color:var(--muted);font-size:.75rem}
.comment-spoiler-text{color:#e0cfa6}
.comment-hint{display:block;margin-top:.4rem;font-size:.7rem;color:var(--accent)}
.comments-loading{padding:.6rem 0}
.comments-more{display:block;min-height:2.3rem;margin:.7rem auto 0;padding:.35rem .75rem;font-size:.72rem}
</style>
