// Bikini Horrors web player.
// Plays Codename Engine charts, characters and stages in the browser.
// Assets load from the J3rry121/bikini-horrors-web repo (shrunk copy of the mod).
'use strict';

const BASE = 'https://raw.githubusercontent.com/J3rry121/bikini-horrors-web/main/';
const W = 1280, H = 720;
const SWAG = 160 * 0.7; // note width
const DIRS = ['LEFT', 'DOWN', 'UP', 'RIGHT'];
const NOTE_COLORS = ['purple', 'blue', 'green', 'red'];
const STRUM_NAMES = ['left', 'down', 'up', 'right'];
const KEYS = [['ArrowLeft', 'KeyD', 'KeyA'], ['ArrowDown', 'KeyF', 'KeyS'], ['ArrowUp', 'KeyJ', 'KeyW'], ['ArrowRight', 'KeyK', 'KeyL']];
const RATINGS = [['sick', 45, 350, 1], ['good', 90, 200, 0.75], ['bad', 135, 100, 0.5], ['shit', 166, 50, 0.25]];
const HIT_WINDOW = 166;

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const opts = JSON.parse(localStorage.getItem('bh-opts') || '{}');
const UI_FONT = "'BHFont', 'Arial Black', Arial, sans-serif";
(async () => {
  const base = 'https://raw.githubusercontent.com/J3rry121/bikini-horrors-web/main/fonts/';
  for (const [name, file] of [['KrabbyPatty', 'KrabbyPatty.otf']]) {
    try { const f = new FontFace(name, `url(${base}${file})`); await f.load(); document.fonts.add(f); } catch (e) { /* fall back to the UI font */ }
  }
  document.fonts.load("700 20px 'BHFont'");
})();

// ---------------------------------------------------------------- assets
let FILES = new Set();
const cache = new Map();

function findFile(path, exts) {
  path = String(path).replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  // Look in the mod first, then in the base engine assets.
  for (const root of ['', 'base/']) {
    for (const e of exts || ['']) {
      const p = root + path + e;
      if (FILES.has(p)) return p;
    }
  }
  return null;
}
const findImage = (p) => findFile(p, ['.webp', '.png', '.jpg']);
const url = (p) => BASE + p.split('/').map(encodeURIComponent).join('/');

function once(key, fn) {
  if (!cache.has(key)) cache.set(key, fn().catch((e) => { console.warn(key, e); return null; }));
  return cache.get(key);
}
const fetchText = (p) => once('t:' + p, async () => {
  const r = await fetch(url(p)); if (!r.ok) throw new Error(r.status); return r.text();
});
const fetchJSON = async (p) => { const t = await fetchText(p); return t == null ? null : JSON.parse(t.replace(/^﻿/, '')); };
const loadImg = (p) => once('i:' + p, () => new Promise((res, rej) => {
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => res(im); im.onerror = () => rej(new Error('img ' + p)); im.src = url(p);
}));
const parseXML = (t) => new DOMParser().parseFromString(t.replace(/^﻿/, ''), 'text/xml');

// A sprite sheet: image + Sparrow XML frames. Falls back to a single-frame image.
const loadAtlas = (path) => once('a:' + path, async () => {
  const ip = findImage(path);
  if (!ip) throw new Error('missing image ' + path);
  const xp = findFile(path, ['.xml']);
  const [img, xml] = await Promise.all([loadImg(ip), xp ? fetchText(xp) : null]);
  if (!img) throw new Error('img failed ' + path);
  const frames = [];
  if (xml) {
    // The XML was written for the original PNG; scale if the WebP size differs.
    for (const s of parseXML(xml).getElementsByTagName('SubTexture')) {
      const n = (k, d = 0) => s.hasAttribute(k) ? parseFloat(s.getAttribute(k)) : d;
      const f = { name: s.getAttribute('name'), x: n('x'), y: n('y'), w: n('width'), h: n('height'), rot: s.getAttribute('rotated') === 'true' };
      f.fx = n('frameX'); f.fy = n('frameY');
      f.fw = n('frameWidth', f.rot ? f.h : f.w); f.fh = n('frameHeight', f.rot ? f.w : f.h);
      frames.push(f);
    }
  }
  if (!frames.length) frames.push({ name: '', x: 0, y: 0, w: img.width, h: img.height, fx: 0, fy: 0, fw: img.width, fh: img.height });
  return { img: await shrinkImage(img), frames, k: 1, get kk() { return this.img.width / img.width; } };
});

// Huge sprite sheets (some are over 13000 px wide) make drawing crawl, so shrink them once.
// The frames keep their original numbers; drawing multiplies them by atlas.kk.
async function shrinkImage(img) {
  const max = opts.hq ? 8192 : 4096;
  const big = Math.max(img.width, img.height);
  let out = img;
  try {
    if (big > max) {
      const k = max / big;
      out = await createImageBitmap(img, { resizeWidth: Math.round(img.width * k), resizeHeight: Math.round(img.height * k), resizeQuality: 'high' });
    } else out = await createImageBitmap(img); // decoded once, ready for the GPU
  } catch (e) { out = img; }
  return out;
}

// Frames whose name starts with prefix, sorted by their number (Sparrow style).
function framesByPrefix(atlas, prefix, indices) {
  let list = atlas.frames.filter((f) => f.name.startsWith(prefix) && /^\d*$/.test(f.name.slice(prefix.length).replace(/\.png$/, '')));
  if (!list.length) list = atlas.frames.filter((f) => f.name.startsWith(prefix));
  list = list.slice().sort((a, b) => (parseInt(a.name.slice(prefix.length)) || 0) - (parseInt(b.name.slice(prefix.length)) || 0));
  if (indices) list = indices.map((i) => list[i]).filter(Boolean);
  return list;
}

// ---------------------------------------------------------------- audio
const AC = new (window.AudioContext || window.webkitAudioContext)();
const audioBuf = (p) => once('s:' + p, async () => {
  const r = await fetch(url(p)); if (!r.ok) throw new Error(r.status);
  return AC.decodeAudioData(await r.arrayBuffer());
});
function playSound(path, vol = 1) {
  const p = findFile(path, ['.ogg']); if (!p) return;
  audioBuf(p).then((b) => {
    if (!b) return;
    const s = AC.createBufferSource(), g = AC.createGain(); g.gain.value = vol;
    s.buffer = b; s.connect(g).connect(AC.destination); s.start();
  });
}

// ---------------------------------------------------------------- tweening
const EASES = {
  linear: (t) => t, quad: (t) => t * t, cube: (t) => t * t * t, quart: (t) => t ** 4, quint: (t) => t ** 5,
  sine: (t) => 1 - Math.cos(t * Math.PI / 2), circ: (t) => 1 - Math.sqrt(1 - t * t), expo: (t) => t ? 2 ** (10 * t - 10) : 0,
  back: (t) => 2.70158 * t ** 3 - 1.70158 * t * t, elastic: (t) => t ? -(2 ** (10 * t - 10)) * Math.sin((t * 10 - 10.75) * 2.0944) : 0,
  bounce: (t) => 1 - bounceOut(1 - t), smoothStep: (t) => t * t * (3 - 2 * t), smootherStep: (t) => t ** 3 * (t * (t * 6 - 15) + 10),
};
function bounceOut(t) { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; }
function ease(name = 'linear', type = 'In') {
  const f = EASES[String(name).replace(/(In|Out|InOut)$/, '')] || EASES.linear;
  if (/^(linear|smoothStep|smootherStep)$/.test(name)) return f;
  if (type === 'Out') return (t) => 1 - f(1 - t);
  if (type === 'InOut') return (t) => t < 0.5 ? f(t * 2) / 2 : 1 - f((1 - t) * 2) / 2;
  return f;
}
let tweens = [];
function tween(obj, key, to, ms, easeFn = EASES.linear) {
  tweens = tweens.filter((t) => !(t.obj === obj && t.key === key));
  if (ms <= 0) { obj[key] = to; return; }
  tweens.push({ obj, key, from: obj[key], to, ms, t: 0, ease: easeFn });
}
function updateTweens(dt) {
  tweens = tweens.filter((tw) => {
    tw.t += dt; const k = Math.min(1, tw.t / tw.ms);
    tw.obj[tw.key] = tw.from + (tw.to - tw.from) * tw.ease(k);
    return k < 1;
  });
}

