'use strict';
// The mod's own menus: warning video, title screen, version select, freeplay, credits cards...
// Each screen is a Codename "ModState" script in data/states/*.hx, run here with the same
// HScript runner the songs use. G points at the current screen while a menu is up.

const MENU = {
  mode: 'mod', // 'mod' = the mod's menus, 'classic' = the plain song list
  shared: new Map(), // static vars and functions from global.hx and the mod's classes
  classes: {}, // classes from the mod's source/ folder (BaseFreeplay, SaveChecker...)
  texts: new Map(), // script sources by path
  json: new Map(),
  ready: false,
  loading: null,
  nextSong: null,
  pending: null, // a screen switch asked for during this frame
  songlist: [],
};

// ------------------------------------------------------------ setup
async function initMenus() {
  const srcFiles = [...FILES].filter((f) => /^source\/[^/]+\.hx$/.test(f));
  const cfg = ['data/config/tcards.json', 'data/config/pauseDesc.json'].filter((f) => FILES.has(f));
  // Small data files menu scripts read at once (bundles, dialogue...).
  const small = [...FILES].filter((f) => /^data\/(config|dialogue|menus|weeks)\/.+\.(json|txt|xml|ini)$/i.test(f));
  await Promise.all(small.map((f) => fetchText(f).then((t) => { if (t != null) SYNC_TEXT.set(f, t); }).catch(() => null)));
  // Helper scripts menus import by building the path at run time.
  const helpers = [...FILES].filter((f) => /^data\/scripts\/.+\.hx$/.test(f));
  await Promise.all(helpers.map((f) => fetchText(f).then((t) => { if (t != null) MENU.texts.set(f, t); }).catch(() => null)));
  const [texts, globalSrc, list, jsons] = await Promise.all([
    Promise.all(srcFiles.map((f) => fetchText(f))),
    FILES.has('data/global.hx') ? fetchText('data/global.hx') : null,
    FILES.has('data/config/freeplaySonglist.txt') ? fetchText('data/config/freeplaySonglist.txt') : '',
    Promise.all(cfg.map((f) => fetchJSON(f).catch(() => null))),
  ]);
  cfg.forEach((f, i) => MENU.json.set(f, jsons[i]));

  // Songs in the order the mod lists them, with the fields Codename gives scripts.
  const order = String(list || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const byId = new Map(SONGS.map((s) => [s.id.toLowerCase(), s]));
  const ids = order.filter((x) => byId.has(x.toLowerCase())).concat(SONGS.map((s) => s.id).filter((id) => !order.some((o) => o.toLowerCase() === id.toLowerCase())));
  MENU.songlist = ids.map((id) => {
    const s = byId.get(id.toLowerCase());
    const diffs = s.charts.includes('hard') ? ['hard', ...s.charts.filter((c) => c !== 'hard')] : s.charts.slice();
    return { name: s.id, displayName: s.displayName || s.id, difficulties: diffs, color: s.color, icon: s.icon, bpm: s.bpm, parsedColor: s.color };
  });

  // The mod's classes (source/*.hx).
  srcFiles.forEach((f, i) => {
    if (!texts[i]) return;
    const name = f.split('/').pop().replace(/\.hx$/, '');
    if (MENU_OVERRIDES[name]) return;
    try {
      const it = makeMenuInterp(null, f);
      it.onClass = (n, C) => { MENU.classes[n] = C; };
      it.run(HScript.parse(texts[i], f));
    } catch (e) { reportScriptError(new Error(f + ': ' + e.message)); }
  });

  // global.hx: shared helpers (checkStoryProgression...) and save defaults.
  if (globalSrc) {
    try {
      const ast = HScript.parse(globalSrc, 'data/global.hx');
      const it = makeMenuInterp(null, 'data/global.hx');
      shareStatics(ast, it, { shared: MENU.shared });
      it.run(ast);
      for (const x of ast.body) if (x.k === 'fdecl' && x.isStatic) MENU.shared.set(x.name, it.scope.vars.get(x.name));
      if (it.has('new')) safeCall(() => it.call('new', []));
      MENU.globalIt = it;
    } catch (e) { reportScriptError(new Error('global.hx: ' + e.message)); }
  }
  MENU.ready = true;
}

// Which screen the game opens on, like global.hx's startModState().
function firstState() {
  const SC = MENU.classes.SaveChecker;
  let has = true;
  try { if (SC && SC.hasSave) has = !!SC.hasSave(); } catch (e) { has = true; }
  return has ? 'BHWarningState' : 'HaveYouPlayed';
}

// ------------------------------------------------------------ what menu scripts can reach
const songMeta = (name) => MENU.songlist.find((s) => s.name.toLowerCase() === String(name).toLowerCase());
const stateClass = (kind) => { const C = function () { return { __state: kind }; }; C.__new = () => ({ __state: kind }); return C; };
const MENU_PLAYSTATE = {
  __new: () => ({ __playState: true }),
  loadSong(name, diff = 'hard') { MENU.nextSong = { name: String(name), diff: String(diff || 'hard').toLowerCase() }; },
  loadWeek(week, diff = 'hard') { const s = week && week.songs && week.songs[0]; if (s) MENU.nextSong = { name: s.name || s, diff }; },
  get SONG() {
    const n = MENU.nextSong; if (!n) return null;
    const m = songMeta(n.name) || { name: n.name, displayName: n.name };
    return { meta: { name: m.name, displayName: m.displayName, bpm: m.bpm }, events: [], strumLines: [] };
  },
  isStoryMode: false, storyPlaylist: [], difficulty: 'hard', chartingMode: false, opponentMode: false, coopMode: false, seenCutscene: false, deathCounter: 0, instance: null, smoothTransitionData: null,
};
const MENU_OVERRIDES = {
  // These read folders from disk in the desktop game; here they read the files we already have.
  SongJsonMerger: { load: (root, packs, file) => { const j = MENU.json.get(String(file)); return new Map(Object.entries(j || {})); } },
  PackManager: { loadPacks() { if (!Array.isArray(saveData.packList)) saveData.packList = []; }, getPacks: () => [] },
};
// Paths in the desktop game start with the mod folder; ours start at the mod's root.
const modRel = (p) => String(p == null ? '' : p).replace(/\\/g, '/').replace(/^(\.\/)?(mods\/[^/]+\/|assets\/)/, '').replace(/^\/+/, '');
// Lets the web port's own options screen read and change the player's settings.
const WebOptions = {
  get: (k) => opts[k],
  set: (k, v) => { opts[k] = v; saveOpts(); if (k === 'hq' || k === 'lowq') cache.clear(); if (k === 'lowq') applyQuality(); if (k === 'vol') applyVolume(); },
  openSongList: () => { MENU.pending = { __state: 'SongList' }; },
  // Keybinds: the options screen asks for a lane's key, and the next key pressed becomes it.
  keyLabel(i) {
    const k = (Array.isArray(opts.keys) && opts.keys[i]) || DEFAULT_KEYS[i][1];
    return k.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').toUpperCase();
  },
  waitKey(i) { WebOptions.waitingLane = i; WebOptions.cancelled = false; },
  waiting: () => WebOptions.waitingLane != null,
  resetKeys() { delete opts.keys; saveOpts(); applyKeyBinds(); },
  // Opened from a song's pause menu: going back returns to that song.
  backToSong() {
    const r = MENU.returnSong; if (!r) return false;
    MENU.returnSong = null; MENU_PLAYSTATE.loadSong(r.id, r.diff); MENU.pending = { __playState: true };
    return true;
  },
  waitingLane: null, cancelled: false,
};
window.addEventListener('keydown', (e) => {
  const lane = WebOptions.waitingLane; if (lane == null) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.repeat) return;
  WebOptions.waitingLane = null;
  if (e.code === 'Escape') { WebOptions.cancelled = true; return; }
  if (e.code === 'Enter' || /^Arrow/.test(e.code) || !e.code) return; // arrows always work as well; Enter keeps the key
  const keys = Array.isArray(opts.keys) ? opts.keys.slice(0, 4) : [];
  while (keys.length < 4) keys.push(null);
  for (let j = 0; j < 4; j++) if (keys[j] === e.code) keys[j] = null; // a key belongs to one lane
  keys[lane] = e.code; opts.keys = keys; saveOpts(); applyKeyBinds();
}, true);
const MENU_CLASSES = {
  WebOptions,
  ModState: { __new: (name, data) => ({ __modState: String(name), data }) },
  ModSubState: { __new: (name, data) => ({ __modSub: String(name), data }) },
  MusicBeatSubstate: { __new: () => ({ __noop: true }) },
  PlayState: MENU_PLAYSTATE,
  FreeplayState: stateClass('FreeplayState'), MainMenuState: stateClass('MainMenuState'), TitleState: stateClass('TitleState'), StoryMenuState: stateClass('StoryMenuState'),
  OptionsMenu: stateClass('OptionsMenu'), CreditsMain: stateClass('CreditsMain'),
  EditorPicker: stateClass('noop'), ModSwitchMenu: stateClass('noop'),
  FreeplaySonglist: { get: () => ({ songs: MENU.songlist }) },
  FunkinSave: {
    getSongHighscore(name, diff = 'hard') { const h = (saveData.highscores || {})[String(name).toLowerCase() + '|' + String(diff).toLowerCase()]; return h ? { score: h.score, misses: h.misses, accuracy: h.accuracy } : { score: 0, misses: 0, accuracy: 0 }; },
    setSongHighscore() {}, save() {}, flush() {}, highscores: new Map(),
  },
  HighscoreEntry: { __new: () => ({ score: 0, misses: 0, accuracy: 0 }) },
  MusicBeatState: { skipTransIn: false, skipTransOut: false },
  MusicBeatTransition: { script: '' },
  ModsFolder: { modsPath: 'mods/', currentModFolder: 'bikini-horrors', getModsList: () => ['bikini-horrors'] },
  System: { openURL: (u) => { try { window.open(String(u), '_blank', 'noopener'); } catch (e) { /* popup blocked */ } }, exit() {} },
  Sys: { exit() {}, getEnv: () => null, systemName: () => 'Web' },
  Week: { loadWeek: (name) => ({ name, songs: [] }) },
  Framerate: { isLoaded: false, instance: { visible: false } },
  DiscordUtil: new Proxy({}, { get: () => () => null }),
  FlxVideoSprite: { __new: (x, y) => new MenuVideo(x, y) },
  FlxVideo: { __new: () => new MenuVideo(0, 0) },
  FileSystem: {
    exists: (p) => { const r = modRel(p); return FILES.has(r) || [...FILES].some((f) => f.startsWith(r + '/')); },
    isDirectory: (p) => { const r = modRel(p); return [...FILES].some((f) => f.startsWith(r + '/')); },
    readDirectory: (p) => { const r = modRel(p) + '/'; const out = new Set(); for (const f of FILES) if (f.startsWith(r)) out.add(f.slice(r.length).split('/')[0]); return [...out]; },
    createDirectory() {}, deleteFile() {},
  },
  File: { getContent: (p) => SYNC_TEXT.get(modRel(p)) || '', saveContent() {}, append: () => ({ writeString() {}, close() {} }) },
  Image: { fromBytes: () => null, fromFile: () => null },
  Json: { parse: (t) => JSON.parse(t), stringify: (o) => JSON.stringify(o) },
};

