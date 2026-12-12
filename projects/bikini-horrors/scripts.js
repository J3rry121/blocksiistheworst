// Runs the mod's own scripts (stage, song, event and note-type .hx files) during a song.
'use strict';

// Events the player handles itself. Their .hx files in the mod are not loaded.
const BUILTIN_EVENTS = new Set(['Camera Movement', 'Add Camera Zoom', 'Camera Modulo Change', 'Camera Flash', 'BPM Change', 'Scroll Speed Change', 'Alt Animation Toggle',
  'Play Animation', 'Camera Position', 'Camera Zoom', 'HScript Call', 'Change Character', 'Set Default Cam Zoom', 'CameraSpeed', 'Lyrics', 'Subtitles', 'VideoSprite',
  'Cinematic Bars', 'Screen Coverer', 'Change HUD Alpha', 'HealthDrain', 'HideGf', 'Camera Bop', 'Time Signature Change', 'ChangeStage']);
// Scripts that only change the window title or do menu work, or that need features a browser can't have.
const SKIP_SCRIPT = /discord|WindowUtils/i;

class ScriptEvent {
  constructor(fields) { Object.assign(this, fields); this.cancelled = false; }
  cancel() { this.cancelled = true; }
  preventDefault() { this.cancelled = true; }
  preventAnim() { this.animCancelled = true; }
  cancelAnim() { this.animCancelled = true; }
  preventStrumGlow() { this.strumGlowCancelled = true; }
  preventDeletion() { this.deleteNote = false; }
  enableCamZooming() { this.camZooming = true; }
}

// Collect every string literal in a script, to preload the images and sounds it names.
function scriptStrings(src) {
  const out = new Set(); const re = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g; let m;
  while ((m = re.exec(src))) { const s = (m[1] != null ? m[1] : m[2]); if (s && s.length < 200) out.add(s.replace(/\\\\/g, '/')); }
  return out;
}

