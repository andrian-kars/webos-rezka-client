'use strict';
// A stand-in for the site that counts what the real TV service asks it for. Nothing here can reach the network.
const path = require('path');
const Module = require('module');
const { RezkaTransport } = require('../../service/transport.cjs');

const serviceFile = path.join(__dirname, '../../service/service.js');
const mirror = 'https://rezka.ag';
const perPage = 36;
const numbers = (from, length = perPage) => Array.from({ length }, (_, index) => from + index);

const wrap = (main, title = 'x') => `<!doctype html><html><head><title>${title}</title></head><body><div id="top-head"><input id="member_user_id" value="91"><a href="/settings/">Профиль</a><a href="/logout/">Выйти</a></div><main id="main">${main}</main></body></html>`;
const address = id => `${mirror}/series/drama/${id}-title-${id}-2020.html`;
const card = id => `<div class="b-content__inline_item" data-id="${id}"><div class="b-content__inline_item-cover"><img src="https://static.hdrezka.ac/i/${id}.jpg"><i class="cat series"></i></div><div class="b-content__inline_item-link"><a href="${address(id)}">Title ${id}</a><div>2020, США, Драмы</div></div></div>`;
const list = (ids, next = '') => `<div class="b-content__inline_items">${ids.map(card).join('')}</div><div class="b-navigation">${next ? `<a href="${next}">n</a>` : ''}</div>`;
const episodes = [1, 2, 3];
const episodeList = `<div id="simple-episodes-list-1">${episodes.map(episode => `<li class="b-simple_episode__item" data-season_id="1" data-episode_id="${episode}">E${episode}</li>`).join('')}</div>`;
const updates = `<div class="b-seriesupdate__block"><div class="b-seriesupdate__block_date">24 декабря 2026</div><ul><li class="b-seriesupdate__block_list_item"><a class="b-seriesupdate__block_list_link" href="/series/drama/100-title-100-2020.html">Title 100</a><span class="season">(1 сезон)</span><span class="cell-2">2 серия</span></li></ul></div>`;
// Two voiceovers with one name: the flag tells which one is Ukrainian. Titles from 220 on have them.
const ukrainian = '<li class="b-translator__item" title="HDrezka Studio" data-translator_id="111">HDrezka Studio</li><li class="b-translator__item" title="HDrezka Studio" data-translator_id="358">HDrezka Studio<img title="Украинский" alt="" src="https://static.hdrezka.ac/i/flags/ua.png"></li>';
const refusal = '<html><head><title>Ошибка доступа (105)</title></head><body>x</body></html>';