// The objects a menu script sees as "this" and FlxG.state.
function makeStateSelf(c) {
  return {
    get members() { return c.members; },
    add: (o) => menuAdd(c, o), insert: (i, o) => menuInsert(c, i, o), remove: (o) => menuRemove(c, o),
    openSubState: (sub) => menuOpenSub(sub), closeSubState: () => menuCloseSub(), close: () => menuCloseSub(),
    get persistentUpdate() { return !!c.persistentUpdate; }, set persistentUpdate(v) { c.persistentUpdate = !!v; },
    persistentDraw: true,
    get subState() { return G && G.sub ? G.sub.self : null; },
    get cameras() { return [G.camGame]; },
    get stateScripts() { return { call: (n, a) => callIn(c.scripts, n, a || []) }; },
    callOnScripts: (n, a) => callIn(c.scripts, n, a || []),
    forEach: (f) => c.members.slice().forEach((m) => safeCall(f, m)),
    get length() { return c.members.length; },
    scriptName: c.name,
  };
}
function menuAdd(c, o) {
  if (o != null && !c.members.includes(o)) { if (c.subCams && c.subCams.length && !o.cameras) o.cameras = c.subCams.slice(); c.members.push(o); }
  return o;
}
function menuInsert(c, i, o) { if (o == null) return o; c.members = c.members.filter((m) => m !== o); c.members.splice(Math.max(0, Math.min(i, c.members.length)), 0, o); return o; }
function menuRemove(c, o) { c.members = c.members.filter((m) => m !== o); return o; }

