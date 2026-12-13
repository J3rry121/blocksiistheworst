// Runs some of the mod's GLSL shaders (CustomShader) through WebGL.
// Only shaders listed in SHADER_MODES run; every other CustomShader stays a harmless stub.
// "screen" shaders draw a procedural effect from gl_FragCoord (screen pixels, like OpenFL does) and are
// clipped to the sprite they are set on.
'use strict';

const SHADER_MODES = {
  // Barnacles' fire. It only shows once a script raises "intensitiy" (sic) above 0.
  roaring_flame_cut: { mode: 'screen', skip: (u) => !(+u.intensitiy > 0) },
};
const SHADER_RES = 0.5; // render at half the game's resolution, then scale up
// gl_FragCoord in the desktop game counts window pixels; the mod was made for a 1920x1080 window.
const SHADER_WINDOW = 1.5;

const GLFX = { canvas: null, gl: null, buf: null, progs: new Map(), failed: false };

function glfxInit() {
  if (GLFX.gl || GLFX.failed) return GLFX.gl;
  try {
    const cv = document.createElement('canvas');
    cv.width = Math.round(W * SHADER_RES); cv.height = Math.round(H * SHADER_RES);
    const gl = cv.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) { GLFX.failed = true; return null; }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    Object.assign(GLFX, { canvas: cv, gl, buf });
  } catch (e) { GLFX.failed = true; }
  return GLFX.gl;
}

// OpenFL's "#pragma header" names, for shaders that draw on their own (they get no bitmap).
const FRAG_HEADER = `precision highp float;
uniform vec2 openfl_TextureSize;
uniform vec2 _fcScale;
uniform sampler2D bitmap;
varying vec2 openfl_TextureCoordv;
#define openfl_Alphav 1.0
vec4 flixel_texture2D(sampler2D b, vec2 uv) { return texture2D(b, uv); }
`;
const VERT_SRC = `attribute vec2 pos; varying vec2 openfl_TextureCoordv;
void main() { openfl_TextureCoordv = pos * 0.5 + 0.5; gl_Position = vec4(pos, 0.0, 1.0); }`;

function glfxProgram(name) {
  if (GLFX.progs.has(name)) return GLFX.progs.get(name);
  GLFX.progs.set(name, null); // loading
  const p = findFile('shaders/' + name, ['.frag']);
  if (!p) return null;
  fetchText(p).then((src) => {
    const gl = glfxInit(); if (!gl || !src) return;
    // Screen pixels as OpenFL sees them: our canvas is smaller than the game, so scale gl_FragCoord back up.
    const body = src.replace(/#pragma\s+header/g, '').replace(/#pragma\s+body/g, '').replace(/\bgl_FragCoord\b/g, '_fc');
    const frag = FRAG_HEADER + 'vec4 _fc;\n' + body.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void main() {\n_fc = vec4(gl_FragCoord.xy * _fcScale, gl_FragCoord.zw);');
    const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT_SRC)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      const uniforms = [...src.matchAll(/uniform\s+(float|int|bool|vec2|vec3|vec4)\s+(\w+)\s*;/g)].map((m) => ({ type: m[1], name: m[2], loc: gl.getUniformLocation(prog, m[2]) }));
      GLFX.progs.set(name, { prog, uniforms, pos: gl.getAttribLocation(prog, 'pos'), size: gl.getUniformLocation(prog, 'openfl_TextureSize'), scale: gl.getUniformLocation(prog, '_fcScale') });
    } catch (e) { console.warn('[shader] ' + name + ': ' + e.message); }
  }).catch(() => {});
  return null;
}

// A uniform's value as the script set it: shader.time = x, or shader.data.time.value = [x].
function shaderValue(sh, name) {
  let v = sh[name];
  if ((v === undefined || v === 0) && sh.__data && sh.__data[name]) v = sh.__data[name].value;
  if (Array.isArray(v) && v.length === 1) v = v[0];
  return v;
}

// Draw a sprite that has a running shader. Returns false to let the normal drawing happen instead.
function drawShaderSprite(spr, c, cam) {
  const sh = spr._shader; const mode = sh && SHADER_MODES[sh.name]; if (!mode) return false;
  if (typeof lowQuality === 'function' && lowQuality()) return true; // low quality: no shader effects
  if (mode.skip && mode.skip(new Proxy({}, { get: (t, k) => shaderValue(sh, k) }))) return true; // nothing to show
  const p = glfxProgram(sh.name); const gl = GLFX.gl; if (!p || !gl) return true;
  gl.viewport(0, 0, GLFX.canvas.width, GLFX.canvas.height);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(p.prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, GLFX.buf);
  gl.enableVertexAttribArray(p.pos); gl.vertexAttribPointer(p.pos, 2, gl.FLOAT, false, 0, 0);
  gl.uniform2f(p.size, spr.baseW || W, spr.baseH || H);
  gl.uniform2f(p.scale, SHADER_WINDOW / SHADER_RES, SHADER_WINDOW / SHADER_RES);
  for (const u of p.uniforms) {
    let v = shaderValue(sh, u.name);
    if (u.type === 'float') gl.uniform1f(u.loc, +v || 0);
    else if (u.type === 'int' || u.type === 'bool') gl.uniform1i(u.loc, v === true ? 1 : (+v || 0));
    else { const n = +u.type.slice(3); v = Array.isArray(v) ? v : []; const a = Array.from({ length: n }, (_, i) => +v[i] || 0); gl['uniform' + n + 'fv'](u.loc, a); }
  }
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  // Clip to the sprite where the camera draws it, then lay the effect over the whole screen.
  const px = spr.x - (cam ? cam.scroll.x * spr.scrollX : 0) - spr.offX, py = spr.y - (cam ? cam.scroll.y * spr.scrollY : 0) - spr.offY;
  const w = spr.baseW * spr.sx, h = spr.baseH * spr.sy;
  c.save();
  c.globalAlpha *= spr.alpha;
  c.beginPath(); c.rect(px + spr.baseW / 2 - w / 2, py + spr.baseH / 2 - h / 2, w, h); c.clip();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(GLFX.canvas, 0, 0, W, H);
  c.restore();
  return true;
}