// ---------------------------------------------------------------- sprites
class Sprite {
  constructor(atlas) {
    this.atlas = atlas; this.x = 0; this.y = 0; this.sx = 1; this.sy = 1; this.scrollX = 1; this.scrollY = 1;
    this.alpha = 1; this.visible = true; this.flipX = false; this.angle = 0; this.offX = 0; this.offY = 0;
    this.anims = {}; this.anim = null; this.animTime = 0; this.frame = atlas ? atlas.frames[0] : null; this.finished = true;
    this.smooth = true; this.blend = null;
    this.baseW = this.frame ? this.frame.fw : 0; this.baseH = this.frame ? this.frame.fh : 0;
  }
  addAnim(name, prefix, fps = 24, loop = false, offX = 0, offY = 0, indices = null) {
    if (!this.atlas) return;
    const frames = framesByPrefix(this.atlas, prefix, indices);
    if (frames.length) {
      this.anims[name] = { frames, fps: fps || 24, loop, offX, offY };
      if (!this.anim && Object.keys(this.anims).length === 1) { this.baseW = frames[0].fw; this.baseH = frames[0].fh; }
    }
  }
  has(name) { return !!this.anims[name]; }
  play(name, force = true) {
    const a = this.anims[name]; if (!a) return false;
    if (!force && this.anim === name && !this.finished) return true;
    this.anim = name; this.animTime = 0; this.finished = false; this.frame = a.frames[0];
    return true;
  }
  update(dt) {
    const a = this.anim && this.anims[this.anim]; if (!a) return;
    this.animTime += dt;
    let i = Math.floor(this.animTime / (1000 / a.fps));
    if (i >= a.frames.length) { if (a.loop) i %= a.frames.length; else { i = a.frames.length - 1; this.finished = true; } }
    this.frame = a.frames[i];
  }
  // Draw like HaxeFlixel: scale and rotate around the frame centre, then subtract offsets.
  draw(c, cam) {
    const f = this.frame; if (!this.visible || this.alpha <= 0 || !f || !this.atlas || this.sx === 0 || this.sy === 0) return;
    const a = this.anim && this.anims[this.anim];
    const ox = this.baseW / 2, oy = this.baseH / 2;
    const px = this.x - (cam ? cam.x * this.scrollX : 0) - this.offX - (a ? a.offX : 0) + ox;
    const py = this.y - (cam ? cam.y * this.scrollY : 0) - this.offY - (a ? a.offY : 0) + oy;
    if (cam && cam.view) { // skip sprites that are off screen
      const r = (Math.max(f.fw, this.baseW) + Math.max(f.fh, this.baseH)) * Math.max(Math.abs(this.sx), Math.abs(this.sy));
      const v = cam.view; if (px + r < v.l || px - r > v.r || py + r < v.t || py - r > v.b) return;
    }
    c.save();
    c.globalAlpha *= this.alpha;
    if (this.blend) c.globalCompositeOperation = this.blend;
    c.imageSmoothingEnabled = this.smooth;
    c.translate(px, py);
    if (this.angle) c.rotate(this.angle * Math.PI / 180);
    c.scale(this.sx * (this.flipX ? -1 : 1), this.sy);
    c.translate(-ox, -oy);
    let dx = -f.fx, dy = -f.fy;
    if (this.flipX) dx = f.fw - (f.rot ? f.h : f.w) + f.fx;
    const k = this.atlas.kk;
    if (f.rot) {
      c.translate(dx, dy + f.w); c.rotate(-Math.PI / 2);
      c.drawImage(this.atlas.img, f.x * k, f.y * k, f.w * k, f.h * k, 0, 0, f.w, f.h);
    } else c.drawImage(this.atlas.img, f.x * k, f.y * k, f.w * k, f.h * k, dx, dy, f.w, f.h);
    c.restore();
  }
  // Like FlxSprite.updateHitbox(): keep the top-left corner in place after scaling.
  updateHitbox() { this.offX = -0.5 * (this.baseW * this.sx - this.baseW); this.offY = -0.5 * (this.baseH * this.sy - this.baseH); }
  get width() { return this.baseW * this.sx; }
  get height() { return this.baseH * this.sy; }
}

class Solid {
  constructor(x, y, w, h, color) { Object.assign(this, { x, y, w, h, color, alpha: 1, scrollX: 1, scrollY: 1, visible: true }); }
  update() {}
  draw(c, cam) {
    if (!this.visible) return;
    c.save(); c.globalAlpha *= this.alpha; c.fillStyle = this.color;
    c.fillRect(this.x - cam.x * this.scrollX, this.y - cam.y * this.scrollY, this.w, this.h); c.restore();
  }
}