async function loadSongScripts(g, track) {
  const dir = 'songs/' + g.song.id + '/scripts/';
  const paths = [...FILES].filter((f) => f.startsWith(dir) && f.endsWith('.hx'));
  const stage = g.chart.stage;
  const stageOf = new Map(); // script path -> the stage it belongs to
  if (stage) { const p = findFile('data/stages/' + stage, ['.hx']); if (p) { paths.push(p); stageOf.set(p, stage); } }
  // Scripts of stages that ChangeStage switches to wait until that stage shows up.
  for (const n of Object.keys(g.stages || {})) { if (n === stage) continue; const p = findFile('data/stages/' + n, ['.hx']); if (p && !paths.includes(p)) { paths.push(p); stageOf.set(p, n); } }
  const evNames = new Set(g.events.map((e) => e.name));
  for (const n of evNames) { if (BUILTIN_EVENTS.has(n)) continue; const p = findFile('data/events/' + n, ['.hx']); if (p) paths.push(p); }
  for (const t of g.chart.noteTypes || []) { const p = findFile('data/notes/' + t, ['.hx']); if (p) paths.push(p); }
  const texts = await Promise.all(paths.map((p) => track(fetchText(p))));
  const list = paths.map((p, i) => ({ path: p, src: texts[i] })).filter((x) => x.src && !(/stages\//.test(x.path) ? false : SKIP_SCRIPT.test(x.path.split('/').pop())));

  // Preload what the scripts name: images (as atlases) and sounds.
  const jobs = [];
  const folder = g.stage.folder || '';
  for (const s of list) for (const str of scriptStrings(s.src)) {
    for (const cand of [str, 'stages/' + str, folder + str, 'characters/' + str, 'game/notes/' + str, 'game/notes/' + str + '_END']) {
      const key = normImgPath(cand);
      if (findImage(key) && !SYNC_ATLAS.has(key)) { jobs.push(track(assetAtlas(key))); break; }
    }
    const snd = findFile(str.replace(/^sounds\//, 'sounds/').replace(/\.ogg$/, ''), ['.ogg']) || findFile('sounds/' + str.replace(/\.ogg$/, ''), ['.ogg']);
    if (snd) jobs.push(track(audioBuf(snd)));
  }
  for (const t of g.chart.noteTypes || []) { const key = normImgPath('game/notes/' + t); if (t && findImage(key) && !SYNC_ATLAS.has(key)) jobs.push(track(assetAtlas(key))); }
  await Promise.all(jobs);

  g.scripts = [];
  g.shared = new Map();
  for (const s of list) {
    try {
      const ast = HScript.parse(s.src, s.path);
      const it = new HScript.Interp((name) => scriptGlobal(g, it, name), (path, name) => resolveScriptClass(g, path, name));
      it.thisObj = g.ps; it.path = s.path; it.shared = g.shared;
      const sn = stageOf.get(s.path); it.stageRef = sn ? g.stages[sn] : null;
      it.globalSet = (name, v) => scriptGlobalSet(g, name, v);
      shareStatics(ast, it, g);
      g.scripts.push({ it, ast, path: s.path, dormantStage: sn && sn !== stage ? sn : null });
    } catch (e) { reportScriptError(e); }
  }
  for (const s of g.scripts) { try { s.it.run(s.ast); } catch (e) { reportScriptError(new Error(s.path + ': ' + e.message)); } }
}

// "public var" and "static var" are shared between all of a song's scripts.
function shareStatics(ast, it, g) {
  const origExec = it.exec.bind(it);
  it.exec = function (s, sc, top) {
    if (top && s.k === 'block') {
      for (const x of s.body) if (x.k === 'fdecl') sc.vars.set(x.name, it.makeFn(x.fn, sc));
      for (const x of s.body) {
        if (x.k === 'fdecl') continue;
        if (x.k === 'var' && x.isStatic) { for (const d of x.decls) { const v = d.init ? it.eval(d.init, sc) : null; if (!g.shared.has(d.name)) g.shared.set(d.name, v); } continue; }
        const r = origExec(x, sc); if (r !== undefined) return r;
      }
      return undefined;
    }
    return origExec(s, sc, top);
  };
}

function callScripts(name, ...args) {
  const g = G; if (!g || !g.scripts) return null;
  let last = null;
  for (const s of g.scripts) {
    if (s.dormantStage || !s.it.has(name)) continue;
    try { const r = s.it.call(name, args); if (r !== undefined && r !== null) last = r; } catch (e) { reportScriptError(new Error(s.path + ' ' + name + (G && G.curStep != null ? ' @step ' + G.curStep : '') + ': ' + e.message)); }
  }
  return last;
}
// A stage's own script starts once ChangeStage brings that stage in.
function wakeStageScripts(g, name) {
  for (const s of g.scripts || []) {
    if (s.dormantStage !== name) continue;
    s.dormantStage = null;
    for (const fn of ['create', 'postCreate']) if (s.it.has(fn)) { try { s.it.call(fn, []); } catch (e) { reportScriptError(new Error(s.path + ' ' + fn + ': ' + e.message)); } }
  }
}
function scriptEvent(name, fields) {
  const e = new ScriptEvent(fields || {});
  callScripts(name, e);
  return e;
}

function resolveScriptClass(g, path, name) {
  if (name === 'PlayState') return g.psClass;
  if (name === 'Conductor') return g.conductorProxy;
  if (name in SCRIPT_CLASSES) return SCRIPT_CLASSES[name];
  return undefined;
}

// Scripts whose shader effects the web port can draw (shaders.js) see "gameplay shaders" switched on.
const SHADER_SCRIPTS = /data\/stages\/a\.hx$/;
function scriptGlobal(g, it, name) {
  if (it && it.shared && it.shared.has(name)) return it.shared.get(name);
  if (name === 'Options' && it && SHADER_SCRIPTS.test(it.path || '')) return Object.assign(Object.create(Options), { gameplayShaders: true });
  const ps = g.ps;
  if (name in PS_FIELDS) return ps[name];
  if (it && it.stageRef && it.stageRef.byName[name]) return it.stageRef.byName[name];
  if (g.stage.byName[name]) return g.stage.byName[name];
  if (g.firstStage && g.firstStage.byName[name]) return g.firstStage.byName[name];
  if (name in SCRIPT_CLASSES && SCRIPT_CLASSES[name] != null) return SCRIPT_CLASSES[name];
  switch (name) {
    case 'PlayState': return g.psClass;
    case 'Conductor': return g.conductorProxy;
    case 'trace': return (...a) => console.log('[script]', ...a.map(HScript.str));
    case 'add': return (o) => { if (o != null && !g.members.includes(o)) g.members.push(o); return o; }; // like FlxGroup.add: no-op if already added
    case 'insert': return (i, o) => { if (o == null) return o; g.members = g.members.filter((m) => m !== o); g.members.splice(Math.max(0, Math.min(i, g.members.length)), 0, o); return o; };
    case 'remove': return (o) => { if (g.hudParts && Object.values(g.hudParts).includes(o)) o.visible = false; g.members = g.members.filter((m) => m !== o); return o; };
    case 'members': return g.members;
    case 'window': return appWindow;
    case 'importScript': case 'importAddons': return () => null;
    case 'disableScript': return () => { it.call = () => null; it.has = () => false; };
    case 'callFunction': case 'call': return (n, a) => callScripts(n, ...(a || []));
    case 'executeEvent': return (e) => runEvent(g, e);
    case 'state': case 'game': case 'instance': return ps;
    case 'stage': return g.stageApi;
    case '__script__': return { path: it.path };
    case 'saveSongScore': return () => ps.saveSongScore();
    default: return undefined;
  }
}
function scriptGlobalSet(g, name, v) {
  if (g.shared && g.shared.has(name)) { g.shared.set(name, v); return true; }
  if (name in PS_FIELDS) { g.ps[name] = v; return true; }
  return false;
}

// ------------------------------------------------------------ PlayState as scripts see it
const PS_FIELDS = {};
function buildPlayStateProxy(g) {
  const chars = (pos) => { for (const sl of g.strumLines) if (sl.posKey === pos && sl.chars.length) return sl.chars[0]; return null; };
  const playerSL = () => g.strumLines[g.playerLine];
  const oppSL = () => g.strumLines.find((s, i) => i !== g.playerLine && !s.isPlayer && s.posKey !== 'girlfriend') || g.strumLines[0];
  const def = {
    camGame: () => g.camGame, camHUD: () => g.camHUD, camOther: () => g.camOther,
    // Like Codename: dad/boyfriend/gf are the first characters of strum lines 0/1/2.
    boyfriend: () => (g.strumLines[1] && g.strumLines[1].chars[0]) || chars('boyfriend') || null, bf: () => def.boyfriend(), dad: () => (g.strumLines[0] && g.strumLines[0].chars[0]) || chars('dad') || null,
    gf: () => (g.strumLines[2] && g.strumLines[2].chars[0]) || chars('girlfriend') || null, girlfriend: () => def.gf(),
    strumLines: () => g.strumLineGroup, playerStrums: () => playerSL(), cpuStrums: () => oppSL(), opponentStrums: () => oppSL(),
    curStep: () => g.curStep, curBeat: () => g.curBeat, curMeasure: () => Math.floor(g.curBeat / 4), curStepFloat: () => g.conductor.beat(g.songPos) * 4, curBeatFloat: () => g.conductor.beat(g.songPos),
    health: [() => g.health, (v) => { g.health = Math.max(0, Math.min(2, +v)); }], maxHealth: () => 2,
    songScore: [() => g.score, (v) => { g.score = v; }], score: [() => g.score, (v) => { g.score = v; }], misses: [() => g.misses, (v) => { g.misses = v; }], combo: [() => g.combo, (v) => { g.combo = v; }],
    accuracy: () => (g.hits + g.misses ? g.accSum / (g.hits + g.misses) : 0),
    defaultCamZoom: [() => g.camGame.defaultZoom, (v) => { g.camGame.defaultZoom = +v; }], defaultHudZoom: [() => g.camHUD.defaultZoom, (v) => { g.camHUD.defaultZoom = +v; }],
    camZooming: [() => g.camZooming, (v) => { g.camZooming = !!v; }], camZoomingInterval: [() => g.bopEvery, (v) => { g.bopEvery = v; }], camZoomingStrength: [() => g.bopStrength, (v) => { g.bopStrength = v; }],
    camFollow: () => g.camFollowApi, camFollowChars: [() => !g.camLock, (v) => { g.camLock = !v; }],
    scrollSpeed: [() => g.speed, (v) => { g.speed = v; }], downscroll: () => !!opts.down, SONG: () => g.songData, curSong: () => g.song.id, songLength: () => (g.inst ? g.inst.duration * 1000 : 0),
    inst: () => g.musicProxy, vocals: () => g.vocalsProxy, stage: () => g.stageApi, members: () => g.members,
    paused: () => g.state === 'paused', startingSong: () => g.state === 'countdown', endingSong: () => g.state === 'over', generatedMusic: () => true, canPause: [() => true, () => {}],
    isStoryMode: () => false, difficulty: () => g.diff, gfSpeed: [() => 1, () => {}], healthBar: () => g.hudPart('healthBar'), healthBarBG: () => g.hudPart('healthBarBG'), iconP1: () => g.hudPart('iconP1'), iconP2: () => g.hudPart('iconP2'),
    scoreTxt: () => g.hudPart('scoreTxt'), missesTxt: () => g.hudPart('missesTxt'), accuracyTxt: () => g.hudPart('accuracyTxt'), comboGroup: () => g.hudStub, timeTxt: () => g.hudStub,
    instance: () => g.ps, scripts: () => ({ call: (n, a) => callScripts(n, ...(a || [])), get: () => null, set: () => {}, getByName: () => null, scripts: [] }), stateScripts: () => ({ call: () => null }),
    persistentUpdate: [() => true, () => {}], persistentDraw: [() => true, () => {}], camHUDZoom: () => g.camHUD.zoom,
    healthGain: [() => 1, () => {}], healthLoss: [() => 1, () => {}], ratingNum: () => 0, controls: () => ({}),
    validScore: [() => true, () => {}], player: () => playerSL(), cpu: () => oppSL(),
  };
  const ps = {
    add: (o) => scriptGlobal(g, null, 'add')(o), insert: (i, o) => scriptGlobal(g, null, 'insert')(i, o), remove: (o) => scriptGlobal(g, null, 'remove')(o),
    startCountdown() {}, endSong() { endSong(true); },
    // Some songs end by switching to a cutscene screen themselves, after saving like a finished song.
    saveSongScore() { markCleared(g); saveHighscore(g, true); }, gameOver() { if (!opts.nofail) endSong(false); }, pauseGame() { pauseGame(); },
    executeEvent: (e) => runEvent(g, e), getStrumlineCamera: () => g.camHUD, moveCamera() {}, updateRatingStuff() {}, openSubState() {}, closeSubState() {},
    forEachAlive: (f) => g.members.forEach((m) => safeCall(f, m)), forEach: (f) => g.members.forEach((m) => safeCall(f, m)), isAlive: true,
    callOnScripts: (n, a) => callScripts(n, ...(a || [])),
  };
  for (const [k, v] of Object.entries(def)) {
    PS_FIELDS[k] = true;
    const [get, set] = Array.isArray(v) ? v : [v, null];
    Object.defineProperty(ps, k, { get, set: set || ((x) => { /* read-only */ }), enumerable: true });
  }
  return ps;
}

// The objects scripts reach through PlayState fields.
function buildScriptApis(g) {
  g.ps = buildPlayStateProxy(g);
  g.psClass = { get instance() { return g.ps; }, get SONG() { return g.songData; }, isStoryMode: false, difficulty: g.diff, storyPlaylist: [], seenCutscene: true, deathCounter: 0, chartingMode: false, opponentMode: false, coopMode: false, smoothTransitionData: null };
  const cd = g.conductor;
  g.conductorProxy = {
    get songPosition() { return g.songPos; }, get bpm() { return 60000 / cd.crochet(g.songPos); }, get crochet() { return cd.crochet(g.songPos); }, get stepCrochet() { return cd.crochet(g.songPos) / 4; },
    get curBeat() { return g.curBeat; }, get curStep() { return g.curStep; }, get curMeasure() { return Math.floor(g.curBeat / 4); }, get curBeatFloat() { return cd.beat(g.songPos); }, get curStepFloat() { return cd.beat(g.songPos) * 4; },
    get beatsPerMeasure() { return 4; }, get stepsPerBeat() { return 4; }, onBeatHit: signal({}, 'b'), onStepHit: signal({}, 's'), onMeasureHit: signal({}, 'm'), changeBPM() {}, getTimeForStep: (s) => s * cd.crochet(0) / 4,
  };
  g.songData = { meta: { name: g.song.id, displayName: g.song.name, bpm: g.meta.bpm, ...g.meta }, events: g.events, strumLines: g.chart.strumLines, stage: g.chart.stage, scrollSpeed: g.chart.scrollSpeed, noteTypes: g.chart.noteTypes || [] };
  g.camFollowApi = {
    get x() { return g.camGame.followPt.x; }, set x(v) { g.camGame.followPt.x = v; g.camLock = true; },
    get y() { return g.camGame.followPt.y; }, set y(v) { g.camGame.followPt.y = v; g.camLock = true; },
    setPosition(x = 0, y = 0) { g.camGame.followPt.x = x; g.camGame.followPt.y = y; g.camLock = true; }, set(x, y) { this.setPosition(x, y); },
    getPosition() { return new FlxPoint(g.camGame.followPt.x, g.camGame.followPt.y); }, getMidpoint() { return this.getPosition(); },
  };
  g.musicProxy = { get time() { return g.songPos; }, set time(v) {}, get length() { return g.inst ? g.inst.duration * 1000 : 0; }, get playing() { return g.state === 'playing'; }, volume: 1, pitch: 1, pause() {}, play() {}, resume() {}, stop() {}, fadeOut() {}, fadeIn() {}, onComplete: null };
  g.vocalsProxy = { get time() { return g.songPos; }, set time(v) {}, get volume() { return g.voiceGain ? g.voiceGain.gain.value : 1; }, set volume(v) { if (g.voiceGain) g.voiceGain.gain.value = v; }, pause() {}, play() {}, stop() {}, members: [] };
  // Each part of the engine's HUD gets its own object, so a script hiding the health bar hides only that.
  g.hudParts = {};
  g.hudPart = (n) => g.hudParts[n] || (g.hudParts[n] = new Proxy({ visible: true, alpha: 1, x: 0, y: 0, angle: 0, cameras: null }, { get: (t, k) => (k in t ? t[k] : (typeof k !== 'string' || k.startsWith('__') ? undefined : k === 'scale' || k === 'scrollFactor' || k === 'offset' ? new FlxPoint(1, 1) : () => g.hudParts[n])), set: (t, k, v) => { t[k] = v; return true; } }));
  g.hudStub = new Proxy({ visible: true, alpha: 1, x: 0, y: 0, angle: 0, cameras: null }, { get: (t, k) => (k in t ? t[k] : (typeof k !== 'string' || k.startsWith('__') ? undefined : k === 'scale' || k === 'scrollFactor' || k === 'offset' ? new FlxPoint(1, 1) : () => g.hudStub)), set: (t, k, v) => { t[k] = v; return true; } });
  g.stageApi = {
    getSprite: (n) => g.stage.byName[n] || null, stageXML: { exists: (k) => g.stage.attrs.has(k), get: (k) => g.stage.attrs.get(k) }, get stageSprites() { return new Map(Object.entries(g.stage.byName)); },
    characterPoses: {}, get zoom() { return g.stage.zoom; }, get stagePath() { return 'data/stages/' + (g.stage.name || g.chart.stage) + '.xml'; }, get name() { return g.stage.name || g.chart.stage; },
  };
  // strumLines as a group of StrumLine objects
  g.strumLineGroup = g.strumLines; // arrays already answer .members and .length
  g.strumLines.forEach((sl, i) => {
    sl.ID = i;
    Object.defineProperty(sl, 'members', { get: () => sl.strums, configurable: true });
    Object.defineProperty(sl, 'characters', { get: () => sl.chars, set: (v) => { sl.chars = v; }, configurable: true });
    Object.defineProperty(sl, 'alpha', { get: () => (sl.strums[0] ? sl.strums[0].alpha : 1), set: (v) => sl.strums.forEach((s) => { s.alpha = v; }), configurable: true });
    Object.defineProperty(sl, 'opponentSide', { get: () => !sl.isPlayer, configurable: true });
    Object.defineProperty(sl, 'length', { get: () => sl.strums.length, configurable: true });
    sl.forEach = (f) => sl.strums.forEach((s) => safeCall(f, s)); sl.forEachAlive = sl.forEach;
    sl.onHit = signal(sl, 'hitSig'); sl.onMiss = signal(sl, 'missSig'); sl.onNoteUpdate = signal(sl, 'noteUpdSig');
    sl.ghostTapping = true;
    sl.vocals = { volume: 1, time: 0, pause() {}, play() {}, stop() {}, resume() {} }; // all voices share one track here
  });
}

// Let the scripts restyle strums and notes (onStrumCreation / onNoteCreation), like Codename does when a song starts.
function applySkinHooks(g) {
  if (!g.scripts || !g.scripts.length) { buildTypeSkins(g); return; }
  g.strumLines.forEach((sl, li) => {
    sl.strums.forEach((s, i) => {
      const ev = scriptEvent('onStrumCreation', { strum: s, strumID: i, player: li, strumLine: sl, sprite: 'game/notes/default', animPrefix: ['left', 'down', 'up', 'right'][i % 4] });
      if (!ev.cancelled && ev.sprite !== 'game/notes/default') {
        const a = syncAtlas(ev.sprite);
        if (a) { const sc = s.sx; s.setAtlas(a); const dir = ['purple', 'blue', 'green', 'red'][i % 4]; s._addAnim('static', 'arrow' + ['LEFT', 'DOWN', 'UP', 'RIGHT'][i % 4]); s._addAnim('pressed', ev.animPrefix + ' press'); s._addAnim('confirm', ev.animPrefix + ' confirm'); s.sx = s.sy = sc; s.updateHitbox(); }
      }
      if (ev.cancelled) s.smooth = false;
      s.play('static');
      callScripts('onPostStrumCreation', scriptEvent('_', { strum: s, strumID: i, player: li, strumLine: sl }));
    });
    // One template per lane for notes and for sustains; the engine draws every note from these.
    sl.skins = []; sl.noteSprites = null;
    for (let i = 0; i < sl.strums.length; i++) {
      const mk = (sus) => { const n = new FlxSprite(); n.isSustainNote = sus; n.noteData = i; n.strumID = i; n.strumLine = sl; n.mustPress = !sl.cpu; n.noteType = null; return n; };
      const head = mk(false), tail = mk(true);
      const e1 = scriptEvent('onNoteCreation', { note: head, strumID: i, noteType: null, noteSprite: 'game/notes/default', noteScale: 0.7, strumLineID: li, mustHit: !sl.cpu, animSuffix: '' });
      const e2 = scriptEvent('onNoteCreation', { note: tail, strumID: i, noteType: null, noteSprite: 'game/notes/default', noteScale: 0.7, strumLineID: li, mustHit: !sl.cpu, animSuffix: '' });
      if (!e1.cancelled && e1.noteSprite !== 'game/notes/default' && syncAtlas(e1.noteSprite)) {
        // A different Sparrow sheet with the usual note names.
        const a = syncAtlas(e1.noteSprite), c = NOTE_COLORS[i % 4], sc = (+e1.noteScale || 0.7) * (sl.data.strumScale || 1);
        const t = new Sprite(a); t.addAnim('n', c + '0'); if (!t.has('n')) t.addAnim('n', c); t.addAnim('hold', c + ' hold piece'); t.addAnim('end', c === 'purple' ? 'pruple end hold' : c + ' hold end'); if (!t.has('end')) t.addAnim('end', c + ' hold end');
        const fr = (n) => t.anims[n] && t.anims[n].frames[0];
        if (fr('n')) sl.skins[i] = { atlas: a, n: fr('n'), hold: fr('hold'), end: fr('end'), holdAtlas: a, scale: sc, holdScale: sc, smooth: head.smooth !== false };
      }
      if (e1.cancelled && head.atlas) {
        const fr = (spr, n) => spr.anims[n] && spr.anims[n].frames[0];
        sl.skins[i] = { atlas: head.atlas, n: fr(head, 'scroll') || head.frame, scale: head.sx, smooth: false,
          hold: tail.atlas && fr(tail, 'hold'), end: tail.atlas && fr(tail, 'holdend'), holdAtlas: tail.atlas, holdScale: tail.sx };
      }
    }
  });
  buildTypeSkins(g);
}

// A note type with its own picture (images/game/notes/<type>, like ShootNote's bullet) draws with it,
// as Codename does; scripts can still pick another sprite in onNoteCreation.
function buildTypeSkins(g) {
  const types = (g.chart.noteTypes || []).filter(Boolean);
  g.strumLines.forEach((sl, li) => {
    sl.typeSkins = {};
    for (const type of types) {
      const own = 'game/notes/' + type;
      const def = syncAtlas(own) ? own : 'game/notes/default';
      const ev = g.scripts && g.scripts.length ? scriptEvent('onNoteCreation', { note: new FlxSprite(), strumID: 0, noteType: type, noteSprite: def, noteScale: 0.7, strumLineID: li, mustHit: !sl.cpu, animSuffix: '' }) : { noteSprite: def, noteScale: 0.7 };
      if (ev.cancelled || ev.noteSprite === 'game/notes/default') continue;
      const a = syncAtlas(ev.noteSprite); if (!a) continue;
      const sc = (+ev.noteScale || 0.7) * (sl.data.strumScale || 1);
      const lanes = [];
      for (let i = 0; i < sl.strums.length; i++) {
        const c = NOTE_COLORS[i % 4];
        const t = new Sprite(a); t.addAnim('n', c + '0'); if (!t.has('n')) t.addAnim('n', c);
        t.addAnim('hold', c + ' hold piece'); t.addAnim('end', c === 'purple' ? 'pruple end hold' : c + ' hold end'); if (!t.has('end')) t.addAnim('end', c + ' hold end');
        const fr = (n) => t.anims[n] && t.anims[n].frames[0];
        // A plain picture (no XML) is one frame: the whole image.
        const n = fr('n') || (a.frames.length === 1 ? a.frames[0] : null);
        if (n) lanes[i] = { atlas: a, n, hold: fr('hold'), end: fr('end'), holdAtlas: a, scale: sc, holdScale: sc, smooth: true };
      }
      if (lanes.length) sl.typeSkins[type] = lanes;
    }
  });
}
