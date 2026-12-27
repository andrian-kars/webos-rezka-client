import { expect, test } from 'vitest';
import type { SaveProgress } from '../../api/types';
import {
  createProgressQueue,
  createSeekState,
  findVariant,
  nearEnd,
  nextEpisode,
  previousEpisode,
  qualityPreference,
  type SaveState,
  seekPosition,
  selectVariant,
  thumbnailAt,
  videoRectangle,
} from './playback';

const save = (value: Partial<SaveProgress>): SaveProgress => ({
  id: 'x',
  url: '',
  position: 0,
  duration: 100,
  completed: false,
  ...value,
});

test('maximum quality preserves 4K and manual selection falls back when absent', () => {
  const variants = [
    { id: '720', height: 720 },
    { id: '4k', label: '4K' },
    { id: '2k', label: '2K' },
    { id: '1080', height: 1080 },
  ];
  expect(selectVariant(variants, 'max')?.id).toEqual('4k');
  expect(selectVariant(variants, '720')?.id).toEqual('720');
  expect(selectVariant(variants, '2K · MP4')?.id).toEqual('2k');
  expect(selectVariant(variants, 'missing')?.id).toEqual('4k');
  expect(selectVariant([], 'max')).toEqual(null);
});
test('short seek moves ten seconds and holding keeps accelerating within media bounds', () => {
  expect(seekPosition(100, 1000, 1, 0)).toEqual(110);
  expect(seekPosition(100, 1000, -1, 999)).toEqual(90);
  expect(seekPosition(100, 1000, 1, 1000)).toEqual(130);
  expect(seekPosition(100, 1000, 1, 2999)).toEqual(130);
  expect(seekPosition(100, 1000, 1, 3000)).toEqual(160);
  expect(seekPosition(100, 1000, 1, 5999)).toEqual(160);
  expect(seekPosition(100, 1000, 1, 6000)).toEqual(220);
  expect(seekPosition(100, 1000, 1, 0, 5)).toEqual(105);
  expect(seekPosition(100, 1000, 1, 3000, 5)).toEqual(130);
  expect(seekPosition(3, 100, -1, 0)).toEqual(0);
  expect(seekPosition(3, NaN, 1, 0)).toEqual(3);
});
test('next episode follows actual available episodes across seasons without inventing gaps', () => {
  const episodes = [
    { season: 2, episode: 1 },
    { season: 1, episode: 3 },
    { season: 1, episode: 1 },
  ];
  expect(nextEpisode(episodes, 1, 1)).toEqual({ season: 1, episode: 3 });
  expect(nextEpisode(episodes, 1, 3)).toEqual({ season: 2, episode: 1 });
  expect(nextEpisode(episodes, 2, 1)).toEqual(null);
  expect(nextEpisode(episodes, 8, 1)).toEqual(null);
});
test('previous episode follows actual available episodes across seasons without inventing gaps', () => {
  const episodes = [
    { season: 2, episode: 1 },
    { season: 1, episode: 3 },
    { season: 1, episode: 1 },
  ];
  expect(previousEpisode(episodes, 1, 1)).toEqual(null);
  expect(previousEpisode(episodes, 1, 3)).toEqual({ season: 1, episode: 1 });
  expect(previousEpisode(episodes, 2, 1)).toEqual({ season: 1, episode: 3 });
  expect(previousEpisode(episodes, 8, 1)).toEqual(null);
  expect(
    previousEpisode(
      [
        { season: 1, episode: 0 },
        { season: 1, episode: 1 },
      ],
      1,
      1,
    ),
  ).toEqual({ season: 1, episode: 0 });
});
test('save queue serializes writes and coalesces the latest series episode', async () => {
  const sent: SaveProgress[] = [];
  const gates: (() => void)[] = [];
  const states: SaveState[] = [];
  const queue = createProgressQueue(
    async (value) => {
      sent.push(value);
      await new Promise<void>((resolve) => gates.push(resolve));
    },
    (state) => states.push(state),
  );
  queue.enqueue(save({ id: 'x', season: 1, episode: 1, position: 10 }));
  queue.enqueue(save({ id: 'x', season: 1, episode: 1, position: 20 }));
  queue.enqueue(save({ id: 'x', season: 1, episode: 1, position: 30 }));
  queue.enqueue(save({ id: 'x', season: 1, episode: 2, position: 4 }));
  expect(sent.length).toEqual(1);
  gates.shift()?.();
  await new Promise((resolve) => setTimeout(resolve));
  expect(sent[1].position).toEqual(4);
  expect(sent[1].episode).toEqual(2);
  gates.shift()?.();
  await queue.idle();
  expect(states.at(-1)?.status).toEqual('synced');
});
test('failed writes stay unsynced and retry preserves a deliberate rewind', async () => {
  let fail = true;
  const sent: SaveProgress[] = [];
  const states: SaveState[] = [];
  const queue = createProgressQueue(
    (value) => {
      if (fail) return Promise.reject(new Error('Offline'));
      sent.push(value);
      return Promise.resolve();
    },
    (state) => states.push(state),
  );
  queue.enqueue(save({ id: 'x', position: 80 }));
  await queue.idle();
  expect(states.at(-1)?.status).toEqual('failed');
  expect(queue.pending()[0].position).toEqual(80);
  queue.enqueue(save({ id: 'x', position: 20 }));
  await queue.idle();
  fail = false;
  await queue.retry();
  expect(sent.length).toEqual(1);
  expect(sent[0].position).toEqual(20);
  expect(states.at(-1)?.status).toEqual('synced');
});