const num = (el, k, d = 0) => (el && el.hasAttribute(k) && el.getAttribute(k) !== '' ? parseFloat(el.getAttribute(k)) : d);
const bool = (el, k, d = false) => (el && el.hasAttribute(k) ? el.getAttribute(k) === 'true' : d);
const color = (c, d = '#ffffff') => {
  if (c == null || c === '') return d;
  let n;
  if (typeof c === 'number' || /^-?\d+$/.test(c)) n = Number(c) >>> 0; // ARGB int from Haxe
  else if (/^0x[0-9a-f]{8}$/i.test(c)) n = parseInt(c.slice(2), 16) >>> 0;
  else if (/^#[0-9a-f]{8}$/i.test(c)) n = parseInt(c.slice(1), 16) >>> 0;
  else return String(c).replace(/^0x/i, '#');
  if (typeof c === 'number' || /^-?\d+$/.test(c)) { if (n <= 0xffffff && Number(c) >= 0) n = (0xff000000 | n) >>> 0; }
  const a = ((n >>> 24) & 255) / 255;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// ---------------------------------------------------------------- characters
async function charXML(name) {
  const p = findFile('data/characters/' + name, ['.xml']);
  if (!p) return null;
  const t = await fetchText(p); return t && parseXML(t).documentElement;
}
async function loadCharacter(name, isPlayer) {
  let xml = await charXML(name);
  if (!xml) console.warn('no character', name);
  const sprite = (xml && xml.getAttribute('sprite')) || name;
  const atlas = await loadAtlas('images/characters/' + sprite).catch(() => null) || await loadAtlas('images/characters/' + name).catch(() => null);
  const ch = new Sprite(atlas);
  ch.name = name; ch.xml = xml;
  const xmlPlayer = bool(xml, 'isPlayer');
  ch.isPlayer = isPlayer;
  const swap = isPlayer !== xmlPlayer;
  ch.flipX = bool(xml, 'flipX') !== swap;
  ch.sx = ch.sy = num(xml, 'scale', 1);
  ch.smooth = bool(xml, 'antialiasing', true);
  ch.gx = num(xml, 'x'); ch.gy = num(xml, 'y');
  ch.camX = num(xml, 'camx'); ch.camY = num(xml, 'camy');
  ch.holdTime = num(xml, 'holdTime', 4);
  ch.icon = (xml && xml.getAttribute('icon')) || name;
  ch.color = color(xml && xml.getAttribute('color'), isPlayer ? '#66ff33' : '#ff0000');
  if (xml) for (const a of xml.getElementsByTagName('anim')) {
    let n = a.getAttribute('name');
    if (swap) n = n.replace(/LEFT/, '\0').replace(/RIGHT/, 'LEFT').replace('\0', 'RIGHT');
    const ind = a.getAttribute('indices');
    const indices = ind ? ind.split(',').flatMap((s) => { const m = s.trim().split('..').map(Number); return m.length === 2 ? Array.from({ length: m[1] - m[0] + 1 }, (_, i) => m[0] + i) : [m[0]]; }) : null;
    ch.addAnim(n, a.getAttribute('anim') || '', num(a, 'fps', 24), bool(a, 'loop'), num(a, 'x') * (swap ? -1 : 1), num(a, 'y'), indices);
  }
  ch.updateHitbox();
  ch.danceLR = ch.has('danceLeft') && ch.has('danceRight');
  ch.danced = false; ch.singTimer = 0; ch.altSing = false; ch.altIdle = false; ch.lockAnim = 0;
  ch.dance = function () {
    if (this.lockAnim > 0) return;
    const alt = this.altIdle ? '-alt' : '';
    if (this.danceLR) { this.danced = !this.danced; this.play((this.danced ? 'danceRight' : 'danceLeft') + alt) || this.play(this.danced ? 'danceRight' : 'danceLeft'); }
    else this.play('idle' + alt) || this.play('idle');
  };
  ch.sing = function (dir, miss, suffix = '') {
    const base = 'sing' + DIRS[dir];
    const names = miss ? [base + 'miss'] : [base + suffix, base + (this.altSing ? '-alt' : ''), base];
    for (const n of names) if (this.play(n)) break;
    this.singTimer = this.holdTime;
  };
  ch.midpoint = function () { return { x: this.x - this.offX + this.width / 2, y: this.y - this.offY + this.height / 2 }; };
  ch.camPos = function () {
    const m = this.midpoint();
    return { x: m.x + (this.isPlayer ? -100 : 150) + this.camX + (this.stageCamX || 0), y: m.y - 100 + this.camY + (this.stageCamY || 0) };
  };
  ch.place = function (pos) {
    this.pos = pos;
    this.x = pos.x + this.gx; this.y = pos.y + this.gy;
    this.scrollX = pos.scrollX; this.scrollY = pos.scrollY;
    this.stageCamX = pos.camX; this.stageCamY = pos.camY;
    if (pos.scale !== 1) { this.sx *= pos.scale; this.sy *= pos.scale; this.updateHitbox(); }
    if (pos.flip) this.flipX = !this.flipX;
    this.alpha = pos.alpha;
  };
  ch.dance();
  return ch;
}

async function loadIcon(name) {
  for (const p of ['images/icons/' + name, 'images/icons/icon-' + name, 'images/icons/' + name + '/icon', 'images/icons/face', 'images/icons/face/icon']) {
    const f = findImage(p); if (f) return loadImg(f);
  }
  return null;
}

// ---------------------------------------------------------------- stage
const DEFAULT_POS = { dad: [100, 100], boyfriend: [770, 100], girlfriend: [400, 130] };
async function loadStage(name) {
  const st = { zoom: 1.05, items: [], pos: {}, camStart: null };
  const p = name && findFile('data/stages/' + name, ['.xml']);
  const xml = p && parseXML(await fetchText(p)).documentElement;
  for (const k in DEFAULT_POS) st.pos[k] = { x: DEFAULT_POS[k][0], y: DEFAULT_POS[k][1], scrollX: 1, scrollY: 1, camX: 0, camY: 0, scale: 1, flip: false, alpha: 1, order: 0 };
  if (!xml) { st.charOrder = ['girlfriend', 'dad', 'boyfriend']; return st; }
  st.zoom = num(xml, 'zoom', 1.05);
  if (xml.hasAttribute('startCamPosX')) st.camStart = { x: num(xml, 'startCamPosX'), y: num(xml, 'startCamPosY') };
  let folder = xml.getAttribute('folder') || '';
  if (folder && !folder.endsWith('/')) folder += '/';
  const jobs = [];
  st.charOrder = [];
  const walk = (el) => {
    for (const n of el.children) {
      const tag = n.tagName;
      if (tag === 'sprite' || tag === 'spr') {
        const name = n.getAttribute('sprite') || n.getAttribute('name');
        const item = { kind: 'sprite', el: n };
        st.items.push(item);
        jobs.push(loadAtlas('images/' + folder + name).catch(() => loadAtlas('images/' + name)).then((atlas) => { if (atlas) item.obj = stageSprite(atlas, n); }).catch(() => {}));
      } else if (tag === 'solid' || tag === 'box') {
        const s = new Solid(num(n, 'x'), num(n, 'y'), num(n, 'width', 100), num(n, 'height', 100), color(n.getAttribute('color'), '#000000'));
        s.alpha = num(n, 'alpha', 1); const sc = num(n, 'scroll', 1); s.scrollX = num(n, 'scrollx', sc); s.scrollY = num(n, 'scrolly', sc);
        st.items.push({ kind: 'sprite', obj: s, el: n });
      } else if (/^(boyfriend|bf|dad|opponent|girlfriend|gf|char)$/.test(tag)) {
        const key = { bf: 'boyfriend', gf: 'girlfriend', opponent: 'dad' }[tag] || (tag === 'char' ? n.getAttribute('name') : tag);
        const d = DEFAULT_POS[key] || [0, 0];
        const sc = num(n, 'scroll', 1);
        st.pos[key] = { x: num(n, 'x', d[0]), y: num(n, 'y', d[1]), scrollX: num(n, 'scrollx', sc), scrollY: num(n, 'scrolly', sc),
          camX: num(n, 'camxoffset'), camY: num(n, 'camyoffset'), scale: num(n, 'scale', 1), flip: bool(n, 'flip') || bool(n, 'flipX'), alpha: num(n, 'alpha', 1) };
        st.items.push({ kind: 'chars', key });
        st.charOrder.push(key);
      } else if (tag === 'group' || tag === 'high-memory' || tag === 'low-memory') walk(n);
    }
  };
  walk(xml);
  await Promise.all(jobs);
  for (const k of ['girlfriend', 'dad', 'boyfriend']) if (!st.charOrder.includes(k)) { st.items.push({ kind: 'chars', key: k }); st.charOrder.push(k); }
  return st;
}
function stageSprite(atlas, n) {
  const s = new Sprite(atlas);
  s.x = num(n, 'x'); s.y = num(n, 'y');
  const sc = num(n, 'scroll', 1); s.scrollX = num(n, 'scrollx', sc); s.scrollY = num(n, 'scrolly', sc);
  const scale = num(n, 'scale', 1); s.sx = num(n, 'scalex', scale); s.sy = num(n, 'scaley', scale);
  s.alpha = num(n, 'alpha', 1); s.angle = num(n, 'angle'); s.flipX = bool(n, 'flipX');
  s.smooth = bool(n, 'antialiasing', true);
  const blend = n.getAttribute('blend'); if (blend) s.blend = { add: 'lighter', multiply: 'multiply', screen: 'screen' }[blend] || null;
  s.name = n.getAttribute('name');
  s.type = n.getAttribute('type') || 'none';
  s.beatInterval = num(n, 'beatInterval', 2);
  for (const a of n.getElementsByTagName('anim')) {
    const ind = a.getAttribute('indices');
    s.addAnim(a.getAttribute('name'), a.getAttribute('anim') || '', num(a, 'fps', 24), bool(a, 'loop', s.type === 'loop'), num(a, 'x'), num(a, 'y'), ind ? ind.split(',').map(Number) : null);
  }
  const first = Object.keys(s.anims)[0];
  if (first) { s.idleAnim = first; s.play(first); }
  else if (atlas.frames.length > 1 && s.type !== 'none') { s.addAnim('idle', '', 24, s.type === 'loop'); s.idleAnim = 'idle'; s.play('idle'); }
  if (bool(n, 'updateHitbox')) s.updateHitbox();
  return s;
}

// ---------------------------------------------------------------- conductor
class Conductor {
  constructor(bpm) { this.changes = [{ time: 0, beat: 0, bpm }]; }
  addChange(time, bpm) {
    const last = this.changes[this.changes.length - 1];
    if (time < last.time) return;
    this.changes.push({ time, beat: last.beat + (time - last.time) / (60000 / last.bpm), bpm });
  }
  at(time) { let c = this.changes[0]; for (const x of this.changes) if (x.time <= time) c = x; return c; }
  beat(time) { const c = this.at(time); return c.beat + (time - c.time) / (60000 / c.bpm); }
  crochet(time) { return 60000 / this.at(time).bpm; }
}

// ---------------------------------------------------------------- game state
let SONGS = [];
let G = null; // current song state
let lastFrame = performance.now(), fpsCount = 0, fpsAt = 0;

async function boot() {
  $('loadText').textContent = 'Loading song list…';
  $('loading').classList.remove('hidden'); $('menu').classList.add('hidden');
  try {
    const [files, songs] = await Promise.all([
      fetch(BASE + 'manifest.json').then((r) => r.json()),
      fetch(BASE + 'songs.json').then((r) => r.json()),
    ]);
    FILES = new Set(files); SONGS = songs;
  } catch (e) {
    $('loadText').textContent = 'Could not load the game files. Check your connection and reload.'; return;
  }
  $('loading').classList.add('hidden');
  buildMenu();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- menu
let menuSel = 0;
function buildMenu() {
  document.querySelectorAll('.opt').forEach((b) => {
    const k = b.dataset.opt; b.classList.toggle('on', !!opts[k]);
    b.onclick = () => { opts[k] = !opts[k]; b.classList.toggle('on', opts[k]); saveOpts(); if (k === 'hq') cache.clear(); };
  });
  $('optOffset').value = opts.offset || 0; $('optOffset').onchange = () => { opts.offset = +$('optOffset').value || 0; saveOpts(); };
  $('search').oninput = () => { menuSel = 0; renderSongs(); };
  $('playBtn').onclick = () => playSelected();
  const last = SONGS.findIndex((s) => s.id === opts.last); if (last >= 0) menuSel = last;
  renderSongs();
  showMenu();
}
const saveOpts = () => localStorage.setItem('bh-opts', JSON.stringify(opts));
function visibleSongs() {
  const q = $('search').value.trim().toLowerCase();
  return SONGS.filter((s) => !q || s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
}
const coverFor = (s) => findImage('images/menus/covers/' + s.id.toLowerCase()) || findImage('images/menus/covers/' + s.name.toLowerCase().replace(/ /g, '-')) || findImage('images/menus/covers/default');
function renderSongs() {
  const list = visibleSongs();
  menuSel = Math.max(0, Math.min(menuSel, list.length - 1));
  const ul = $('songs'); ul.innerHTML = '';
  list.forEach((s, i) => {
    const li = document.createElement('li');
    li.textContent = s.name;
    if (i === menuSel) li.className = 'sel';
    li.onclick = () => { if (menuSel === i) playSelected(); else { menuSel = i; renderSongs(); } };
    ul.appendChild(li);
  });
  const sel = ul.children[menuSel]; if (sel) sel.scrollIntoView({ block: 'nearest' });
  updateSongCard(list[menuSel]);
}
function updateSongCard(s) {
  if (!s) { $('songTitle').textContent = 'No songs found'; $('songInfo').textContent = ''; return; }
  const c = coverFor(s);
  if (c) { $('cover').src = url(c); $('menuBg').style.backgroundImage = `url("${url(c)}")`; }
  $('songTitle').textContent = s.name;
  const diff = s.charts.includes('hard') ? 'hard' : s.charts[0];
  $('songInfo').textContent = [s.bpm ? s.bpm + ' BPM' : '', diff.toUpperCase()].filter(Boolean).join(' · ');
  const col = s.color && s.color !== '#FFFFFF' ? s.color : '#ffe14d';
  document.querySelector('.menu').style.setProperty('--c', col);
}
function playSelected() {
  const s = visibleSongs()[menuSel]; if (!s) return;
  opts.last = s.id; saveOpts();
  startSong(s, s.charts.includes('hard') ? 'hard' : s.charts[0]);
}
function showMenu() {
  stopSong();
  for (const id of ['pause', 'over', 'loading']) $(id).classList.add('hidden');
  $('menu').classList.remove('hidden');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- loading a song
async function startSong(song, diff) {
  AC.resume();
  stopSong();
  $('menu').classList.add('hidden'); $('loading').classList.remove('hidden');
  const setProg = (t, f) => { $('loadText').textContent = t; $('loadBar').style.width = Math.round(f * 100) + '%'; };
  setProg('Loading chart…', 0.02);
  const dir = 'songs/' + song.id + '/';
  const chart = await fetchJSON(dir + 'charts/' + diff + '.json');
  if (!chart) { setProg('This chart could not be loaded.', 0); setTimeout(showMenu, 2000); return; }
  const meta = (await fetchJSON(findFile(dir + 'meta', ['.json']) || dir + 'meta.json')) || {};
  const extra = FILES.has(dir + 'events.json') ? await fetchJSON(dir + 'events.json') : null;
  let events = (chart.events || []).concat((extra && extra.events) || []);
  if (FILES.has(dir + 'charts/events.json')) { const e2 = await fetchJSON(dir + 'charts/events.json'); if (e2 && e2.events) events = events.concat(e2.events); }
  events.sort((a, b) => a.time - b.time);

  // Count what needs loading, so the bar moves.
  let done = 0, total = 1;
  const track = (p) => { total++; return Promise.resolve(p).finally(() => { done++; setProg('Loading ' + song.name + '…', 0.05 + 0.95 * done / total); }); };

  const g = {
    song, diff, chart, meta, events, evIndex: 0,
    conductor: new Conductor(meta.bpm || chart.bpm || 100),
    speed: chart.scrollSpeed || 2, strumLines: [], chars: {}, charCache: {},
    camGame: { x: 0, y: 0, zoom: 1, targetZoom: 1, defaultZoom: 1, follow: { x: 0, y: 0 }, lerp: 0.04, alpha: 1, angle: 0 },
    camHUD: { zoom: 1, defaultZoom: 1, alpha: 1, angle: 0 },
    bopEvery: 4, bopStrength: 1, health: 1, score: 0, misses: 0, combo: 0, hits: 0, accSum: 0,
    popups: [], flashes: [], bars: { size: 0 }, cover: { alpha: 0, color: '#000' },
    lyric: { lines: [], color: '#ffffff', border: '#000000', size: 34, x: 0, y: 50, history: true, font: 'KrabbyPatty' },
    state: 'loading', songPos: -5000, lastBeat: -99, lastStep: -99, keys: [false, false, false, false],
  };
  for (const e of events) if (e.name === 'BPM Change') g.conductor.addChange(e.time, +e.params[0]);

  // Stage, characters (including ones swapped in later), note skin, HUD bits, audio.
  const stageP = track(loadStage(chart.stage));
  const charJobs = [];
  chart.strumLines.forEach((sl, i) => {
    const isPlayer = sl.type === 1 || sl.position === 'boyfriend';
    g.strumLines[i] = { data: sl, isPlayer, chars: [] };
    for (const c of sl.characters || []) charJobs.push(track(loadCharacter(c, isPlayer)).then((ch) => { g.strumLines[i].chars.push(ch); }));
  });
  const swaps = new Set();
  for (const e of events) if (e.name === 'Change Character') swaps.add(e.params[0] + '|' + e.params[1]);
  for (const s of swaps) {
    const [i, name] = s.split('|'); const sl = chart.strumLines[+i]; if (!sl) continue;
    charJobs.push(track(loadCharacter(name, sl.type === 1 || sl.position === 'boyfriend')).then((ch) => { g.charCache[s] = ch; }));
  }
  const skinP = track(loadAtlas('images/game/notes/default'));
  const ratingP = Promise.all(['sick', 'good', 'bad', 'shit', ...Array.from({ length: 10 }, (_, i) => 'num' + i)].map((n) => {
    const p = findImage('images/game/score/' + n); return p ? track(loadImg(p)).then((im) => [n, im]) : null;
  }));
  const countP = Promise.all(['ready', 'set', 'go'].map((n) => { const p = findImage('images/game/' + n); return p ? track(loadImg(p)) : null; }));
  const inst = findFile(dir + 'song/Inst', ['.ogg']);
  const voiceFiles = new Set();
  for (const sl of chart.strumLines) { const v = findFile(dir + 'song/Voices' + (sl.vocalsSuffix || ''), ['.ogg']); if (v) voiceFiles.add(v); }
  if (!voiceFiles.size) { const v = findFile(dir + 'song/Voices', ['.ogg']); if (v) voiceFiles.add(v); }
  const instP = inst ? track(audioBuf(inst)) : null;
  const voiceP = Promise.all([...voiceFiles].map((v) => track(audioBuf(v))));
  for (const f of ['intro3', 'intro2', 'intro1', 'introGo', 'missnote1', 'missnote2', 'missnote3']) { const p = findFile('sounds/' + f, ['.ogg']); if (p) track(audioBuf(p)); }
  done = 0; total--; // remove the starting 1

  const [stage] = await Promise.all([stageP, ...charJobs]);
  g.stage = stage;
  g.skin = await skinP;
  g.ratingImgs = Object.fromEntries((await ratingP).filter(Boolean));
  g.countImgs = await countP;
  g.inst = await instP; g.voices = (await voiceP).filter(Boolean);
  if (!g.inst) { setProg('The song audio could not be loaded.', 0); setTimeout(showMenu, 2500); return; }

  // Place characters on the stage.
  g.strumLines.forEach((sl) => {
    const key = sl.data.position || (sl.isPlayer ? 'boyfriend' : 'dad');
    const pos = stage.pos[key] || stage.pos[sl.isPlayer ? 'boyfriend' : 'dad'];
    sl.posKey = stage.pos[key] ? key : (sl.isPlayer ? 'boyfriend' : 'dad');
    sl.chars.forEach((ch) => ch.place(pos));
  });
  for (const k in g.charCache) { const [i] = k.split('|'); const sl = g.strumLines[+i]; if (sl) g.charCache[k].place(stage.pos[sl.posKey]); }
  g.icons = {};
  for (const sl of g.strumLines) for (const ch of sl.chars) g.icons[ch.icon] = await loadIcon(ch.icon);
  for (const k in g.charCache) g.icons[g.charCache[k].icon] = await loadIcon(g.charCache[k].icon);

  buildStrums(g);
  g.camGame.defaultZoom = g.camGame.zoom = stage.zoom;
  const firstCam = events.find((e) => e.name === 'Camera Movement');
  focusStrumLine(g, firstCam ? +firstCam.params[0] : 0);
  if (stage.camStart) g.camGame.follow = { ...stage.camStart };
  g.camGame.x = g.camGame.follow.x - W / 2; g.camGame.y = g.camGame.follow.y - H / 2;

  G = g;
  $('loading').classList.add('hidden');
  $('touch').classList.toggle('hidden', !('ontouchstart' in window));
  beginCountdown();
}

function buildStrums(g) {
  const playerIdx = g.strumLines.findIndex((s) => s.isPlayer && s.data.visible !== false);
  g.playerLine = playerIdx >= 0 ? playerIdx : g.strumLines.findIndex((s) => s.isPlayer);
  g.strumLines.forEach((sl, li) => {
    const d = sl.data, scale = d.strumScale || 1, spacing = d.strumSpacing || 1, keys = d.keyCount || 4;
    const cx = (d.strumLinePos != null ? d.strumLinePos : (sl.isPlayer ? 0.75 : 0.25)) * W;
    const yPos = d.strumPos ? d.strumPos[1] : 50;
    sl.visible = d.visible !== false;
    sl.cpu = li !== g.playerLine || opts.bot;
    sl.strums = [];
    for (let i = 0; i < keys; i++) {
      const s = new Sprite(g.skin);
      const dir = STRUM_NAMES[i % 4];
      s.addAnim('static', 'arrow' + DIRS[i % 4]); s.addAnim('pressed', dir + ' press'); s.addAnim('confirm', dir + ' confirm');
      s.sx = s.sy = 0.7 * scale; s.updateHitbox();
      s.x = cx - (SWAG * scale * spacing * keys) / 2 + i * SWAG * scale * spacing;
      s.y = opts.down ? H - 150 - yPos + 50 : yPos;
      s.play('static');
      s.resetAt = 0;
      sl.strums.push(s);
    }
    sl.notes = (d.notes || []).map((n) => ({ time: n.time, lane: n.id % keys, len: n.sLen || 0, type: (g.chart.noteTypes || [])[n.type - 1] || '', hit: false, missed: false, holdDone: 0, holding: false }))
      .sort((a, b) => a.time - b.time);
    sl.nextNote = 0;
  });
}

// ---------------------------------------------------------------- playback
let srcNodes = [];
function beginCountdown() {
  const g = G; const cr = g.conductor.crochet(0);
  g.state = 'countdown';
  g.startAt = performance.now() + cr * 5;
  g.countStep = -1;
}
function startAudio(fromMs) {
  stopAudio();
  const g = G;
  const t0 = AC.currentTime + 0.05;
  g.audioStart = t0 - fromMs / 1000;
  const mk = (buf, gain) => {
    const s = AC.createBufferSource(); s.buffer = buf; s.connect(gain); s.start(t0, Math.max(0, fromMs / 1000)); return s;
  };
  g.instGain = g.instGain || AC.createGain(); g.instGain.connect(AC.destination);
  g.voiceGain = g.voiceGain || AC.createGain(); g.voiceGain.connect(AC.destination);
  srcNodes = [mk(g.inst, g.instGain), ...g.voices.map((v) => mk(v, g.voiceGain))];
  srcNodes[0].onended = () => { if (G === g && g.state === 'playing' && songTime() >= g.inst.duration * 1000 - 100) endSong(true); };
}
function stopAudio() { for (const s of srcNodes) { try { s.onended = null; s.stop(); } catch (e) { /* already stopped */ } } srcNodes = []; }
function songTime() { return (AC.currentTime - G.audioStart) * 1000 - (opts.offset || 0); }
function stopSong() { stopAudio(); tweens = []; G = null; hideVideo(); $('touch').classList.add('hidden'); }

function pauseGame() {
  if (!G || G.state !== 'playing') return;
  G.state = 'paused'; G.pausedAt = songTime(); stopAudio();
  $('pause').classList.remove('hidden');
  const v = $('video'); if (!v.paused) { v.pause(); G.videoPaused = true; }
}
function resumeGame() {
  if (!G || G.state !== 'paused') return;
  $('pause').classList.add('hidden');
  startAudio(G.pausedAt + (opts.offset || 0)); G.state = 'playing';
  if (G.videoPaused) { $('video').play(); G.videoPaused = false; }
}
function restartSong() { const g = G; if (g) startSong(g.song, g.diff); }
function endSong(won) {
  const g = G; if (!g) return;
  g.state = 'over'; stopAudio(); hideVideo();
  $('overTitle').textContent = won ? 'Song cleared!' : 'Game over';
  const acc = g.hits ? (g.accSum / (g.hits + g.misses) * 100).toFixed(2) : '0.00';
  $('overStats').textContent = `Score ${g.score} · Misses ${g.misses} · Accuracy ${acc}%`;
  $('over').classList.remove('hidden');
}

// ---------------------------------------------------------------- input
const keyLane = (code) => KEYS.findIndex((k) => k.includes(code));
document.addEventListener('keydown', (e) => {
  if (!G) {
    if ($('menu').classList.contains('hidden')) return;
    const list = visibleSongs();
    if (e.key === 'ArrowDown') { menuSel = (menuSel + 1) % list.length; renderSongs(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { menuSel = (menuSel - 1 + list.length) % list.length; renderSongs(); e.preventDefault(); }
    else if (e.key === 'Enter') playSelected();
    else if (e.key.length === 1 && document.activeElement !== $('search')) $('search').focus();
    return;
  }
  if (e.key === 'Escape' || e.key === 'Enter' && G.state === 'playing') { if (G.state === 'playing') pauseGame(); else if (G.state === 'paused') resumeGame(); e.preventDefault(); return; }
  if (e.key === 'Enter' && G.state === 'paused') { resumeGame(); return; }
  if (e.key === 'r' && G.state === 'playing' && e.ctrlKey === false) { G.health = 0; return; }
  const lane = keyLane(e.code);
  if (lane < 0 || e.repeat) return;
  e.preventDefault();
  press(lane);
});
document.addEventListener('keyup', (e) => { const lane = keyLane(e.code); if (lane >= 0 && G) release(lane); });
document.querySelectorAll('#touch div').forEach((d, i) => {
  d.addEventListener('touchstart', (e) => { e.preventDefault(); press(i); });
  d.addEventListener('touchend', (e) => { e.preventDefault(); release(i); });
});
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
  const a = b.dataset.act;
  if (a === 'resume') resumeGame(); else if (a === 'restart') restartSong(); else showMenu();
}));
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

function press(lane) {
  const g = G; if (!g || g.state !== 'playing') return;
  const sl = g.strumLines[g.playerLine]; if (!sl || sl.cpu) return;
  g.keys[lane] = true;
  const t = songTime();
  let best = null;
  for (let i = sl.nextNote; i < sl.notes.length; i++) {
    const n = sl.notes[i];
    if (n.time - t > HIT_WINDOW) break;
    if (n.hit || n.missed || n.lane !== lane || n.type === 'InvisNote') continue;
    if (Math.abs(n.time - t) <= HIT_WINDOW) { best = n; break; }
  }
  const strum = sl.strums[lane];
  if (best) hitNote(g, sl, best, t);
  else { strum.play('pressed'); }
}
function release(lane) {
  const g = G; if (!g) return;
  g.keys[lane] = false;
  const sl = g.strumLines[g.playerLine]; if (!sl || sl.cpu) return;
  sl.strums[lane].play('static');
  for (const n of sl.notes) if (n.holding && n.lane === lane) {
    n.holding = false;
    if (songTime() < n.time + n.len - 120) { n.droppedHold = true; missNote(g, sl, n, true); }
  }
}

function hitNote(g, sl, n, t) {
  n.hit = true;
  const strum = sl.strums[n.lane];
  strum.play('confirm'); strum.resetAt = sl.cpu ? t + 150 + n.len : Infinity;
  if (n.len > 0) n.holding = true;
  const noAnim = /no ?anim/i.test(n.type);
  if (!noAnim) {
    const alt = /alt/i.test(n.type) ? '-alt' : '';
    let targets = sl.chars;
    if (/EverybodySings|BothSing/i.test(n.type)) targets = g.strumLines.flatMap((s) => s.chars);
    for (const ch of targets) if (ch.lockAnim <= 0) ch.sing(n.lane, false, alt);
  }
  if (g.voiceGain) g.voiceGain.gain.value = 1;
  if (!sl.cpu) {
    const diff = Math.abs(n.time - t);
    const r = opts.bot ? RATINGS[0] : RATINGS.find((x) => diff <= x[1]) || RATINGS[3];
    g.score += r[2]; g.combo++; g.hits++; g.accSum += r[3];
    g.health = Math.min(2, g.health + 0.023);
    g.popups.push({ img: g.ratingImgs[r[0]], combo: g.combo, t: 0 });
    if (g.popups.length > 6) g.popups.shift();
  } else if (sl.isPlayer === false && g.drain) {
    g.health = Math.max(g.drain.min, g.health - g.drain.amount);
  }
}
function missNote(g, sl, n, fromHold) {
  if (!fromHold) n.missed = true;
  if (sl.cpu) return;
  g.misses++; g.combo = 0; g.score -= 10;
  g.health -= fromHold ? 0.03 : 0.0475;
  if (g.voiceGain) g.voiceGain.gain.value = 0;
  for (const ch of sl.chars) ch.sing(n.lane, true);
  playSound('sounds/missnote' + (1 + Math.floor(Math.random() * 3)), 0.3);
}

// ---------------------------------------------------------------- events
function strumChars(g, i) { const sl = g.strumLines[+i]; return sl ? sl.chars : []; }
function focusStrumLine(g, i) {
  const chars = strumChars(g, i); if (!chars.length) return;
  let x = 0, y = 0; for (const c of chars) { const p = c.camPos(); x += p.x; y += p.y; }
  g.camGame.follow = { x: x / chars.length, y: y / chars.length };
  g.camLock = null;
}
const camOf = (g, name) => (name === 'camHUD' ? g.camHUD : g.camGame);
function steps(g, n) { return (+n || 0) * g.conductor.crochet(g.songPos) / 4; }

function runEvent(g, e) {
  const p = e.params || [];
  switch (e.name) {
    case 'Camera Movement': if (!g.camLock) focusStrumLine(g, p[0]); break;
    case 'Camera Position':
      if (p[6] === true || p[6] === 'true') { g.camLock = null; break; }
      g.camGame.follow = { x: +p[0], y: +p[1] }; g.camLock = true;
      if (p[2] === false || p[2] === 'false') { g.camGame.x = +p[0] - W / 2; g.camGame.y = +p[1] - H / 2; }
      break;
    case 'Set Default Cam Zoom': camOf(g, p[1]).defaultZoom = +p[0]; break;
    case 'Add Camera Zoom': camOf(g, p[1]).zoom += +p[0]; break;
    case 'Camera Bop': g.camGame.zoom += 0.015 * (+p[0] || 1) * 2; g.camHUD.zoom += 0.03 * (+p[0] || 1); break;
    case 'Camera Zoom': {
      const cam = camOf(g, p[2]);
      const target = p[6] === 'stage' ? g.stage.zoom * +p[1] : +p[1];
      if (p[0] === true || p[0] === 'true') { g.zoomTween = cam; tween(cam, 'defaultZoom', target, steps(g, p[3]), ease(p[4], p[5])); }
      else cam.defaultZoom = target;
      break;
    }
    case 'Camera Modulo Change': g.bopEvery = +p[0] || 4; g.bopStrength = p[1] == null ? 1 : +p[1]; break;
    case 'CameraSpeed': g.camGame.lerp = Math.max(0.001, parseFloat(p[0]) || 0.04); break;
    case 'Camera Flash': g.flashes.push({ color: color(p[1]), dur: steps(g, p[2]) || 500, t: 0, reverse: p[0] === true || p[0] === 'true', hud: p[3] === 'camHUD' }); break;
    case 'Play Animation': for (const ch of strumChars(g, p[0])) if (ch.play(p[1], p[2] !== false)) { ch.singTimer = ch.holdTime; ch.lockAnim = p[3] === 'LOCK' ? 1 : 0; } break;
    case 'Change Character': {
      const sl = g.strumLines[+p[0]]; const ch = g.charCache[p[0] + '|' + p[1]];
      if (sl && ch) { ch.dance(); sl.chars = [ch]; }
      break;
    }
    case 'BPM Change': break; // handled up front by the conductor
    case 'Scroll Speed Change':
      if (p[0] === true || p[0] === 'true') tween(g, 'speed', +p[1], steps(g, p[2]), ease(p[3], p[4])); else g.speed = +p[1];
      break;
    case 'Alt Animation Toggle': for (const ch of strumChars(g, p[2])) { ch.altSing = p[0] === true || p[0] === 'true'; ch.altIdle = p[1] === true || p[1] === 'true'; } break;
    case 'Change HUD Alpha':
      if (p[0] === true || p[0] === 'true') tween(g.camHUD, 'alpha', +p[1], steps(g, p[2]), ease(p[3], p[4])); else g.camHUD.alpha = +p[1];
      break;
    case 'Cinematic Bars':
      if (p[0] === true || p[0] === 'true') tween(g.bars, 'size', +p[1], steps(g, p[2]), ease(p[3], p[4])); else g.bars.size = +p[1];
      break;
    case 'Screen Coverer':
      g.cover.color = color(p[1], '#000000');
      if (p[0] === true || p[0] === 'true') tween(g.cover, 'alpha', +p[2], steps(g, p[3]), ease(p[4], p[5])); else g.cover.alpha = +p[2];
      break;
    case 'Lyrics': case 'Subtitles': lyricEvent(g, p); break;
    case 'HealthDrain': g.drain = (p[0] === true || p[0] === 'true') ? { amount: +p[1] || 0.01, min: +p[2] || 0.1 } : null; break;
    case 'VideoSprite': playVideo(String(p[0])); break;
    case 'HideGf': for (const sl of g.strumLines) if (sl.posKey === 'girlfriend') for (const c of sl.chars) c.visible = !(p[0] === true || p[0] === 'true'); break;
    default: break; // effects that need the song's own scripts (shaders etc.) come later
  }
}

// Lyrics work like the mod's Lyrics.hx: new lines appear at the bottom, old ones drift up and fade.
function lyricEvent(g, p) {
  const L = g.lyric;
  switch (String(p[0])) {
    case 'Add Text':
      for (const l of L.lines) if (L.history) { tween(l, 'y', l.y - L.size, 300, ease('cube', 'Out')); tween(l, 'alpha', Math.max(0, l.alpha - 0.7), 300, ease('cube', 'Out')); } else l.alpha = 0;
      L.lines = L.lines.filter((l) => l.alpha > 0.05 || tweens.some((t) => t.obj === l));
      L.lines.push({ text: String(p[1] == null ? '' : p[1]), y: 500 + L.y, x: L.x, alpha: 1, color: L.color, border: L.border, size: L.size, font: L.font });
      break;
    case 'Force remove all text': for (const l of L.lines) tween(l, 'alpha', 0, 300, ease('cube', 'Out')); break;
    case 'Set Color': L.color = color(p[2]); break;
    case 'Set Border Color': L.border = color(p[2], '#000000'); break;
    case 'Set Size': L.size = parseFloat(p[1]) || 34; break;
    case 'Set Font': L.font = String(p[1] || 'KrabbyPatty').replace(/\.(ttf|otf)$/, ''); break;
    case 'Enable text history (On, Off)': L.history = p[3] === true || p[3] === 'true'; break;
    case 'Change text offset': { const [x, y] = String(p[1]).split(','); L.x = parseInt(x) || 0; L.y = parseInt(y) || 0; break; }
    default: break;
  }
}
function drawLyrics(g) {
  const L = g.lyric; if (!L.lines.length) return;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
  for (const l of L.lines) {
    if (l.alpha <= 0.01 || !l.text) continue;
    ctx.globalAlpha = Math.min(1, l.alpha);
    ctx.font = `${l.size}px '${l.font}', ${UI_FONT}`;
    ctx.lineWidth = 5; ctx.strokeStyle = l.border; ctx.fillStyle = l.color;
    const lines = wrapText(l.text, W - 120);
    lines.forEach((t, i) => { const y = l.y + i * l.size * 1.1; ctx.strokeText(t, W / 2 + l.x, y); ctx.fillText(t, W / 2 + l.x, y); });
  }
  ctx.restore();
}
function wrapText(text, maxW) {
  const out = []; let line = '';
  for (const w of String(text).split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  out.push(line); return out;
}
// Videos are drawn into the game canvas, so they always fit the game screen.
function drawVideo() {
  const v = $('video');
  if (!v.src || v.readyState < 2 || !v.videoWidth) return;
  const k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
  ctx.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
}

function playVideo(name) {
  const p = findFile('videos/' + name, ['.mp4']) || findFile('videos/' + name.replace(/\.mp4$/, ''), ['.mp4']);
  if (!p) return;
  const v = $('video'); v.src = url(p); v.muted = false;
  v.onended = hideVideo; v.play().catch(() => { v.muted = true; v.play().catch(hideVideo); });
}
function hideVideo() { const v = $('video'); v.pause(); v.removeAttribute('src'); v.load(); }

// ---------------------------------------------------------------- main loop
function frame(now) {
  const dt = Math.min(100, now - lastFrame); lastFrame = now;
  fpsCount++; if (now - fpsAt > 1000) { if (G && location.hash.includes('fps')) $('fps').textContent = fpsCount + ' FPS'; fpsCount = 0; fpsAt = now; }
  requestAnimationFrame(frame);
  if (!G) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const g = G;
  if (g.state === 'countdown') {
    const left = g.startAt - now;
    const cr = g.conductor.crochet(0);
    g.songPos = -left + 0;
    const step = 4 - Math.ceil(left / cr);
    if (step !== g.countStep && step >= 0 && step <= 3) {
      g.countStep = step;
      playSound('sounds/' + ['intro3', 'intro2', 'intro1', 'introGo'][step], 0.6);
      if (step > 0 && g.countImgs[step - 1]) g.countPop = { img: g.countImgs[step - 1], t: 0 };
      beatHit(g, step - 4);
    }
    if (left <= 0) { startAudio(0); g.state = 'playing'; }
  }
  if (g.state === 'playing') g.songPos = songTime();
  try {
    if (g.state === 'playing' || g.state === 'countdown') update(g, dt);
    render(g, dt);
  } catch (e) { showError(e); }
}
// If something breaks, say so on screen instead of leaving it black.
let errShown = 0;
function showError(e) {
  console.error(e);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#fff'; ctx.font = `700 18px ${UI_FONT}`; ctx.textAlign = 'left';
  ctx.fillText('Error: ' + (e && e.message || e), 20, 30);
  if (errShown++ < 3) $('fps').textContent = 'Error: ' + (e && e.message || e);
}
window.addEventListener('error', (e) => showError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showError(e.reason));

function beatHit(g, beat) {
  for (const sl of g.strumLines) for (const ch of sl.chars) {
    const interval = ch.danceLR ? 1 : 2;
    if (beat % interval === 0 && ch.singTimer <= 0 && (!ch.anim || !ch.anim.startsWith('sing') || ch.finished)) {
      if (ch.lockAnim > 0 && ch.finished) ch.lockAnim = 0;
      ch.dance();
    }
  }
  for (const it of g.stage.items) {
    const s = it.obj; if (!s || !s.idleAnim) continue;
    if ((s.type === 'beat' || s.type === 'onbeat') && beat % (s.beatInterval || 1) === 0) s.play(s.idleAnim, true);
  }
  if (g.state === 'playing' && g.bopEvery > 0 && beat % g.bopEvery === 0 && g.camGame.zoom < 1.35 * g.camGame.defaultZoom) {
    g.camGame.zoom += 0.015 * g.bopStrength; g.camHUD.zoom += 0.03 * g.bopStrength;
  }
}

function update(g, dt) {
  updateTweens(dt);
  const t = g.songPos;
  // Beats and events.
  const beat = Math.floor(g.conductor.beat(t));
  if (beat !== g.lastBeat && g.state === 'playing') { g.lastBeat = beat; beatHit(g, beat); }
  while (g.evIndex < g.events.length && g.events[g.evIndex].time <= t) runEvent(g, g.events[g.evIndex++]);

  // Notes.
  const crochet = g.conductor.crochet(t);
  for (const sl of g.strumLines) {
    for (let i = sl.nextNote; i < sl.notes.length; i++) {
      const n = sl.notes[i];
      if (n.time > t + 50) break;
      if (sl.cpu) {
        if (!n.hit && !n.missed && n.time <= t && n.type !== 'InvisNote' && !/Ghost|Horror|Shoot/i.test(n.type)) hitNote(g, sl, n, t);
        else if (!n.hit && n.time < t - HIT_WINDOW) n.missed = true;
      } else if (!n.hit && !n.missed && n.time < t - HIT_WINDOW) {
        if (/Ghost|Horror|InvisNote/i.test(n.type)) n.missed = true; else missNote(g, sl, n);
      }
      if (n.holding) {
        if (t >= n.time + n.len) n.holding = false;
        else {
          for (const ch of (/EverybodySings|BothSing/i.test(n.type) ? g.strumLines.flatMap((s) => s.chars) : sl.chars)) ch.singTimer = ch.holdTime;
          if (!sl.cpu) g.health = Math.min(2, g.health + 0.0015 * dt / 16);
          sl.strums[n.lane].play('confirm', false);
        }
      }
    }
    while (sl.nextNote < sl.notes.length) {
      const n = sl.notes[sl.nextNote];
      if ((n.hit || n.missed) && !n.holding && t > n.time + n.len + 200) sl.nextNote++; else break;
    }
    for (const s of sl.strums) {
      if (sl.cpu && s.anim === 'confirm' && t > s.resetAt && !sl.notes.some((n) => n.holding && sl.strums[n.lane] === s)) s.play('static');
      s.update(dt);
    }
  }
  // Characters go back to idle after singing.
  for (const sl of g.strumLines) for (const ch of sl.chars) {
    if (ch.singTimer > 0) {
      const held = !sl.cpu && g.keys.some(Boolean);
      if (!held) ch.singTimer -= dt / (crochet / 4);
      if (ch.singTimer <= 0 && ch.anim && /^sing/.test(ch.anim)) ch.dance();
    }
    if (ch.lockAnim > 0 && ch.finished) ch.lockAnim = 0;
    ch.update(dt);
  }
  for (const k in g.charCache) if (!g.strumLines.some((s) => s.chars.includes(g.charCache[k]))) { /* idle swap-ins */ }
  for (const it of g.stage.items) if (it.obj) it.obj.update(dt);
  if (g.health <= 0) { if (opts.nofail) g.health = 0.001; else endSong(false); }

  // Camera.
  const cam = g.camGame, f = Math.min(1, 1 - Math.pow(1 - cam.lerp, dt / 16.67));
  cam.x += (cam.follow.x - W / 2 - cam.x) * f;
  cam.y += (cam.follow.y - H / 2 - cam.y) * f;
  const zf = Math.min(1, dt / 16.67 * 0.05);
  cam.zoom += (cam.defaultZoom - cam.zoom) * zf;
  g.camHUD.zoom += (g.camHUD.defaultZoom - g.camHUD.zoom) * zf;
}

function render(g, dt) {
  const cam = g.camGame;
  // Game camera.
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-W / 2, -H / 2);
  const hw = W / 2 / cam.zoom, hh = H / 2 / cam.zoom;
  cam.view = { l: W / 2 - hw, r: W / 2 + hw, t: H / 2 - hh, b: H / 2 + hh };
  for (const it of g.stage.items) {
    if (it.kind === 'chars') {
      for (const sl of g.strumLines) if (sl.posKey === it.key) for (const ch of sl.chars) ch.draw(ctx, cam);
    } else if (it.obj) it.obj.draw(ctx, cam);
  }
  ctx.restore();
  drawFlashes(g, dt, false);
  if (g.cover.alpha > 0) { ctx.save(); ctx.globalAlpha = g.cover.alpha; ctx.fillStyle = g.cover.color; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  if (g.bars.size > 0) { const h = g.bars.size * H / 2; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h); }

  drawVideo(g); // the mod puts its video camera just under the HUD
  // HUD camera.
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, g.camHUD.alpha));
  ctx.translate(W / 2, H / 2); ctx.scale(g.camHUD.zoom, g.camHUD.zoom); ctx.translate(-W / 2, -H / 2);
  for (const sl of g.strumLines) if (sl.visible) drawStrumLine(g, sl);
  drawHealth(g);
  drawPopups(g, dt);
  ctx.restore();
  drawLyrics(g, dt);
  drawFlashes(g, dt, true);
  if (g.countPop) {
    const c = g.countPop; c.t += dt; const a = 1 - c.t / 500;
    if (a <= 0) g.countPop = null;
    else { ctx.save(); ctx.globalAlpha = a; ctx.drawImage(c.img, (W - c.img.width) / 2, (H - c.img.height) / 2); ctx.restore(); }
  }
}

function drawFlashes(g, dt, hud) {
  g.flashes = g.flashes.filter((f) => {
    if (f.hud !== hud) return true;
    f.t += dt; let a = 1 - f.t / f.dur; if (f.reverse) a = 1 - a;
    if (f.t >= f.dur) return false;
    ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.fillStyle = f.color; ctx.fillRect(0, 0, W, H); ctx.restore();
    return true;
  });
}

function drawStrumLine(g, sl) {
  const t = g.songPos, pxPerMs = 0.45 * g.speed;
  for (const s of sl.strums) s.draw(ctx, null);
  const skin = g.skin; if (!skin) return;
  if (!sl.noteSprites) {
    sl.noteSprites = NOTE_COLORS.map((c) => {
      const n = new Sprite(skin); n.addAnim('n', c); n.addAnim('hold', c + ' hold piece'); n.addAnim('end', c === 'purple' ? 'pruple end hold' : c + ' hold end');
      if (!n.has('end')) n.addAnim('end', c + ' hold end');
      return n;
    });
  }
  const scale = 0.7 * (sl.data.strumScale || 1);
  const dirSign = opts.down ? -1 : 1;
  const end = t + (H + 200) / pxPerMs;
  for (let i = sl.nextNote; i < sl.notes.length; i++) {
    const n = sl.notes[i];
    if (n.time > end) break;
    if (n.type === 'InvisNote') continue;
    const strum = sl.strums[n.lane]; const ns = sl.noteSprites[n.lane % 4];
    const sx = strum.x + strum.width / 2, sy = strum.y + strum.height / 2;
    // Sustain trail.
    if (n.len > 0 && !(n.missed && !n.holding && !sl.cpu && n.droppedHold)) {
      const startT = Math.max(n.time, n.hit ? t : n.time), endT = n.time + n.len;
      if (endT > startT) {
        const y1 = sy + (startT - t) * pxPerMs * dirSign, y2 = sy + (endT - t) * pxPerMs * dirSign;
        const hp = ns.anims.hold && ns.anims.hold.frames[0], he = ns.anims.end && ns.anims.end.frames[0];
        if (hp) {
          const w = hp.w * scale, endH = he ? he.h * scale : 0;
          const top = Math.min(y1, y2), len = Math.abs(y2 - y1);
          ctx.save(); ctx.globalAlpha = n.missed ? 0.3 : 0.6;
          const bodyLen = Math.max(0, len - endH);
          const bodyTop = opts.down ? top + endH : top;
          if (bodyLen > 0) ctx.drawImage(skin.img, hp.x * skin.kk, hp.y * skin.kk, hp.w * skin.kk, hp.h * skin.kk, sx - w / 2, bodyTop, w, bodyLen);
          if (he) {
            ctx.translate(sx, opts.down ? top + endH / 2 : top + bodyLen + endH / 2);
            if (opts.down) ctx.scale(1, -1);
            ctx.drawImage(skin.img, he.x * skin.kk, he.y * skin.kk, he.w * skin.kk, he.h * skin.kk, -w / 2, -endH / 2, w, Math.min(endH, len));
          }
          ctx.restore();
        }
      }
    }
    if (n.hit) continue;
    const y = sy + (n.time - t) * pxPerMs * dirSign;
    if (y < -200 || y > H + 200) continue;
    const f = ns.anims.n && ns.anims.n.frames[0]; if (!f) continue;
    ctx.save(); if (n.missed) ctx.globalAlpha = 0.3;
    if (/Ghost/i.test(n.type)) ctx.globalAlpha *= 0.4;
    ctx.drawImage(skin.img, f.x * skin.kk, f.y * skin.kk, f.w * skin.kk, f.h * skin.kk, sx - f.fw * scale / 2 - f.fx * scale, y - f.fh * scale / 2 - f.fy * scale, f.w * scale, f.h * scale);
    ctx.restore();
  }
}

function drawHealth(g) {
  const y = opts.down ? 80 : H - 80, bw = 600, bh = 18, x = (W - bw) / 2;
  const pl = g.strumLines[g.playerLine], op = g.strumLines.find((s) => !s.isPlayer && s.chars.length);
  const pc = pl && pl.chars[0], oc = op && op.chars[0];
  const frac = Math.max(0, Math.min(1, g.health / 2));
  ctx.fillStyle = '#000'; ctx.fillRect(x - 4, y - 4, bw + 8, bh + 8);
  ctx.fillStyle = oc ? oc.color : '#f00'; ctx.fillRect(x, y, bw, bh);
  ctx.fillStyle = pc ? pc.color : '#6f3'; ctx.fillRect(x + bw * (1 - frac), y, bw * frac, bh);
  const cx = x + bw * (1 - frac);
  const icon = (ch, right, losing) => {
    const im = ch && g.icons[ch.icon]; if (!im) return;
    const fw = im.width >= im.height * 2 ? im.width / 2 : im.width;
    const sx = losing && im.width >= im.height * 2 ? fw : 0;
    ctx.save(); ctx.translate(right ? cx + 75 - 26 : cx - 75 + 26, y + bh / 2);
    if (right) ctx.scale(-1, 1);
    ctx.drawImage(im, sx, 0, fw, im.height, -75, -75, 150, 150 * im.height / fw); ctx.restore();
  };
  icon(oc, false, frac > 0.8); icon(pc, true, frac < 0.2);
  const acc = g.hits + g.misses ? (g.accSum / (g.hits + g.misses) * 100).toFixed(2) + '%' : '?';
  ctx.font = `700 19px ${UI_FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff';
  const txt = `Score: ${g.score} | Misses: ${g.misses} | Accuracy: ${acc}${opts.bot ? ' | BOTPLAY' : ''}`;
  ctx.strokeText(txt, W / 2, y + 50); ctx.fillText(txt, W / 2, y + 50);
}

function drawPopups(g, dt) {
  g.popups = g.popups.filter((p) => {
    p.t += dt; const a = 1 - Math.max(0, p.t - 300) / 300; if (a <= 0) return false;
    ctx.save(); ctx.globalAlpha = a;
    const x = W * 0.42, y = H * 0.42 - p.t * 0.03;
    if (p.img) ctx.drawImage(p.img, x - p.img.width * 0.35, y - p.img.height * 0.35, p.img.width * 0.7, p.img.height * 0.7);
    const digits = String(p.combo).padStart(3, '0');
    if (p.combo >= 10) [...digits].forEach((d, i) => { const im = g.ratingImgs['num' + d]; if (im) ctx.drawImage(im, x - 90 + i * 45, y + 70, im.width * 0.5, im.height * 0.5); });
    ctx.restore(); return true;
  });
}

boot();