const CONTROLS = (() => {
  const jp = (...k) => k.some((x) => keyState.pressed.has(x)), held = (...k) => k.some((x) => keyState.down.has(x));
  return {
    get UP_P() { return jp('ArrowUp', 'KeyW'); }, get DOWN_P() { return jp('ArrowDown', 'KeyS'); }, get LEFT_P() { return jp('ArrowLeft', 'KeyA'); }, get RIGHT_P() { return jp('ArrowRight', 'KeyD'); },
    get UP() { return held('ArrowUp', 'KeyW'); }, get DOWN() { return held('ArrowDown', 'KeyS'); }, get LEFT() { return held('ArrowLeft', 'KeyA'); }, get RIGHT() { return held('ArrowRight', 'KeyD'); },
    get ACCEPT() { return jp('Enter', 'Space', 'NumpadEnter'); }, get BACK() { return jp('Escape', 'Backspace'); }, get PAUSE() { return jp('Enter', 'Escape'); },
    get RESET() { return false; }, get SWITCHMOD() { return false; }, get CHEAT() { return false; },
  };
})();

function menuGlobal(c, it, name) {
  if (MENU.shared.has(name)) return MENU.shared.get(name);
  c = c || G;
  switch (name) {
    case 'add': return (o) => menuAdd(c || G, o);
    case 'insert': return (i, o) => menuInsert(c || G, i, o);
    case 'remove': return (o) => menuRemove(c || G, o);
    case 'members': return (c || G).members;
    case 'trace': return (...a) => console.log('[menu]', ...a.map(HScript.str));
    case 'controls': return CONTROLS;
    case 'persistentUpdate': return c ? !!c.persistentUpdate : false;
    case 'persistentDraw': return true;
    case 'openSubState': return (sub) => menuOpenSub(sub);
    case 'closeSubState': case 'close': return () => menuCloseSub();
    case 'importScript': return (p) => menuImport(c, String(p));
    case 'window': return appWindow;
    case 'subState': return G && G.sub ? G.sub.self : null;
    case 'curBeat': case 'curStep': case 'curMeasure': return 0;
    case 'data': return c ? c.data : null;
    case 'disableScript': return () => { if (it) { it.call = () => null; it.has = () => false; } };
    case 'stateName': return c ? c.name : '';
    case 'game': return FlxG.game;
    default: break;
  }
  return resolveMenuClass(name, name);
}
function resolveMenuClass(path, name) {
  if (MENU_OVERRIDES[name]) return MENU_OVERRIDES[name];
  if (MENU.classes[name]) return MENU.classes[name];
  if (MENU_CLASSES[name]) return MENU_CLASSES[name];
  if (name in SCRIPT_CLASSES && SCRIPT_CLASSES[name] != null) return SCRIPT_CLASSES[name];
  return undefined;
}
function makeMenuInterp(c, path) {
  const it = new HScript.Interp((n) => menuGlobal(c, it, n), (p, n) => resolveMenuClass(p, n));
  it.path = path; it.thisObj = c ? c.self : null; it.shared = MENU.shared;
  it.globalSet = (n, v) => {
    if (MENU.shared.has(n)) { MENU.shared.set(n, v); return true; }
    if (n === 'persistentUpdate') { const cc = c || G; if (cc) cc.persistentUpdate = !!v; return true; }
    if (n === 'persistentDraw') return true;
    return false;
  };
  return it;
}

