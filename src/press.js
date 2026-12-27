// Draws the paper and every letter on it with one shader, so any number of letters stays sharp at any zoom.
import { SUB_X, SUB_Y, SUBS, CELL_ASPECT } from './ascii.js';

// Letters are drawn on a 48 x 80 sheet but stored at 64 x 128: only powers of two shrink evenly, and at full detail
// a letter is smaller than two pixels.
const PW = 48, PH = PW / CELL_ASPECT;
const GW = 64, GH = 128;
export const MARGIN = 0.07; // the strip with the sprocket holes, as a share of the picture's width

const VERT = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2D uFg, uBg, uPhoto;
uniform sampler2DArray uLetters;
uniform vec2 uOffset, uGrid;
uniform float uHeight, uScale, uAspect, uPhotoMix;
uniform int uPaper; // 0 striped, 1 white, 2 black
uniform bool uBare; // saving: the picture only, no paper around it
out vec4 color;
const float M = ${MARGIN.toFixed(3)};

vec3 blank(float y) {
  if (uPaper == 2) return vec3(16., 22., 20.) / 255.;
  bool bar = uPaper == 0 && mod(floor(floor(y / uAspect * uGrid.y) / uGrid.y * 24.), 2.) == 1.;
  return (bar ? vec3(214., 239., 222.) : vec3(252., 252., 250.)) / 255.;
}

vec4 at(vec2 px) {
  vec2 q = (px - uOffset) / uScale; // picture is 0..1 across and 0..uAspect down
  if (!uBare) {
    vec2 over = max(vec2(max(-M - q.x, q.x - 1. - M), -M * .8 - q.y), 0.);
    float hole = 1.;
    if (q.x < 0. || q.x > 1.) {
      float side = q.x < 0. ? -M * .55 : 1. + M * .55;
      hole = length(vec2(q.x - side, mod(q.y, M) - M * .5)) - M * .2;
    }
    if (over.x + over.y > 0. || hole < 0.) {
      float d = over.x + over.y > 0. ? length(over) : 0.;
      return vec4(vec3(.03, .16, .13), 1.) * .22 * exp(-d * 42.);
    }
  }
  if (q.x < 0. || q.x >= 1. || q.y < 0. || q.y >= uAspect) {
    vec3 p = blank(q.y);
    float edge = min(abs(q.x + M * .1), abs(q.x - 1. - M * .1));
    if (edge < .0008 && mod(q.y, M * .16) < M * .08) p *= .8; // perforation
    return vec4(p, 1.);
  }
  vec2 cell = q / vec2(1., uAspect) * uGrid;
  ivec2 id = ivec2(min(cell, uGrid - 1.));
  vec4 fg = texelFetch(uFg, id, 0);
  float lod = log2(${GH.toFixed(1)} / (uScale * uAspect / uGrid.y));
  float ink = textureLod(uLetters, vec3(fract(cell), floor(fg.a * 255. + .5)), max(lod, 0.)).r;
  vec3 c = mix(texelFetch(uBg, id, 0).rgb, fg.rgb, ink);
  if (uPhotoMix > 0.) c = mix(c, texture(uPhoto, q / vec2(1., uAspect)).rgb, uPhotoMix);
  return vec4(c, 1.);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uHeight - gl_FragCoord.y);
  color = (at(px + vec2(-.25, -.25)) + at(px + vec2(.25, -.25)) + at(px + vec2(-.25, .25)) + at(px + vec2(.25, .25))) / 4.;
}`;

export function createPress(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const u = (name) => gl.getUniformLocation(program, name);

  const texture = (unit, name, target, filter) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, t);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(u(name), unit);
  };
  texture(0, 'uFg', gl.TEXTURE_2D, gl.NEAREST);
  texture(1, 'uBg', gl.TEXTURE_2D, gl.NEAREST);
  texture(2, 'uPhoto', gl.TEXTURE_2D, gl.LINEAR);
  texture(3, 'uLetters', gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR);

  const loc = Object.fromEntries(['uOffset', 'uGrid', 'uHeight', 'uScale', 'uAspect', 'uPhotoMix', 'uPaper', 'uBare'].map((n) => [n, u(n)]));

  return {
    maxSide: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192),
    setLetters({ pixels, count }) {
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, GW, GH, count, 0, gl.RED, gl.UNSIGNED_BYTE, pixels);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    },
    setCells({ cols, rows, fg, bg }) {
      for (const [unit, data] of [[gl.TEXTURE0, fg], [gl.TEXTURE1, bg]]) {
        gl.activeTexture(unit);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      }
      gl.uniform2f(loc.uGrid, cols, rows);
    },
    setPhoto(source) {
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    },
    /** scale: screen pixels across the picture. x, y: its top left corner on screen. */
    draw({ scale, x, y, aspect, paper, photoMix = 0, bare = false }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(loc.uOffset, x, y);
      gl.uniform1f(loc.uHeight, canvas.height);
      gl.uniform1f(loc.uScale, scale);
      gl.uniform1f(loc.uAspect, aspect);
      gl.uniform1f(loc.uPhotoMix, photoMix);
      gl.uniform1i(loc.uPaper, ['striped', 'white', 'black'].indexOf(paper));
      gl.uniform1i(loc.uBare, bare ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

const pen = Object.assign(document.createElement('canvas'), { width: GW, height: GH }).getContext('2d', { willReadFrequently: true });

/** Draw each letter once and measure where its ink falls. weight: 0 (thin and small) to 1 (fat, touching its neighbors). */
export function cutLetters(chars, family, weight) {
  const pixels = new Uint8Array(GW * GH * chars.length);
  const coverage = new Float32Array(chars.length * SUBS);
  pen.setTransform(GW / PW, 0, 0, GH / PH, 0, 0);
  pen.font = `400 100px ${family}`;
  const size = (PW / pen.measureText('M').width) * 100 * (0.88 + weight * 0.24);
  pen.font = `400 ${size}px ${family}`;
  pen.textAlign = 'center';
  pen.lineJoin = 'round';
  pen.lineWidth = weight * weight * PW * 0.3;
  const cap = pen.measureText('H').actualBoundingBoxAscent;
  const baseline = (PH + cap) / 2 - PH * 0.03;
  const perPoint = (GW / SUB_X) * (GH / SUB_Y) * 255;
  chars.forEach((char, g) => {
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, PW, PH);
    pen.fillStyle = pen.strokeStyle = '#fff';
    pen.fillText(char, PW / 2, baseline);
    if (pen.lineWidth > 0.5) pen.strokeText(char, PW / 2, baseline);
    const { data } = pen.getImageData(0, 0, GW, GH);
    for (let y = 0, i = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++, i++) {
        const v = data[i * 4];
        pixels[g * GW * GH + i] = v;
        coverage[g * SUBS + Math.floor((y / GH) * SUB_Y) * SUB_X + Math.floor((x / GW) * SUB_X)] += v / perPoint;
      }
    }
  });
  return { pixels, coverage, count: chars.length };
}