/** Start one at a time, and close it: it replaces the transport's only way to the network. */
function createSite({ idleMs = 1000 } = {}) {
  const original = RezkaTransport.prototype._single;
  // Without this check a renamed method would send the tests to the real site.
  if (typeof original !== 'function') throw new Error('RezkaTransport._single is gone: the fake site must replace whatever sends requests now');
  const requests = [];
  const watched = new Set();
  const continued = new Map([['100', { season: 1, episode: 1, translator: '1' }]]);
  let favorites = numbers(500, 60).map(String);
  let blocked = false, handler, idle, active = 0, starts = 0;

  const titlePage = id => wrap(`<input id="post_id" value="${id}"><input id="ctrl_favs" value="f"><div class="b-post__title"><h1>Title ${id}</h1></div><div class="b-post__description_text">D</div><table class="b-post__info"><tr><td>Год:</td><td>2020</td></tr></table><ul id="translators-list"><li class="b-translator__item active" data-translator_id="1">One</li><li class="b-translator__item" data-translator_id="2">Two</li>${Number(id) >= 220 ? ukrainian : ''}</ul><li class="b-simple_season__item" data-tab_id="1">S1</li>${episodeList}<table class="b-post__schedule_table">${episodes.map(episode => `<tr><td class="td-1" data-id="${id}${episode}">1 сезон ${episode} серия</td><td class="td-2"><b>n</b></td><td class="td-3"><i class="watch-episode-action${watched.has(`${id}${episode}`) ? ' watched' : ''}" data-id="${id}${episode}"></i></td></tr>`).join('')}</table><script>sof.tv.initCDNSeriesEvents(${id}, 1, 1, 1, {});</script>`)
    .replace('</head>', '<meta property="og:type" content="video.tv_series"></head>');

  function answer(url, method, form) {
    const at = url.pathname, page = Number(at.match(/page\/(\d+)/)?.[1] || 1);
    const title = at.match(/\/(\d+)-[^/]+\.html$/);
    if (title) return titlePage(title[1]);
    if (at === '/') return wrap(list(numbers(url.searchParams.get('filter') ? 300 : 200), '/page/2/') + updates);
    if (at === '/settings/') return wrap('<div class="b-user__settings"><input name="username_id" value="91"></div>', 'Tester');
    if (at === '/continue/') return wrap(`<div class="b-videosaves__list">${[...continued].map(([id, { season, episode, translator }]) => `<div class="b-videosaves__list_item" id="videosave-${id}"><div class="title"><a href="${address(id)}#t:${translator}-s:${season}-e:${episode}">Title ${id}</a></div><div class="info">${season} сезон ${episode} серия</div></div>`).join('')}</div>`);
    if (at.startsWith('/favorites/')) return wrap(`<div id="user-favorites-holder"></div><div class="b-favorites_content__cats_list_item" data-cat_id="5"><span class="name">Later</span></div>${list(favorites.slice((page - 1) * perPage, page * perPage), favorites.length > page * perPage ? `/favorites/page/${page + 1}/` : '')}`);
    if (at === '/collections/') return wrap('<div class="b-content__collections_list"><div class="b-content__collections_item"><a class="title" href="/collections/1-abc/">Coll</a></div></div>');
    if (at.startsWith('/search/')) return wrap(list([100, 101, 102]));
    if (/^\/(films|series|cartoons|animation)\//.test(at)) return wrap(list(numbers(1000 + perPage * page), page < 9 ? `/page/${page + 1}/` : ''));
    if (at === '/engine/ajax/search.php') return `<ul class="b-search__section_list"><li><a href="${address(100)}"><span class="enty">Title 100</span> (Title, 2020)</a></li><li><a href="${mirror}/films/drama/190-film-1-1950.html"><span class="enty">Фільм</span> (Film 1, 1950)</a></li></ul>`;
    if (at === '/ajax/get_cdn_series/') return JSON.stringify(form.get('action') === 'get_episodes'
      ? { success: true, seasons: '<li class="b-simple_season__item" data-tab_id="1">S</li>', episodes: episodeList }
      : { success: true, url: '[1080p]https://cdn.example.test/v.mp4', subtitle: false });
    if (at === '/ajax/send_save/') { const id = form.get('post_id'); continued.delete(id); continued.set(id, { season: form.get('season'), episode: form.get('episode'), translator: form.get('translator_id') }); return '{"success":true}'; }
    if (at === '/engine/ajax/schedule_watched.php') { const id = form.get('id'); if (!watched.delete(id)) watched.add(id); return '{"success":true}'; }
    if (at === '/ajax/favorites/') { const id = form.get('post_id'); favorites = favorites.includes(id) ? favorites.filter(other => other !== id) : [id, ...favorites]; return '{"success":true}'; }
    throw new Error(`The fake site has no ${method} ${at}`);
  }

  RezkaTransport.prototype._single = async function (url, method, body, headers, context) {
    this._check(context); await this._turn(context); this._check(context);
    const form = new URLSearchParams(body || '');
    const detail = [form.get('action'), form.get('episode') && `episode ${form.get('episode')}`].filter(Boolean).join(' ');
    requests.push({ at: Date.now(), refused: blocked, what: `${method} ${url.pathname}${url.search}${detail ? ` (${detail})` : ''}` });
    await new Promise(resolve => setTimeout(resolve, 40));
    return { status: 200, headers: {}, url: url.href, body: blocked ? refusal : answer(url, method, form) };
  };

  function start() {
    const load = Module._load;
    Module._load = function (name, ...rest) { return name === 'webos-service' ? class { register(_, callback) { handler = callback; } } : load.call(this, name, ...rest); };
    try { delete require.cache[serviceFile]; require(serviceFile); starts++; } finally { Module._load = load; }
  }

  return {
    mirror, requests, address,
    get starts() { return starts; },
    /** From now on every page is the site's "access denied" one. */
    block() { blocked = true; },
    /** webOS stops a service soon after its last call; everything it held in memory is gone. */
    stopService() { clearTimeout(idle); handler = undefined; },
    rpc(payload) {
      clearTimeout(idle);
      if (!handler) start();
      active++;
      return new Promise(resolve => handler({ payload, respond: reply => {
        if (!--active) idle = setTimeout(() => { handler = undefined; }, idleMs);
        resolve(reply);
      } }));
    },
    /** What the app keeps for a viewer who has signed in. */
    session() {
      const transport = new RezkaTransport({ mirror });
      transport.jar.setCookieSync('dle_user_id=91; path=/', mirror + '/');
      return JSON.stringify({ version: 1, mirror, jar: transport.jar.serializeSync() });
    },
    close() { clearTimeout(idle); RezkaTransport.prototype._single = original; },
  };
}
module.exports = { createSite };
