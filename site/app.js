// Jerry's Unblocked School Game Website
(function () {
  const GAMES = window.GAMES || [];
  const byId = Object.fromEntries(GAMES.map(g => [g.id, g]));
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('jerry.' + k)) ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('jerry.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  const favs = new Set(store.get('favs', []));
  const saveFavs = () => store.set('favs', [...favs]);
  const DOODLE = { 'Racing': '🏎️', 'Sports': '⚽', 'Shooting': '🎯', 'Puzzle': '🧩', 'Platformer': '🏃', 'Clicker & Idle': '👆',
    "Papa's & Sims": '🍔', 'Horror': '👻', 'Minecraft': '⛏️', 'Arcade & .io': '🕹️' };
  const COLORS = ['#ffe680', '#ffc9de', '#c8f1c4', '#bfe3ff', '#ffd2a8', '#e2d1ff'];
  const hash = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Panic key: press ~ (or `) to jump to Google Classroom
  addEventListener('keydown', e => {
    if ((e.key === '~' || e.key === '`') && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) location.replace('https://classroom.google.com/');
  });

  function card(g) {
    const h = hash(g.id);
    const tilt = ((h % 7) - 3) * 0.6;
    const thumb = g.img
      ? `<img loading="lazy" src="${esc(g.img)}" alt="">`
      : `<div class="doodle">${DOODLE[g.cat] || '🎮'}<span>${esc(g.title)}</span></div>`;
    const bg = g.img ? '' : ` style="background:${COLORS[h % COLORS.length]}"`;
    const meta = g.src === 'pack' ? `${esc(g.cat)} · ${g.mb} MB` : esc(g.cat);
    return `<a class="card" style="--tilt:${tilt}deg" href="play.html?g=${encodeURIComponent(g.id)}">
      <button class="fav ${favs.has(g.id) ? 'on' : ''}" data-id="${esc(g.id)}" title="Favorite">${favs.has(g.id) ? '★' : '☆'}</button>
      <div class="thumb"${bg}>${thumb}</div>
      <div class="name">${esc(g.title)}</div><div class="meta">${meta}</div></a>`;
  }

  function onFavClick(e) {
    const b = e.target.closest('.fav'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.dataset.id;
    favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs();
    document.querySelectorAll(`.fav[data-id="${CSS.escape(id)}"]`).forEach(x => { x.classList.toggle('on', favs.has(id)); x.textContent = favs.has(id) ? '★' : '☆'; });
    if (window.__render) window.__render();
  }

  // ---------------- home page ----------------
  function home() {
    const grid = document.getElementById('grid'), q = document.getElementById('q'), tabs = document.getElementById('tabs');
    const counts = {}; GAMES.forEach(g => counts[g.cat] = (counts[g.cat] || 0) + 1);
    const cats = ['All', '★ Favorites', ...Object.keys(counts).sort()];
    let cat = new URLSearchParams(location.search).get('cat') || 'All';
    tabs.innerHTML = cats.map(c => `<button class="tab" data-c="${esc(c)}">${esc(c)} <span class="n">${c === 'All' ? GAMES.length : c === '★ Favorites' ? '' : counts[c]}</span></button>`).join('');
    tabs.addEventListener('click', e => { const t = e.target.closest('.tab'); if (!t) return; cat = t.dataset.c; render(); });
    q.addEventListener('input', render);
    document.addEventListener('click', onFavClick, true);
    document.getElementById('random').onclick = () => {
      const pool = list(); const g = (pool.length ? pool : GAMES)[Math.floor(Math.random() * (pool.length || GAMES.length))];
      location.href = 'play.html?g=' + encodeURIComponent(g.id);
    };
    function list() {
      const term = q.value.trim().toLowerCase();
      return GAMES.filter(g => (cat === 'All' || (cat === '★ Favorites' ? favs.has(g.id) : g.cat === cat)) && (!term || g.title.toLowerCase().includes(term)));
    }
    function render() {
      tabs.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.c === cat));
      const items = list();
      document.getElementById('listTitle').textContent = q.value.trim() ? `Results for "${q.value.trim()}"` : (cat === 'All' ? 'All games' : cat);
      document.getElementById('count').textContent = `(${items.length})`;
      grid.innerHTML = items.length ? items.map(card).join('') : `<p class="empty">${cat === '★ Favorites' && !q.value ? 'No favorites yet. Tap the ☆ on a game to save it here.' : 'Nothing here... try a different word?'}</p>`;
      const recent = store.get('recent', []).map(id => byId[id]).filter(Boolean).slice(0, 8);
      document.getElementById('recentBox').hidden = !recent.length || !!q.value.trim();
      document.getElementById('recent').innerHTML = recent.map(card).join('');
    }
    window.__render = render;
    render();
  }

  // ---------------- play page ----------------
  async function play() {
    const id = new URLSearchParams(location.search).get('g');
    const g = byId[id];
    const $ = s => document.getElementById(s);
    if (!g) { $('name').textContent = 'Game not found'; $('msg').textContent = "Couldn't find that game. Head back and pick another!"; return; }
    document.title = g.title + " | Jerry's Unblocked School Game Website";
    $('name').textContent = g.title;
    store.set('recent', [id, ...store.get('recent', []).filter(x => x !== id)].slice(0, 12));
    const favBtn = $('favBtn');
    const paintFav = () => favBtn.textContent = favs.has(id) ? '★ Favorited' : '☆ Favorite';
    paintFav();
    favBtn.onclick = () => { favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs(); paintFav(); };
    $('full').onclick = () => { const b = $('box'); (b.requestFullscreen || b.webkitRequestFullscreen).call(b); };
    const frame = $('frame');
    let src = null;
    $('reload').onclick = () => { if (src) { frame.src = 'about:blank'; setTimeout(() => frame.src = src, 30); } };

    if (g.src === 'local') {
      src = g.url; frame.src = src; frame.onload = () => $('loader').remove(); return;
    }
    // Games from the Offline-HTML-Games-Pack repo are single big HTML files.
    // Download them, then run them from a blob URL. Saved in the browser cache after the first time.
    $('msg').textContent = 'Copying ' + g.title + ' into your notebook…';
    $('small').textContent = `${g.mb} MB. Big games can take a minute the first time, then they load fast.`;
    try {
      const html = await fetchWithProgress(g.url, p => $('prog').style.width = Math.round(p * 100) + '%');
      src = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      frame.src = src;
      $('loader').remove();
    } catch (err) {
      $('msg').textContent = 'Uh oh, the game didn’t load.';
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

  document.body.classList.contains('play') ? play() : home();
})();
