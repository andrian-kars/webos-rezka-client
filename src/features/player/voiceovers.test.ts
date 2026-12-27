import { describe, expect, test } from 'vitest';
import type { Translator } from '../../api/types';
import { offeredVoiceovers, selectVoiceover } from './voiceovers';

const dub: Translator = { id: '56', name: 'Дубляж' };
const studio: Translator = { id: '111', name: 'HDrezka Studio' };
const studioUk: Translator = { id: '358', name: 'HDrezka Studio', language: 'uk' };
const otherUk: Translator = { id: '359', name: 'Так Треба Продакшн', language: 'uk' };
const original: Translator = { id: '238', name: 'Оригинал (+субтитры)', language: 'original' };
const ids = (items: Translator[]) => items.map((item) => item.id);

describe('which voiceovers are offered', () => {
  test('of two with the same name only the Ukrainian one stays, with the original after it', () => {
    expect(ids(offeredVoiceovers([dub, studio, original, studioUk]))).toEqual(['358', '238']);
  });
  test('every Ukrainian voiceover is offered', () => {
    expect(ids(offeredVoiceovers([studioUk, dub, otherUk]))).toEqual(['358', '359']);
  });
  test('without a Ukrainian one all of them are', () => {
    expect(ids(offeredVoiceovers([dub, studio, original]))).toEqual(['56', '111', '238']);
  });
  test('the original alone, and nothing at all', () => {
    expect(ids(offeredVoiceovers([original]))).toEqual(['238']);
    expect(offeredVoiceovers([])).toEqual([]);
  });
});

describe('which voiceover a title opens with', () => {
  const offered = [studioUk, otherUk, original];
  test('a Ukrainian one, even when the site has the original selected', () => {
    expect(selectVoiceover(offered, { siteSelected: '238' })).toBe('358');
    expect(selectVoiceover(offered, { siteSelected: '359' })).toBe('359');
  });
  test('what the viewer chose comes first', () => {
    expect(selectVoiceover(offered, { preferred: '238', siteSelected: '358' })).toBe('238');
    expect(selectVoiceover(offered, { preferred: '359', watched: '238' })).toBe('238');
  });
  test('one that is no longer offered gives way', () => {
    expect(selectVoiceover(offered, { preferred: '111', watched: '56', siteSelected: '56' })).toBe(
      '358',
    );
  });
  test('without a Ukrainian one the site decides', () => {
    expect(selectVoiceover([dub, studio, original], { siteSelected: '111' })).toBe('111');
    expect(selectVoiceover([dub, studio], {})).toBe('56');
    expect(selectVoiceover([], { siteSelected: '56' })).toBe('');
  });
  test('the chosen cut of a voiceover is kept, while another voiceover on the server wins', () => {
    const cut: Translator = { id: '56~0~0~1', name: 'Дубляж (реж. версия)' };
    const voices = [dub, cut, { id: '2', name: 'Оригинал' }];
    const choose = (preferred: string, watched: string | undefined, siteSelected: string) =>
      selectVoiceover(voices, { preferred, watched, siteSelected });
    expect(choose(cut.id, '56', '56')).toBe(cut.id);
    expect(choose(cut.id, '2', '56')).toBe('2');
    expect(choose('missing', '56', cut.id)).toBe(cut.id);
    expect(choose(cut.id, undefined, '56')).toBe(cut.id);
  });
});