function callIn(scripts, name, args) {
  let last = null;
  for (const s of scripts.slice()) {
    if (!s.it.has(name)) continue;
    try { const r = s.it.call(name, args || []); if (r != null) last = r; } catch (e) { reportScriptError(new Error(s.path + ' ' + name + ': ' + e.message)); }
  }
  return last;
}

// importScript("data/scripts/x"): the script joins the screen and gets its calls too.
function menuImport(c, p) {
  const path = findFile(p.replace(/\.hx$/, ''), ['.hx']);
  const src = path && MENU.texts.get(path);
  const handle = { call: () => null, get: () => null, set() {}, path: p, interp: { variables: new Map() } };
  if (!src || !c) return handle;
  try {
    const it = makeMenuInterp(c, path);
    const ast = HScript.parse(src, path);
    shareStatics(ast, it, { shared: MENU.shared });
    it.run(ast);
    c.scripts.push({ it, path });
    handle.call = (n, a) => { if (!it.has(n)) return null; try { return it.call(n, a || []); } catch (e) { reportScriptError(new Error(path + ' ' + n + ': ' + e.message)); return null; } };
    handle.get = (n) => it.scope.vars.get(n); handle.set = (n, v) => it.scope.vars.set(n, v);
    handle.interp = { variables: { exists: (n) => it.scope.vars.has(n), get: (n) => it.scope.vars.get(n), set: (n, v) => it.scope.vars.set(n, v) } };
  } catch (e) { reportScriptError(new Error(path + ': ' + e.message)); }
  return handle;
}

// ------------------------------------------------------------ loading a screen
// Screens the web port adds itself (served next to engine.js, not from the mod's files).
const LOCAL_STATES = { OptionsMenu: 'options.hx' };
async function loadMenuScript(name) {
  const local = LOCAL_STATES[name];
  const path = local ? 'web/' + local : findFile('data/states/' + name, ['.hx']);
  if (!path) return null;
  const src = local ? await fetch(local + '?v=' + VERSION).then((r) => (r.ok ? r.text() : null)).catch(() => null) : await fetchText(path);
  if (src == null) return null;
  MENU.texts.set(path, src);
  // Scripts it imports.
  const imports = [...src.matchAll(/importScript\(\s*["']([^"']+)["']\s*\)/g)].map((m) => findFile(m[1].replace(/\.hx$/, ''), ['.hx'])).filter(Boolean);
  const isrc = await Promise.all(imports.map((p) => fetchText(p)));
  imports.forEach((p, i) => { if (isrc[i] != null) MENU.texts.set(p, isrc[i]); });
  // Images and sounds named in its text (sprite sheets need their frames before the script runs).
  const jobs = [];
  for (const text of [src, ...isrc]) {
    if (!text) continue;
    for (const str of scriptStrings(text)) {
      for (const cand of [str, 'menus/' + str, 'stages/' + str]) {
        const key = normImgPath(cand);
        if (findImage(key) && findFile(key, ['.xml']) && !SYNC_ATLAS.has(key)) { jobs.push(assetAtlas(key)); break; }
      }
      const snd = findFile(str.replace(/\.ogg$/, ''), ['.ogg']) || findFile('sounds/' + str.replace(/\.ogg$/, ''), ['.ogg']) || findFile('music/' + str.replace(/\.ogg$/, ''), ['.ogg']);
      if (snd) jobs.push(audioBuf(snd));
    }
  }
  await Promise.all(jobs.map((j) => Promise.resolve(j).catch(() => null)));
  return { path, src };
}

function newMenuCtx(name, data, parent) {
  const c = { isMenu: true, name, data, members: [], scripts: [], persistentUpdate: false, parent: parent || null, sub: null, ready: false };
  if (!parent) {
    c.camGame = new FlxCamera(); c.camGame.bgColor = 0xFF000000; c.cameras = [c.camGame];
    c.state = 'menu';
  }
  c.self = makeStateSelf(c);
  return c;
}

