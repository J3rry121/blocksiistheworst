// The parts of HaxeFlixel and Codename Engine that the mod's scripts use, rebuilt on top of engine.js.
// Loaded after engine.js. Time inside scripts is in seconds, like Flixel.
'use strict';

// ------------------------------------------------------------ colours
const FlxColor = {
  TRANSPARENT: 0x00000000, WHITE: 0xFFFFFFFF, GRAY: 0xFF808080, BLACK: 0xFF000000, GREEN: 0xFF008000, LIME: 0xFF00FF00, YELLOW: 0xFFFFFF00,
  ORANGE: 0xFFFFA500, RED: 0xFFFF0000, PURPLE: 0xFF800080, BLUE: 0xFF0000FF, BROWN: 0xFF8B4513, PINK: 0xFFFFC0CB, MAGENTA: 0xFFFF00FF, CYAN: 0xFF00FFFF,
  fromRGB: (r, g, b, a = 255) => ((a & 255) << 24 | (r & 255) << 16 | (g & 255) << 8 | (b & 255)) >>> 0,
  fromRGBFloat: (r, g, b, a = 1) => FlxColor.fromRGB(r * 255, g * 255, b * 255, a * 255),
  fromInt: (n) => n >>> 0,
  fromString: (s) => { s = String(s).trim(); if (s[0] === '#') s = s.slice(1); if (/^0x/i.test(s)) s = s.slice(2); let n = parseInt(s, 16); if (s.length <= 6) n = (0xFF000000 | n) >>> 0; return n >>> 0; },
  fromHSB: (h, s, v, a = 1) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return FlxColor.fromRGB(f(5) * 255, f(3) * 255, f(1) * 255, a * 255); },
  interpolate: (a, b, t = 0.5) => { const c = (x, s) => (x >>> s) & 255; const m = (s) => Math.round(c(a, s) + (c(b, s) - c(a, s)) * t); return FlxColor.fromRGB(m(16), m(8), m(0), m(24)); },
  getRed: (c) => (c >>> 16) & 255, getGreen: (c) => (c >>> 8) & 255, getBlue: (c) => c & 255, getAlpha: (c) => (c >>> 24) & 255,
};
const colorCss = (c, alphaMul = 1) => {
  if (typeof c === 'string') return c;
  c = (c == null ? 0xFFFFFFFF : c) >>> 0;
  return `rgba(${(c >>> 16) & 255},${(c >>> 8) & 255},${c & 255},${(((c >>> 24) & 255) / 255) * alphaMul})`;
};
// Haxe ints from charts can be negative ARGB; normalise to unsigned.
const argb = (c) => (typeof c === 'string' ? FlxColor.fromString(c) : (c == null ? 0xFFFFFFFF : c >>> 0));

// ------------------------------------------------------------ points
class FlxPoint {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x = 0, y = x) { this.x = x; this.y = y; return this; }
  add(x = 0, y = 0) { this.x += x; this.y += y; return this; }
  subtract(x = 0, y = 0) { this.x -= x; this.y -= y; return this; }
  scale(k) { this.x *= k; this.y *= k; return this; }
  copyFrom(p) { this.x = p.x; this.y = p.y; return this; }
  clone() { return new FlxPoint(this.x, this.y); }
  put() {}
  static get(x, y) { return new FlxPoint(x, y); }
  static weak(x, y) { return new FlxPoint(x, y); }
}
class FlxRect { constructor(x = 0, y = 0, w = 0, h = 0) { Object.assign(this, { x, y, width: w, height: h }); } set(x, y, w, h) { Object.assign(this, { x, y, width: w, height: h }); return this; } put() {} static get(...a) { return new FlxRect(...a); } }

const FlxAxes = { X: 1, Y: 2, XY: 3, NONE: 0 };

// ------------------------------------------------------------ easing (Flixel names)
const FlxEase = (() => {
  const e = { linear: (t) => t };
  const base = { quad: (t) => t * t, cube: (t) => t ** 3, quart: (t) => t ** 4, quint: (t) => t ** 5, sine: (t) => 1 - Math.cos(t * Math.PI / 2),
    circ: (t) => 1 - Math.sqrt(1 - t * t), expo: (t) => (t ? 2 ** (10 * t - 10) : 0), back: (t) => 2.70158 * t ** 3 - 1.70158 * t * t,
    elastic: (t) => (t === 0 || t === 1 ? t : -(2 ** (10 * t - 10)) * Math.sin((t * 10 - 10.75) * 2.0944)), bounce: (t) => 1 - bounceOut(1 - t),
    smoothStep: (t) => t * t * (3 - 2 * t), smootherStep: (t) => t ** 3 * (t * (t * 6 - 15) + 10) };
  for (const [k, f] of Object.entries(base)) {
    e[k + 'In'] = f; e[k + 'Out'] = (t) => 1 - f(1 - t); e[k + 'InOut'] = (t) => (t < 0.5 ? f(t * 2) / 2 : 1 - f((1 - t) * 2) / 2);
  }
  return e;
})();

// ------------------------------------------------------------ tweens and timers
const FlxTweenType = { PERSIST: 1, LOOPING: 2, PINGPONG: 4, ONESHOT: 8, BACKWARD: 16 };
let flxTweens = [], flxTimers = [];
class FlxTweenObj {
  constructor(dur, opts, apply, target) {
    opts = opts || {};
    this.duration = Math.max(0, dur || 0); this.time = -(opts.startDelay || 0); this.ease = opts.ease || FlxEase.linear;
    this.onComplete = opts.onComplete; this.onUpdate = opts.onUpdate; this.onStart = opts.onStart; this.type = opts.type || FlxTweenType.ONESHOT;
    this.loopDelay = opts.loopDelay || 0; this.apply = apply; this.target = target; this.active = true; this.finished = false; this.backward = !!(this.type & FlxTweenType.BACKWARD);
    this.started = false; this.executions = 0; this.percent = 0;
    flxTweens.push(this);
  }
  update(dt) {
    if (!this.active) return;
    this.time += dt;
    if (this.time < 0) return;
    if (!this.started) { this.started = true; if (this.prepare) this.prepare(); if (this.onStart) safeCall(this.onStart, this); }
    let k = this.duration > 0 ? Math.min(1, this.time / this.duration) : 1;
    this.percent = k;
    const v = this.backward ? 1 - k : k;
    this.apply(this.ease(v), v);
    if (this.onUpdate) safeCall(this.onUpdate, this);
    if (k >= 1) {
      this.executions++;
      if (this.type & FlxTweenType.LOOPING) { this.time = -this.loopDelay; if (this.onComplete) safeCall(this.onComplete, this); return; }
      if (this.type & FlxTweenType.PINGPONG) { this.backward = !this.backward; this.time = -this.loopDelay; if (this.onComplete) safeCall(this.onComplete, this); return; }
      this.finished = true; this.active = false; flxTweens = flxTweens.filter((t) => t !== this);
      if (this.onComplete) safeCall(this.onComplete, this);
    }
  }
  cancel() { this.active = false; flxTweens = flxTweens.filter((t) => t !== this); }
  start() { this.time = 0; this.active = true; this.started = false; if (!flxTweens.includes(this)) flxTweens.push(this); return this; }
  destroy() { this.cancel(); }
  then(t) { return t; }
}
function resolvePath(obj, key) {
  const parts = key.split('.'); let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  return [o, parts[parts.length - 1]];
}
const FlxTween = {
  tween(obj, values, duration, opts) {
    if (obj == null) return new FlxTweenObj(0, {}, () => {});
    const props = [];
    const collect = (o, vals, prefix) => {
      for (const k of Object.keys(vals || {})) {
        const v = vals[k];
        if (v && typeof v === 'object' && !Array.isArray(v)) { collect(o, v, prefix + k + '.'); continue; }
        props.push({ path: prefix + k, to: +v });
      }
    };
    collect(obj, values, '');
    const tw = new FlxTweenObj(duration, opts, (e) => {
      for (const p of props) { const [o, k] = resolvePath(obj, p.path); if (o) o[k] = p.from + (p.to - p.from) * e; }
    }, obj);
    tw.prepare = () => { for (const p of props) { const [o, k] = resolvePath(obj, p.path); p.from = o ? +o[k] || 0 : 0; } };
    tw.props = props.map((p) => p.path);
    return tw;
  },
  num(from, to, duration, opts, fn) {
    return new FlxTweenObj(duration, opts, (e) => { if (fn) safeCall(fn, from + (to - from) * e); });
  },
  color(spr, duration, from, to, opts) {
    const tw = new FlxTweenObj(duration, opts, (e) => { if (spr) spr.color = FlxColor.interpolate(argb(from), argb(to), e); }, spr);
    tw.props = ['color']; return tw;
  },
  angle(spr, from, to, duration, opts) { return new FlxTweenObj(duration, opts, (e) => { if (spr) spr.angle = from + (to - from) * e; }, spr); },
  shake(spr, intensity = 0.05, duration = 1, axes = 3, opts) {
    let ox, oy; const tw = new FlxTweenObj(duration, opts, (e, v) => {
      if (!spr) return; if (ox == null) { ox = spr.x; oy = spr.y; }
      if (v >= 1) { spr.x = ox; spr.y = oy; return; }
      if (axes & 1) spr.x = ox + (Math.random() * 2 - 1) * intensity * (spr.width || 100);
      if (axes & 2) spr.y = oy + (Math.random() * 2 - 1) * intensity * (spr.height || 100);
    }, spr); return tw;
  },
  cancelTweensOf(obj, fields) {
    flxTweens = flxTweens.filter((t) => {
      if (t.target !== obj) return true;
      if (fields && t.props && !t.props.some((p) => fields.includes(p))) return true;
      t.active = false; return false;
    });
  },
  completeTweensOf(obj) { for (const t of flxTweens.slice()) if (t.target === obj) { t.time = t.duration; t.update(0); } },
  globalManager: { clear: () => { flxTweens = []; }, forEach: (f) => flxTweens.slice().forEach(f), completeAll: () => {}, active: true },
  PERSIST: 1, LOOPING: 2, PINGPONG: 4, ONESHOT: 8, BACKWARD: 16,
};
class FlxTimer {
  constructor() { this.time = 0; this.loops = 1; this.elapsedTime = 0; this.elapsedLoops = 0; this.active = false; this.finished = false; this.onComplete = null; }
  start(time = 1, cb = null, loops = 1) {
    this.time = time; this.onComplete = cb; this.loops = loops; this.elapsedTime = 0; this.elapsedLoops = 0; this.active = true; this.finished = false;
    if (!flxTimers.includes(this)) flxTimers.push(this); return this;
  }
  update(dt) {
    if (!this.active) return;
    this.elapsedTime += dt;
    while (this.active && this.elapsedTime >= this.time) {
      this.elapsedTime -= this.time; this.elapsedLoops++;
      if (this.loops > 0 && this.elapsedLoops >= this.loops) { this.active = false; this.finished = true; flxTimers = flxTimers.filter((t) => t !== this); }
      if (this.onComplete) safeCall(this.onComplete, this);
      if (this.time <= 0) break;
    }
  }
  cancel() { this.active = false; flxTimers = flxTimers.filter((t) => t !== this); }
  reset(t) { if (t != null) this.time = t; this.elapsedTime = 0; this.active = true; if (!flxTimers.includes(this)) flxTimers.push(this); return this; }
  destroy() { this.cancel(); }
  get loopsLeft() { return this.loops - this.elapsedLoops; }
  get timeLeft() { return this.time - this.elapsedTime; }
  get progress() { return this.time ? this.elapsedTime / this.time : 0; }
  static wait(t, cb) { return new FlxTimer().start(t, () => cb && cb()); }
  static loop(t, cb, n) { return new FlxTimer().start(t, (tm) => cb && cb(tm.elapsedLoops), n); }
}
FlxTimer.globalManager = { clear: () => { flxTimers = []; }, forEach: (f) => flxTimers.slice().forEach(f) };
function updateFlx(dt) {
  for (const t of flxTweens.slice()) t.update(dt);
  for (const t of flxTimers.slice()) t.update(dt);
}
function resetFlx() { flxTweens = []; flxTimers = []; }