test('quality preferences keep Ultra distinct and exact choices do not drift to another variant', () => {
  const variants = [
    { id: '720p:0', label: '720p', height: 720, mime: 'video/mp4' },
    { id: '1080p:4', label: '1080p', height: 1080, mime: 'video/mp4' },
    { id: '1080p:5', label: '1080p', height: 1080, mime: 'application/vnd.apple.mpegurl' },
    { id: '1080p Ultra:6', label: '1080p Ultra', height: 1080, mime: 'video/mp4' },
    { id: '1440p:7', label: '1440p', height: 1440, mime: 'video/mp4' },
    { id: '2160p:8', label: '2160p', height: 2160, mime: 'video/mp4' },
  ];
  expect(
    qualityPreference({
      id: '1080p:1',
      label: '1080p Ultra',
      mime: 'application/vnd.apple.mpegurl',
    }),
  ).toEqual('1080p Ultra');
  expect([...new Set(variants.map(qualityPreference))]).toEqual([
    '720p',
    '1080p',
    '1080p Ultra',
    '2K',
    '4K',
  ]);
  expect(findVariant(variants, '1080p')?.id).toEqual('1080p:4');
  expect(findVariant(variants, '1080p Ultra')?.id).toEqual('1080p Ultra:6');
  expect(findVariant(variants, '2K')?.id).toEqual('1440p:7');
  expect(findVariant(variants, '4K')?.id).toEqual('2160p:8');
  expect(selectVariant(variants, '1080p · MP4')?.id).toEqual('1080p:4');
  expect(selectVariant(variants, 'missing · HLS')?.id).toEqual('2160p:8');
});
test('maximum quality chooses Ultra over ordinary video at equal resolution', () => {
  const variants = [
    { id: '1080p:0', label: '1080p', height: 1080 },
    { id: '1080p Ultra:1', label: '1080p Ultra', height: 1080 },
    { id: '720p Ultra:2', label: '720p Ultra', height: 720 },
  ];
  expect(selectVariant(variants, 'max')?.id).toEqual('1080p Ultra:1');
});