async function goState(name, data) {
  if (MENU.mode !== 'mod') return;
  const old = G;
  if (old && old.isMenu) { if (old.sub) callIn(old.sub.scripts, 'destroy'); callIn(old.scripts, 'destroy'); }
  for (const s of FlxG.sound.list) if (s !== FlxG.sound._music && !s.persist) s.stop();
  FlxG.sound.list = FlxG.sound.list.filter((s) => s.persist);
  resetFlx(); stopMenuVideos(); hideVideo();
  G = null; MENU.loading = name;
  const token = (MENU.token = (MENU.token || 0) + 1);
  let loaded = null;
  try { loaded = await loadMenuScript(name); } catch (e) { reportScriptError(e); }
  if (token !== MENU.token) return; // another switch started meanwhile
  if (!loaded) {
    console.warn('[menu] no script for', name);
    if (name !== 'BHTitleState') { MENU.loading = null; goState('BHTitleState'); } else showClassic();
    return;
  }
  const c = newMenuCtx(name, data);
  G = c; MENU.loading = null; MENU.current = name;
  if (/^Freeplay/.test(name)) MENU.lastFreeplay = name;
  runMenuScript(c, loaded);
  if (name === 'BHTitleState') addPortCredit(c);
  c.ready = true;
}
// "Port by Jerry" in the bottom corner of the title screen, on the title's top camera so its fade covers it.
function addPortCredit(c) {
  const t = new FlxText(16, H - 38, 400, 'Port by Jerry', 22);
  t.setFormat('fonts/KrabbyPatty.otf', 22, 0xFFFFFFFF, 'left', FlxTextBorderStyle.SHADOW, 0xFF000000);
  t.borderSize = 2;
  const cam = c.cameras[c.cameras.length - 1];
  if (cam) t.cameras = [cam];
  c.members.push(t);
}
function runMenuScript(c, loaded) {
  try {
    const it = makeMenuInterp(c, loaded.path);
    const ast = HScript.parse(loaded.src, loaded.path);
    shareStatics(ast, it, { shared: MENU.shared });
    c.scripts.unshift({ it, path: loaded.path });
    it.run(ast);
  } catch (e) { reportScriptError(new Error(loaded.path + ': ' + e.message)); }
  callIn(c.scripts, 'create');
  callIn(c.scripts, 'postCreate');
}
function menuReset() { if (G && G.isMenu) MENU.pending = { __modState: G.name, data: G.data }; }

async function menuOpenSub(sub) {
  const root = G; if (!root || !root.isMenu || !sub || !sub.__modSub) return;
  const loaded = await loadMenuScript(sub.__modSub);
  if (G !== root || !loaded) return;
  if (root.sub) menuCloseSub();
  const c = newMenuCtx(sub.__modSub, sub.data, root);
  root.sub = c;
  runMenuScript(c, loaded);
  c.ready = true;
}
function menuCloseSub() {
  const root = G; if (!root || !root.isMenu || !root.sub) return;
  const s = root.sub; root.sub = null;
  callIn(s.scripts, 'destroy');
  callIn(root.scripts, 'onSubstateClose', []); callIn(root.scripts, 'onCloseSubState', []);
}

// ------------------------------------------------------------ switching screens
function requestSwitch(target) {
  if (target == null) return;
  MENU.pending = target;
}
// Run at the end of a frame, so nothing is torn down while a script is still running.
function applyPendingSwitch() {
  const t = MENU.pending; if (!t) return; MENU.pending = null;
  if (MENU.mode !== 'mod') { if (G && !G.isMenu) { /* classic: back to the list */ showMenu(); } return; }
  if (G && !G.isMenu) stopSong();
  if (t.__playState) return menuStartSong();
  if (t.__modState) return goState(t.__modState, t.data);
  switch (t.__state) {
    case 'FreeplayState': return goState('VersionHandler');
    case 'MainMenuState': case 'StoryMenuState': case 'CreditsMain': return goState('BHTitleState');
    case 'TitleState': return goState(firstState());
    case 'OptionsMenu': return goState('OptionsMenu');
    case 'SongList': return showClassic();
    default: break;
  }
}
function menuStartSong() {
  const n = MENU.nextSong; if (!n) return goState('VersionHandler');
  const so = SONGS.find((s) => s.id.toLowerCase() === n.name.toLowerCase());
  if (!so) { console.warn('[menu] unknown song', n.name); return goState('VersionHandler'); }
  if (G && G.isMenu) callIn(G.scripts, 'destroy');
  if (FlxG.sound._music) { FlxG.sound._music.stop(); FlxG.sound._music = null; }
  for (const s of FlxG.sound.list) s.stop(); FlxG.sound.list = [];
  stopMenuVideos();
  G = null;
  const diff = so.charts.includes(n.diff) ? n.diff : (so.charts.includes('hard') ? 'hard' : so.charts[0]);
  startSong(so, diff);
}
// After a song: back to the freeplay screen for that version, unless a song script went somewhere else.
function songFinishedToMenu() {
  if (MENU.mode !== 'mod') return false;
  if (!MENU.pending) MENU.pending = { __state: 'FreeplayState' };
  return true;
}

// The plain song list (also where the options live).
function showClassic() {
  MENU.mode = 'classic';
  if (G && G.isMenu) callIn(G.scripts, 'destroy');
  if (FlxG.sound._music) { FlxG.sound._music.stop(); FlxG.sound._music = null; }
  for (const s of FlxG.sound.list) s.stop(); FlxG.sound.list = [];
  stopMenuVideos(); resetFlx();
  G = null;
  document.querySelectorAll('.opt').forEach((b) => b.classList.toggle('on', !!opts[b.dataset.opt]));
  $('optOffset').value = opts.offset || 0;
  showMenu();
}
function backToModMenus() {
  $('menu').classList.add('hidden');
  MENU.mode = 'mod';
  goState('BHTitleState');
}