let scriptErrors = 0;
function safeCall(fn, ...args) {
  try { return fn(...args); } catch (e) { reportScriptError(e); return null; }
}
function reportScriptError(e) {
  if (scriptErrors++ < 25) console.warn('[script]', e && e.message || e);
}

// ------------------------------------------------------------ Flixel features on the engine's Sprite
// (stage sprites and characters are Sprites, so scripts can use them like FlxSprites)
function pointProxy(obj, kx, ky) {
  return {
    get x() { return obj[kx]; }, set x(v) { obj[kx] = v; },
    get y() { return obj[ky]; }, set y(v) { obj[ky] = v; },
    set(x = 0, y = x) { obj[kx] = x; obj[ky] = y; return this; },
    add(x = 0, y = 0) { obj[kx] += x; obj[ky] += y; return this; },
    copyFrom(p) { obj[kx] = p.x; obj[ky] = p.y; return this; },
    put() {},
  };
}
function animController(spr) {
  return {
    addByPrefix(name, prefix, fps = 24, loop = true, flipX = false) { spr.addAnim(name, prefix, fps, loop); },
    addByIndices(name, prefix, indices, postfix = '', fps = 24, loop = true) { spr.addAnim(name, prefix, fps, loop, 0, 0, indices); },
    addByNames(name, names, fps = 24, loop = true) { if (!spr.atlas) return; const fr = names.map((n) => spr.atlas.frames.find((f) => f.name === n)).filter(Boolean); if (fr.length) spr.anims[name] = { frames: fr, fps, loop, offX: 0, offY: 0 }; },
    add(name, frames, fps = 24, loop = true) { if (!spr.atlas) { spr.pendingAnims = (spr.pendingAnims || []).concat([[name, frames, fps, loop]]); return; } const fr = frames.map((i) => spr.atlas.frames[i]).filter(Boolean); if (fr.length) spr.anims[name] = { frames: fr, fps, loop, offX: 0, offY: 0 }; },
    play(name, force = false, reversed = false, frame = 0) { if (!spr.play(name, force)) return; if (frame) spr.animTime = frame * 1000 / spr.anims[name].fps; },
    exists(name) { return !!spr.anims[name]; },
    getByName(name) { const a = spr.anims[name]; return a ? { name, frameRate: a.fps, looped: a.loop, numFrames: a.frames.length } : null; },
    getNameList() { return Object.keys(spr.anims); },
    remove(name) { delete spr.anims[name]; }, destroyAnimations() { spr.anims = {}; },
    stop() { spr.paused = true; spr.finished = true; }, pause() { spr.paused = true; }, resume() { spr.paused = false; },
    finish() { const a = spr.anims[spr.anim]; if (a) { spr.animTime = a.frames.length * 1000 / a.fps; spr.update(0); } },
    reset() { spr.animTime = 0; },
    get curAnim() { if (!spr.anim) return null; const a = spr.anims[spr.anim]; return a ? curAnimProxy(spr, a) : null; },
    get name() { return spr.anim; },
    get finished() { return spr.finished; },
    get frameIndex() { return spr.atlas ? spr.atlas.frames.indexOf(spr.frame) : 0; },
    set frameIndex(i) { if (spr.atlas && spr.atlas.frames[i]) { spr.frame = spr.atlas.frames[i]; spr.anim = null; } },
    get frames() { return spr.atlas ? spr.atlas.frames.length : 0; },
    set finishCallback(f) { spr.finishCallback = f; }, get finishCallback() { return spr.finishCallback; },
    get onFinish() { return signal(spr, 'onFinishSig'); },
    get onFrameChange() { return signal(spr, 'onFrameSig'); },
    get paused() { return !!spr.paused; }, set paused(v) { spr.paused = v; },
    get timeScale() { return spr.timeScale || 1; }, set timeScale(v) { spr.timeScale = v; },
  };
}
function curAnimProxy(spr, a) {
  return {
    name: spr.anim, get finished() { return spr.finished; }, get curFrame() { return Math.min(a.frames.length - 1, Math.floor(spr.animTime / (1000 / a.fps))); },
    set curFrame(i) { spr.animTime = i * 1000 / a.fps; }, frameRate: a.fps, numFrames: a.frames.length, looped: a.loop,
    get paused() { return !!spr.paused; }, set paused(v) { spr.paused = v; }, stop() { spr.paused = true; }, pause() { spr.paused = true; }, resume() { spr.paused = false; },
    restart() { spr.animTime = 0; spr.finished = false; }, finish() { spr.animTime = a.frames.length * 1000 / a.fps; },
  };
}
function signal(obj, key) {
  if (!obj[key]) { const list = []; obj[key] = { add: (f) => list.push(f), addOnce: (f) => list.push(f), remove: (f) => { const i = list.indexOf(f); if (i >= 0) list.splice(i, 1); }, removeAll: () => { list.length = 0; }, dispatch: (...a) => list.slice().forEach((f) => safeCall(f, ...a)), list }; }
  return obj[key];
}