test('native video rectangles preserve original aspect and fill only by proportional cropping', () => {
  expect(videoRectangle(1920, 800, 1920, 1080, 'contain')).toEqual({
    left: 0,
    top: 140,
    width: 1920,
    height: 800,
  });
  expect(videoRectangle(1440, 1080, 1920, 1080, 'contain')).toEqual({
    left: 240,
    top: 0,
    width: 1440,
    height: 1080,
  });
  expect(videoRectangle(1280, 720, 1920, 1080, 'contain')).toEqual({
    left: 0,
    top: 0,
    width: 1920,
    height: 1080,
  });
  expect(videoRectangle(1280, 720, 1920, 1080, 'cover')).toEqual({
    left: -240,
    top: -135,
    width: 2400,
    height: 1350,
  });
  expect(videoRectangle(1920, 800, 1920, 1080, 'cover')).toEqual({
    left: -336,
    top: 0,
    width: 2592,
    height: 1080,
  });
  expect(videoRectangle(1440, 1080, 1920, 1080, 'cover')).toEqual({
    left: 0,
    top: -180,
    width: 1920,
    height: 1440,
  });
  expect(videoRectangle(0, 0, 1920, 1080, 'contain')).toEqual({
    left: 0,
    top: 0,
    width: 1920,
    height: 1080,
  });
});

test('seek intent accumulates while native values lag and coalesces writes until acknowledged', () => {
  const seek = createSeekState(30);
  seek.hold(true);
  expect(seek.request(40)).toEqual(40);
  expect(seek.request(50)).toEqual(null);
  expect(seek.observe(30, false)).toEqual(null);
  expect(seek.position()).toEqual(50);
  expect(seek.observe(40, false)).toEqual(null);
  expect(seek.observe(40, false, true)).toEqual(50);
  expect(seek.request(80)).toEqual(null);
  expect(seek.observe(50, false, true)).toEqual(80);
  seek.hold(false);
  expect(seek.observe(30, false)).toEqual(null);
  expect(seek.position()).toEqual(80);
  expect(seek.observe(80, false, true)).toEqual(null);
  expect(seek.pending()).toEqual(false);
  expect(seek.request(20)).toEqual(20);
  seek.observe(80, false);
  expect(seek.position()).toEqual(20);
  seek.observe(20, false, true);
  expect(seek.pending()).toEqual(false);
});

test('restored series queue keeps the latest captured episode across voices, including episode zero', () => {
  const queue = createProgressQueue(() => Promise.resolve());
  queue.restore([
    save({
      id: 'series',
      translatorId: 'b',
      season: 1,
      episode: 0,
      position: 12,
      updatedAt: '2026-09-28T12:02:00Z',
    }),
    save({
      id: 'series',
      translatorId: 'a',
      season: 1,
      episode: 3,
      position: 90,
      updatedAt: '2026-09-28T12:01:00Z',
    }),
    save({ id: 'movie', translatorId: 'a', position: 9 }),
    save({ id: 'movie', translatorId: 'b', position: 8 }),
  ]);
  expect(queue.pending().length).toEqual(3);
  expect(queue.pending().find((item) => item.id === 'series')?.episode).toEqual(0);
});

test('authoritative native seeked accepts keyframe rounding without getting stuck', () => {
  const seek = createSeekState(30);
  seek.request(43);
  seek.observe(40, false);
  expect(seek.position()).toEqual(43);
  expect(seek.pending()).toEqual(true);
  seek.observe(40, false, true);
  expect(seek.position()).toEqual(40);
  expect(seek.pending()).toEqual(false);
});

test('the credits are the last 5% of a film or episode, at most three minutes', () => {
  const episode = 52 * 60 + 34;
  expect(nearEnd(episode - 120, episode)).toEqual(true);
  expect(nearEnd(episode - 160, episode)).toEqual(false);
  expect(nearEnd(7200 - 180, 7200)).toEqual(true);
  expect(nearEnd(7200 - 181, 7200)).toEqual(false);
  for (const [position, duration] of [
    [0, 0],
    [10, 0],
    [0, 100],
    [10, NaN],
  ])
    expect(nearEnd(position, duration)).toEqual(false);
});

test('a moment on the timeline shows the last picture that starts by then', () => {
  const items = [0, 20, 40].map((start) => ({ start }));
  expect(thumbnailAt(items, 19.9)?.start).toEqual(0);
  expect(thumbnailAt(items, 20)?.start).toEqual(20);
  expect(thumbnailAt(items, 4000)?.start).toEqual(40);
  expect(thumbnailAt([], 5)).toEqual(null);
});