// ------------------------------------------------------------ each frame
function menuFrame(dt) {
  const root = G;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const sec = dt / 1000; FlxG.elapsed = sec;
  try {
    if (root.ready && (!root.sub || root.persistentUpdate)) updateMenuCtx(root, sec, dt);
    if (root.sub && root.sub.ready) updateMenuCtx(root.sub, sec, dt);
    updateFlx(sec);
    for (const cam of root.cameras) cam.updateFx(dt);
    for (const s of FlxG.sound.list) s.update();
    if (FlxG.sound._music) FlxG.sound._music.update();
    renderMenu(root, dt);
  } catch (e) { showError(e); }
}
function updateMenuCtx(c, sec, dt) {
  callIn(c.scripts, 'update', [sec]);
  for (const m of c.members.slice()) {
    if (!m || m.exists === false || m.active === false || !m.update) continue;
    try { m.update(dt); } catch (e) { reportScriptError(e); }
  }
  callIn(c.scripts, 'postUpdate', [sec]);
}
function renderMenu(root, dt) {
  const lists = root.sub ? [root.members, root.sub.members] : [root.members];
  for (const cam of root.cameras) {
    if (!cam || cam.visible === false || cam.exists === false) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, cam.alpha));
    const vx = cam.x || 0, vy = cam.y || 0, cw = cam.width || W, ch = cam.height || H;
    if (vx || vy || cw !== W || ch !== H) { ctx.beginPath(); ctx.rect(vx, vy, cw, ch); ctx.clip(); }
    const bg = cam.bgColor >>> 0;
    if (bg >>> 24) { ctx.fillStyle = colorCss(bg); ctx.fillRect(vx, vy, cw, ch); }
    const [shx, shy] = cam.shakeOffset();
    const z = cam.zoom || 1;
    ctx.translate(vx + cw / 2 + shx, vy + ch / 2 + shy);
    if (cam.angle) ctx.rotate(cam.angle * Math.PI / 180);
    ctx.scale(z, z); ctx.translate(-cw / 2, -ch / 2);
    const hw = cw / 2 / Math.abs(z), hh = ch / 2 / Math.abs(z);
    cam.view = cam.angle ? null : { l: cw / 2 - hw, r: cw / 2 + hw, t: ch / 2 - hh, b: ch / 2 + hh };
    for (const list of lists) for (const m of list) {
      if (!m || m.exists === false || m.visible === false) continue;
      const cams = m.cameras;
      if (cams ? !cams.includes(cam) : !(cam === root.camGame || cam.defaultDraw)) continue;
      try { m.draw(ctx, cam); } catch (e) { reportScriptError(e); }
    }
    ctx.restore();
    cam.drawFx(ctx, dt);
  }
}
function drawMenuLoading() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = `700 22px ${UI_FONT}`; ctx.textAlign = 'right';
  ctx.fillText('Loading…', W - 30, H - 30);
}

// ------------------------------------------------------------ mouse and touch for the menus
(function hookMouse() {
  const cv = document.getElementById('game');
  const pos = (e) => { const r = cv.getBoundingClientRect(); const p = e.touches ? e.touches[0] || e.changedTouches[0] : e; return [(p.clientX - r.left) / r.width * W, (p.clientY - r.top) / r.height * H]; };
  const move = (e) => {
    const [x, y] = pos(e); const m = FlxG.mouse;
    m.deltaX = x - m.screenX; m.deltaY = y - m.screenY; m.justMoved = true;
    m.screenX = x; m.screenY = y;
    const cam = G && G.camGame; m.x = x + (cam ? cam.scroll.x : 0); m.y = y + (cam ? cam.scroll.y : 0);
  };
  cv.addEventListener('mousemove', move);
  cv.addEventListener('mousedown', (e) => { move(e); if (e.button === 2) { FlxG.mouse.justPressedRight = true; FlxG.mouse.pressedRight = true; } else { FlxG.mouse.justPressed = true; FlxG.mouse.pressed = true; freeplayClick(); } });
  window.addEventListener('mouseup', (e) => { if (e.button === 2) FlxG.mouse.pressedRight = false; else { FlxG.mouse.pressed = false; FlxG.mouse.justReleased = true; } });
  cv.addEventListener('wheel', (e) => { if (G && G.isMenu) { e.preventDefault(); FlxG.mouse.wheel = e.deltaY < 0 ? 1 : -1; } }, { passive: false });
  cv.addEventListener('touchstart', (e) => { if (!G || !G.isMenu) return; move(e); FlxG.mouse.justPressed = true; FlxG.mouse.pressed = true; freeplayClick(); }, { passive: true });
  cv.addEventListener('touchend', () => { FlxG.mouse.pressed = false; FlxG.mouse.justReleased = true; });
  cv.addEventListener('contextmenu', (e) => { if (G && G.isMenu) e.preventDefault(); });
})();
// The mod's freeplay menus only take the keyboard. In the browser, clicking the song's cover picks it (like Enter).
function freeplayClick() {
  const c = G; if (!c || !c.isMenu || c.sub || !/^Freeplay(V\d)?$/.test(MENU.current || '')) return;
  let bf = null;
  for (const s of c.scripts || []) { const v = s.it && s.it.scope && s.it.scope.vars.get('baseFree'); if (v) { bf = v; break; } }
  if (!bf) return;
  const get = (k) => HScript.getField(bf, k);
  if (get('selectFreeze') || get('selectingSong')) return;
  const covers = get('covers'), cover = covers && covers[get('curSelected')];
  if (!cover || !FlxG.mouse.overlaps(cover)) return;
  keyState.pressed.add('Enter'); keyState.down.add('Enter');
  setTimeout(() => { keyState.down.delete('Enter'); keyState.released.add('Enter'); }, 60);
}
// "Just pressed" lasts one frame.
function endFrameInput() {
  syncMenuPad();
  keyState.pressed.clear(); keyState.released.clear();
  const m = FlxG.mouse; m.justPressed = false; m.justReleased = false; m.justPressedRight = false; m.wheel = 0; m.justMoved = false;
}

