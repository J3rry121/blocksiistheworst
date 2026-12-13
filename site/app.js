// Jerry's School Projects (game site)
// ---------------------------------------------------------------------
// SIDEBAR: add a page here. "view" must match a <section data-view="..."> in index.html,
// or use "href" to link somewhere else (another .html page in this repo, for example).
const SIDEBAR = [
  { view: 'home', icon: '🏠', label: 'Home' },
  { view: 'projects', icon: '📚', label: 'Projects' },
  { view: 'profile', icon: '🪪', label: 'Profile' },
  { view: 'settings', icon: '⚙️', label: 'Settings' },
  // { href: 'other.html', icon: '📝', label: 'Other' },   <- example of adding one later
];

// Category names shown on the site (school subjects instead of game types)
const SUBJECTS = {
  'Arcade & .io': 'Recess', 'Clicker & Idle': 'Math', 'Horror': 'Detention', 'Minecraft': 'Architecture',
  'Music & FNF': 'Music Class', "Papa's & Sims": 'Home Ec', 'Platformer': 'Track & Field', 'Puzzle': 'Logic',
  'Racing': "Driver's Ed", 'Shooting': 'Archery Club', 'Sports': 'P.E.',
};

(function () {
  const GAMES = [...(window.GAMES || []), ...(window.EXTRA_GAMES || [])].sort((a, b) => a.title.localeCompare(b.title))
    .map(g => Object.assign({}, g, { cat: SUBJECTS[g.cat] || g.cat }));
  const byId = Object.fromEntries(GAMES.map(g => [g.id, g]));
  for (const [from, to] of Object.entries(window.GAME_ALIASES || {})) if (!byId[from] && byId[to]) byId[from] = byId[to];
  // ---------------- storage + profiles ----------------
  // Everything is saved in this browser. Each profile gets its own favorites, recents, stats and settings.
  // The guest (no profile) uses the plain "jerry." keys, so data from before profiles existed still works.
  const raw = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const profiles = {
    list: () => raw.get('jerry.profiles', []),
    save: list => raw.set('jerry.profiles', list),
    activeId: () => raw.get('jerry.activeProfile', ''),
    active() { const id = this.activeId(); return this.list().find(p => p.id === id) || null; },
    prefix: id => id ? 'jerry.p.' + id + '.' : 'jerry.',
  };
  const PER_PROFILE = ['favs', 'recent', 'plays', 'seconds', 'cloak', 'panicKey', 'panicUrl', 'bgOn', 'slideOn', 'cols', 'blankAuto', 'confirmLeave',
    'theme', 'accent', 'reduceMotion', 'newTab', 'privateMode', 'showGoty', 'showPicks', 'cloakTitle', 'cloakIcon', 'autoLock'];
  const SETTING_KEYS = PER_PROFILE.filter(k => !['favs', 'recent', 'plays', 'seconds'].includes(k));
  const store = {
    get(k, d) { return raw.get(profiles.prefix(profiles.activeId()) + k, d); },
    set(k, v) { raw.set(profiles.prefix(profiles.activeId()) + k, v); },
  };
  const favs = new Set(store.get('favs', []).map(id => (window.GAME_ALIASES || {})[id] || id));
  const saveFavs = () => store.set('favs', [...favs]);
  const DOODLE = { 'Music Class': '🎤', "Driver's Ed": '🏎️', 'P.E.': '⚽', 'Archery Club': '🎯', 'Logic': '🧩', 'Track & Field': '🏃', 'Math': '🧮',
    'Home Ec': '🍔', 'Detention': '👻', 'Architecture': '⛏️', 'Recess': '🕹️' };
  const COLORS = ['#fbe7a6', '#f6c9d6', '#cdeed6', '#c9e7f6', '#ffd9b8', '#d9cdf3'];
  const hash = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = id => document.getElementById(id);
  const randomGame = (pool) => { pool = pool && pool.length ? pool : GAMES; return pool[Math.floor(Math.random() * pool.length)]; };
  const playUrl = g => 'play.html?g=' + encodeURIComponent(g.id);

  // ---------------- settings shared by every page ----------------
  const CLOAKS = {
    classroom: ['Home', 'https://ssl.gstatic.com/classroom/favicon.png'],
    docs: ['Untitled document - Google Docs', 'https://ssl.gstatic.com/docs/documents/images/kix-favicon7.ico'],
    drive: ['My Drive - Google Drive', 'https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png'],
    canvas: ['Dashboard', 'https://du11hjcvx0uqb.cloudfront.net/dist/images/favicon-e10d657a73.ico'],
    khan: ['Dashboard | Khan Academy', 'https://cdn.kastatic.org/images/favicon.ico'],
  };
  const settings = () => ({
    cloak: store.get('cloak', ''), panicKey: store.get('panicKey', '~'), panicUrl: store.get('panicUrl', 'https://classroom.google.com/'),
    bgOn: store.get('bgOn', true), slideOn: store.get('slideOn', true), cols: store.get('cols', innerWidth < 700 ? 3 : 7),
    blankAuto: store.get('blankAuto', false), confirmLeave: store.get('confirmLeave', false),
    theme: store.get('theme', 'paper'), accent: store.get('accent', 'red'), reduceMotion: store.get('reduceMotion', false),
    newTab: store.get('newTab', false), privateMode: store.get('privateMode', false),
    showGoty: store.get('showGoty', true), showPicks: store.get('showPicks', true),
    cloakTitle: store.get('cloakTitle', ''), cloakIcon: store.get('cloakIcon', ''), autoLock: store.get('autoLock', 0),
  });
  const ACCENTS = { red: '#d33a2c', blue: '#2f5bd3', green: '#1f9d55', purple: '#8a3ad3', pink: '#e0498f', orange: '#e07a1f' };
  const inBlank = (() => { try { return window.top !== window && !!window.top.__jerryBlank; } catch (e) { return false; } })();

  // Open the whole site inside an about:blank tab (the address bar and history just say about:blank).
  function openInBlank() {
    const s = settings();
    const w = window.open('about:blank', '_blank');
    if (!w) return false;
    const c = s.cloak === 'custom' ? [s.cloakTitle || 'Untitled', s.cloakIcon || new URL('favicon.ico', location.href).href] : CLOAKS[s.cloak];
    w.__jerryBlank = true;
    const d = w.document;
    const css = d.createElement('style');
    css.textContent = 'html,body{margin:0;height:100%;overflow:hidden;background:#262b52}iframe{border:0;width:100%;height:100%;display:block}';
    d.head.appendChild(css);
    d.title = c ? c[0] : "Jerry's School Projects";
    const icon = d.createElement('link'); icon.rel = 'icon'; icon.href = c ? c[1] : new URL('favicon.ico', location.href).href; d.head.appendChild(icon);
    const f = d.createElement('iframe'); f.src = location.href.split('#')[0] + (location.hash || '');
    f.allow = 'fullscreen; autoplay; gamepad; pointer-lock'; f.setAttribute('allowfullscreen', '');
    d.body.appendChild(f);
    if (s.confirmLeave) w.onbeforeunload = e => { e.preventDefault(); e.returnValue = ''; };
    location.replace(s.panicUrl || 'https://classroom.google.com/');
    return true;
  }
  function autoBlank() {
    if (inBlank || window.top !== window || !settings().blankAuto) return;
    if (openInBlank()) return;
    // the browser blocked the pop-up: open it on the first click instead
    const bar = document.createElement('div');
    bar.className = 'blank-bar';
    bar.textContent = 'Click anywhere to open the site in about:blank (or allow pop-ups for this site).';
    document.body.appendChild(bar);
    addEventListener('click', () => { bar.remove(); openInBlank(); }, { once: true, capture: true });
  }
  function applyConfirmLeave() {
    if (inBlank) return; // the about:blank tab handles it
    window.onbeforeunload = settings().confirmLeave ? (e => { e.preventDefault(); e.returnValue = ''; }) : null;
  }
  function applyCloak() {
    const st = settings();
    const c = st.cloak === 'custom' ? [st.cloakTitle || 'Untitled', st.cloakIcon || 'favicon.ico'] : CLOAKS[st.cloak];
    if (!c) return;
    document.title = c[0];
    let link = document.querySelector('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = c[1];
  }
  function applyLook() {
    const s = settings(), root = document.documentElement;
    root.style.setProperty('--cols', s.cols);
    root.style.setProperty('--red-pen', ACCENTS[s.accent] || ACCENTS.red);
    root.classList.toggle('chalk', s.theme === 'chalk');
    root.classList.toggle('calm', !!s.reduceMotion);
    document.body.classList.toggle('no-bg', !s.bgOn);
  }
  addEventListener('keydown', e => {
    const s = settings();
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const k = s.panicKey;
    if (e.key === k || (k === '~' && e.key === '`')) {
      window.onbeforeunload = null;
      const target = inBlank ? window.top : window;
      try { target.onbeforeunload = null; target.location.replace(s.panicUrl || 'https://classroom.google.com/'); }
      catch (err) { location.replace(s.panicUrl || 'https://classroom.google.com/'); }
    }
  });

  // ---------------- cards ----------------
  function card(g) {
    const h = hash(g.id);
    const art = g.img
      ? `<img loading="lazy" src="${esc(g.img)}" alt="">`
      : `<div class="doodle" style="background-color:${COLORS[h % COLORS.length]}"><i>${DOODLE[g.cat] || '🎮'}</i></div>`;
    const meta = g.src === 'pack' ? `${g.cat} · ${g.mb} MB` : g.src === 'embed' ? `${g.cat} · web project` : g.cat;
    return `<a class="card" href="${playUrl(g)}"${settings().newTab ? ' target="_blank"' : ''} title="${esc(g.title)} (${esc(meta)})">
      ${art}
      <button class="fav ${favs.has(g.id) ? 'on' : ''}" data-id="${esc(g.id)}" title="Favorite">${favs.has(g.id) ? '★' : '☆'}</button>
      <span class="name">${esc(g.title)}</span></a>`;
  }
  const randomCard = `<a class="card random" href="#" data-random="1"><div class="doodle"><i>🎲</i></div><span class="name">Random</span></a>`;

  // ---------------- home page (sidebar + views) ----------------
  function home() {
    const rerender = [];
    const refresh = () => rerender.forEach(f => f());
    let currentList = () => GAMES;

    // sidebar
    $('sideNav').innerHTML = SIDEBAR.map(it =>
      `<a class="side-item" href="${esc(it.href || '#' + it.view)}" data-view="${esc(it.view || '')}"><span class="ico">${it.icon}</span><span class="lbl">${esc(it.label)}</span></a>`).join('');
    // The page never changes address: every page and project opens inside this one page,
    // so the link in the address bar always stays on the home link.
    let current = 'home', prevView = 'home';
    function showView(v) {
      const views = [...document.querySelectorAll('.view')];
      const target = views.find(x => x.dataset.view === v) || views[0];
      current = target.dataset.view;
      if (current !== 'play') closePlayer();
      views.forEach(x => x.hidden = x !== target);
      document.body.classList.toggle('playing', current === 'play');
      document.querySelectorAll('.side-item').forEach(a => a.classList.toggle('on', a.dataset.view === (current === 'play' ? 'projects' : current)));
      refresh();
      scrollTo(0, 0);
    }
    const stay = () => location.pathname;   // keep the address bar exactly as it is
    function go(v) { if (v !== current) history.pushState({ v }, '', stay()); showView(v); }
    window.goView = go;
    function openProject(id) {
      const g = byId[id]; if (!g) return;
      if (current !== 'play') prevView = current;
      history.pushState({ v: 'play', g: g.id }, '', stay());
      showView('play');
      startPlay(g);
    }
    openProjectRef = openProject;
    addEventListener('popstate', e => {
      const st = e.state || { v: 'home' };
      if (st.v === 'play' && byId[st.g]) { showView('play'); startPlay(byId[st.g]); } else showView(st.v || 'home');
    });
    addEventListener('hashchange', () => { // an old link like #settings still works once, then the address is cleaned up
      const v = location.hash.slice(1); if (!v) return;
      history.replaceState(history.state, '', stay()); go(v);
    });
    $('playBack').onclick = () => go(prevView === 'play' ? 'projects' : prevView);
    const openUrl = g => settings().newTab ? window.open(playUrl(g), '_blank') : openProject(g.id);

    // favorites, random, and in-page links anywhere
    document.addEventListener('click', e => {
      const f = e.target.closest('.fav');
      if (f) {
        e.preventDefault(); e.stopPropagation();
        const id = f.dataset.id; favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs(); refresh(); return;
      }
      const r = e.target.closest('[data-random]');
      if (r) { e.preventDefault(); openUrl(randomGame(currentList())); return; }
      const a = e.target.closest('a[href]');
      if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const href = a.getAttribute('href') || '';
      const m = /^play\.html\?g=(.+)$/.exec(href);
      if (m && a.target !== '_blank') { e.preventDefault(); openProject(decodeURIComponent(m[1])); return; }
      if (href.length > 1 && href[0] === '#') { e.preventDefault(); go(href.slice(1)); }
    }, true);

    // ---- home view
    banner();
    gotySlider();
    $('gameCount').textContent = GAMES.length;
    $('homeRandom').onclick = () => openUrl(randomGame());
    let picks = [];
    const shuffle = () => { picks = [...GAMES].sort(() => Math.random() - .5).slice(0, 14); };
    shuffle();
    $('reshuffle').onclick = () => { shuffle(); refresh(); };
    rerender.push(() => {
      const recent = store.get('recent', []).map(id => byId[id]).filter(Boolean).slice(0, 7);
      $('homeRecentBox').hidden = !recent.length; $('homeRecent').innerHTML = recent.map(card).join('');
      const fv = GAMES.filter(g => favs.has(g.id)).slice(0, 14);
      $('homeFavBox').hidden = !fv.length; $('homeFavs').innerHTML = fv.map(card).join('');
      const showPicks = settings().showPicks;
      $('picksTitle').hidden = !showPicks; $('homePicks').hidden = !showPicks;
      $('homePicks').innerHTML = showPicks ? picks.map(card).join('') : '';
    });

    // ---- games view
    const grid = $('grid'), q = $('q'), catSel = $('cat'), colSel = $('cols'), tabs = $('tabs');
    const counts = {}; GAMES.forEach(g => counts[g.cat] = (counts[g.cat] || 0) + 1);
    catSel.innerHTML = `<option value="">All categories (${GAMES.length})</option>` +
      Object.keys(counts).sort().map(c => `<option value="${esc(c)}">${esc(c)} (${counts[c]})</option>`).join('');
    let tab = 'all';
    tabs.addEventListener('click', e => { const t = e.target.closest('.tab'); if (!t) return; tab = t.dataset.v; refresh(); });
    q.addEventListener('input', refresh);
    catSel.onchange = refresh;
    const setCols = n => { store.set('cols', +n); applyLook(); refresh(); };
    colSel.onchange = () => setCols(colSel.value);
    currentList = function () {
      const term = q.value.trim().toLowerCase(), cat = catSel.value;
      const pool = tab === 'recent' ? store.get('recent', []).map(id => byId[id]).filter(Boolean)
        : tab === 'favs' ? GAMES.filter(g => favs.has(g.id)) : GAMES;
      return pool.filter(g => (!cat || g.cat === cat) && (!term || g.title.toLowerCase().includes(term)));
    };
    rerender.push(() => {
      tabs.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.v === tab));
      colSel.value = settings().cols;
      const items = currentList();
      const emptyMsg = tab === 'favs' ? 'No favorites yet. Tap the ☆ on a project to save it here.'
        : tab === 'recent' ? "You haven't played anything yet." : 'Nothing here... try a different word?';
      grid.innerHTML = (tab === 'all' && !q.value.trim() && !catSel.value ? randomCard : '') +
        (items.length ? items.map(card).join('') : `<p class="empty">${emptyMsg}</p>`);
    });

    // ---- settings view
    const s = settings();
    $('cloak').value = s.cloak; $('panicKey').value = s.panicKey; $('panicUrl').value = s.panicUrl;
    $('bgOn').checked = s.bgOn; $('slideOn').checked = s.slideOn; $('colsSetting').value = s.cols;
    $('panicHint').textContent = s.panicKey;
    $('cloak').onchange = () => { store.set('cloak', $('cloak').value); if ($('cloak').value) applyCloak(); else location.reload(); };
    $('panicKey').oninput = () => { const k = $('panicKey').value || '~'; store.set('panicKey', k); $('panicHint').textContent = k; };
    $('panicUrl').onchange = () => { let u = $('panicUrl').value.trim(); if (u && !/^https?:\/\//.test(u)) u = 'https://' + u; store.set('panicUrl', u); $('panicUrl').value = u; };
    $('bgOn').onchange = () => { store.set('bgOn', $('bgOn').checked); applyLook(); };
    $('slideOn').onchange = () => { store.set('slideOn', $('slideOn').checked); banner.restart(); };
    $('colsSetting').onchange = () => setCols($('colsSetting').value);
    $('clearRecent').onclick = () => { store.set('recent', []); refresh(); $('clearRecent').textContent = 'Cleared ✓'; };
    $('clearFavs').onclick = () => { favs.clear(); saveFavs(); refresh(); $('clearFavs').textContent = 'Cleared ✓'; };
    $('blankAuto').checked = s.blankAuto; $('confirmLeave').checked = s.confirmLeave;
    $('blankNow').onclick = () => { if (!openInBlank()) $('blankNow').textContent = 'Pop-up blocked: allow pop-ups and try again'; };
    if (inBlank) { $('blankNow').disabled = true; $('blankNow').textContent = "You're already in about:blank ✓"; }
    $('blankAuto').onchange = () => store.set('blankAuto', $('blankAuto').checked);
    $('confirmLeave').onchange = () => { store.set('confirmLeave', $('confirmLeave').checked); applyConfirmLeave(); };
    // look + behavior settings
    const chk = (id, key, after) => { $(id).checked = !!s[key]; $(id).onchange = () => { store.set(key, $(id).checked); if (after) after(); }; };
    const sel = (id, key, after, num) => { $(id).value = s[key]; $(id).onchange = () => { store.set(key, num ? +$(id).value : $(id).value); if (after) after(); }; };
    sel('theme', 'theme', applyLook);
    $('accentPick').innerHTML = Object.entries(ACCENTS).map(([k, c]) => `<button class="pe-col ${k === s.accent ? 'on' : ''}" data-acc="${k}" title="${k}" style="background:${c}"></button>`).join('');
    $('accentPick').onclick = e => { const b = e.target.closest('[data-acc]'); if (!b) return; store.set('accent', b.dataset.acc); applyLook();
      $('accentPick').querySelectorAll('[data-acc]').forEach(x => x.classList.toggle('on', x === b)); };
    chk('reduceMotion', 'reduceMotion', () => { applyLook(); banner.restart(); });
    chk('newTab', 'newTab', refresh);
    chk('privateMode', 'privateMode');
    chk('showGoty', 'showGoty', () => location.reload());
    chk('showPicks', 'showPicks', refresh);
    sel('autoLock', 'autoLock', null, true);
    $('autoLockRow').hidden = !(profiles.active() && profiles.active().pw);
    $('cloakTitle').value = s.cloakTitle; $('cloakIcon').value = s.cloakIcon;
    const customRow = () => { $('cloakCustom').hidden = $('cloak').value !== 'custom'; };
    customRow();
    $('cloak').addEventListener('change', customRow);
    $('cloakTitle').oninput = () => { store.set('cloakTitle', $('cloakTitle').value); applyCloak(); };
    $('cloakIcon').onchange = () => { store.set('cloakIcon', $('cloakIcon').value.trim()); applyCloak(); };
    $('resetSettings').onclick = () => {
      const b = $('resetSettings');
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to reset'; return; }
      SETTING_KEYS.forEach(k => raw.del(profiles.prefix(profiles.activeId()) + k)); location.reload();
    };
    rerender.push(() => { $('colsSetting').value = settings().cols; });

    profileView(refresh);

    // first view: a game opened from play.html / an old link, an old #link, or home
    let pending = ''; try { pending = sessionStorage.getItem('jerry.open') || ''; sessionStorage.removeItem('jerry.open'); } catch (e) {}
    const first = location.hash.slice(1);
    history.replaceState({ v: 'home' }, '', stay());
    showView(first && first !== 'play' ? first : 'home');
    if (first && first !== 'play') history.replaceState({ v: current }, '', stay());
    if (pending && byId[pending]) openProject(pending);
  }

  // ---------------- passwords + lock screen ----------------
  // The password is stored as a salted SHA-256 hash, never as plain text. It keeps people out of the
  // profile on this site; it is not real encryption of the data in browser storage.
  async function sha(text) {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261; for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return 'fnv' + h.toString(16);
  }
  async function makePw(pw) { const salt = Math.random().toString(36).slice(2) + Date.now().toString(36); return { salt, hash: await sha(salt + ':' + pw) }; }
  async function checkPw(p, pw) { return !!(p && p.pw && pw && (await sha(p.pw.salt + ':' + pw)) === p.pw.hash); }
  const isUnlocked = id => { try { return sessionStorage.getItem('jerry.unlocked') === id; } catch (e) { return false; } };
  const unlock = id => { try { sessionStorage.setItem('jerry.unlocked', id); } catch (e) {} };
  const lockAll = () => { try { sessionStorage.removeItem('jerry.unlocked'); } catch (e) {} };
  function showLock(p) {
    if (document.querySelector('.lock-screen')) return;
    const el = document.createElement('div');
    el.className = 'lock-screen';
    el.innerHTML = `<form class="note-card lock-card" autocomplete="off">
        ${avatarHtml(p, true)}<h3>${esc(p.name)}</h3><p>🔒 This profile has a password.</p>
        <input class="field" type="password" id="lockPw" placeholder="password" autocomplete="current-password">
        <div class="pe-actions"><button class="btn red" type="submit">Unlock</button><button class="btn" type="button" id="lockGuest">Use as guest</button></div>
        <p class="pe-err" id="lockErr"></p></form>`;
    document.body.appendChild(el);
    const inp = el.querySelector('#lockPw'); inp.focus();
    el.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      if (await checkPw(p, inp.value)) {
        unlock(p.id);
        if (profiles.activeId() !== p.id) { raw.set('jerry.activeProfile', p.id); location.reload(); }
        else el.remove();
      } else { el.querySelector('#lockErr').textContent = 'Wrong password.'; inp.select(); }
    };
    el.querySelector('#lockGuest').onclick = () => { try { sessionStorage.setItem('jerry.guestOk', '1'); } catch (e) {} raw.set('jerry.activeProfile', ''); location.reload(); };
  }
  function importBackup(onOk, onErr) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (d.type !== 'jerry-profile' || !d.profile || !d.profile.name) throw 0;
        const list = profiles.list();
        let prof = list.find(x => x.id === d.profile.id);
        if (!prof) { prof = Object.assign({}, d.profile); if (!prof.id) prof.id = Date.now().toString(36); list.push(prof); }
        else Object.assign(prof, d.profile);
        profiles.save(list);
        Object.entries(d.data || {}).forEach(([k, v]) => { if (PER_PROFILE.includes(k)) raw.set(profiles.prefix(prof.id) + k, v); });
        onOk(prof.id);
      } catch (e) { onErr(); }
    };
    inp.click();
  }

  function showSignIn() {
    if (document.querySelector('.lock-screen')) return;
    const list = profiles.list();
    const el = document.createElement('div');
    el.className = 'lock-screen';
    el.innerHTML = `<form class="note-card lock-card" autocomplete="off">
        <h3>Sign in</h3><p>Pick your profile to get your favorites and stats.</p>
        ${list.length ? `<div class="p-list">${list.map(x => `<button type="button" class="p-pick" data-name="${esc(x.name)}">${avatarHtml(x)}<span>${esc(x.name)}</span></button>`).join('')}</div>` : ''}
        <input class="field" id="siName" list="siNames" placeholder="profile name" autocomplete="username">
        <datalist id="siNames">${list.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>
        <input class="field" type="password" id="siPw" placeholder="password (if you have one)" autocomplete="current-password">
        <div class="pe-actions"><button class="btn red" type="submit">Sign in</button><button class="btn" type="button" id="siGuest">Continue as guest</button></div>
        <div class="pe-actions"><button class="btn" type="button" id="siNew">＋ Make a profile</button><button class="btn" type="button" id="siLoad">📂 Load a backup</button></div>
        <p class="pe-err" id="siErr"></p></form>`;
    document.body.appendChild(el);
    const $$ = q => el.querySelector(q), err = t => { $$('#siErr').textContent = t; };
    const guest = () => { try { sessionStorage.setItem('jerry.guestOk', '1'); } catch (e) {} el.remove(); };
    el.querySelectorAll('.p-pick').forEach(b => b.onclick = () => { $$('#siName').value = b.dataset.name; $$('#siPw').focus(); });
    $$('#siName').focus();
    $$('form').onsubmit = async e => {
      e.preventDefault();
      const name = $$('#siName').value.trim().toLowerCase();
      const p = list.find(x => x.name.toLowerCase() === name);
      if (!p) return err(name ? "I can't find a profile with that name." : 'Type your profile name first.');
      if (p.pw && !(await checkPw(p, $$('#siPw').value))) { err('Wrong password.'); $$('#siPw').select(); return; }
      unlock(p.id); raw.set('jerry.activeProfile', p.id); location.reload();
    };
    $$('#siGuest').onclick = guest;
    $$('#siNew').onclick = () => { guest(); if (window.openProfileEditor) window.openProfileEditor(); };
    $$('#siLoad').onclick = () => importBackup(id => { unlock(id); raw.set('jerry.activeProfile', id); location.reload(); }, () => err("That file isn't a profile backup."));
  }
  const guestOk = () => { try { return !!sessionStorage.getItem('jerry.guestOk'); } catch (e) { return true; } };
  function lockCheck() {
    const p = profiles.active();
    if (p && p.pw && !isUnlocked(p.id)) showLock(p);
    else if (!p && profiles.list().length && !guestOk()) showSignIn();
    // auto-lock after being away from the tab
    document.addEventListener('visibilitychange', () => {
      const cur = profiles.active(), mins = settings().autoLock;
      if (!cur || !cur.pw || !mins) return;
      if (document.visibilityState === 'hidden') sessionStorage.setItem('jerry.hiddenAt', Date.now());
      else if (Date.now() - (+sessionStorage.getItem('jerry.hiddenAt') || Date.now()) >= mins * 60000) { lockAll(); showLock(cur); }
    });
  }

  // ---------------- profile page ----------------
  const AVATARS = ['📝', '✏️', '📐', '🧪', '🎨', '📎', '🦈', '🐙', '🦊', '🐸', '👾', '🤖', '👻', '🔥', '⭐', '🍕'];
  const AV_COLORS = ['#f6c9d6', '#fbe7a6', '#c9e7f6', '#d9cdf3', '#cdeed6', '#ffd9b8', '#262b52', '#d33a2c'];
  const fmtTime = sec => sec < 60 ? `${sec | 0} sec` : sec < 3600 ? `${Math.round(sec / 60)} min` : `${(sec / 3600).toFixed(1)} hr`;
  function avatarHtml(p, big) {
    const bg = p ? p.color : '#fff';
    const fg = p && (p.color === '#262b52' || p.color === '#d33a2c') ? '#fff' : 'var(--red-pen)';
    const inner = p ? (p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(p.avatar)) : 'J';
    return `<span class="avatar${big ? ' big' : ''}" style="background:${bg};color:${fg}">${inner}</span>`;
  }
  function paintSideAvatar() {
    const p = profiles.active();
    const logo = document.querySelector('.side-logo');
    if (logo) { logo.innerHTML = avatarHtml(p); logo.href = '#profile'; logo.title = p ? p.name : 'Make a profile'; }
    const hi = $('helloName'); if (hi) hi.textContent = p ? `Welcome back, ${p.name}!` : '';
  }

  function profileView(refreshAll) {
    const box = $('profileBox');
    let editing = null; // draft while creating/editing
    const switchTo = id => {
      const target = profiles.list().find(x => x.id === id);
      if (target && target.pw && !isUnlocked(id)) return showLock(target);
      raw.set('jerry.activeProfile', id); location.reload();
    };

    function statsFor(id) {
      const pre = profiles.prefix(id);
      const plays = raw.get(pre + 'plays', {}), recent = raw.get(pre + 'recent', []), fv = raw.get(pre + 'favs', []);
      const total = Object.values(plays).reduce((a, b) => a + b, 0);
      const top = Object.entries(plays).sort((a, b) => b[1] - a[1]).map(([gid, n]) => [byId[gid], n]).filter(x => x[0]);
      const subj = {}; top.forEach(([g, n]) => subj[g.cat] = (subj[g.cat] || 0) + n);
      const topSubj = Object.entries(subj).sort((a, b) => b[1] - a[1])[0];
      return { total, favs: fv.length, recentCount: recent.length, seconds: raw.get(pre + 'seconds', 0), top: top.slice(0, 5), topSubj: topSubj ? topSubj[0] : '—' };
    }

    function editor(p) {
      editing = Object.assign({ name: '', avatar: AVATARS[0], color: AV_COLORS[0], photo: '', pw1: '', pw2: '', pwOld: '', pwRemove: false }, p || {});
      const hasPw = !!(p && p.pw);
      const draw = () => {
        box.innerHTML = `<div class="note-card profile-edit">
          <h3>${p ? 'Edit profile' : 'Make a profile'}</h3>
          <p>Profiles are saved in this browser. Each one keeps its own favorites, recents, stats and settings.</p>
          <div class="pe-top">
            <div class="pe-preview">${avatarHtml(editing, true)}</div>
            <div class="pe-photo">
              <label class="btn red pe-upload-btn">📷 Upload photo<input type="file" id="pePhoto" accept="image/*" hidden></label>
              ${editing.photo ? '<button class="btn" id="peNoPhoto">Remove photo</button>' : ''}
              <p>Any picture works. It gets cropped to a circle.</p>
            </div>
          </div>
          <label class="row">Name <input class="field" id="peName" maxlength="24" value="${esc(editing.name)}" placeholder="your name"></label>
          <div class="pe-label">${editing.photo ? 'Or pick an icon instead' : 'Icon'}</div>
          <div class="pe-grid">${AVATARS.map(a => `<button class="pe-av ${a === editing.avatar && !editing.photo ? 'on' : ''}" data-av="${a}">${a}</button>`).join('')}</div>
          <div class="pe-label">Color</div>
          <div class="pe-grid">${AV_COLORS.map(c => `<button class="pe-col ${c === editing.color ? 'on' : ''}" data-col="${c}" style="background:${c}"></button>`).join('')}</div>
          <div class="pe-pw">
            <div class="pe-label">🔒 Password ${p ? '' : '(optional)'}</div>
            ${hasPw ? `<label class="row">Current password <input class="field" type="password" id="pwOld" autocomplete="current-password" value="${esc(editing.pwOld)}"></label>
              <label class="row"><input type="checkbox" id="pwRemove" ${editing.pwRemove ? 'checked' : ''}> Remove the password</label>` : ''}
            ${editing.pwRemove ? '' : `<label class="row">${hasPw ? 'New password' : 'Password'} <input class="field" type="password" id="pw1" autocomplete="new-password" value="${esc(editing.pw1)}" placeholder="${hasPw ? 'leave empty to keep it' : 'leave empty for no password'}"></label>
              <label class="row">Type it again <input class="field" type="password" id="pw2" autocomplete="new-password" value="${esc(editing.pw2)}"></label>`}
            <p class="pe-note">You'll need it to open this profile. It can't be recovered if you forget it.</p>
          </div>
          <div class="pe-actions"><button class="btn red" id="peSave">${p ? 'Save' : 'Create profile'}</button>
            ${p || profiles.list().length ? '<button class="btn" id="peCancel">Cancel</button>' : ''}</div>
          <p class="pe-err" id="peErr"></p>
        </div>`;
        const bind = (id, key, prop = 'value') => { const el = $(id); if (el) el.oninput = el.onchange = () => { editing[key] = el[prop]; }; };
        bind('peName', 'name'); bind('pw1', 'pw1'); bind('pw2', 'pw2'); bind('pwOld', 'pwOld');
        const rm = $('pwRemove'); if (rm) rm.onchange = () => { editing.pwRemove = rm.checked; draw(); };
        box.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { editing.avatar = b.dataset.av; editing.photo = ''; draw(); });
        box.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { editing.color = b.dataset.col; draw(); });
        const np = $('peNoPhoto'); if (np) np.onclick = () => { editing.photo = ''; draw(); };
        $('pePhoto').onchange = () => {
          const f = $('pePhoto').files[0]; if (!f) return;
          const img = new Image();
          img.onload = () => { // crop to a square and shrink so it fits in browser storage
            const c = document.createElement('canvas'); c.width = c.height = 256;
            const k = Math.min(img.width, img.height);
            c.getContext('2d').drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, 256, 256);
            editing.photo = c.toDataURL('image/jpeg', 0.85); URL.revokeObjectURL(img.src); draw();
          };
          img.onerror = () => { $('peErr').textContent = "That file isn't a picture this browser can read."; };
          img.src = URL.createObjectURL(f);
        };
        $('peSave').onclick = async () => {
          const err = t => { $('peErr').textContent = t; };
          const name = editing.name.trim();
          if (!name) return err('Type a name first.');
          const list = profiles.list();
          if (list.some(x => x.name.toLowerCase() === name.toLowerCase() && (!p || x.id !== p.id))) return err('That name is already taken on this computer.');
          let pw = p ? p.pw : undefined;
          if (hasPw && (editing.pwRemove || editing.pw1)) {
            if (!(await checkPw(p, editing.pwOld))) return err('Current password is wrong.');
          }
          if (editing.pwRemove) pw = undefined;
          else if (editing.pw1 || editing.pw2) {
            if (editing.pw1 !== editing.pw2) return err("The two passwords don't match.");
            if (editing.pw1.length < 4) return err('Use at least 4 characters.');
            pw = await makePw(editing.pw1);
          }
          const fields = { name, avatar: editing.avatar, color: editing.color, photo: editing.photo, pw };
          if (p) {
            Object.assign(list.find(x => x.id === p.id), fields);
            profiles.save(list); if (pw) unlock(p.id); paintSideAvatar(); show();
          } else {
            const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            // the first profile takes over the guest's favorites, recents and settings
            if (!list.length) PER_PROFILE.forEach(k => { const v = raw.get('jerry.' + k, null); if (v !== null) raw.set(profiles.prefix(id) + k, v); });
            list.push(Object.assign({ id, created: Date.now() }, fields));
            profiles.save(list); unlock(id); raw.set('jerry.activeProfile', id); location.reload();
          }
        };
        const cancel = $('peCancel'); if (cancel) cancel.onclick = show;
      };
      draw();
    }

    function show() {
      const p = profiles.active(), list = profiles.list();
      if (!p) {
        box.innerHTML = `<div class="note-card">
            <h3>You're a guest</h3>
            <p>Make a profile to keep your favorites, recents and stats under your name.</p>
            <button class="btn red" id="pNew">＋ Make a profile</button>
            <button class="btn" id="pImport">Load a backup file</button>${list.length ? '<button class="btn" id="pSign">🔑 Sign in</button>' : ''}
          </div>` + (list.length ? `<div class="note-card"><h3>Profiles on this computer</h3><div class="p-list">${list.map(x =>
            `<button class="p-pick" data-id="${esc(x.id)}">${avatarHtml(x)}<span>${esc(x.name)}</span></button>`).join('')}</div></div>` : '');
      } else {
        const st = statsFor(p.id);
        box.innerHTML = `<div class="note-card p-card">
            <div class="p-head">${avatarHtml(p, true)}<div><h3>${esc(p.name)}</h3><p>Student since ${new Date(p.created).toLocaleDateString()}${p.pw ? ' · 🔒 password on' : ''}</p></div></div>
            <div class="p-stats">
              <div><b>${st.total}</b><span>projects opened</span></div>
              <div><b>${fmtTime(st.seconds)}</b><span>time spent</span></div>
              <div><b>${st.favs}</b><span>favorites</span></div>
              <div><b>${esc(st.topSubj)}</b><span>best subject</span></div>
            </div>
            <div class="pe-actions"><button class="btn" id="pEdit">✏️ Edit</button><button class="btn" id="pExport">💾 Save backup</button>
              <button class="btn" id="pImport">📂 Load backup</button>${p.pw ? '<button class="btn" id="pLock">🔒 Lock now</button>' : ''}<button class="btn" id="pOut">Sign out</button><button class="btn danger" id="pDelete">Delete</button></div>
          </div>
          <div class="note-card"><h3>Most opened</h3>${st.top.length ? `<ol class="p-top">${st.top.map(([g, n]) =>
            `<li><a href="${playUrl(g)}">${esc(g.title)}</a> <span>${n}×</span></li>`).join('')}</ol>` : '<p>Nothing yet. Go open a project!</p>'}</div>
          <div class="note-card"><h3>Switch profile</h3><div class="p-list">${list.map(x =>
            `<button class="p-pick ${x.id === p.id ? 'on' : ''}" data-id="${esc(x.id)}">${avatarHtml(x)}<span>${esc(x.name)}</span></button>`).join('')}
            <button class="p-pick" id="pNew"><span class="avatar">＋</span><span>New</span></button></div></div>`;
        $('pEdit').onclick = () => editor(p);
        $('pOut').onclick = () => { lockAll(); try { sessionStorage.removeItem('jerry.guestOk'); } catch (e) {} switchTo(''); };
        const lk = $('pLock'); if (lk) lk.onclick = () => { lockAll(); showLock(p); };
        $('pDelete').onclick = () => {
          const b = $('pDelete');
          if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Click again to delete forever'; return; }
          PER_PROFILE.forEach(k => raw.del(profiles.prefix(p.id) + k));
          profiles.save(profiles.list().filter(x => x.id !== p.id)); switchTo('');
        };
        $('pExport').onclick = () => {
          const data = { type: 'jerry-profile', version: 1, profile: p, data: {} };
          PER_PROFILE.forEach(k => { const v = raw.get(profiles.prefix(p.id) + k, null); if (v !== null) data.data[k] = v; });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
          a.download = `${p.name.replace(/[^\w-]+/g, '_')}-profile.json`; a.click();
        };
      }
      const nb = $('pNew'); if (nb) nb.onclick = () => editor(null);
      const sg = $('pSign'); if (sg) sg.onclick = () => { try { sessionStorage.removeItem('jerry.guestOk'); } catch (e) {} showSignIn(); };
      window.openProfileEditor = () => { if (window.goView) window.goView('profile'); editor(null); };
      box.querySelectorAll('.p-pick[data-id]').forEach(b => b.onclick = () => switchTo(b.dataset.id));
      $('pImport').onclick = () => importBackup(id => switchTo(id), () => { $('pImport').textContent = "That file isn't a profile backup"; });
    }
    show();
    paintSideAvatar();
  }

  // ---------------- banner slideshow + bunting ----------------
  function banner() {
    const bunt = document.querySelector('.bunting');
    if (bunt && !bunt.children.length) {
      const flags = ['#f6c9d6', '#fbe7a6', '#c9e7f6', '#d9cdf3', '#cdeed6', '#ffffff'];
      bunt.innerHTML = Array.from({ length: 22 }, (_, i) => `<span style="background:${flags[i % flags.length]}"></span>`).join('');
    }
    const box = $('slides'), dots = $('dots');
    const imgs = window.HERO_IMAGES || [];
    if (!box || !imgs.length) return;
    box.innerHTML = imgs.map((f, i) => `<img src="site/assets/${esc(f)}" alt="" ${i ? 'loading="lazy"' : ''} class="${i ? '' : 'on'}">`).join('');
    dots.innerHTML = imgs.map((_, i) => `<button aria-label="Picture ${i + 1}" class="${i ? '' : 'on'}"></button>`).join('');
    let cur = 0, timer;
    const show = n => {
      cur = (n + imgs.length) % imgs.length;
      box.querySelectorAll('img').forEach((im, i) => im.classList.toggle('on', i === cur));
      dots.querySelectorAll('button').forEach((d, i) => d.classList.toggle('on', i === cur));
    };
    banner.restart = () => { clearInterval(timer); if (settings().slideOn && !settings().reduceMotion) timer = setInterval(() => show(cur + 1), 5000); };
    dots.addEventListener('click', e => { const i = [...dots.children].indexOf(e.target); if (i >= 0) { show(i); banner.restart(); } });
    banner.restart();
  }

  // ---------------- project of the year (slides between several games) ----------------
  function gotySlider() {
    const ids = [].concat(window.GAME_OF_THE_YEAR || []);
    const list = ids.map(id => byId[id]).filter(Boolean);
    if (!list.length || !settings().showGoty) return;
    const card = $('gotyLink'), img = $('gotyImg'), dots = $('gotyDots');
    $('goty').hidden = false;
    let cur = 0, timer, shown = false;
    const show = n => {
      cur = (n + list.length) % list.length;
      const g = list[cur];
      card.classList.add('swap');
      setTimeout(() => {
        card.href = playUrl(g);
        $('gotyTitle').textContent = g.title;
        $('gotyCat').textContent = g.cat + (g.src === 'embed' ? ' · web project' : '');
        img.hidden = !g.img; if (g.img) img.src = g.img;
        dots.querySelectorAll('button').forEach((d, i) => d.classList.toggle('on', i === cur));
        card.classList.remove('swap');
      }, shown ? 250 : 0);
      shown = true;
    };
    const restart = () => { clearInterval(timer); if (list.length > 1 && settings().slideOn && !settings().reduceMotion) timer = setInterval(() => show(cur + 1), 7000); };
    if (list.length > 1) {
      dots.innerHTML = list.map((g, i) => `<button aria-label="${esc(g.title)}" class="${i ? '' : 'on'}"></button>`).join('');
      dots.onclick = e => { const i = [...dots.children].indexOf(e.target); if (i >= 0) { show(i); restart(); } };
      $('gotyPrev').onclick = () => { show(cur - 1); restart(); };
      $('gotyNext').onclick = () => { show(cur + 1); restart(); };
    } else document.querySelectorAll('.goty-arrow').forEach(a => a.remove());
    // preload the other pictures so the slide doesn't flash
    list.forEach(g => { if (g.img) new Image().src = g.img; });
    show(0);
    restart();
  }

  // ---------------- the player (a page inside the page) ----------------
  let playing = null, openProjectRef = null;
  function closePlayer() {
    if (!playing) return;
    clearInterval(playing.timer);
    if (playing.blob) URL.revokeObjectURL(playing.blob);
    const f = $('frame'); f.onload = null; f.src = 'about:blank';
    $('playExtra').innerHTML = '';
    playing = null;
  }
  async function startPlay(g) {
    closePlayer();
    const me = playing = { id: g.id, blob: null, timer: 0 };
    const frame = $('frame'), loader = $('loader');
    loader.hidden = false; $('prog').style.width = '0'; $('msg').textContent = 'Sharpening pencils…'; $('small').textContent = '';
    $('name').textContent = g.title;
    // wait for a locked profile to be unlocked before starting anything
    while (document.querySelector('.lock-screen')) await new Promise(r => setTimeout(r, 300));
    if (playing !== me) return;
    if (!settings().privateMode) { // private mode: don't save recents or stats
      store.set('recent', [g.id, ...store.get('recent', []).filter(x => x !== g.id)].slice(0, 21));
      const plays = store.get('plays', {}); plays[g.id] = (plays[g.id] || 0) + 1; store.set('plays', plays);
      // count time spent while the tab is visible
      me.timer = setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('.lock-screen')) store.set('seconds', store.get('seconds', 0) + 15); }, 15000);
    }
    const favBtn = $('favBtn');
    const paintFav = () => favBtn.textContent = favs.has(g.id) ? '★ Favorited' : '☆ Favorite';
    paintFav();
    favBtn.onclick = () => { favs.has(g.id) ? favs.delete(g.id) : favs.add(g.id); saveFavs(); paintFav(); };
    $('full').onclick = () => { const b = $('box'); (b.requestFullscreen || b.webkitRequestFullscreen).call(b); };
    let src = null;
    $('reload').onclick = () => { if (src) { frame.src = 'about:blank'; setTimeout(() => frame.src = src, 30); } };
    const shown = () => { frame.onload = () => { loader.hidden = true; }; };

    if (g.src === 'local' || g.src === 'embed') {
      if (g.src === 'embed') {
        // games hosted on another website: add an "open in new tab" button in case that site blocks being shown here
        const a = document.createElement('a');
        a.className = 'btn'; a.href = g.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '↗ New tab';
        $('playExtra').appendChild(a);
        $('msg').textContent = 'Loading ' + g.title + '…';
        $('small').textContent = 'This one comes from another website. If it stays blank, use the New tab button.';
      }
      src = g.url; shown(); frame.src = src; return;
    }
    // Games from the Offline-HTML-Games-Pack repo are single big HTML files.
    // Download them, then run them from a blob URL. Saved in the browser cache after the first time.
    $('msg').textContent = 'Copying ' + g.title + ' into your notebook…';
    $('small').textContent = `${g.mb} MB. Big projects can take a minute the first time, then they load fast.`;
    try {
      const html = await fetchWithProgress(g.url, p => { if (playing === me) $('prog').style.width = Math.round(p * 100) + '%'; });
      if (playing !== me) return;
      src = me.blob = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      shown(); frame.src = src;
    } catch (err) {
      if (playing !== me) return;
      $('msg').textContent = 'Uh oh, this project didn’t load.';
      $('small').innerHTML = 'Your network might be blocking it. Try again later, or <a href="' + esc(g.url) + '" target="_blank">open the file directly</a>.';
      console.error(err);
    }
  }

  async function fetchWithProgress(url, onProg) {
    let cache = null;
    try { cache = await caches.open('jerry-games-v1'); const hit = await cache.match(url); if (hit) { onProg(1); return await hit.blob(); } } catch (e) { cache = null; }
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const total = +res.headers.get('content-length') || 0;
    const reader = res.body && res.body.getReader ? res.body.getReader() : null;
    let blob;
    if (!reader) { blob = await res.blob(); }
    else {
      const chunks = []; let got = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; if (total) onProg(got / total); }
      blob = new Blob(chunks, { type: 'text/html' });
    }
    onProg(1);
    if (cache) cache.put(url, new Response(blob, { headers: { 'content-type': 'text/html' } })).catch(() => {});
    return blob;
  }

  applyLook();
  applyCloak();
  applyConfirmLeave();
  lockCheck();
  if (inBlank) document.documentElement.classList.add('in-blank');
  home();
  autoBlank();
})();