Object.defineProperties(Sprite.prototype, {
  scale: { get() { return this._scaleP || (this._scaleP = pointProxy(this, 'sx', 'sy')); }, set(v) { this.sx = v.x; this.sy = v.y; } },
  scrollFactor: { get() { return this._sfP || (this._sfP = pointProxy(this, 'scrollX', 'scrollY')); } },
  offset: { get() { return this._offP || (this._offP = pointProxy(this, 'offX', 'offY')); } },
  origin: { get() { return this._origP || (this._origP = pointProxy(this, 'origX', 'origY')); } },
  animation: { get() { return this._anim || (this._anim = animController(this)); } },
  frameWidth: { get() { return this.frame ? this.frame.fw : this.baseW; } },
  frameHeight: { get() { return this.frame ? this.frame.fh : this.baseH; } },
  // Like Flixel, width/height are the hitbox: the frame size until updateHitbox() applies the scale.
  width: { get() { return this._w != null ? this._w : this.baseW; }, set(v) { this._w = v; } },
  height: { get() { return this._h != null ? this._h : this.baseH; }, set(v) { this._h = v; } },
  antialiasing: { get() { return this.smooth; }, set(v) { this.smooth = !!v; } },
  frames: { get() { return this.atlas; }, set(a) { this.setAtlas(a); } },
  graphic: { get() { return this.atlas ? { width: this.atlas.w || (this.atlas.img ? this.atlas.img.width : 0), height: this.atlas.h || (this.atlas.img ? this.atlas.img.height : 0), bitmap: this.atlas.img } : null; } },
  pixels: { get() { return this.graphic; } },
  camera: { get() { return this.cameras ? this.cameras[0] : (G && G.camGame); }, set(c) { this.cameras = [c]; } },
  exists: { get() { return this._exists !== false; }, set(v) { this._exists = v; } },
  alive: { get() { return this._alive !== false; }, set(v) { this._alive = v; } },
  active: { get() { return this._active !== false; }, set(v) { this._active = v; } },
  shader: { get() { return this._shader || null; }, set(v) { this._shader = v; } },
  zIndex: { get() { return this._z || 0; }, set(v) { this._z = v; } },
});
const _origAddAnim = Sprite.prototype.addAnim;
Object.assign(Sprite.prototype, {
  __noBind: false,
  setAtlas(a) {
    this.atlas = a; this.anims = {}; this.anim = null;
    this.frame = a ? a.frames[0] : null; this.baseW = this.frame ? this.frame.fw : 0; this.baseH = this.frame ? this.frame.fh : 0;
    this._w = this._h = null;
    if (a && this.pendingAnims) { const p = this.pendingAnims; this.pendingAnims = null; for (const x of p) this.animation.add(...x); }
  },
  loadGraphic(path, animated = false, fw = 0, fh = 0) {
    this.solid = null;
    const key = typeof path === 'string' ? path : (path && path.__path) || '';
    const set = (atlas) => {
      if (!atlas) return;
      if (animated && fw > 0) atlas = gridAtlas(atlas, fw, fh || atlas.img.height);
      this.setAtlas(atlas);
    };
    const now = syncAtlas(key) || sizedAtlas(key);
    if (now) set(now); else assetAtlas(key).then(set);
    return this;
  },
  loadSprite(path) { const a = syncAtlas(path) ; if (a) this.setAtlas(a); else assetAtlas(path).then((x) => x && this.setAtlas(x)); return this; },
  makeGraphic(w, h, c = 0xFFFFFFFF) {
    this.atlas = null; this.solid = { w, h, color: argb(c) }; this.baseW = w; this.baseH = h; this.frame = { x: 0, y: 0, w, h, fx: 0, fy: 0, fw: w, fh: h, name: '' };
    this._w = this._h = null; return this;
  },
  makeSolid(w, h, c) { return this.makeGraphic(w, h, c); },
  setGraphicSize(w = 0, h = 0) {
    const fw = this.frameWidth || 1, fh = this.frameHeight || 1;
    this.sx = w > 0 ? w / fw : (h > 0 ? h / fh : this.sx); this.sy = h > 0 ? h / fh : (w > 0 ? w / fw : this.sy);
  },
  setPosition(x = 0, y = 0) { this.x = x; this.y = y; return this; },
  screenCenter(axes = 3) {
    if (axes & 1) this.x = (W - this.width) / 2;
    if (axes & 2) this.y = (H - this.height) / 2;
    return this;
  },
  centerOffsets() { this.offX = (this.frameWidth - this.width) / 2; this.offY = (this.frameHeight - this.height) / 2; this.offX = -0.5 * (this.width - this.frameWidth); this.offY = -0.5 * (this.height - this.frameHeight); },
  centerOrigin() {},
  getMidpoint(p) { p = p || new FlxPoint(); return p.set(this.x + this.width / 2, this.y + this.height / 2); },
  getGraphicMidpoint(p) { p = p || new FlxPoint(); return p.set(this.x - this.offX + this.frameWidth / 2, this.y - this.offY + this.frameHeight / 2); },
  getScreenPosition(p) { p = p || new FlxPoint(); return p.set(this.x, this.y); },
  playAnim(name, force = false, ctx2, reversed, frame) {
    if (!this.play(name, force !== false)) return;
    if (this.singTimer !== undefined) { if (String(ctx2).toUpperCase() === 'LOCK') this.lockAnim = 1; if (/^sing/i.test(name)) this.singTimer = this.holdTime; }
  },
  getAnimName() { return this.anim; },
  isAnimFinished() { return this.finished; },
  hasAnimation(n) { return !!this.anims[n]; },
  hasAnim(n) { return !!this.anims[n]; },
  stopAnim() { this.paused = true; },
  addAnim(name, prefix, fps, loop, offX, offY, indices) { return this._addAnim(name, prefix, fps, loop, offX, offY, indices); },
  addOffset(name, x = 0, y = 0) { if (this.anims[name]) { this.anims[name].offX = x; this.anims[name].offY = y; } else (this._pendOff || (this._pendOff = {}))[name] = [x, y]; },
  kill() { this.exists = false; this.alive = false; }, revive() { this.exists = true; this.alive = true; },
  destroy() { this.exists = false; this.destroyed = true; },
  updateHitbox() { const fw = this.frameWidth, fh = this.frameHeight; this._w = Math.abs(this.sx) * fw; this._h = Math.abs(this.sy) * fh; this.offX = -0.5 * (this._w - fw); this.offY = -0.5 * (this._h - fh); },
  setColorTransform() {}, setFrames(a) { this.setAtlas(a); },
  overlaps() { return false; },
  isOnScreen() { return true; },
});
// Keep the original addAnim (used by the engine) under another name, since Flixel code calls addAnim too.
Sprite.prototype._addAnim = _origAddAnim;

// A sprite sheet cut into equal cells (loadGraphic with animated=true).
function gridAtlas(atlas, fw, fh) {
  const iw = atlas.w || Math.round(atlas.img.width / (atlas.kk || 1)), ih = atlas.h || Math.round(atlas.img.height / (atlas.kk || 1));
  fh = fh || ih;
  const frames = [];
  for (let y = 0; y + fh <= ih; y += fh) for (let x = 0; x + fw <= iw; x += fw) frames.push({ name: '', x, y, w: fw, h: fh, fx: 0, fy: 0, fw, fh });
  return { get img() { return atlas.img; }, frames, k: 1, get kk() { return atlas.kk; }, w: iw, h: ih };
}
// A plain image whose size is known (dims.json) can be laid out at once and drawn when it arrives.
let DIMS = {};
const SIZED = new Map();
function sizedAtlas(p) {
  const key = normImgPath(p);
  if (SIZED.has(key)) return SIZED.get(key);
  const f = findImage(key); const d = f && DIMS[f];
  if (!d || findFile(key, ['.xml'])) return null;
  const a = { img: null, kk: 1, w: d[0], h: d[1], pending: true, frames: [{ name: '', x: 0, y: 0, w: d[0], h: d[1], fx: 0, fy: 0, fw: d[0], fh: d[1] }] };
  SIZED.set(key, a);
  assetAtlas(key).then((real) => { if (!real) return; a.img = real.img; a.kk = real.kk; a.pending = false; });
  return a;
}