// ------------------------------------------------------------ videos inside menus
const MENU_VIDEOS = new Set();
class MenuVideo extends FlxSprite {
  constructor(x = 0, y = 0) {
    super(x, y);
    this.bitmap = { onEndReached: signal({}, 'e'), onFormatSetup: signal({}, 'f'), onOpening: signal({}, 'o'), onPlaying: signal({}, 'p'), get bitmapData() { return null; } };
    this.el = null; this.src = null; this.autoVolumeHandle = true; this.volume = 1;
    this.frame = { name: '', x: 0, y: 0, w: W, h: H, fx: 0, fy: 0, fw: W, fh: H }; this.baseW = W; this.baseH = H;
  }
  load(path) {
    const p = String(path && path.__path || path).replace(/^assets\//, '').replace(/\.(mp4|webm|mov)$/i, '');
    const f = findFile(p, ['.mp4']) || findFile('videos/' + p.replace(/^videos\//, ''), ['.mp4']);
    if (!f) return false;
    this.src = url(f); return true;
  }
  play() {
    if (!this.src) return false;
    this.stop();
    const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.playsInline = true; v.preload = 'auto'; v.src = this.src; v.volume = volumeLevel();
    v.onloadedmetadata = () => {
      this.frame = { name: '', x: 0, y: 0, w: v.videoWidth, h: v.videoHeight, fx: 0, fy: 0, fw: v.videoWidth, fh: v.videoHeight };
      this.baseW = v.videoWidth; this.baseH = v.videoHeight; this._w = this._h = null;
      this.bitmap.onFormatSetup.dispatch();
    };
    v.onplaying = () => this.bitmap.onPlaying.dispatch();
    v.onended = () => { this.bitmap.onEndReached.dispatch(); if (this.finishCallback) safeCall(this.finishCallback); };
    v.onerror = () => this.bitmap.onEndReached.dispatch();
    this.el = v; MENU_VIDEOS.add(this);
    v.play().catch(() => { v.muted = true; v.play().catch(() => this.bitmap.onEndReached.dispatch()); });
    this.bitmap.onOpening.dispatch();
    return true;
  }
  playVideo(path) { return this.load(path) && this.play(); }
  pause() { if (this.el) this.el.pause(); }
  resume() { if (this.el) this.el.play().catch(() => {}); }
  stop() { if (this.el) { const v = this.el; v.onended = v.onerror = null; v.pause(); v.removeAttribute('src'); v.load(); this.el = null; } MENU_VIDEOS.delete(this); }
  destroy() { this.stop(); this.exists = false; }
  get time() { return this.el ? this.el.currentTime * 1000 : 0; }
  get length() { return this.el && this.el.duration ? this.el.duration * 1000 : 0; }
  draw(c, cam) {
    const v = this.el;
    if (!v || !this.visible || this.alpha <= 0 || v.readyState < 2) return;
    const bw = this.baseW, bh = this.baseH;
    const px = this.x - (cam ? cam.scroll.x * this.scrollX : 0) - this.offX, py = this.y - (cam ? cam.scroll.y * this.scrollY : 0) - this.offY;
    c.save(); c.globalAlpha *= this.alpha;
    c.translate(px + bw / 2, py + bh / 2); if (this.angle) c.rotate(this.angle * Math.PI / 180); c.scale(this.sx, this.sy);
    c.drawImage(v, -bw / 2, -bh / 2, bw, bh); c.restore();
  }
}
function stopMenuVideos() { for (const v of [...MENU_VIDEOS]) v.stop(); }

// On-screen buttons for menus on touch devices.
const IS_TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
let menuPadShown = false;
function syncMenuPad() {
  const want = IS_TOUCH && !!(G && G.isMenu);
  if (want === menuPadShown) return;
  menuPadShown = want;
  const el = document.getElementById('menuPad'); if (el) el.classList.toggle('hidden', !want);
}
document.querySelectorAll('#menuPad button').forEach((b) => {
  const k = b.dataset.k;
  const down = (e) => { e.preventDefault(); e.stopPropagation(); if (!keyState.down.has(k)) keyState.pressed.add(k); keyState.down.add(k); };
  const up = (e) => { e.preventDefault(); e.stopPropagation(); keyState.down.delete(k); keyState.released.add(k); };
  b.addEventListener('touchstart', down); b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
  b.addEventListener('mousedown', down); b.addEventListener('mouseup', up); b.addEventListener('mouseleave', (e) => { if (keyState.down.has(k)) up(e); });
});

// ------------------------------------------------------------ the mod's own pause menu (data/states/pauseMenu.hx)
// In Codename it is a PauseSubState script: it builds the menu in create(event) and calls selectOption().
const PAUSE_OPTIONS = ['Resume', 'Restart Song', 'Change Controls', 'Change Options', 'Exit to menu'];
function pauseScriptName() {
  const set = SCRIPT_CLASSES.PauseSubState && SCRIPT_CLASSES.PauseSubState.script;
  const n = set ? String(set).replace(/^.*\//, '').replace(/\.hx$/, '') : 'pauseMenu';
  return findFile('data/states/' + n, ['.hx']) ? n : null;
}
function openScriptPause(g) {
  if (MENU.mode !== 'mod') return false;
  const name = pauseScriptName(); if (!name) return false;
  const shot = document.createElement('canvas'); shot.width = W; shot.height = H;
  shot.getContext('2d').drawImage(document.getElementById('game'), 0, 0, W, H);
  const pc = newMenuCtx(name, null);
  Object.assign(pc, { isPause: true, song: g, shot, curSelected: 0, options: PAUSE_OPTIONS.slice(), subCams: null });
  pc.camGame.bgColor = 0;
  g.pauseMenu = pc;
  (async () => {
    if (!(saveData.loadedSongDescs instanceof Map)) {
      const p = findFile('data/config/pauseDesc', ['.json']); const j = p ? await fetchJSON(p).catch(() => null) : null;
      saveData.loadedSongDescs = new Map(Object.entries(j || {}));
    }
    const loaded = await loadMenuScript(name).catch(() => null);
    if (g.pauseMenu !== pc) return;
    if (!loaded) { g.pauseMenu = null; $('pause').classList.remove('hidden'); return; }
    CAM_OWNER = pc;
    try {
      const it = makePauseInterp(pc, loaded.path);
      const ast = HScript.parse(loaded.src, loaded.path);
      pc.scripts.unshift({ it, path: loaded.path });
      it.run(ast);
      const ev = { options: pc.options, cancelled: false, cancel() { this.cancelled = true; }, preventDefault() { this.cancelled = true; } };
      callIn(pc.scripts, 'create', [ev]); callIn(pc.scripts, 'postCreate', []);
    } catch (e) { reportScriptError(new Error(loaded.path + ': ' + e.message)); } finally { CAM_OWNER = null; }
    pc.ready = true;
  })();
  return true;
}
function makePauseInterp(pc, path) {
  const it = new HScript.Interp((n) => pauseGlobal(pc, it, n), (p, n) => (n === 'PlayState' ? pc.song.psClass : resolveMenuClass(p, n)));
  it.path = path; it.thisObj = pc.self; it.shared = MENU.shared;
  it.globalSet = (n, v) => {
    if (n === 'curSelected') { pc.curSelected = +v || 0; return true; }
    if (n === 'cameras') { pc.subCams = Array.isArray(v) ? v : null; return true; }
    if (MENU.shared.has(n)) { MENU.shared.set(n, v); return true; }
    return false;
  };
  return it;
}
function pauseGlobal(pc, it, n) {
  switch (n) {
    case 'curSelected': return pc.curSelected;
    case 'cameras': return pc.subCams || [];
    case 'menuItems': return pc.options;
    case 'selectOption': return () => pauseSelect(pc);
    case 'close': return () => resumeGame();
    case 'PlayState': return pc.song.psClass;
    case 'game': return pc.song.ps;
    default: return menuGlobal(pc, it, n);
  }
}
function pauseSelect(pc) {
  const g = pc.song; if (G !== g || g.pauseMenu !== pc) return;
  const opt = pc.options[pc.curSelected] || 'Resume';
  if (/^resume/i.test(opt)) resumeGame();
  else if (/restart/i.test(opt)) restartSong();
  else if (/controls|options/i.test(opt)) { MENU.returnSong = { id: g.song.id, diff: g.diff }; MENU.pending = { __modState: 'OptionsMenu' }; }
  else backToMenu();
}
function pauseFrame(g, dt) {
  const pc = g.pauseMenu;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  ctx.drawImage(pc.shot, 0, 0);
  if (!pc.ready) return;
  // The key that opened the pause (Enter) must not also pick "Resume" on the menu's first frame.
  if (!pc.armed) { pc.armed = true; keyState.pressed.clear(); }
  const sec = dt / 1000; FlxG.elapsed = sec;
  CAM_OWNER = pc;
  try {
    updateMenuCtx(pc, sec, dt);
    updateFlx(sec);
    for (const cam of pc.cameras) cam.updateFx(dt);
    if (g.pauseMenu === pc) renderMenu(pc, dt);
  } catch (e) { showError(e); } finally { CAM_OWNER = null; }
}
function closeScriptPause(g) {
  const pc = g.pauseMenu; if (!pc) return;
  g.pauseMenu = null;
  CAM_OWNER = pc;
  try { callIn(pc.scripts, 'destroy'); } finally { CAM_OWNER = null; }
}
