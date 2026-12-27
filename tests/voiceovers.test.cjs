'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseDetails } = require('../service/parsers.cjs');

const mirror = 'https://rezka.ag', url = mirror + '/films/drama/42-example-2020.html';
const voices = items => parseDetails(`<!doctype html><html><head><meta property="og:type" content="video.movie"></head><body><main id="main"><input id="post_id" value="42"><div class="b-post__title"><h1>Example</h1></div><ul id="translators-list">${items}</ul></main></body></html>`, url, mirror).translators;

test('a flag tells apart two voiceovers with the same name', () => {
  assert.deepEqual(voices('<li class="b-translator__item active" title="HDrezka Studio" data-translator_id="111">HDrezka Studio</li><li class="b-translator__item" title="HDrezka Studio" data-translator_id="358">HDrezka Studio <img title="Украинский" alt="Украинский" src="https://static.hdrezka.ac/i/flags/ua.png"></li>'), [
    { id: '111', name: 'HDrezka Studio' }, { id: '358', name: 'HDrezka Studio', language: 'uk' },
  ]);
});
test('the language is taken from the picture title, its text, its file or the name', () => {
  for (const item of ['Studio <img title="Украинский" src="x.png">', 'Studio <img alt="Українська" src="x.png">', 'Studio <img src="/i/flags/ua.png">', 'Украинский дубляж', 'Studio (Українська)'])
    assert.equal(voices(`<li class="b-translator__item" data-translator_id="1">${item}</li>`)[0].language, 'uk', item);
});
test('the original is known by its name, and other flags mean nothing', () => {
  assert.equal(voices('<li class="b-translator__item" data-translator_id="238">Оригинал (+субтитры)</li>')[0].language, 'original');
  assert.equal(voices('<li class="b-translator__item" data-translator_id="5">Оригинальный дубляж</li>')[0].language, undefined);
  assert.equal(voices('<li class="b-translator__item" data-translator_id="6">Studio <img title="Казахский" src="/i/flags/kz.png"></li>')[0].language, undefined);
});
