// Jerry's School Projects (game site)
// ---------------------------------------------------------------------
// SIDEBAR: add a page here. "view" must match a <section data-view="..."> in index.html,
// or use "href" to link somewhere else (another .html page in this repo, for example).
const SIDEBAR = [
  { view: 'home', icon: '🏠', label: 'Home' },
  { view: 'projects', icon: '📚', label: 'Projects' },
  { view: 'settings', icon: '⚙️', label: 'Settings' },
  // { href: 'proxy.html', icon: '🌐', label: 'Proxy' },   <- example of adding one later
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
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem('jerry.' + k)); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('jerry.' + k, JSON.stringify(v)); } catch (e) {} }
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
  });
  function applyCloak() {
    const c = CLOAKS[settings().cloak];
    if (!c) return;
    document.title = c[0];
    let link = document.querySelector('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = c[1];
  }
  function applyLook() {
    const s = settings();
    document.documentElement.style.setProperty('--cols', s.cols);
    document.body.classList.toggle('no-bg', !s.bgOn);
  }
  addEventListener('keydown', e => {
    const s = settings();
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const k = s.panicKey;
    if (e.key === k || (k === '~' && e.key === '`')) location.replace(s.panicUrl || 'https://classroom.google.com/');
  });

  // ---------------- cards ----------------
  function card(g) {
    const h = hash(g.id);
    const art = g.img
      ? `<img loading="lazy" src="${esc(g.img)}" alt="">`
      : `<div class="doodle" style="background-color:${COLORS[h % COLORS.length]}"><i>${DOODLE[g.cat] || '🎮'}</i></div>`;
    const meta = g.src === 'pack' ? `${g.cat} · ${g.mb} MB` : g.src === 'embed' ? `${g.cat} · web project` : g.cat;
    return `<a class="card" href="${playUrl(g)}" title="${esc(g.title)} (${esc(meta)})">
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
    function route() {
      const v = (location.hash || '#home').slice(1);
      const views = [...document.querySelectorAll('.view')];
      const target = views.find(x => x.dataset.view === v) || views[0];
      views.forEach(x => x.hidden = x !== target);
      document.querySelectorAll('.side-item').forEach(a => a.classList.toggle('on', a.dataset.view === target.dataset.view));
      refresh();
      scrollTo(0, 0);
    }
    addEventListener('hashchange', route);

    // favorites + random clicks anywhere
    document.addEventListener('click', e => {
      const f = e.target.closest('.fav');
      if (f) {
        e.preventDefault(); e.stopPropagation();
        const id = f.dataset.id; favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs(); refresh(); return;
      }
      const r = e.target.closest('[data-random]');
      if (r) { e.preventDefault(); location.href = playUrl(randomGame(currentList())); }
    }, true);

    // ---- home view
    banner();
    const goty = byId[window.GAME_OF_THE_YEAR];
    if (goty) {
      $('goty').hidden = false;
      $('gotyLink').href = playUrl(goty);
      $('gotyTitle').textContent = goty.title;
      $('gotyCat').textContent = goty.cat + (goty.src === 'embed' ? ' · web project' : '');
      if (goty.img) $('gotyImg').src = goty.img; else $('gotyImg').remove();
    }
    $('gameCount').textContent = GAMES.length;
    $('homeRandom').onclick = () => location.href = playUrl(randomGame());
    let picks = [];
    const shuffle = () => { picks = [...GAMES].sort(() => Math.random() - .5).slice(0, 14); };
    shuffle();
    $('reshuffle').onclick = () => { shuffle(); refresh(); };
    rerender.push(() => {
      const recent = store.get('recent', []).map(id => byId[id]).filter(Boolean).slice(0, 7);
      $('homeRecentBox').hidden = !recent.length; $('homeRecent').innerHTML = recent.map(card).join('');
      const fv = GAMES.filter(g => favs.has(g.id)).slice(0, 14);
      $('homeFavBox').hidden = !fv.length; $('homeFavs').innerHTML = fv.map(card).join('');
      $('homePicks').innerHTML = picks.map(card).join('');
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
    rerender.push(() => { $('colsSetting').value = settings().cols; });

    route();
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
    banner.restart = () => { clearInterval(timer); if (settings().slideOn) timer = setInterval(() => show(cur + 1), 5000); };
    dots.addEventListener('click', e => { const i = [...dots.children].indexOf(e.target); if (i >= 0) { show(i); banner.restart(); } });
    banner.restart();
  }

  // ---------------- play page ----------------
  async function play() {
    const id = new URLSearchParams(location.search).get('g');
    const g = byId[id];
    if (!g) { $('name').textContent = 'Project not found'; $('msg').textContent = "Couldn't find that one. Head back and pick another!"; return; }
    document.title = g.title + " | Jerry's School Projects";
    applyCloak();
    $('name').textContent = g.title;
    store.set('recent', [id, ...store.get('recent', []).filter(x => x !== id)].slice(0, 21));
    const favBtn = $('favBtn');
    const paintFav = () => favBtn.textContent = favs.has(id) ? '★ Favorited' : '☆ Favorite';
    paintFav();
    favBtn.onclick = () => { favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs(); paintFav(); };
    $('full').onclick = () => { const b = $('box'); (b.requestFullscreen || b.webkitRequestFullscreen).call(b); };
    const frame = $('frame');
    let src = null;
    $('reload').onclick = () => { if (src) { frame.src = 'about:blank'; setTimeout(() => frame.src = src, 30); } };

    if (g.src === 'local' || g.src === 'embed') {
      if (g.src === 'embed') {
        // games hosted on another website: add an "open in new tab" button in case that site blocks being shown here
        const a = document.createElement('a');
        a.className = 'btn'; a.href = g.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '↗ New tab';
        $('full').before(a);
        $('msg').textContent = 'Loading ' + g.title + '…';
        $('small').textContent = 'This one comes from another website. If it stays blank, use the New tab button.';
      }
      src = g.url; frame.src = src; frame.onload = () => { const l = $('loader'); if (l) l.remove(); }; return;
    }
    // Games from the Offline-HTML-Games-Pack repo are single big HTML files.
    // Download them, then run them from a blob URL. Saved in the browser cache after the first time.
    $('msg').textContent = 'Copying ' + g.title + ' into your notebook…';
    $('small').textContent = `${g.mb} MB. Big projects can take a minute the first time, then they load fast.`;
    try {
      const html = await fetchWithProgress(g.url, p => $('prog').style.width = Math.round(p * 100) + '%');
      src = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      frame.src = src;
      $('loader').remove();
    } catch (err) {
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
  document.body.classList.contains('play') ? play() : home();
})();
