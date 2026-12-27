'use strict';
const p = require('./parsers.cjs');
const https = require('node:https');
const { lookup: dnsLookup } = require('node:dns');
const { BlockList, isIP } = require('node:net');
const { createProgressStore } = require('./progress.cjs');
const MAX_PAGES = 100;
const MAX_UPDATES = 1000;
// The player saves every few seconds. The site hears of an episode once, then again only after these times.
const CONFIRMED_FOR = 60 * 60 * 1000;
const FAILED_FOR = 10 * 60 * 1000;
// Opening the app, Home or Bookmarks needs the same page for two things at once.
const REUSE_FOR = 30 * 1000;
// A list longer than this is not read to its end just to add one title.
const MEMBERSHIP_PAGES = 5;
const blockedAddresses = { ipv4: new BlockList(), ipv6: new BlockList() };
const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::',3,'ipv6');
for (const [address, prefix] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],
  ['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],
  ['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4],
]) blockedAddresses.ipv4.addSubnet(address,prefix,'ipv4');
for (const [address, prefix] of [
  ['::',96],['::1',128],['::ffff:0:0',96],['64:ff9b::',96],['64:ff9b:1::',48],['100::',64],
  ['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20],['5f00::',16],['fc00::',7],['fe80::',10],['fec0::',10],['ff00::',8],
]) blockedAddresses.ipv6.addSubnet(address,prefix,'ipv6');
const validEpisode = (season, episode) => (season === undefined && episode === undefined) || (Number.isInteger(season) && season > 0 && season <= 10000 && Number.isInteger(episode) && episode >= 0 && episode <= 10000);
const sameEpisode = (remote, selected) => remote.id === selected.id && (remote.season || 0) === (selected.season || 0) && (remote.episode || 0) === (selected.episode || 0) && (!remote.translatorId || remote.translatorId === p.translatorSelection(selected.translatorId).providerId);
function capturedAt(params) {
  let time;
  if (params.updatedAt !== undefined) {
    time = typeof params.updatedAt === 'string' ? Date.parse(params.updatedAt) : NaN;
    if (!Number.isFinite(time)) throw p.fail('INVALID_INPUT', 'Invalid position timestamp.');
  } else {
    const match = typeof params.saveId === 'string' && params.saveId.match(/^(\d{13})-[a-z0-9.]{1,64}$/i);
    if (!match) return undefined;
    time = Number(match[1]);
  }
  return new Date(time).toISOString();
}
function id(value) {
  if (typeof value !== 'string' || !/^\d{1,16}$/.test(value) || Number(value) <= 0) throw p.fail('INVALID_INPUT', 'Invalid identifier.');
  return value;
}
function pageNumber(value = 1) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_PAGES) throw p.fail('INVALID_INPUT', 'Invalid page number.');
  return value;
}
function resolveSubtitleHost(hostname, lookup) {
  return new Promise((resolve, reject) => lookup(hostname, { all: true, verbatim: true }, (error, answers) => {
    if (error) { reject(p.fail('NETWORK_ERROR', 'Could not find the subtitle server.', true)); return; }
    if (!Array.isArray(answers) || !answers.length || answers.some(({ address, family }) => {
      const type = family === 4 ? 'ipv4' : family === 6 ? 'ipv6' : '';
      return !type || isIP(address) !== family || family === 6 && !globalIPv6.check(address, 'ipv6') || blockedAddresses[type].check(address, type);
    })) { reject(p.fail('BLOCKED_URL', 'The subtitle server address is not allowed.')); return; }
    resolve(answers[0]);
  }));
}
async function fetchSubtitle(address, lookup) {
  const original = new URL(address);
  if (original.protocol !== 'https:' || original.username || original.password || original.hash || original.port || isIP(original.hostname) || /(?:^|\.)(localhost|local|internal)$/i.test(original.hostname)) throw p.fail('BLOCKED_URL', 'Invalid subtitle address.');
  const destination = await resolveSubtitleHost(original.hostname, lookup);
  const pinnedLookup = (hostname, options, callback) => {
    if (typeof options === 'function') { callback = options; options = {}; }
    if (hostname !== original.hostname) { callback(Object.assign(new Error('Blocked subtitle host.'), { code: 'ENOTFOUND' })); return; }
    if (options?.all) callback(null, [destination]);
    else callback(null, destination.address, destination.family);
  };
  const deadline = Date.now() + 10000;
  let url = original;
  for (let redirects = 0; ; redirects++) {
    const result = await new Promise((resolve, reject) => {
      let req, settled = false;
      const timer = setTimeout(() => { finish(p.fail('TIMEOUT', 'Loading the subtitles took too long.', true)); req?.destroy(); }, Math.max(1, deadline - Date.now()));
      const finish = (error, value) => { if (!settled) { settled = true; clearTimeout(timer); error ? reject(error) : resolve(value); } };
      req = https.get(url, { rejectUnauthorized: true, lookup: pinnedLookup, headers: { Accept: 'text/vtt,application/x-subrip,text/plain', 'Accept-Encoding': 'identity' } }, res => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          finish(null, { location: res.headers.location }); res.destroy(); return;
        }
        if (res.statusCode !== 200) { finish(p.fail('HTTP_ERROR', 'The server did not provide the subtitles.', res.statusCode >= 500)); res.destroy(); return; }
        if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') { finish(p.fail('UNSUPPORTED_PROTOCOL', 'Unexpected subtitle compression.')); res.destroy(); return; }
        if (Number(res.headers['content-length']) > 1024 * 1024) { finish(p.fail('RESPONSE_TOO_LARGE', 'The subtitle file is larger than 1 MB.')); res.destroy(); return; }
        let size = 0; const chunks = [];
        res.on('data', chunk => {
          size += chunk.length;
          if (size > 1024 * 1024) { finish(p.fail('RESPONSE_TOO_LARGE', 'The subtitle file is larger than 1 MB.')); res.destroy(); return; }
          chunks.push(chunk);
        });
        res.on('end', () => finish(null, { text: Buffer.concat(chunks).toString('utf8') }));
        res.on('aborted', () => finish(p.fail('NETWORK_ERROR', 'Loading the subtitles was interrupted.', true)));
        res.on('error', () => finish(p.fail('NETWORK_ERROR', 'Could not load the subtitles.', true)));
      });
      req.on('error', error => finish(p.fail(/CERT|SSL|TLS/.test(error.code || '') ? 'TLS_ERROR' : 'NETWORK_ERROR', 'Could not establish a secure connection for the subtitles.', true)));
    });
    if (result.text !== undefined) return p.subtitleText(result.text);
    if (redirects >= 2) throw p.fail('REDIRECT_LIMIT', 'Too many subtitle redirects.');
    let next;
    try { next = new URL(result.location, url); } catch { throw p.fail('BLOCKED_URL', 'Invalid subtitle redirect.'); }
    if (!result.location || next.origin !== original.origin || next.username || next.password || next.hash) throw p.fail('BLOCKED_URL', 'Subtitle redirects outside the original server are not allowed.');
    url = next;
  }
}
function createProvider({ transport, progressFile, progress, memory, lookup = dnsLookup }) {
  let mutation = Promise.resolve();
  const subtitleURLs = new Set();
  let sessionEpoch = 0;
  let verifiedAccount = null;
  let verifiedContext = null;
  let confirmedEpisode = null;
  let failedSync = null;
  // Once the site shows its block page nothing more is sent, until the user connects, signs in or signs out.
  let denied = transport.stopped = false;
  let remembered = '';
  // The TV stops the service between two saves. Without this, each save would confirm the account and the episode again.
  function remember() {
    if (!memory) return;
    const text = JSON.stringify({ version: 1, mirror: transport.mirror, account: verifiedAccount, confirmedEpisode, failedSync, denied });
    if (text !== remembered) { remembered = text; memory.save(text); }
  }
  /** Takes back what a stopped service knew. Call it after the session it belongs to is restored. */
  function restore(text) {
    try {
      const data = JSON.parse(text);
      if (data.version !== 1 || data.mirror !== transport.mirror) return;
      denied = transport.stopped = data.denied === true;
      if (!data.account || !/^\d{1,16}$/.test(data.account.id) || typeof data.account.name !== 'string') return;
      verifiedAccount = data.account; verifiedContext = sessionContext();
      confirmedEpisode = data.confirmedEpisode || null; failedSync = data.failedSync || null;
    } catch { /* Everything is confirmed with the site again. */ }
  }
  const localProgress = progress || (progressFile ? createProgressStore(progressFile) : null);
  // Russian and Soviet titles seen so far, because some lists do not give the country.
  const hidden = new Set();
  function shown(items) {
    for (const item of items) if (p.isRussian(item)) hidden.add(item.id);
    return items.filter(item => !hidden.has(item.id));
  }
  const shownPage = page => ({ ...page, items: shown(page.items) });
  function searchText(value) {
    if (typeof value !== 'string' || value.trim().length < 1 || value.length > 200) throw p.fail('INVALID_INPUT', 'Enter a search of up to 200 characters.');
    return value.trim();
  }
  const invalidateSession = () => { sessionEpoch++; subtitleURLs.clear(); verifiedAccount = null; verifiedContext = null; confirmedEpisode = null; failedSync = null; remember(); };
  const sessionContext = () => ({ epoch: sessionEpoch, generation: transport.generation, mirror: transport.mirror });
  const isCurrentSession = context => context && context.epoch === sessionEpoch && context.generation === transport.generation && context.mirror === transport.mirror;
  function checkSession(context) {
    if (!isCurrentSession(context)) throw p.fail('SESSION_CHANGED', 'The session changed. Please try again.', true);
  }
  async function exchange(path, options, canonicalContext) {
    const context = canonicalContext || sessionContext();
    checkSession(context);
    if (denied) throw p.accessDenied();
    let response;
    try { response = await transport.request(path, options); }
    catch (error) { throw denied ? p.accessDenied() : error; }
    checkSession(context);
    if (response.status === 429) deny();
    // Validate challenge bodies before status, including HTML interstitials returned with HTTP 200.
    // A blank error page, as the site sends when it is down, is reported by its status.
    if (response.body.trim() || response.status >= 200 && response.status < 300) {
      try { p.document(response.body); }
      catch (error) { if (error.code === 'ACCESS_DENIED') deny(); throw error; }
    }
    if (response.status === 401) throw p.fail('AUTH_REQUIRED', 'You need to sign in to your account.');
    if (response.status < 200 || response.status >= 300) throw Object.assign(p.fail('HTTP_ERROR', `The server returned HTTP ${response.status}.`, response.status >= 500 || response.status === 429), { status: response.status });
    const signInPage = response.body.trim() !== '' && p.isSignInPage(response.body);
    if (signInPage && !canonicalContext && path !== '/ajax/login/') throw p.fail('AUTH_REQUIRED', 'This mirror opens only after you sign in.');
    if (canonicalContext) {
      // Only the public root bootstrap may choose a canonical mirror, before any login form.
      if (!signInPage) p.siteDocument(response.body);
      let final;
      try { final = new URL(response.url); } catch { throw p.fail('UNSUPPORTED_PROTOCOL', 'The server did not report the mirror address.'); }
      if (final.username || final.password || final.hash) throw p.fail('BLOCKED_URL', 'Invalid mirror address.');
      if (final.origin !== transport.mirror) {
        // setMirror revalidates HTTPS and the transport's approved-host list.
        transport.setMirror(final.origin);
        invalidateSession();
        Object.assign(context, sessionContext());
        await transport.saveSession();
        checkSession(context);
      }
    }
    return response;
  }
  function deny() { denied = transport.stopped = true; remember(); }
  const recentPages = new Map();
  const request = async (path, options, canonicalContext) => {
    const { body } = await exchange(path, options, canonicalContext);
    if (!options && ['/', '/favorites/'].includes(path) && !p.isSignInPage(body)) recentPages.set(path, { body, at: Date.now(), context: sessionContext() });
    return body;
  };
  /** The page as it was a moment ago, or a new one. Never for checking a change. */
  function recentPage(path) {
    const kept = recentPages.get(path), age = kept ? Date.now() - kept.at : -1;
    return !denied && age >= 0 && age < REUSE_FOR && isCurrentSession(kept.context) ? kept.body : request(path);
  }
  // Sends the same fields as the site's own sign-in form, which also trims the password.
  async function signIn(username, password) {
    const response = await exchange('/ajax/login/', { method: 'POST', form: { login_name: username.trim(), login_password: password.trim(), login_not_save: '0', login: 'submit' }, headers: { 'X-Requested-With': 'XMLHttpRequest', Referer: transport.mirror + '/', Accept: 'application/json, text/javascript, */*; q=0.01' } });
    let data;
    try { data = JSON.parse(response.body.replace(/^\uFEFF/, '')); } catch { /* Reported below. */ }
    if (data?.success === true) return;
    if (data?.success === false) throw p.fail('AUTH_REQUIRED', /парол|password|логин|login|e-?mail/i.test(JSON.stringify(data.message ?? '')) ? 'The site rejected the username or password.' : 'The site rejected the sign-in.');
    throw p.fail('UNSUPPORTED_PROTOCOL', `The site answered the sign-in with an unexpected page: ${p.pageSummary(response.body, response.url)}`);
  }
  // A title's page also starts its video and trailer, so Watch and the next episode do not ask the site for it again.
  const PAGE_AGE = 10 * 60 * 1000;
  let opened = null;
  async function titlePage(url, reuse) {
    const context = sessionContext();
    const age = opened ? Date.now() - opened.at : -1;
    if (reuse && opened && opened.details.url === url && isCurrentSession(opened.context) && age >= 0 && age < PAGE_AGE) return { ...opened, reused: true };
    const html = await request(new URL(url).pathname);
    checkSession(context);
    const details = p.parseDetails(html, url, transport.mirror);
    opened = { context, at: Date.now(), html, details, favs: p.document(html).querySelector('#ctrl_favs')?.getAttribute('value') || '', lists: new Map() };
    return { ...opened };
  }
  async function json(path, form, referer = transport.mirror + '/') {
    recentPages.clear();
    const body = await request(path, { method: 'POST', form, headers: { 'X-Requested-With': 'XMLHttpRequest', Referer: referer } });
    let data;
    try { data = JSON.parse(body); } catch { throw p.fail('UNSUPPORTED_PROTOCOL', 'A JSON response was expected from the server.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.success !== 'boolean') throw p.fail('UNSUPPORTED_PROTOCOL', 'The server did not confirm the result of the action.');
    if (!data.success) throw p.fail(/авториз|войти|login|парол|need_auth/i.test(String(data.message || '')) ? 'AUTH_REQUIRED' : 'SERVER_REJECTED', 'The server rejected the action. Check your sign-in and whether the title is available.');
    return data;
  }
  function rememberAccount(html) {
    const account = p.parseAccount(html, transport.mirror);
    if (verifiedAccount && (verifiedAccount.id !== account?.id || !isCurrentSession(verifiedContext))) invalidateSession();
    if (account && account.id === verifiedAccount?.id && account.name === 'HDRezka user') account.name = verifiedAccount.name;
    verifiedAccount = account;
    verifiedContext = account ? sessionContext() : null;
    remember();
    return account;
  }
  async function authenticated(path, reuse = false) {
    const html = await (reuse ? recentPage(path) : request(path));
    if (!rememberAccount(html)) throw p.fail('AUTH_REQUIRED', 'You need to sign in to your account.');
    return html;
  }
  const statusFrom = html => {
    const account = rememberAccount(html);
    return { account, mirror: transport.mirror, ...(p.isSignInPage(html) ? { signInRequired: true } : {}), capabilities: { progress: !!account && !!localProgress, episodeSync: !!account && !!localProgress, watched: !!account }, warnings: ['The exact position is saved on this device; the current episode is saved in your HDRezka account.'] };
  };
  async function status(context = sessionContext()) {
    const state = statusFrom(await request('/', undefined, context));
    if (state.account?.name === 'HDRezka user') {
      try {
        const html = await authenticated('/settings/');
        checkSession(context);
        const name = p.parseAccountName(html, state.account.id, transport.mirror);
        verifiedAccount.name = name;
        state.account.name = name;
        remember();
      } catch (error) {
        if (error.code === 'AUTH_REQUIRED') throw error;
        checkSession(context);
        state.warnings.push('Could not load the account name. Refresh later.');
      }
    }
    return state;
  }
  function listingPath(base, page) { return page > 1 ? `${base}page/${page}/` : base; }
  async function bookmarks(listId, page = 1, reuse = false) {
    const base = listId === undefined ? '/favorites/' : `/favorites/${id(listId)}/`;
    return p.parsePage(await authenticated(listingPath(base, pageNumber(page)), reuse), transport.mirror, page);
  }
  function listName(value) {
    const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    if (!name || name.length > 60) throw p.fail('INVALID_INPUT', 'Enter a list name of up to 60 characters.');
    return name;
  }
  function existingList(lists, listId) {
    const list = lists.find(item => item.id === listId);
    if (!list) throw p.fail('INVALID_INPUT', 'This list no longer exists.');
    return list;
  }
  // Reads the lists, checks that the change still makes sense, makes it, and reads them again to confirm it.
  // check may return an id when there is nothing to do; confirm returns the id of the changed list.
  function changeLists(form, check, confirm) {
    const context = sessionContext();
    const readLists = async () => {
      checkSession(context);
      const lists = p.parseBookmarkLists(await authenticated('/favorites/'));
      checkSession(context);
      return lists;
    };
    const change = async () => {
      const before = await readLists();
      const done = check(before);
      if (done) return { id: done, lists: before };
      try { await json('/ajax/favorites/', form); }
      catch (error) { throw error.code === 'SERVER_REJECTED' ? p.fail('SERVER_REJECTED', 'The site did not accept the change to the list.') : error; }
      const after = await readLists(), changed = confirm(before, after);
      if (!changed) throw p.fail('SYNC_FAILED', 'The server did not confirm the list change. Refresh the lists before trying again.');
      return { id: changed, lists: after };
    };
    const pending = mutation.then(change); mutation = pending.catch(() => {}); return pending;
  }
  async function membership(listId, postId, context) {
    for (let page = 1; page <= MEMBERSHIP_PAGES; page++) {
      checkSession(context);
      const result = await bookmarks(listId, page);
      checkSession(context);
      if (result.items.some(item => item.id === postId)) return true;
      if (!result.hasMore) return false;
    }
  }
  async function recent() {
    const items = p.parseContinue(await authenticated('/continue/'), transport.mirror);
    if (confirmedEpisode && !items.some(item => sameEpisode(item.progress, confirmedEpisode)) && !(confirmedEpisode.completed && !items.some(item => item.id === confirmedEpisode.id))) { confirmedEpisode = null; remember(); }
    return items;
  }
  function storedPosition(selection) {
    if (verifiedAccount) checkSession(verifiedContext);
    return localProgress && verifiedAccount && selection.translatorId ? localProgress.get(verifiedAccount.id, selection) : null;
  }
  function mergePosition(remote, movie = false) {
    if (movie) {
      const { translatorId, ...progress } = remote;
      return { ...progress, ...(translatorId ? { providerTranslatorId: translatorId } : {}), position: null, positionSource: 'unavailable' };
    }
    const local = storedPosition(remote);
    return local ? { ...remote, ...local, url: remote.url, saveId: remote.saveId } : { ...remote, position: null, positionSource: 'unavailable' };
  }
  async function dispatch(method, params = {}) {
    if (!params || typeof params !== 'object' || Array.isArray(params)) throw p.fail('INVALID_INPUT', 'Invalid parameters.');
    if (['status', 'configure', 'login', 'logout'].includes(method)) { denied = transport.stopped = false; remember(); }
    switch (method) {
      case 'status': return status();
      case 'configure': {
        // The account the app has confirmed goes along, even when its cookie has another name than expected.
        const carryAccount = !!verifiedAccount;
        invalidateSession();
        await transport.setMirror(params.mirror, { carryAccount });
        return status();
      }
      case 'checkMirror': {
        const response = await transport.probe(params.mirror).request('/');
        if (response.status < 200 || response.status >= 300) throw p.fail('HTTP_ERROR', `The server returned HTTP ${response.status}.`, true);
        const signInRequired = p.isSignInPage(response.body);
        if (!signInRequired) p.siteDocument(response.body);
        return { signInRequired };
      }
      case 'login': {
        invalidateSession();
        if (typeof params.username !== 'string' || !params.username.trim() || params.username.length > 320 || typeof params.password !== 'string' || !params.password || params.password.length > 1024) throw p.fail('INVALID_INPUT', 'Enter your username and password.');
        // Establish the site's challenge cookies before posting credentials.
        const context = sessionContext();
        await request('/', undefined, context);
        checkSession(context);
        let unclear;
        try { await signIn(params.username, params.password); }
        catch (error) {
          if (error.code !== 'UNSUPPORTED_PROTOCOL') throw error;
          unclear = error;
        }
        checkSession(context);
        // The account on the site's own page decides, so an unclear reply may still be a working sign-in.
        let verified;
        try { verified = await status(context); }
        catch (error) { throw unclear && error.code !== 'SESSION_CHANGED' ? unclear : error; }
        if (unclear && !verified.account) throw unclear;
        checkSession(context);
        if (!verified.account) throw p.fail('AUTH_REQUIRED', 'The server did not confirm the sign-in.');
        await transport.saveSession();
        checkSession(context);
        return verified;
      }
      case 'logout':
        invalidateSession();
        await transport.clearSession();
        return { account: null, mirror: transport.mirror, capabilities: { progress: false, episodeSync: false, watched: false } };
      case 'catalog': {
        const page = pageNumber(params.page);
        const category = params.category || '', genre = params.genre || '';
        if (!['', 'films', 'series', 'cartoons', 'animation'].includes(category) || ![undefined, 'new', 'popular', 'watching', 'soon', 'best'].includes(params.sort)) throw p.fail('INVALID_INPUT', 'Unknown category or sort order.');
        if (genre && (!category || typeof genre !== 'string' || !/^[a-z-]{2,30}$/.test(genre))) throw p.fail('INVALID_INPUT', 'Unknown genre.');
        const best = params.sort === 'best', year = params.year;
        if (best && !category || year !== undefined && (!best || !Number.isInteger(year) || year < 1890 || year > 2100)) throw p.fail('INVALID_INPUT', 'Unknown category or sort order.');
        const collection = params.collection;
        if (collection !== undefined && (category || genre || best || typeof collection !== 'string' || !/^\d{1,10}-[a-z0-9-]{1,150}$/.test(collection))) throw p.fail('INVALID_INPUT', 'Unknown collection.');
        const base = collection ? `/collections/${collection}/` : category ? `/${[category, best && 'best', genre, year].filter(Boolean).join('/')}/` : '/';
        const path = listingPath(base, page) + (params.sort && params.sort !== 'new' && !best ? `?filter=${params.sort}` : '');
        let html;
        try { html = await (path === '/' ? recentPage(path) : request(path)); }
        catch (error) {
          // The site lists collections of films that are not out yet, but has no page for them.
          if (collection && error.status === 404) return { items: [], page, hasMore: false };
          throw error;
        }
        return shownPage(p.parsePage(html, transport.mirror, page));
      }
      case 'collections': {
        const page = pageNumber(params.page);
        const result = p.parseCollections(await request(listingPath('/collections/', page)), transport.mirror, page);
        return { ...result, items: result.items.filter(item => !p.isRussian(item)) };
      }
      case 'suggest': {
        const q = searchText(params.query);
        const { items } = p.parseSuggestions(await request('/engine/ajax/search.php', { method: 'POST', form: { q }, headers: { 'X-Requested-With': 'XMLHttpRequest', Referer: transport.mirror + '/' } }), transport.mirror);
        // Suggestions do not give the country. Foreign titles come with their original name, so one without it is probably Russian.
        return { items: shown(items).filter(item => /[a-zа-яёіїєґ]/i.test(item.originalTitle || item.meta || '')) };
      }
      case 'search': {
        const page = pageNumber(params.page), q = searchText(params.query);
        const query = new URLSearchParams({ do: 'search', subaction: 'search', q, page: String(page) });
        return shownPage(p.parsePage(await request(`/search/?${query}`), transport.mirror, page));
      }
      case 'details': {
        const url = p.contentUrl(params.url, transport.mirror);
        const { html, details: page, favs, lists } = await titlePage(url, true);
        const details = { ...page, favs };
        if (params.translatorId !== undefined) {
          const selection = p.translatorSelection(params.translatorId);
          if (!details.translators.some(item => item.id === params.translatorId)) throw p.fail('INVALID_INPUT', 'This voiceover is not available.');
          if (details.type === 'series' && details.selectedTranslatorId !== params.translatorId) {
            // Kept as long as the page, so that coming back to a title asks for nothing.
            const data = lists.get(selection.providerId) || await json('/ajax/get_cdn_series/', { id: details.id, translator_id: selection.providerId, action: 'get_episodes' });
            if (typeof data.episodes !== 'string' || (data.seasons !== false && typeof data.seasons !== 'string')) throw p.fail('UNSUPPORTED_PROTOCOL', 'The server did not provide the episode list.');
            lists.set(selection.providerId, data);
            details.episodes = p.applyWatched(p.parseEpisodes((data.seasons || '') + data.episodes), html);
          }
          details.selectedTranslatorId = params.translatorId;
        }
        return details;
      }
      case 'person': {
        const url = p.personUrl(params.url, transport.mirror);
        const person = p.parsePerson(await request(new URL(url).pathname), url, transport.mirror);
        return { ...person, careers: person.careers.map(career => ({ ...career, items: shown(career.items) })).filter((career, index) => career.items.length || !person.careers[index].items.length) };
      }
      case 'trailer': {
        const postId = id(params.id);
        const url = p.contentUrl(params.url, transport.mirror);
        if (new URL(url).pathname.match(/\/(\d+)-[^/]+\.html$/)?.[1] !== postId) throw p.fail('INVALID_INPUT', 'The film does not match the link.');
        const { details } = await titlePage(url, true);
        if (details.id !== postId || !details.trailerAvailable) throw p.fail('INVALID_INPUT', 'The trailer is unavailable.');
        const data = await json('/engine/ajax/gettrailervideo.php', { id: postId }, url);
        return p.parseTrailer(data.code);
      }
      case 'comments': {
        const postId = id(params.id), page = pageNumber(params.page);
        const url = p.contentUrl(params.url, transport.mirror);
        if (new URL(url).pathname.match(/\/(\d+)-[^/]+\.html$/)?.[1] !== postId) throw p.fail('INVALID_INPUT', 'The film does not match the link.');
        const query = new URLSearchParams({ t: String(Date.now()), news_id: postId, cstart: String(page), type: '0', comment_id: '0', skin: 'hdrezka' });
        const body = await request(`/ajax/get_comments/?${query}`, { headers: { 'X-Requested-With': 'XMLHttpRequest', Referer: url } });
        let data;
        try { data = JSON.parse(body); } catch { throw p.fail('UNSUPPORTED_PROTOCOL', 'A JSON response was expected from the server.'); }
        return p.parseComments(data, page);
      }
      case 'streams': {
        const context = sessionContext();
        const postId = id(params.id); const translatorId = params.translatorId;
        const selection = p.translatorSelection(translatorId);
        const url = p.contentUrl(params.url, transport.mirror);
        if (params.favs !== undefined && (typeof params.favs !== 'string' || params.favs.length > 200 || new URL(url).pathname.match(/\/(\d+)-[^/]+\.html$/)[1] !== postId)) throw p.fail('INVALID_INPUT', 'The film or voiceover does not match the page.');
        const load = async page => {
          if (page.details && (page.details.id !== postId || !page.details.translators.some(item => item.id === translatorId))) throw p.fail('INVALID_INPUT', 'The film or voiceover does not match the page.');
          const series = page.details ? page.details.type === 'series' : params.season !== undefined;
          let form;
          if (series) {
            if (!Number.isInteger(params.season) || params.season < 1 || !Number.isInteger(params.episode) || params.episode < 0 || params.season > 10000 || params.episode > 10000) throw p.fail('INVALID_INPUT', 'Choose a season and an episode.');
            form = { action: 'get_stream', id: postId, translator_id: selection.providerId, season: String(params.season), episode: String(params.episode) };
          } else form = { action: 'get_movie', id: postId, translator_id: selection.providerId, ...selection.flags };
          form.favs = page.favs;
          const parsed = p.parseStreams(await json('/ajax/get_cdn_series/', form));
          checkSession(context);
          parsed.subtitles.forEach(track => subtitleURLs.add(track.url));
          return { ...parsed, translatorId, ...(series ? { season: params.season, episode: params.episode } : {}) };
        };
        // The app has the page open and knows what it said, as on the site itself, so it is not loaded again.
        const page = params.favs !== undefined ? { favs: params.favs, reused: true } : await titlePage(url, true);
        try { return await load(page); }
        catch (error) {
          // The page may have changed since it was opened, so once more with a new copy.
          if (!page.reused || !['SERVER_REJECTED', 'INVALID_INPUT'].includes(error.code)) throw error;
          checkSession(context);
          return load(await titlePage(url));
        }
      }
      case 'thumbnails': {
        if (typeof params.url !== 'string' || !p.THUMBNAILS.test(params.url)) throw p.fail('INVALID_INPUT', 'Invalid parameters.');
        return { items: p.parseThumbnails(await request(params.url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })) };
      }
      case 'subtitle': {
        if (typeof params.url !== 'string' || !subtitleURLs.has(params.url)) throw p.fail('BLOCKED_URL', 'These subtitles do not belong to an available playback source.');
        const context = sessionContext();
        const text = await fetchSubtitle(params.url, lookup);
        checkSession(context);
        return { text };
      }
      case 'newEpisodes': {
        const html = await recentPage('/');
        const items = p.parseNewEpisodes(html, transport.mirror);
        if (!items.length) return { items };
        const account = rememberAccount(html);
        const context = sessionContext();
        // This list does not give the country, so ask which series with new episodes are Russian.
        for (let page = 1; page <= 2; page++) {
          try { shown(p.parsePage(await request(listingPath('/series/russian/', page)), transport.mirror, page).items); }
          catch { checkSession(context); break; }
        }
        if (!account) return { items: shown(items).slice(0, MAX_UPDATES) };
        const mine = new Set((await recent()).map(item => item.id));
        let more = true;
        for (let page = 1; more && page <= 3; page++) {
          checkSession(context);
          const result = await bookmarks(undefined, page, page === 1);
          result.items.forEach(item => mine.add(item.id));
          more = result.hasMore;
        }
        checkSession(context);
        return { items: items.map(item => mine.has(item.id) ? { ...item, mine: true } : item).filter(item => item.mine || !hidden.has(item.id)).slice(0, MAX_UPDATES), ...(more ? { partial: true } : {}) };
      }
      case 'createBookmarkList': {
        const name = listName(params.name);
        return changeLists({ name, action: 'add_cat' }, lists => {
          if (lists.some(item => item.name.toLowerCase() === name.toLowerCase())) throw p.fail('INVALID_INPUT', 'You already have a list with this name.');
        }, (before, after) => after.find(item => !before.some(old => old.id === item.id))?.id);
      }
      case 'renameBookmarkList': {
        const listId = id(params.listId), name = listName(params.name);
        return changeLists({ name, cat_id: listId, action: 'change_cat_name' }, lists => {
          const list = existingList(lists, listId);
          if (lists.some(item => item !== list && item.name.toLowerCase() === name.toLowerCase())) throw p.fail('INVALID_INPUT', 'You already have a list with this name.');
          return list.name === name ? listId : undefined;
        }, (before, after) => after.some(item => item.id === listId && item.name !== existingList(before, listId).name) ? listId : undefined);
      }
      case 'deleteBookmarkList': {
        const listId = id(params.listId);
        return changeLists({ cat_id: listId, action: 'remove_cat' }, lists => {
          // The list that the user confirmed, not another one that took its place.
          if (existingList(lists, listId).name !== params.name) throw p.fail('SYNC_FAILED', 'This list has changed. Refresh the lists before trying again.');
        }, (before, after) => after.some(item => item.id === listId) ? undefined : listId);
      }
      case 'bookmarkLists': return p.parseBookmarkLists(await authenticated('/favorites/', true));
      case 'bookmarks': return bookmarks(params.listId, params.page, params.listId === undefined && (params.page || 1) === 1);
      case 'setBookmark': {
        const postId = id(params.id); const listId = id(params.listId);
        if (typeof params.added !== 'boolean') throw p.fail('INVALID_INPUT', 'Invalid bookmark state.');
        const context = sessionContext();
        const added = params.added;
        const change = async () => {
          checkSession(context);
          const present = await membership(listId, postId, context);
          checkSession(context);
          if (present === added) return { success: true };
          if (present === undefined && !added) throw p.fail('UNSUPPORTED_PROTOCOL', 'The list is too large to check the bookmark safely.');
          await json('/ajax/favorites/', { post_id: postId, cat_id: listId, action: 'add_post' });
          checkSession(context);
          if (await membership(listId, postId, context) !== added) throw p.fail('SYNC_FAILED', 'The server did not confirm the bookmark change. Refresh the list before trying again.');
          return { success: true };
        };
        const pending = mutation.then(change); mutation = pending.catch(() => {}); return pending;
      }
      case 'setEpisodeWatched': {
        const url = p.contentUrl(params.url, transport.mirror);
        const { season, episode, watched } = params;
        if (!Number.isInteger(season) || season < 1 || season > 10000 || !Number.isInteger(episode) || episode < 0 || episode > 10000 || typeof watched !== 'boolean') throw p.fail('INVALID_INPUT', 'Choose a season, an episode and a watched state.');
        const context = sessionContext();
        const readState = async () => {
          checkSession(context);
          const html = await authenticated(new URL(url).pathname);
          checkSession(context);
          const details = p.parseDetails(html, url, transport.mirror);
          if (details.id !== new URL(url).pathname.match(/\/(\d+)-[^/]+\.html$/)[1]) throw p.fail('UNSUPPORTED_PROTOCOL', 'The server returned another film\'s page.');
          const matches = p.parseWatched(html).filter(item => item.season === season && item.episode === episode);
          const marker = matches[0];
          if (!marker || matches.some(item => item.watchId !== marker.watchId || item.watched !== marker.watched)) throw p.fail('UNSUPPORTED_PROTOCOL', 'The server did not provide a clear mark for this episode.');
          id(marker.watchId);
          return marker;
        };
        const change = async () => {
          const before = await readState();
          checkSession(context);
          if (before.watched === watched) return { success: true };
          await json('/engine/ajax/schedule_watched.php', { id: before.watchId });
          checkSession(context);
          // The kept page still has the old mark. The site's own page trusts this reply too.
          if (opened?.details.url === url) opened = null;
          return { success: true };
        };
        const pending = mutation.then(change); mutation = pending.catch(() => {}); return pending;
      }
      case 'continueWatching': {
        const page = pageNumber(params.page); const items = (await recent()).map(item => ({ ...item, progress: mergePosition(item.progress, item.type === 'movie') }));
        return { items: items.slice((page - 1) * 20, page * 20), page, hasMore: items.length > page * 20 };
      }
      case 'progress': {
        const postId = id(params.id); const url = p.contentUrl(params.url, transport.mirror);
        if (new URL(url).pathname.match(/\/(\d+)-[^/]+\.html$/)[1] !== postId || !validEpisode(params.season, params.episode)) throw p.fail('INVALID_INPUT', 'Invalid film or episode.');
        const requestedTranslatorId = params.translatorId === undefined ? undefined : p.translatorSelection(params.translatorId).providerId;
        const context = sessionContext();
        // The site has no exact positions, so for a chosen voiceover it can add nothing to what is stored here.
        if (verifiedAccount && params.translatorId !== undefined) return { id: postId, translatorId: params.translatorId, ...(params.season === undefined ? {} : { season: params.season, episode: params.episode }), position: null, completed: false, positionSource: 'unavailable', ...storedPosition(params), url };
        let items;
        try { items = await recent(); }
        catch (error) {
          checkSession(context);
          if (!['NETWORK_ERROR', 'TIMEOUT', 'HTTP_ERROR'].includes(error.code)) throw error;
          const local = storedPosition(params);
          if (local) return { ...local, url };
          throw error;
        }
        checkSession(context);
        const match = items.find(item => item.id === postId && (requestedTranslatorId === undefined || item.progress.translatorId === undefined || item.progress.translatorId === requestedTranslatorId) && (params.season === undefined || item.progress.season === params.season) && (params.episode === undefined || item.progress.episode === params.episode));
        if (match?.type === 'movie' && params.translatorId === undefined) return mergePosition(match.progress, true);
        const selection = { ...(match?.progress || {}), ...params };
        const local = storedPosition(selection);
        if (local) return { ...(match?.progress || {}), ...local, url };
        return match ? { ...match.progress, positionSource: 'unavailable' } : null;
      }
      case 'saveProgress': {
        if ([params.localOnly, params.retry].some(value => value !== undefined && typeof value !== 'boolean')) throw p.fail('INVALID_INPUT', 'Invalid position saving mode.');
        if (!localProgress) throw p.fail('UNSUPPORTED_PROTOCOL', 'Local position storage is not configured.');
        const postId = id(params.id); const translatorId = params.translatorId;
        const selection = p.translatorSelection(translatorId);
        const url = p.contentUrl(params.url, transport.mirror);
        const { season, episode, position, duration, completed } = params;
        if (new URL(url).pathname.match(/\/(\d+)-[^/]+\.html$/)[1] !== postId || !Number.isFinite(position) || position < 0 || !Number.isFinite(duration) || duration <= 0 || position > duration || typeof completed !== 'boolean' || !validEpisode(season, episode)) throw p.fail('INVALID_INPUT', 'Invalid position or episode.');
        const updatedAt = capturedAt(params) || (params.localOnly ? undefined : new Date().toISOString());
        if (verifiedAccount) checkSession(verifiedContext);
        if (params.localOnly && !verifiedAccount) throw p.fail('AUTH_REQUIRED', 'Confirm your account before saving the position locally.');
        if (!verifiedAccount) await status();
        if (!verifiedAccount) throw p.fail('AUTH_REQUIRED', 'A confirmed account is needed to save the position.');
        const owner = verifiedAccount.id;
        const context = sessionContext();
        const progress = localProgress.set(owner, { id: postId, url, translatorId, ...(season === undefined ? {} : { season, episode }), position, duration, completed, ...(updatedAt ? { updatedAt } : {}) }, params.localOnly === true);
        const selectionKey = [owner, postId, translatorId, season || 0, episode || 0, completed].join(':');
        const result = { success: true, progress, localSaved: true };
        if (params.localOnly) return { ...result, episodeSynced: false };
        const recently = (event, limit) => event?.key === selectionKey && Date.now() >= event.at && Date.now() - event.at < limit;
        const synchronize = async () => {
          try {
            checkSession(context);
            if (recently(confirmedEpisode, CONFIRMED_FOR)) return { ...result, episodeSynced: true };
            if (!params.retry && recently(failedSync, FAILED_FOR)) return { ...result, episodeSynced: false, syncError: failedSync.error };
            // Another episode of this series is known to be the current one, so there is nothing to look up first.
            const changes = completed || confirmedEpisode?.id === postId && confirmedEpisode.key !== selectionKey && Date.now() - confirmedEpisode.at < CONFIRMED_FOR;
            confirmedEpisode = null; failedSync = null;
            let rows = changes ? [] : await recent();
            checkSession(context);
            let response, rejected;
            if (changes || !rows.some(item => sameEpisode(item.progress, progress) && item.progress.translatorId === selection.providerId)) {
              try {
                response = await json('/ajax/send_save/?t=' + Date.now(), { post_id: postId, translator_id: selection.providerId, season: String(season || 0), episode: String(episode || 0), current_time: position, duration }, url);
              } catch (error) {
                // This endpoint demonstrably updates the episode while replying success:false.
                if (error.code !== 'SERVER_REJECTED') throw error;
                rejected = error;
              }
              checkSession(context);
              rows = await recent();
              checkSession(context);
            }
            if (verifiedAccount?.id !== owner) throw p.fail('SESSION_CHANGED', 'The account changed. The episode was not sent.', true);
            const confirmed = rows.some(item => sameEpisode(item.progress, progress));
            const removedAfterCompletion = completed && response?.iterator === 'minus' && !rows.some(item => item.id === postId);
            if (!confirmed && !removedAfterCompletion) throw rejected || p.fail('SYNC_FAILED', 'The position is saved on this device, but the server did not confirm the current episode.', true);
            confirmedEpisode = { key: selectionKey, at: Date.now(), id: postId, translatorId, season, episode, completed };
            remember();
            return { ...result, episodeSynced: true };
          } catch (error) {
            const syncError = { code: /^[A-Z_]{3,40}$/.test(error.code || '') ? error.code : 'NETWORK_ERROR', message: error.publicMessage || 'The position is saved on this device. Could not confirm the episode in your account.', retryable: error.retryable === true };
            if (isCurrentSession(context)) { failedSync = { key: selectionKey, at: Date.now(), error: syncError }; remember(); }
            return { ...result, episodeSynced: false, syncError };
          }
        };
        const pending = mutation.then(synchronize); mutation = pending.catch(() => {}); return pending;
      }
      default: throw p.fail('UNKNOWN_METHOD', 'Unknown action.');
    }
  }
  return { dispatch, restore };
}
module.exports = { createProvider };