// Synchronous atlas access: scripts expect images to be ready at once, so songs preload them.
const SYNC_ATLAS = new Map();
function normImgPath(p) {
  p = String(p || '').replace(/\\/g, '/').replace(/^assets\//, '').replace(/^\.?\//, '');
  p = p.replace(/\.(png|webp|jpg|xml)$/i, '');
  if (!p.startsWith('images/')) p = 'images/' + p;
  return p;
}
function syncAtlas(p) { return SYNC_ATLAS.get(normImgPath(p)) || null; }
function assetAtlas(p) {
  const key = normImgPath(p);
  if (SYNC_ATLAS.has(key)) return Promise.resolve(SYNC_ATLAS.get(key));
  if (!findImage(key)) return Promise.resolve(null);
  return loadAtlas(key).then((a) => { if (a) SYNC_ATLAS.set(key, a); return a; }).catch(() => null);
}

// ------------------------------------------------------------ FlxSprite / FunkinSprite
class FlxSprite extends Sprite {
  constructor(x = 0, y = 0, graphic = null) {
    super(null); this.x = x || 0; this.y = y || 0;
    if (graphic) this.loadGraphic(graphic);
  }
}
const FunkinSprite = FlxSprite;
FlxSprite.__new = (...a) => new FlxSprite(...a);

// Draw override: solid colours, colour tint, flipY, cameras.
const _spriteDraw = Sprite.prototype.draw;
Sprite.prototype.draw = function (c, cam) {
  if (!this.visible || this.exists === false || this.alpha <= 0) return;
  // Codename's zoomFactor: 0 = the camera's zoom doesn't scale this sprite (screen overlays), 1 = normal.
  const zf = this.zoomFactor;
  if (zf != null && zf !== 1 && cam && cam.zoom && cam.zoom !== 1 && this.zoomFactorEnabled !== false) {
    const k = Math.max(0, (1 - zf) / cam.zoom + zf), ox = (cam.width || W) / 2, oy = (cam.height || H) / 2;
    c.save(); c.translate(ox, oy); c.scale(k, k); c.translate(-ox, -oy);
    const view = cam.view; cam.view = null; this.zoomFactor = 1; // the off-screen check assumes normal zoom
    try { this.draw(c, cam); } finally { this.zoomFactor = zf; cam.view = view; c.restore(); }
    return;
  }
  if (this._shader && typeof drawShaderSprite === 'function' && drawShaderSprite(this, c, cam)) return;
  if (this.solid) {
    const s = this.solid;
    const px = this.x - (cam ? cam.scroll.x * this.scrollX : 0) - this.offX, py = this.y - (cam ? cam.scroll.y * this.scrollY : 0) - this.offY;
    c.save(); c.globalAlpha *= this.alpha;
    if (this.blend) c.globalCompositeOperation = this.blend;
    const ox = s.w / 2, oy = s.h / 2;
    c.translate(px + ox, py + oy); if (this.angle) c.rotate(this.angle * Math.PI / 180); c.scale(this.sx, this.sy);
    let col = s.color; if (this.color != null && this.color !== 0xFFFFFFFF) col = tintColor(col, this.color);
    c.fillStyle = colorCss(col); c.fillRect(-ox, -oy, s.w, s.h); c.restore();
    return;
  }
  if (this.atlas && !this.atlas.img) return; // still loading
  if (this.flipY) { c.save(); /* rare: flip around sprite centre */ const cy = this.y - (cam ? cam.scroll.y * this.scrollY : 0) + this.height / 2; c.translate(0, cy); c.scale(1, -1); c.translate(0, -cy); _spriteDraw.call(this, c, cam); c.restore(); return; }
  if (this.color != null && (this.color >>> 0) !== 0xFFFFFFFF && this.atlas) { drawTinted(this, c, cam); return; }
  _spriteDraw.call(this, c, cam);
};
function tintColor(a, b) {
  const m = (s) => Math.round(((a >>> s) & 255) * ((b >>> s) & 255) / 255);
  return FlxColor.fromRGB(m(16), m(8), m(0), (a >>> 24) & 255);
}
// Colour tint: multiply the frame by the colour on a small scratch canvas.
const tintCanvas = document.createElement('canvas'); const tintCtx = tintCanvas.getContext('2d');
function drawTinted(spr, c, cam) {
  const f = spr.frame; if (!f || !spr.atlas.img) return;
  const k = spr.atlas.kk || 1, w = Math.max(1, Math.ceil(f.w * k)), h = Math.max(1, Math.ceil(f.h * k));
  if (tintCanvas.width < w) tintCanvas.width = w; if (tintCanvas.height < h) tintCanvas.height = h;
  tintCtx.globalCompositeOperation = 'copy'; tintCtx.drawImage(spr.atlas.img, f.x * k, f.y * k, w, h, 0, 0, w, h);
  tintCtx.globalCompositeOperation = 'multiply'; tintCtx.fillStyle = colorCss((spr.color >>> 0) | 0xFF000000); tintCtx.fillRect(0, 0, w, h);
  tintCtx.globalCompositeOperation = 'destination-in'; tintCtx.drawImage(spr.atlas.img, f.x * k, f.y * k, w, h, 0, 0, w, h);
  const fake = { img: tintCanvas, frames: spr.atlas.frames, kk: 1 };
  const save = spr.atlas, saveFrame = spr.frame; spr.atlas = fake; spr.frame = { ...f, x: 0, y: 0, w: w / k, h: h / k };
  // draw with source scale 1 and destination in original frame units
  const kkSave = fake.kk; fake.kk = k; _spriteDraw.call(spr, c, cam); fake.kk = kkSave;
  spr.atlas = save; spr.frame = saveFrame;
}

// ------------------------------------------------------------ text
class FlxText extends Sprite {
  constructor(x = 0, y = 0, fieldWidth = 0, text = '', size = 8, embedded) {
    super(null); this.x = x; this.y = y; this.fieldWidth = fieldWidth || 0; this.text = text == null ? '' : String(text); this.size = size || 8;
    this.font = null; this.color = 0xFFFFFFFF; this.alignment = 'left'; this.borderStyle = 0; this.borderColor = 0xFF000000; this.borderSize = 1; this.bold = false; this.italic = false;
    this.letterSpacing = 0; this.wordWrap = true; this.autoSize = true;
  }
  setFormat(font, size = 8, color = 0xFFFFFFFF, align = 'left', borderStyle = 0, borderColor = 0x00000000, embedded) {
    this.font = font; this.size = size; this.color = color; this.alignment = align || 'left'; this.borderStyle = borderStyle; this.borderColor = borderColor; return this;
  }
  setBorderStyle(style, color = 0, size = 1) { this.borderStyle = style; this.borderColor = color; this.borderSize = size; return this; }
  applyMarkup(text) { this.text = String(text).replace(/[@*$^~#]/g, ''); return this; }
  fontCss() { return `${this.italic ? 'italic ' : ''}${this.bold ? '700 ' : ''}${this.size}px ${fontFamily(this.font)}, ${UI_FONT}`; }
  lines(c) {
    c.font = this.fontCss();
    const out = [];
    for (const raw of String(this.text).split('\n')) {
      if (!this.fieldWidth || !this.wordWrap) { out.push(raw); continue; }
      let line = '';
      for (const w of raw.split(' ')) { const t = line ? line + ' ' + w : w; if (line && c.measureText(t).width > this.fieldWidth) { out.push(line); line = w; } else line = t; }
      out.push(line);
    }
    return out;
  }
  measure() { const c = tintCtx; const ls = this.lines(c); const w = this.fieldWidth || Math.max(1, ...ls.map((l) => c.measureText(l).width)); return { w: w + 4, h: ls.length * this.size * 1.2 + 4, ls }; }
  get width() { return this.measure().w * Math.abs(this.sx); } set width(v) {}
  get height() { return this.measure().h * Math.abs(this.sy); } set height(v) {}
  get frameWidth() { return this.measure().w; } get frameHeight() { return this.measure().h; }
  get textField() { return this; } set textField(v) {}
  get defaultTextFormat() { return this._fmt || (this._fmt = { leading: 0, size: this.size, bold: false, italic: false, align: null }); } set defaultTextFormat(v) { this._fmt = v; }
  setTextFormat() {} // a script writes it by mistake; Haxe ignores that
  updateHitbox() { this.offX = 0; this.offY = 0; }
  draw(c, cam) {
    if (!this.visible || this.exists === false || this.alpha <= 0 || this.text === '') return;
    const m = this.measure();
    const px = this.x - (cam ? cam.scroll.x * this.scrollX : 0) - this.offX, py = this.y - (cam ? cam.scroll.y * this.scrollY : 0) - this.offY;
    c.save(); c.globalAlpha *= this.alpha;
    c.translate(px + m.w / 2, py + m.h / 2); if (this.angle) c.rotate(this.angle * Math.PI / 180); c.scale(this.sx, this.sy); c.translate(-m.w / 2, -m.h / 2);
    c.font = this.fontCss(); c.textBaseline = 'top';
    const al = String(this.alignment).toLowerCase(); c.textAlign = al === 'center' ? 'center' : al === 'right' ? 'right' : 'left';
    const ax = al === 'center' ? m.w / 2 : al === 'right' ? m.w - 2 : 2;
    const border = this.borderStyle && this.borderStyle !== 'none' && ((this.borderColor >>> 24) & 255) > 0;
    m.ls.forEach((l, i) => {
      const y = 2 + i * this.size * 1.2;
      if (border && this.borderStyle === 'shadow') { const o = Math.max(1, this.borderSize); c.fillStyle = colorCss(this.borderColor); c.fillText(l, ax + o, y + o); }
      else if (border) { c.lineJoin = 'round'; c.lineWidth = Math.max(1, this.borderSize) * 2; c.strokeStyle = colorCss(this.borderColor); c.strokeText(l, ax, y); }
      c.fillStyle = colorCss(((this.color >>> 0) | 0xFF000000) >>> 0); c.fillText(l, ax, y); // text colour ignores alpha, like Flixel
    });
    c.restore();
  }
}
FlxText.__new = (...a) => new FlxText(...a);
class FunkinText extends FlxText {
  constructor(x = 0, y = 0, fieldWidth = 0, text = '', size = 16, border = true) {
    super(x, y, fieldWidth, text, size); this.font = 'vcr'; if (border) { this.borderStyle = 'outline'; this.borderSize = 1; this.borderColor = 0xFF000000; }
  }
}
const FlxTextBorderStyle = { NONE: 0, SHADOW: 'shadow', OUTLINE: 'outline', OUTLINE_FAST: 'outline' };
const FlxTextAlign = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFY: 'left' };

// Fonts used by scripts load on demand.
const loadedFonts = new Map();
function fontFamily(path) {
  if (!path) return UI_FONT;
  const file = String(path).replace(/\\/g, '/').split('/').pop();
  const name = file.replace(/\.(ttf|otf)$/i, '');
  if (/^vcr$/i.test(name)) return UI_FONT; // the mod's vcr.ttf is a glitch font
  if (!loadedFonts.has(name)) {
    loadedFonts.set(name, true);
    const p = findFile('fonts/' + name, ['.ttf', '.otf']) || findFile('fonts/' + file);
    if (p) { const ff = new FontFace(name, `url(${url(p)})`); ff.load().then((f) => document.fonts.add(f)).catch(() => {}); }
  }
  return `'${name}'`;
}

// ------------------------------------------------------------ groups
class FlxGroup {
  constructor() { this.members = []; this.visible = true; this.exists = true; this.active = true; this.alive = true; this.cameras = null; this.x = 0; this.y = 0; this.alpha = 1; this.isGroup = true; this.scrollX = 1; this.scrollY = 1; }
  add(o) { if (o != null && !this.members.includes(o)) this.members.push(o); return o; }
  insert(i, o) { if (o == null) return o; this.remove(o); this.members.splice(Math.max(0, i), 0, o); return o; }
  remove(o) { const i = this.members.indexOf(o); if (i >= 0) this.members.splice(i, 1); return o; }
  clear() { this.members.length = 0; }
  forEach(f) { for (const m of this.members.slice()) if (m) safeCall(f, m); }
  forEachAlive(f) { for (const m of this.members.slice()) if (m && m.alive !== false && m.exists !== false) safeCall(f, m); }
  forEachExists(f) { this.forEachAlive(f); }
  getFirstAlive() { return this.members.find((m) => m && m.alive !== false) || null; }
  getFirstDead() { return this.members.find((m) => m && m.alive === false) || null; }
  recycle(C) { const d = this.getFirstDead(); if (d) { d.revive && d.revive(); return d; } const n = C ? (C.__new ? C.__new() : new C()) : new FlxSprite(); this.add(n); return n; }
  indexOf(o) { return this.members.indexOf(o); }
  contains(o) { return this.members.includes(o); }
  sort(f) { this.members.sort(f); }
  kill() { this.alive = false; this.exists = false; } revive() { this.alive = true; this.exists = true; }
  destroy() { this.members.length = 0; this.exists = false; }
  get length() { return this.members.length; }
  get camera() { return this.cameras ? this.cameras[0] : null; } set camera(c) { this.cameras = [c]; }
  update(dt) { for (const m of this.members) if (m && m.exists !== false && m.active !== false && m.update) m.update(dt); }
  draw(c, cam) {
    if (!this.visible || this.exists === false) return;
    const pushT = this.x || this.y || this.alpha !== 1;
    if (pushT) { c.save(); c.globalAlpha *= this.alpha; }
    for (const m of this.members) {
      if (!m || m.exists === false) continue;
      if (m.cameras && !m.cameras.includes(cam)) continue;
      if (this.isSpriteGroup && (this.x || this.y)) { const ox = m.x, oy = m.y; m.x += this.x; m.y += this.y; m.draw(c, cam); m.x = ox; m.y = oy; } else m.draw(c, cam);
    }
    if (pushT) c.restore();
  }
}
class FlxSpriteGroup extends FlxGroup {
  constructor(x = 0, y = 0) { super(); this.x = x; this.y = y; this.isSpriteGroup = true; this.angle = 0; this.sx = 1; this.sy = 1; }
  get scrollFactor() { const g = this; return { set(x = 0, y = x) { for (const m of g.members) if (m && m.scrollFactor) m.scrollFactor.set(x, y); g.scrollX = x; g.scrollY = y; }, get x() { return g.scrollX; }, get y() { return g.scrollY; } }; }
  get scale() { const g = this; return { set(x = 1, y = x) { for (const m of g.members) if (m && m.scale) m.scale.set(x, y); } }; }
  add(o) { super.add(o); if (o && this.scrollX !== 1 && o.scrollFactor) o.scrollFactor.set(this.scrollX, this.scrollY); return o; }
  screenCenter(axes = 3) { return this; }
  setPosition(x = 0, y = 0) { this.x = x; this.y = y; }
  get width() { let w = 0; for (const m of this.members) if (m) w = Math.max(w, (m.x || 0) + (m.width || 0)); return w; }
  get height() { let h = 0; for (const m of this.members) if (m) h = Math.max(h, (m.y || 0) + (m.height || 0)); return h; }
}
const FlxTypedGroup = FlxGroup;
const FlxTypedSpriteGroup = FlxSpriteGroup;

// ------------------------------------------------------------ cameras
class FlxCamera {
  constructor(x = 0, y = 0, w = W, h = H, zoom = 1) {
    this.x = x; this.y = y; this.width = w || W; this.height = h || H; this.zoom = zoom || 1; this.defaultZoom = zoom || 1;
    this.scroll = new FlxPoint(0, 0); this.alpha = 1; this.angle = 0; this.visible = true; this.bgColor = 0; this.exists = true;
    this.followPt = { x: W / 2, y: H / 2 }; this.followLerp = 0.04; this.target = null;
    this.shakeT = 0; this.shakeI = 0; this.flashes = []; this.fadeFx = null; this.filters = []; this.antialiasing = true; this.pixelPerfectRender = false;
  }
  shake(intensity = 0.05, duration = 0.5, onComplete, force = true, axes = 3) { if (!force && this.shakeT > 0) return; this.shakeI = intensity; this.shakeT = duration; this.shakeAxes = axes; this.shakeDone = onComplete; }
  flash(color = 0xFFFFFFFF, duration = 1, onComplete, force = false) { if (!force && this.flashes.length) return; this.flashes = [{ color: colorCss(argb(color)), dur: duration * 1000, t: 0, done: onComplete }]; }
  fade(color = 0xFF000000, duration = 1, fadeIn = false, onComplete, force = false) { this.fadeFx = { color: colorCss(argb(color)), dur: duration * 1000, t: 0, fadeIn, done: onComplete }; }
  stopFX() { this.flashes = []; this.fadeFx = null; this.shakeT = 0; }
  addShader() {} removeShader() {} setFilters(f) { this.filters = f || []; }
  focusOn(p) { this.scroll.set(p.x - W / 2, p.y - H / 2); }
  follow(target, style, lerp) { this.target = target; if (lerp != null) this.followLerp = lerp; }
  snapToTarget() { const t = this.target && this.target.x != null ? this.target : this.followPt; this.scroll.set(t.x - W / 2, t.y - H / 2); }
  setPosition(x = 0, y = 0) { this.x = x; this.y = y; }
  setSize(w, h) { this.width = w; this.height = h; }
  updateFx(dt) {
    if (this.shakeT > 0) { this.shakeT -= dt / 1000; if (this.shakeT <= 0 && this.shakeDone) safeCall(this.shakeDone); }
  }
  shakeOffset() {
    if (this.shakeT <= 0) return [0, 0];
    return [(this.shakeAxes & 1 ? (Math.random() * 2 - 1) * this.shakeI * W : 0), (this.shakeAxes & 2 ? (Math.random() * 2 - 1) * this.shakeI * H : 0)];
  }
  drawFx(c, dt) {
    this.flashes = this.flashes.filter((f) => {
      f.t += dt; const a = 1 - f.t / f.dur; if (a <= 0) { if (f.done) safeCall(f.done); return false; }
      c.save(); c.globalAlpha = a; c.fillStyle = f.color; c.fillRect(0, 0, W, H); c.restore(); return true;
    });
    if (this.fadeFx) {
      const f = this.fadeFx; f.t += dt; let a = Math.min(1, f.t / f.dur); if (f.fadeIn) a = 1 - a;
      c.save(); c.globalAlpha = a; c.fillStyle = f.color; c.fillRect(0, 0, W, H); c.restore();
      if (f.t >= f.dur && !f.ended) { f.ended = true; if (f.done) safeCall(f.done); if (f.fadeIn) this.fadeFx = null; }
    }
  }
}

// ------------------------------------------------------------ sounds
class FlxSound {
  constructor(path, volume = 1, looped = false) {
    this.path = path; this.volume = volume; this.looped = looped; this.playing = false; this.node = null; this.gain = AC.createGain(); this.gain.connect(MASTER);
    this.startAt = 0; this.offset = 0; this.pitch = 1; this.onComplete = null; this.buffer = null;
    if (path) { const p = findFile(String(path).replace(/^assets\//, '').replace(/\.(ogg|mp3)$/, ''), ['.ogg']); if (p) audioBuf(p).then((b) => { this.buffer = b; if (this.wantPlay) this.play(); }); }
  }
  loadEmbedded(path, looped = false) { const s = new FlxSound(path, this.volume, looped); Object.assign(this, { path: s.path, looped }); this.buffer = null; const p = findFile(String(path).replace(/\.(ogg|mp3)$/, ''), ['.ogg']); if (p) audioBuf(p).then((b) => { this.buffer = b; if (this.wantPlay) this.play(); }); return this; }
  play(force = false, start = 0) {
    if (!this.buffer) { this.wantPlay = true; return this; }
    this.wantPlay = false; this.stop();
    const n = AC.createBufferSource(); n.buffer = this.buffer; n.loop = this.looped; n.playbackRate.value = this.pitch; n.connect(this.gain);
    this.gain.gain.value = Math.max(0, this.volume) * (FlxG.sound.volume);
    n.start(0, Math.max(0, start / 1000)); this.node = n; this.playing = true; this.startAt = AC.currentTime - start / 1000;
    n.onended = () => { if (this.node === n) { this.playing = false; if (this.onComplete) safeCall(this.onComplete); } };
    return this;
  }
  stop() { this.wantPlay = false; if (this.node) { try { this.node.onended = null; this.node.stop(); } catch (e) { /* stopped */ } } this.node = null; this.playing = false; return this; }
  pause() { if (this.playing) { this.offset = this.time; this.stop(); this.paused = true; } }
  resume() { if (this.paused) { this.paused = false; this.play(true, this.offset); } }
  fadeIn(d = 1, from = 0, to = 1) { this.volume = from; if (!this.playing) this.play(); FlxTween.tween(this, { volume: to }, d); return this; }
  fadeOut(d = 1, to = 0, cb) { FlxTween.tween(this, { volume: to }, d, { onComplete: () => cb && cb() }); return this; }
  destroy() { this.stop(); }
  kill() { this.stop(); }
  get time() { return this.playing ? (AC.currentTime - this.startAt) * 1000 : (this.offset || 0); } set time(v) { if (this.playing) this.play(true, v); else this.offset = v; }
  get length() { return this.buffer ? this.buffer.duration * 1000 : 0; }
  update() { if (this.gain) this.gain.gain.value = Math.max(0, this.volume) * FlxG.sound.volume; }
}

// ------------------------------------------------------------ FlxG and friends
const keyState = { down: new Set(), pressed: new Set(), released: new Set() };
let CAM_OWNER = null;
document.addEventListener('keydown', (e) => { if (!e.repeat) keyState.pressed.add(e.code); keyState.down.add(e.code); });
document.addEventListener('keyup', (e) => { keyState.down.delete(e.code); keyState.released.add(e.code); });
const DIGIT_WORDS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
const keyName = (code) => { const d = /^(?:Digit|Numpad)(\d)$/.exec(code); if (d) return DIGIT_WORDS[+d[1]]; return code.replace(/^Key/, '').replace(/^Arrow/, '').toUpperCase(); };
const keyProxy = (set) => new Proxy({}, { get: (t, k) => { k = String(k).toUpperCase(); if (k === 'ANY') return set.size > 0; for (const c of set) if (keyName(c) === k || (k === 'SPACE' && c === 'Space') || (k === 'ENTER' && c === 'Enter') || (k === 'ESCAPE' && c === 'Escape') || (k === 'SHIFT' && /Shift/.test(c)) || (k === 'CONTROL' && /Control/.test(c))) return true; return false; } });
// Saves can hold Haxe maps; keep them as maps across reloads.
const saveReplacer = (k, v) => (v instanceof Map ? { __map: [...v.entries()] } : v);
const saveReviver = (k, v) => (v && typeof v === 'object' && Array.isArray(v.__map) ? new Map(v.__map) : v);
const saveData = (() => { let d = {}; try { d = JSON.parse(localStorage.getItem('bh-save') || '{}', saveReviver); } catch (e) { d = {}; } return d; })();
const FlxG = {
  width: W, height: H, elapsed: 1 / 60, timeScale: 1, autoPause: false, fullscreen: false, drawFramerate: 60, updateFramerate: 60,
  get camera() { return G && G.camGame; },
  // While the mod's pause menu is open, its cameras belong to it, not to the paused song.
  cameras: {
    get list() { const o = CAM_OWNER || G; return o ? o.cameras : []; },
    add(cam, defaultDraw) { const o = CAM_OWNER || G; if (cam) cam.defaultDraw = defaultDraw !== false; if (o && !o.cameras.includes(cam)) o.cameras.push(cam); return cam; },
    insert(cam, pos, defaultDraw) { const o = CAM_OWNER || G; if (!o) return cam; o.cameras = o.cameras.filter((c) => c !== cam); o.cameras.splice(pos < 0 ? o.cameras.length : pos, 0, cam); return cam; },
    remove(cam, destroy) { const o = CAM_OWNER || G; if (o) o.cameras = o.cameras.filter((c) => c !== cam); },
    reset() {},
    get defaults() { return G ? G.cameras.filter((c) => c === G.camGame || (G.isMenu && c.defaultDraw)) : []; },
    setDefaultDrawTarget(cam, v) { if (cam) cam.defaultDraw = !!v; },
  },
  random: {
    int: (a = 0, b = 2147483647, ex) => { let v; let n = 0; do { v = a + Math.floor(Math.random() * (b - a + 1)); } while (ex && ex.includes(v) && n++ < 100); return v; },
    float: (a = 0, b = 1) => a + Math.random() * (b - a), bool: (chance = 50) => Math.random() * 100 < chance,
    getObject: (arr) => (arr && arr.length ? arr[Math.floor(Math.random() * arr.length)] : null), sign: () => (Math.random() < 0.5 ? -1 : 1),
    shuffle: (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; },
    color: () => FlxColor.fromRGB(Math.random() * 255, Math.random() * 255, Math.random() * 255),
  },
  sound: {
    volume: 1, muted: false, list: [],
    play(path, volume = 1, looped = false, group, autoDestroy, onComplete) { const s = new FlxSound(path && path.__path || path, volume, looped); s.onComplete = onComplete; s.play(); FlxG.sound.list.push(s); return s; },
    load(path, volume = 1, looped = false) { const s = new FlxSound(path, volume, looped); FlxG.sound.list.push(s); return s; },
    _music: null,
    playMusic(path, volume = 1, looped = true) {
      if (FlxG.sound._music) FlxG.sound._music.stop();
      const m = new FlxSound(path && path.__path || path, volume, looped); m.assetPath = String(path); m.persist = true; m.play();
      FlxG.sound._music = m; return m;
    },
    get music() { return G && !G.isMenu ? G.musicProxy : FlxG.sound._music; },
    set music(v) { FlxG.sound._music = v; },
    pause() {}, resume() {}, destroy() {},
  },
  keys: { get justPressed() { return keyProxy(keyState.pressed); }, get pressed() { return keyProxy(keyState.down); }, get justReleased() { return keyProxy(keyState.released); }, anyJustPressed: (a) => a.some((k) => keyProxy(keyState.pressed)[k]) },
  mouse: {
    x: 0, y: 0, screenX: 0, screenY: 0, justPressed: false, pressed: false, justReleased: false, justPressedRight: false, pressedRight: false, visible: true, wheel: 0, enabled: true, useSystemCursor: true,
    deltaX: 0, deltaY: 0, justMoved: false,
    load() {}, unload() {},
    getScreenPosition(cam, p) { p = p || new FlxPoint(); return p.set(this.screenX, this.screenY); },
    getWorldPosition(cam, p) { p = p || new FlxPoint(); return p.set(this.x, this.y); },
    getPosition(p) { p = p || new FlxPoint(); return p.set(this.x, this.y); },
    // Is the mouse over this sprite, as drawn by its camera?
    overlaps(o, cam) {
      if (!o) return false;
      cam = cam || (o.cameras && o.cameras[0]) || (G && G.camGame);
      const sx = cam ? cam.scroll.x * (o.scrollX != null ? o.scrollX : 1) : 0, sy = cam ? cam.scroll.y * (o.scrollY != null ? o.scrollY : 1) : 0;
      const z = cam ? cam.zoom || 1 : 1, cx = cam ? (cam.x || 0) : 0, cy = cam ? (cam.y || 0) : 0;
      const l = (o.x - sx - W / 2) * z + W / 2 + cx, t = (o.y - sy - H / 2) * z + H / 2 + cy;
      const w = (o.width || 0) * z, h = (o.height || 0) * z;
      return this.screenX >= l && this.screenX <= l + w && this.screenY >= t && this.screenY <= t + h;
    },
  },
  save: { data: saveData, flush: () => { try { localStorage.setItem('bh-save', JSON.stringify(saveData, saveReplacer)); } catch (e) { /* storage full or blocked */ } return true; }, bind() {}, erase() { for (const k in saveData) delete saveData[k]; FlxG.save.flush(); }, name: 'bikini-horrors', path: 'browser', isBound: true, get isEmpty() { return Object.keys(saveData).length === 0; } },
  stage: { window: { title: '' } },
  game: { get stage() { return FlxG.stage; }, get _requestedState() { return MENU.pending; }, set _requestedState(v) { requestSwitch(v); } },
  signals: { postUpdate: signal({}, 's'), preUpdate: signal({}, 's2'), focusLost: signal({}, 's3'), focusGained: signal({}, 's4') },
  resetState: () => (G && G.isMenu ? menuReset() : restartSong()), switchState: (st) => requestSwitch(st), openSubState(sub) { if (G && G.isMenu) menuOpenSub(sub); }, resizeWindow() {}, resizeGame() {}, addChildBelowMouse() {}, removeChild() {},
  log: { add: (...a) => console.log(...a) },
  overlap: () => false, collide: () => false,
  get state() { return G ? (G.isMenu ? G.self : G.ps) : null; },
  plugins: { add() {}, get() { return null; } },
  bitmap: { add: () => null },
  console: { registerFunction() {} },
};
const FlxMath = {
  lerp: (a, b, t) => a + (b - a) * t, bound: (v, min, max) => Math.max(min == null ? -Infinity : min, Math.min(max == null ? Infinity : max, v)),
  roundDecimal: (v, p) => { const k = 10 ** p; return Math.round(v * k) / k; }, remapToRange: (v, a1, b1, a2, b2) => a2 + (v - a1) * (b2 - a2) / (b1 - a1),
  fastSin: Math.sin, fastCos: Math.cos, isOdd: (n) => n % 2 !== 0, isEven: (n) => n % 2 === 0, signOf: (n) => (n < 0 ? -1 : 1), wrap: (v, min, max) => { const r = max - min + 1; while (v < min) v += r; while (v > max) v -= r; return v; },
  inBounds: (v, a, b) => v >= a && v <= b, equal: (a, b, d = 1e-7) => Math.abs(a - b) <= d, distanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y), maxInt: 2147483647, MAX_VALUE_FLOAT: 1.79e308,
};
const HxMath = Object.assign(Object.create(Math), {
  POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity, NaN: NaN, isNaN: Number.isNaN, isFinite: Number.isFinite,
  fround: Math.round, ffloor: Math.floor, fceil: Math.ceil, random: Math.random,
});
const Std = {
  int: (v) => (v == null ? 0 : Math.trunc(v)), parseInt: (s) => { const n = parseInt(s); return isNaN(n) ? null : n; }, parseFloat: (s) => parseFloat(s),
  string: (v) => HScript.str(v), random: (n) => Math.floor(Math.random() * n), isOfType: (v, t) => !!(t && typeof t === 'function' && v instanceof t), is: (v, t) => Std.isOfType(v, t),
  downcast: (v) => v, instance: (v) => v,
};
const StringTools = {
  replace: (s, a, b) => String(s).split(a).join(b), startsWith: (s, p) => String(s).startsWith(p), endsWith: (s, p) => String(s).endsWith(p), trim: (s) => String(s).trim(),
  ltrim: (s) => String(s).trimStart(), rtrim: (s) => String(s).trimEnd(), contains: (s, p) => String(s).includes(p), lpad: (s, c, l) => { s = String(s); while (s.length < l) s = c + s; return s; },
  rpad: (s, c, l) => { s = String(s); while (s.length < l) s += c; return s; }, hex: (n, d = 0) => (n >>> 0).toString(16).toUpperCase().padStart(d, '0'), isSpace: (s, i) => /\s/.test(String(s)[i] || ''),
  urlEncode: encodeURIComponent, urlDecode: decodeURIComponent, htmlEscape: (s) => s, fastCodeAt: (s, i) => String(s).charCodeAt(i),
};
const Reflect = {
  field: (o, f) => (o == null ? null : HScript.getField(o, f, true)), setField: (o, f, v) => { if (o != null) HScript.setField(o, f, v); }, getProperty: (o, f) => (o == null ? null : HScript.getField(o, f, true)),
  setProperty: (o, f, v) => { if (o != null) HScript.setField(o, f, v); }, hasField: (o, f) => o != null && f in o, fields: (o) => (o ? Object.keys(o) : []), isFunction: (f) => typeof f === 'function',
  callMethod: (o, f, args) => (typeof f === 'function' ? f.apply(o, args || []) : null), deleteField: (o, f) => delete o[f], copy: (o) => ({ ...o }), compare: (a, b) => (a < b ? -1 : a > b ? 1 : 0),
};
const HxType = { getClassName: (c) => (c && c.name) || 'Object', resolveClass: () => null, typeof: (v) => typeof v, getClass: (v) => v && v.constructor, enumIndex: () => 0, createInstance: (C, a) => new C(...(a || [])) };
const Lambda = { has: (a, v) => HScript.iter(a).includes(v), exists: (a, f) => HScript.iter(a).some((x) => f(x)), count: (a, f) => (f ? HScript.iter(a).filter(f).length : HScript.iter(a).length), array: (a) => HScript.iter(a), map: (a, f) => HScript.iter(a).map(f), filter: (a, f) => HScript.iter(a).filter(f), find: (a, f) => HScript.iter(a).find(f) || null, indexOf: (a, v) => HScript.iter(a).indexOf(v), iter: (a, f) => HScript.iter(a).forEach(f), empty: (a) => !HScript.iter(a).length, fold: (a, f, first) => HScript.iter(a).reduce((acc, x) => f(x, acc), first) };
const Paths = {
  image: (p) => 'images/' + p, sound: (p) => 'sounds/' + p, music: (p) => 'music/' + p, video: (p) => 'videos/' + p, font: (p) => 'fonts/' + p,
  file: (p) => p, txt: (p) => 'data/' + p + '.txt', json: (p) => 'data/' + p + '.json', xml: (p) => 'data/' + p + '.xml', script: (p) => p, shader: (p) => p, getPath: (p) => p,
  inst: (s) => 'songs/' + s + '/song/Inst', voices: (s, d, suf = '') => 'songs/' + s + '/song/Voices' + suf, soundRandom: (p, a, b) => 'sounds/' + p + FlxG.random.int(a, b),
  getSparrowAtlas: (p) => syncAtlas(p) || makeLazyAtlas(p), getFrames: (p) => syncAtlas(p) || makeLazyAtlas(p), getPackerAtlas: (p) => syncAtlas(p) || makeLazyAtlas(p),
  getAsepriteAtlas: (p) => syncAtlas(p) || makeLazyAtlas(p),
};
// An atlas that isn't loaded yet: the sprite picks the real one up when it arrives.
function makeLazyAtlas(p) { const lazy = { lazy: true, frames: [], img: null, kk: 1, path: p }; return lazy; }
const Assets = {
  exists: (p) => { p = String(p).replace(/\\/g, '/').replace(/^assets\//, ''); return FILES.has(p) || FILES.has('base/' + p) || !!findImage(p.replace(/\.(png|webp|jpg)$/, '')) || !!findFile(p.replace(/\.(ogg|xml|json|txt|hx)$/, ''), ['.ogg', '.xml', '.json', '.txt', '.hx']); },
  getText: (p) => SYNC_TEXT.get(String(p).replace(/^assets\//, '')) || '',
  getBytes: () => null,
  getBitmapData: (p) => { const a = syncAtlas(p); return a ? { width: a.img.width, height: a.img.height, bitmap: a.img } : null; },
  list: () => [...FILES],
};
const SYNC_TEXT = new Map();
const Options = { downscroll: false, gameplayShaders: false, flashingMenu: true, lowMemoryMode: false, antialiasing: true, ghostTapping: true, camZoomOnBeat: true, naughtyness: true, splashesEnabled: false, autoPause: true, songOffset: 0 };
Object.defineProperty(Options, 'downscroll', { get: () => !!opts.down });
// Shaders can't run on a 2D canvas: scripts get an object that accepts any setting and does nothing.
// CustomShader: keeps the values scripts set (shaders.js runs the few it knows; the rest do nothing).
function shaderStub(name) {
  const s = { name: String(name), __shader: true, __data: {}, setFloat(k, v) { s[k] = v; }, setInt(k, v) { s[k] = v; }, setBool(k, v) { s[k] = v; }, setFloatArray(k, v) { s[k] = v; }, hset(k, v) { s[k] = v; }, hget(k) { return s[k] === undefined ? null : s[k]; } };
  const data = new Proxy({}, { get: (t, k) => s.__data[k] || (s.__data[k] = { value: [0] }) });
  return new Proxy(s, { get: (t, k) => (k in t ? t[k] : (k === 'data' ? data : 0)), set: (t, k, v) => { t[k] = v; return true; } });
}
const CustomShader = { __new: (n) => shaderStub(n) };
const FunkinShader = CustomShader;
const WindowUtils = { winTitle: '', resetTitle() {}, set prefix(v) {}, get prefix() { return ''; } };
const appWindow = { title: '', x: 0, y: 0, width: W, height: H, move() {}, resize() {}, borderless: false, opacity: 1, focus() {}, alert() {}, setIcon() {}, close() {}, minimized: false, maximized: false, fullscreen: false };
const stubClass = (name) => { const C = function () { const o = new FlxSprite(); o.__stub = name; return o; }; C.__new = (...a) => new C(...a); return C; };
const FlxBar = { __new: (x = 0, y = 0, dir, w = 100, h = 10) => { const b = new FlxSprite(x, y); b.makeGraphic(w, h, 0x00000000); b.value = 0; b.percent = 0; b.numDivisions = 100; b.createFilledBar = () => b; b.createColoredEmptyBar = () => b; b.createColoredFilledBar = () => b; b.createGradientBar = () => b; b.setRange = () => {}; b.setParent = () => {}; b.updateBar = () => {}; return b; } };
const FlxBarFillDirection = { LEFT_TO_RIGHT: 0, RIGHT_TO_LEFT: 1, TOP_TO_BOTTOM: 2, BOTTOM_TO_TOP: 3 };
const FlxBackdrop = { __new: (graphic, axes = 3, sx = 0, sy = 0) => { const s = new FlxSprite(0, 0, graphic); s.repeatAxes = axes; s.spacingX = sx; s.spacingY = sy; s.velocity = new FlxPoint(); s.isBackdrop = true; return s; } };
// Particle emitters aren't drawn yet: scripts get an empty group that accepts any setting.
function anyStub() {
  const range = () => ({ set() {}, start: { set() {} }, end: { set() {} }, min: 0, max: 0, active: true });
  const g = new FlxGroup();
  const p = new Proxy(g, { get: (t, k) => (k in t ? t[k] : (typeof k !== 'string' || k.startsWith('__') ? undefined : /Range|velocity|speed|lifespan|alpha|scale|color|angle|drag|acceleration|elasticity|launchAngle|angularVelocity/.test(k) ? (t[k] = range()) : () => p)), set: (t, k, v) => { t[k] = v; return true; } });
  return p;
}
// Particles (FlxTypedEmitter): girona/aloha/who stages throw birds, rain and folders with these.
class FlxParticle extends FlxSprite {
  constructor() { super(); this.exists = false; this.alive = false; this.lifespan = 0; this.age = 0; }
}
FlxParticle.__new = () => new FlxParticle();
function emitRange(n) { // FlxRangeBounds-like: set(min..., max...) with start/end halves for alpha and scale
  const r = { active: true, args: [], set(...a) { this.args = a; this.start.set(...a.slice(0, 2)); return this; } };
  r.start = { min: 0, max: 0, set(a, b) { this.min = a; this.max = b == null ? a : b; } };
  r.end = { min: 0, max: 0, set(a, b) { this.min = a; this.max = b == null ? a : b; } };
  r.set = function (...a) { this.args = a; return this; };
  r.n = n; return r;
}
class FlxTypedEmitterImpl extends FlxGroup {
  constructor(x = 0, y = 0, size = 0) {
    super(); this.x = x; this.y = y; this.width = 0; this.height = 0; this.maxSize = size; this.launchMode = 1;
    this.emitting = false; this._timer = 0; this.frequency = 0.1; this._quantity = 0; this._count = 0;
    for (const k of ['velocity', 'speed', 'lifespan', 'angle', 'angularVelocity', 'acceleration', 'drag', 'elasticity', 'color', 'launchAngle', 'angularAcceleration', 'angularDrag', 'scale']) this[k] = emitRange(k);
    this.alphaRange = emitRange('alpha'); this.keepScaleRatio = false; this.immovable = false; this.autoUpdateHitbox = false; this.allowCollisions = 0;
  }
  // FlxGroup has its own alpha number; the emitter's alpha is the particle alpha range.
  get alpha() { return this.alphaRange; } set alpha(v) {}
  loadParticles(graphic, quantity = 50, bakedRotations = 16, multiple = false) {
    for (let i = 0; i < quantity; i++) { const pt = new FlxParticle(); if (graphic) pt.loadGraphic(graphic); this.add(pt); }
    return this;
  }
  makeParticles(w = 2, h = 2, color = 0xFFFFFFFF, quantity = 50) {
    for (let i = 0; i < quantity; i++) { const pt = new FlxParticle(); pt.makeGraphic(w, h, color); this.add(pt); }
    return this;
  }
  add(o) { if (o && o.lifespan === undefined) { o.exists = false; o.alive = false; } return super.add(o); }
  start(explode = true, frequency = 0.1, quantity = 0) {
    this.emitting = true; this.exists = true; this._explode = explode; this.frequency = frequency; this._quantity = quantity; this._count = 0; this._timer = 0;
    if (explode) { const n = quantity || this.members.length; for (let i = 0; i < n; i++) this.emitParticle(); this.emitting = false; }
    return this;
  }
  stop() { this.emitting = false; }
  setPosition(x = 0, y = 0) { this.x = x; this.y = y; }
  setSize(w, h) { this.width = w; this.height = h; }
  focusOn(o) { if (o) { this.x = o.x + (o.width || 0) / 2; this.y = o.y + (o.height || 0) / 2; } }
  emitParticle() {
    const pt = this.members.find((m) => m && m.exists === false) || this.members.find((m) => m && m.alive === false);
    if (!pt) return null;
    const rnd = (a, b) => (b == null ? +a || 0 : (+a || 0) + Math.random() * ((+b || 0) - (+a || 0)));
    pt.exists = true; pt.alive = true; pt.visible = true; pt.age = 0;
    pt.x = this.x + Math.random() * this.width - (pt.width || 0) / 2; pt.y = this.y + Math.random() * this.height - (pt.height || 0) / 2;
    const v = this.velocity.args; pt.velocity.x = rnd(v[0], v.length >= 4 ? v[2] : v[0]); pt.velocity.y = rnd(v[1], v.length >= 4 ? v[3] : v[1]);
    const ls = this.lifespan.args; pt.lifespan = ls.length ? rnd(ls[0], ls[1]) : 3;
    const av = this.angularVelocity.args; if (av.length) pt.angularVelocity = rnd(av[0], av[1]);
    const an = this.angle.args; if (an.length) pt.angle = rnd(an[0], an[1]);
    const al = this.alphaRange.args; pt._a0 = al.length ? rnd(al[0], al[1]) : 1; pt._a1 = al.length >= 4 ? rnd(al[2], al[3]) : pt._a0; pt.alpha = pt._a0;
    const sc = this.scale.args; if (sc.length >= 2) { const k = rnd(sc[0], sc.length >= 4 ? sc[2] : sc[0]); pt.scale.set(k, this.keepScaleRatio || sc.length < 4 ? k : rnd(sc[1], sc[3])); }
    if (this.cameras && !pt.cameras) pt.cameras = this.cameras;
    if (pt.onEmit) safeCall(pt.onEmit);
    return pt;
  }
  update(dt) {
    if (this.emitting && !this._explode) {
      this._timer += dt / 1000;
      const f = Math.max(0.005, +this.frequency || 0.1);
      while (this._timer >= f) { this._timer -= f; if (!this._quantity || this._count < this._quantity) { this.emitParticle(); this._count++; } else { this.emitting = false; break; } }
    }
    for (const m of this.members) {
      if (!m || m.exists === false) continue;
      if (m.update) m.update(dt);
      if (m.lifespan > 0) {
        m.age += dt / 1000;
        if (m._a0 !== m._a1) m.alpha = m._a0 + (m._a1 - m._a0) * Math.min(1, m.age / m.lifespan);
        if (m.age >= m.lifespan) { m.exists = false; m.alive = false; }
      }
    }
  }
  draw(c, cam) {
    if (!this.visible || this.exists === false) return;
    for (const m of this.members) {
      if (!m || m.exists === false) continue;
      if (m.cameras && !m.cameras.includes(cam)) continue;
      m.draw(c, cam);
    }
  }
}
const FlxTypedEmitter = { __new: (...a) => new FlxTypedEmitterImpl(...a) };
const FlxEmitter = FlxTypedEmitter;
const FlxTrail = { __new: () => { const g = new FlxGroup(); g.resetTrail = () => {}; return g; } };

// Velocity for sprites that scripts move with velocity.x / velocity.y.
Object.defineProperty(Sprite.prototype, 'velocity', { get() { return this._vel || (this._vel = new FlxPoint()); }, set(v) { this._vel = v; } });
Object.defineProperty(Sprite.prototype, 'acceleration', { get() { return this._acc || (this._acc = new FlxPoint()); } });
Object.defineProperty(Sprite.prototype, 'angularVelocity', { get() { return this._angVel || 0; }, set(v) { this._angVel = v; } });
const _spriteUpdate = Sprite.prototype.update;
Sprite.prototype.update = function (dt) {
  if (this.paused) return;
  _spriteUpdate.call(this, dt * (this.timeScale || 1));
  if (this._vel && (this._vel.x || this._vel.y)) { this.x += this._vel.x * dt / 1000; this.y += this._vel.y * dt / 1000; }
  if (this._acc && (this._acc.x || this._acc.y)) { this.velocity.x += this._acc.x * dt / 1000; this.velocity.y += this._acc.y * dt / 1000; }
  if (this._angVel) this.angle += this._angVel * dt / 1000;
  if (this.finished && !this._finSent && this.anim) { this._finSent = true; if (this.finishCallback) safeCall(this.finishCallback, this.anim); if (this.onFinishSig) this.onFinishSig.dispatch(this.anim); }
  if (!this.finished) this._finSent = false;
};
// Lazy atlases from Paths.getSparrowAtlas fill in once loaded.
const _setAtlas = Sprite.prototype.setAtlas;
Sprite.prototype.setAtlas = function (a) {
  if (a && a.lazy) { const me = this; this.atlas = null; assetAtlas(a.path).then((real) => { if (real) me.setAtlas(real); }); return; }
  _setAtlas.call(this, a);
  // Animations asked for before the sheet arrived.
  if (a && this.pendingPrefix) { const pend = this.pendingPrefix; this.pendingPrefix = null; pend.forEach((x) => this._addAnim(...x)); }
  if (a && this._pendOff) { const po = this._pendOff; this._pendOff = null; for (const k in po) this.addOffset(k, po[k][0], po[k][1]); }
  if (a && this.wantAnim) { const w = this.wantAnim; this.wantAnim = null; this.play(w, true); }
};
const _addAnimOrig = Sprite.prototype._addAnim;
Sprite.prototype._addAnim = function (...a) { if (!this.atlas) { (this.pendingPrefix = this.pendingPrefix || []).push(a); return; } return _addAnimOrig.apply(this, a); };
const _play = Sprite.prototype.play;
Sprite.prototype.play = function (name, force) { if (!this.atlas) { this.wantAnim = name; return false; } return _play.call(this, name, force); };

// ------------------------------------------------------------ class lookup for scripts
const SCRIPT_CLASSES = {
  FlxSprite, FunkinSprite, FlxText, FunkinText, FlxGroup, FlxTypedGroup, FlxSpriteGroup, FlxTypedSpriteGroup, FlxCamera, FlxSound, FlxTimer, FlxTween, FlxEase, FlxColor, FlxG, FlxMath,
  FlxPoint, FlxRect, FlxAxes, FlxTextBorderStyle, FlxTextAlign, FlxTweenType, FlxBar, FlxBarFillDirection, FlxBackdrop, FlxTrail, FlxTypedEmitter, FlxEmitter, FlxParticle, FlxEmitterMode: { SQUARE: 0, CIRCLE: 1 }, Std, StringTools, Reflect, Type: HxType, Lambda, Math: HxMath,
  Paths, Assets, Options, CustomShader, FunkinShader, WindowUtils, Date: { now: () => ({ getTime: () => Date.now(), getHours: () => new Date().getHours(), getMinutes: () => new Date().getMinutes(), getSeconds: () => new Date().getSeconds(), getDay: () => new Date().getDay(), getDate: () => new Date().getDate(), getMonth: () => new Date().getMonth(), getFullYear: () => new Date().getFullYear() }) },
  Sys: { time: () => Date.now() / 1000, cpuTime: () => performance.now() / 1000, getEnv: () => null, sleep() {} }, Timer: { stamp: () => performance.now() / 1000 },
  FlxAngle: { asRadians: (d) => d * Math.PI / 180, asDegrees: (r) => r * 180 / Math.PI, TO_RAD: Math.PI / 180, TO_DEG: 180 / Math.PI, angleBetween: (a, b, deg) => { const r = Math.atan2(b.y - a.y, b.x - a.x); return deg ? r * 180 / Math.PI : r; } },
  FlxVelocity: { moveTowardsPoint() {} }, FlxObject: FlxSprite, FlxBasic: FlxSprite, FlxStrip: stubClass('FlxStrip'), FlxSkewedSprite: FlxSprite, FlxAnimate: stubClass('FlxAnimate'),
  HealthIcon: stubClass('HealthIcon'), Alphabet: stubClass('Alphabet'), FlxVideo: { __new: () => videoStub() }, FlxVideoSprite: { __new: (x, y) => (typeof MenuVideo !== 'undefined' ? new MenuVideo(x, y) : videoStub()) }, VideoHandler: { __new: () => videoStub() }, MP4Handler: { __new: () => videoStub() },
  FlxTypeText: { __new: (x, y, w, text, size) => { const t = new FlxText(x, y, w, '', size); t.fullText = text; t.start = (delay = 0.05, force, autoErase, sounds, cb) => { let i = 0; const tm = new FlxTimer().start(delay, () => { i++; t.text = String(t.fullText).slice(0, i); if (i >= t.fullText.length) { tm.cancel(); if (cb) safeCall(cb); } }, 0); }; t.resetText = (s) => { t.fullText = s; t.text = ''; }; t.skip = () => { t.text = t.fullText; }; t.sounds = []; return t; } },
  FlxGradient: { createGradientFlxSprite: (w, h, colors) => { const s = new FlxSprite(); s.makeGraphic(w, h, (colors && colors[colors.length - 1]) || 0xFF000000); return s; } },
  FlxSpriteUtil: { drawRect() {}, drawCircle() {}, fill() {}, screenWrap() {}, flicker(o, dur = 1, interval = 0.04, endVisibility = true) { const t = new FlxTimer().start(interval, (tm) => { o.visible = !o.visible; if (tm.finished) o.visible = endVisibility; }, Math.max(1, Math.round(dur / interval))); } },
  FlxFlicker: { flicker(o, dur = 1, interval = 0.04, endVisibility = true, force, cb) { new FlxTimer().start(interval, (tm) => { o.visible = !o.visible; if (tm.finished) { o.visible = endVisibility; if (cb) safeCall(cb); } }, Math.max(1, Math.round(dur / interval))); } },
  ShaderFilter: { __new: (s) => ({ shader: s }) }, BlendMode: { ADD: 'lighter', MULTIPLY: 'multiply', SCREEN: 'screen', NORMAL: null, OVERLAY: 'overlay', DARKEN: 'darken', LIGHTEN: 'lighten', DIFFERENCE: 'difference', SUBTRACT: 'difference', ALPHA: null, ERASE: 'destination-out', INVERT: 'difference' },
  FlxDirectionFlags: { LEFT: 1, RIGHT: 16, UP: 256, DOWN: 4096 }, Json: { parse: (s) => JSON.parse(s), stringify: (o, r, sp) => JSON.stringify(o, null, sp) }, Xml: { parse: (s) => parseXML(s) },
  EReg: { __new: (p, f) => { const r = new RegExp(p, f); return { match: (s) => { r.lastIndex = 0; const m = r.exec(s); r.m = m; return !!m; }, matched: (i) => (r.m ? r.m[i] : null), replace: (s, b) => String(s).replace(r, b.replace(/\$(\d)/g, '$$$1')), split: (s) => String(s).split(r) }; } },
  StringMap: Map, IntMap: Map, ObjectMap: Map, Map, Array, String, Int: Number, Float: Number, Bool: Boolean, Dynamic: Object,
  FlxAtlasFrames: { fromSparrow: (img) => Paths.getSparrowAtlas(String(img).replace(/^images\//, '')) }, FlxGraphic: { fromAssetKey: (k) => k },
  Highscore: { getScore: () => 0 }, FunkinSave: { getSongHighscore: () => ({ score: 0, accuracy: 0, misses: 0 }), save: () => {}, flush: () => {} },
  MusicBeatState: { skipTransIn: false, skipTransOut: false }, ModState: { __new: (name, data) => ({ __modState: String(name), data }) }, ModSubState: { __new: (name, data) => ({ __modSub: String(name), data }) },
  MainMenuState: { __new: () => ({ __state: 'MainMenuState' }) }, FreeplayState: { __new: () => ({ __state: 'FreeplayState' }) }, StoryMenuState: { __new: () => ({ __state: 'StoryMenuState' }) },
  PauseSubState: function () { return {}; }, GameOverSubstate: function () { return {}; }, TitleState: { __new: () => ({ __state: 'TitleState' }) }, CoolUtil: { coolTextFile: () => [], playMenuSong() {}, playMusic() {}, getSizeString: () => '' },
  NativeAPI: { allocConsole() {}, setDarkMode() {} }, Application: { current: { window: appWindow } }, Lib: { application: { window: appWindow }, current: { stage: FlxG.stage } },
  Character: { __new: (x, y, name, isPlayer) => makeScriptCharacter(x, y, name, isPlayer) },
  Note: function () {}, StrumLine: function () {}, Strum: function () {}, Stage: null, Interp: null, Script: null, Http: { __new: () => ({ request() {}, onData: null, onError: null }) },
};
function videoStub() {
  const v = new FlxSprite();
  v.bitmap = { onEndReached: signal({}, 'a'), onFormatSetup: signal({}, 'b'), bitmapData: null, onOpening: signal({}, 'c') };
  v.load = (p) => { v.vpath = p; return true; }; v.play = () => { if (v.vpath) playVideo(String(v.vpath).replace(/^videos\//, '').replace(/\.mp4$/, '')); return true; };
  v.pause = () => {}; v.resume = () => {}; v.stop = () => {}; v.playVideo = (p) => { playVideo(String(p).replace(/^videos\//, '').replace(/\.mp4$/, '')); }; v.finishCallback = null; v.onEndReached = v.bitmap.onEndReached;
  return v;
}
function makeScriptCharacter(x, y, name, isPlayer) {
  const placeholder = new FlxSprite(x, y);
  placeholder.singTimer = 0; placeholder.holdTime = 4; placeholder.dance = () => {}; placeholder.isPlayer = !!isPlayer; placeholder.curCharacter = name;
  loadCharacter(name, !!isPlayer).then((ch) => {
    if (!ch) return;
    const keep = { x: placeholder.x, y: placeholder.y, visible: placeholder.visible, alpha: placeholder.alpha, cameras: placeholder.cameras, scrollX: placeholder.scrollX, scrollY: placeholder.scrollY };
    Object.setPrototypeOf(placeholder, Object.getPrototypeOf(ch));
    for (const k of Object.keys(ch)) if (!(k in keep)) placeholder[k] = ch[k];
    placeholder.x = keep.x; placeholder.y = keep.y;
    placeholder.dance();
  });
  return placeholder;
}
