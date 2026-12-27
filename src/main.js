import '@fontsource-variable/familjen-grotesk';
import '@fontsource/dela-gothic-one/latin-400.css';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/vt323';
import './style.css';
import { SUB_X, SUB_Y, gridFor, pickInks, makeMatcher, convert, toText } from './ascii.js';
import { createPress, cutLetters, MARGIN } from './press.js';

const $ = (id) => document.getElementById(id);
const FONTS = { jetbrains: '"JetBrains Mono Variable"', courier: '"Courier Prime"', vt323: '"VT323"' };
const range = (a, b) => Array.from({ length: b.charCodeAt() - a.charCodeAt() + 1 }, (_, i) => String.fromCharCode(a.charCodeAt() + i));
const CHARS = {
  all: range(' ', '~'),
  letters: [' ', ...range('A', 'Z'), ...range('a', 'z')],
  numbers: [' ', ...range('0', '9')],
  symbols: [...' .,:;\'"`-_=+*/\\|!?()[]{}<>^~#%&$@'],
};
const INKS = [1, 2, 3, 4, 5, 6, 8, 12, 16, 32, 0]; // 0 is full color
const EDITABLE = 8;
const DEFAULTS = { detail: 64, density: 58, inks: 10, font: 'jetbrains', chars: 'all', own: 'LOVE', paper: 'black' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const settings = { ...DEFAULTS };
let myInks = null; // inks changed by hand on the ribbon
let photo = null; // canvas holding the current picture
let chars, matcher, cells, inks;
let camera = null;
let facing = 'environment';
const view = { zoom: 1, x: 0, y: 0 }; // x, y: shift from the fitted position, in screen pixels
let feed = 0; // how much of the page is still inside the printer, 0..1

const art = $('art');
const press = createPress(art);
const sampler = document.createElement('canvas').getContext('2d', { willReadFrequently: true });

const columns = () => Math.round(24 * (520 / 24) ** (settings.detail / 100));
const fontReady = () => document.fonts.load(`40px ${FONTS[settings.font]}`);

function say(message) {
  $('notice').textContent = message;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => { $('notice').textContent = ''; }, 6000);
}

/* ---------- printing ---------- */

let dirty = 0;
const LETTERS = 4, COLORS = 2, CELLS = 1;
/** Ask for work on the next frame. Several requests in one frame are done once. */
function refresh(what = 0) {
  dirty |= what;
  if (!refresh.frame) refresh.frame = requestAnimationFrame(render);
}

function render() {
  refresh.frame = 0;
  if (!photo) return;
  if (dirty) print(dirty);
  dirty = 0;
  press.draw({ ...place(), paper: settings.paper, photoMix: $('compare').getAttribute('aria-pressed') === 'true' ? 1 : 0 });
}

function print(what) {
  if (what & LETTERS || !matcher) {
    chars = settings.chars === 'own' ? [...new Set([' ', ...settings.own])] : CHARS[settings.chars];
    const letters = cutLetters(chars, FONTS[settings.font], settings.density / 100);
    matcher = makeMatcher(letters.coverage);
    press.setLetters(letters);
  }
  const grid = gridFor(photo.width, photo.height, columns());
  const w = grid.cols * SUB_X, h = grid.rows * SUB_Y;
  Object.assign(sampler.canvas, { width: w, height: h });
  sampler.imageSmoothingQuality = 'high';
  sampler.drawImage(photo, 0, 0, w, h);
  const { data } = sampler.getImageData(0, 0, w, h);

  const count = INKS[settings.inks];
  if (what & COLORS || !inks) inks = pickInks(data, count || 24, settings.paper);
  const active = count ? (myInks ?? inks) : null;
  const soak = Math.max(0, (settings.density - 55) / 45);
  cells = convert({ data, ...grid }, matcher, { paper: settings.paper, inks: count ? inks : null, paint: active, bleed: soak * soak * (3 - 2 * soak) });
  press.setCells(cells);
  threadRibbon(active ?? inks, active ? cells.used : null);
}

const hex = (I) => '#' + I.map((v) => v.toString(16).padStart(2, '0')).join('');
const hue = ([r, g, b]) => Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);

/** The ribbon shows the inks in use, each as wide as its share of the picture. */
function threadRibbon(list, used) {
  const ribbon = $('ribbon');
  const editable = used && list.length <= EDITABLE;
  const kind = `${list.length}${editable}`;
  if (ribbon.dataset.kind !== kind) {
    ribbon.dataset.kind = kind;
    ribbon.replaceChildren(...list.map((_, k) => {
      if (!editable) return document.createElement('span');
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), { type: 'color' });
      input.addEventListener('input', () => {
        myInks = [...(myInks ?? inks)];
        myInks[k] = [1, 3, 5].map((i) => parseInt(input.value.slice(i, i + 2), 16));
        refresh(CELLS);
      });
      label.append(input);
      return label;
    }));
  }
  const total = used ? used.reduce((a, b) => a + b, 0) : 1;
  const order = list.map((_, k) => k);
  if (!editable) order.sort((a, b) => hue(list[a]) - hue(list[b]));
  order.forEach((k, place) => {
    const el = ribbon.children[place];
    el.style.setProperty('--ink', hex(list[k]));
    el.style.flexGrow = used ? 0.04 + used[k] / total : 1;
    if (editable) {
      el.title = 'Change this ink';
      el.firstChild.value = hex(list[k]);
      el.firstChild.ariaLabel = `Change ink ${k + 1}, now ${hex(list[k])}`;
    }
  });
}

/* ---------- looking around ---------- */

function place() {
  const W = art.width, H = art.height, aspect = photo.height / photo.width;
  const r = W / (art.clientWidth || 1);
  const pad = 30 * r;
  const fitted = Math.min((W * 0.96) / (1 + 2 * MARGIN), (H - 2 * pad) / aspect);
  const top = Math.max(pad, (H - fitted * aspect) / 2.4); // a wide photo sits a little above the middle
  const scale = fitted * view.zoom;
  const steps = Math.ceil(feed * 30) / 30; // the feed moves a line at a time, like the real thing
  return {
    aspect, scale, fitted, top,
    x: W / 2 + view.x * r - scale / 2,
    y: top + (fitted * aspect) / 2 + view.y * r - (scale * aspect) / 2 + steps * H,
  };
}

function keepInSight() {
  const { scale, fitted, aspect } = place();
  const r = art.width / art.clientWidth;
  const mx = scale / 2 / r, my = ((scale + fitted) * aspect) / 4 / r;
  view.x = Math.min(mx, Math.max(-mx, view.x));
  view.y = Math.min(my, Math.max(-my, view.y));
}

/** Zoom about a point given in page pixels, or the middle of the paper. */
function zoomBy(factor, cx, cy) {
  if (!photo) return;
  const box = art.getBoundingClientRect(), r = art.width / box.width, p = place();
  const zoom = Math.min(60, Math.max(1, view.zoom * factor));
  const f = zoom / view.zoom;
  const midX = box.width / 2, midY = (p.top + (p.fitted * p.aspect) / 2) / r;
  const px = (cx ?? box.left + midX) - box.left - midX, py = (cy ?? box.top + midY) - box.top - midY;
  view.x = px - (px - view.x) * f;
  view.y = py - (py - view.y) * f;
  view.zoom = zoom;
  if (zoom === 1) view.x = view.y = 0;
  keepInSight();
  refresh();
}
function moveBy(x, y) { view.x += x; view.y += y; if (photo) keepInSight(); refresh(); }
function fit() { Object.assign(view, { zoom: 1, x: 0, y: 0 }); refresh(); }

const fingers = new Map();
art.addEventListener('pointerdown', (e) => {
  art.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
});
art.addEventListener('pointermove', (e) => {
  const was = fingers.get(e.pointerId);
  if (!was) return;
  const now = [e.clientX, e.clientY];
  const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
  moveBy((now[0] - was[0]) / fingers.size, (now[1] - was[1]) / fingers.size);
  if (other) {
    const gap = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
    zoomBy(gap(now) / gap(was), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
  }
  fingers.set(e.pointerId, now);
});
for (const type of ['pointerup', 'pointercancel']) art.addEventListener(type, (e) => fingers.delete(e.pointerId));
art.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
art.addEventListener('dblclick', fit);
art.addEventListener('keydown', (e) => {
  const act = {
    '+': () => zoomBy(1.4), '=': () => zoomBy(1.4), '-': () => zoomBy(1 / 1.4), 0: fit,
    ArrowLeft: () => moveBy(60, 0), ArrowRight: () => moveBy(-60, 0), ArrowUp: () => moveBy(0, 60), ArrowDown: () => moveBy(0, -60),
  }[e.key];
  if (act && !e.ctrlKey && !e.metaKey) { e.preventDefault(); act(); }
});
$('zoom-in').onclick = () => zoomBy(1.6);
$('zoom-out').onclick = () => zoomBy(1 / 1.6);
$('fit').onclick = fit;

function comparing(on) {
  $('compare').setAttribute('aria-pressed', on);
  $('compare').textContent = on ? 'Show letters' : 'Show photo';
  refresh();
}
$('compare').onclick = () => comparing($('compare').getAttribute('aria-pressed') !== 'true');

new ResizeObserver(() => {
  const r = Math.min(devicePixelRatio || 1, 3);
  art.width = Math.max(1, Math.round(art.clientWidth * r));
  art.height = Math.max(1, Math.round(art.clientHeight * r));
  if (photo) { keepInSight(); render(); }
}).observe(art);

/* ---------- getting a picture ---------- */

/** Copy any image or video frame to a canvas of sensible size, on white in case it has see-through parts. */
function toCanvas(source, width, height, max, mirror) {
  const s = Math.min(1, max / Math.max(width, height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const BEACH = { detail: 100, density: 88 }; // its small faces need every letter there is
let beforeBeach = null; // the sliders to go back to for the next picture, unless they were moved since

function load(canvas, { animate = true } = {}) {
  $('notice').textContent = '';
  if (beforeBeach && settings.detail === BEACH.detail && settings.density === BEACH.density) {
    Object.assign(settings, beforeBeach);
    showSettings();
    refresh(LETTERS);
  }
  beforeBeach = null;
  photo = canvas;
  press.setPhoto(photo);
  myInks = null;
  comparing(false);
  fit();
  refresh(COLORS | CELLS);
  if (animate) feedPaper();
}

function feedPaper() {
  cancelAnimationFrame(feedPaper.frame);
  feed = 0;
  if (calm.matches) return refresh();
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, now - start) / 1500);
    feed = (1 - t) ** 1.6;
    refresh();
    if (t < 1) feedPaper.frame = requestAnimationFrame(step);
  };
  feed = 1;
  step(start);
}

async function open(blob) {
  try {
    const bitmap = await createImageBitmap(blob);
    stopCamera();
    load(toCanvas(bitmap, bitmap.width, bitmap.height, 2000));
    bitmap.close();
    $('welcome').close();
  } catch {
    $('welcome').close();
    say('This browser cannot read that file. Try a JPG, PNG or WebP picture.');
  }
}

async function sample(name, options) {
  const image = Object.assign(new Image(), { src: `./${name}.jpg` });
  await image.decode();
  load(toCanvas(image, image.naturalWidth, image.naturalHeight, 2000), options);
}

async function startCamera() {
  $('welcome').close();
  if (!navigator.mediaDevices?.getUserMedia) return $('snap').click(); // older phones: use their own camera app
  const before = camera?.before ?? photo; // what Cancel goes back to
  stopCamera(true);
  const session = (camera = { before });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (camera !== session) return stream.getTracks().forEach((t) => t.stop());
    session.stream = stream;
    const video = Object.assign(document.createElement('video'), { srcObject: stream, muted: true, playsInline: true });
    session.video = video;
    await video.play();
    if (camera !== session) return;
    session.mirror = stream.getVideoTracks()[0].getSettings().facingMode !== 'environment';
    $('camerabar').hidden = false;
    $('viewbar').hidden = true;
    comparing(false);
    fit();
    const frame = (now) => {
      if (camera !== session) return;
      if (video.videoWidth) {
        photo = toCanvas(video, video.videoWidth, video.videoHeight, 960, session.mirror);
        const recolor = !(now - session.inked < 1000); // choosing inks every frame would make them flicker
        if (recolor) session.inked = now;
        refresh(CELLS | (recolor ? COLORS : 0));
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    $('flip').hidden = cameras.length < 2;
    $('shutter').focus();
  } catch (error) {
    if (camera !== session) return;
    cancelCamera();
    say(error.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in your browser’s address bar, or upload a photo.'
      : error.name === 'NotFoundError' ? 'No camera found on this device. Upload a photo instead.'
      : 'The camera did not start. Another app may be using it. You can upload a photo instead.');
  }
}
/** Turn the camera off. `keep` leaves its buttons up, for switching between cameras. */
function stopCamera(keep) {
  camera?.stream?.getTracks().forEach((t) => t.stop());
  camera = null;
  if (keep) return;
  $('camerabar').hidden = true;
  $('viewbar').hidden = false;
}
function cancelCamera() {
  const before = camera?.before;
  stopCamera();
  if (before) load(before, { animate: false });
}
$('cancel').onclick = cancelCamera;
$('shutter').onclick = () => {
  if (!camera?.video?.videoWidth) return;
  const { video, mirror } = camera;
  const shot = toCanvas(video, video.videoWidth, video.videoHeight, 2000, mirror);
  stopCamera();
  load(shot);
};
$('flip').onclick = () => {
  facing = facing === 'user' ? 'environment' : 'user';
  startCamera();
};

for (const b of document.querySelectorAll('[data-do=camera]')) b.onclick = startCamera;
for (const b of document.querySelectorAll('[data-do=upload]')) b.onclick = () => $('file').click();
for (const input of [$('file'), $('snap')]) {
  input.onchange = () => { if (input.files[0]) open(input.files[0]); input.value = ''; };
}
addEventListener('paste', (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) open(f); });
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dropping'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dropping');
  if (e.dataTransfer.files[0]) open(e.dataTransfer.files[0]);
});

/* ---------- controls ---------- */

function showSettings() {
  for (const key of ['detail', 'density', 'inks', 'font', 'chars', 'own']) $(key).value = settings[key];
  document.querySelector(`[name=paper][value=${settings.paper}]`).checked = true;
  $('own-label').hidden = settings.chars !== 'own';
  const n = INKS[settings.inks];
  const say = {
    detail: `${columns()} across`,
    density: ['Airy', 'Light', 'Medium', 'Heavy', 'Soaked'][Math.min(4, Math.floor(settings.density / 20))],
    inks: n === 0 ? 'Full color' : n === 1 ? '1 color' : `${n} colors`,
  };
  for (const key in say) {
    $(`${key}-out`).textContent = say[key];
    $(key).setAttribute('aria-valuetext', say[key]);
  }
}

let undo = null;
function change(key, value, what) {
  settings[key] = value;
  if (what & COLORS) myInks = null;
  undo = null;
  $('reset').textContent = 'Reset';
  comparing(false);
  showSettings();
  refresh(what);
}
$('detail').oninput = (e) => change('detail', +e.target.value, CELLS);
$('density').oninput = (e) => change('density', +e.target.value, LETTERS);
$('inks').oninput = (e) => change('inks', +e.target.value, COLORS);
$('font').onchange = (e) => { change('font', e.target.value, 0); fontReady().then(() => refresh(LETTERS)); };
$('chars').onchange = (e) => { change('chars', e.target.value, LETTERS); if (e.target.value === 'own') $('own').select(); };
$('own').oninput = (e) => change('own', e.target.value, LETTERS);
$('paper').onchange = (e) => change('paper', e.target.value, COLORS);

$('reset').onclick = () => {
  const back = undo;
  undo = back ? null : { settings: { ...settings }, myInks, view: { ...view } };
  Object.assign(settings, back ? back.settings : DEFAULTS);
  Object.assign(view, back ? back.view : { zoom: 1, x: 0, y: 0 });
  myInks = back ? back.myInks : null;
  $('reset').textContent = back ? 'Reset' : 'Undo reset';
  comparing(false);
  showSettings();
  refresh(LETTERS | COLORS);
};

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
$('save').onclick = () => {
  if (!cells) return;
  render(); // settle any change still waiting for its frame
  const aspect = photo.height / photo.width, before = [art.width, art.height];
  // As large as keeps 40 pixels per letter row, within what phones allow (16 million pixels).
  const width = Math.floor(Math.min(cells.cols * 24, press.maxSide, press.maxSide / aspect, Math.sqrt(16e6 / aspect)));
  Object.assign(art, { width, height: Math.max(1, Math.round(width * aspect)) });
  press.draw({ scale: width, x: 0, y: 0, aspect: art.height / width, paper: settings.paper, bare: true });
  art.toBlob((blob) => {
    if (!blob) return say('The image could not be saved. Try again with less Detail.');
    download(blob, 'every-pixel-a-letter.png');
    say('Saved to your downloads.');
  });
  [art.width, art.height] = before;
  render();
};
$('copy').onclick = async () => {
  if (!cells) return;
  try {
    await navigator.clipboard.writeText(toText(cells, chars));
    say(`Copied ${cells.rows} lines of text. Paste them in a fixed-width font such as Courier.`);
  } catch {
    say('The browser blocked copying. Click the page once and try again.');
  }
};

/* ---------- slider artwork: each track pictures what it does ---------- */

function drawTracks() {
  const svg = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 44' preserveAspectRatio='none'>${body}</svg>`)}")`;
  let grid = '';
  for (let x = 8; x < 194; ) {
    const size = 15 * (1 - x / 200) ** 1.1 + 1.8;
    for (let y = 22 % size; y < 40; y += size) if (y > 4) grid += `<rect x='${x}' y='${y}' width='${size * 0.62}' height='${size * 0.62}'/>`;
    x += size;
  }
  $('detail').style.setProperty('--track', svg(`<g fill='#5cc1ff' opacity='.55'>${grid}</g>`));
  $('density').style.setProperty('--track', svg(`<path d='M8 21.5 192 6v32L8 22.5z' fill='#ffc22e' opacity='.55'/>`));
  const colors = ['#ff7fa3', '#ffc22e', '#5cc1ff', '#7fe0a8', '#b58cff', '#ff9a5c', '#fcfcfa', '#3f8cff', '#d6ef5a', '#ff5c5c', '#66e0e0'];
  $('inks').style.setProperty('--track', svg(colors.map((_, i) => colors.slice(0, i + 1).map((c, k) =>
    `<rect x='${8 + i * 16.9}' y='${6 + (k * 32) / (i + 1)}' width='13' height='${32 / (i + 1) + 0.2}' fill='${c}' opacity='.7'/>`).join('')).join('')));
}

/* ---------- welcome ---------- */

const welcome = $('welcome');
$('close').onclick = () => welcome.close();
$('help').onclick = () => welcome.showModal();
let pressedOutside = false;
welcome.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
welcome.addEventListener('click', (e) => { if (pressedOutside && outside(e)) welcome.close(); });
function outside(e) {
  const b = welcome.getBoundingClientRect();
  return e.target === welcome && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom);
}
for (const b of document.querySelectorAll('[data-sample]')) b.onclick = () => { stopCamera(); welcome.close(); sample(b.dataset.sample).then(() => {
  if (b.dataset.sample !== 'crowd') return;
  const { detail, density } = settings;
  change('detail', BEACH.detail, CELLS);
  change('density', BEACH.density, LETTERS);
  beforeBeach = { detail, density };
  say('A penguin is hiding on this beach. Zoom in to find it.');
}); };

/* ---------- start ---------- */

drawTracks();
showSettings();
if (press) {
  art.addEventListener('webglcontextlost', () => say('The graphics card stopped responding. Reload the page to continue.'));
  welcome.showModal();
  await fontReady();
  await sample('pearl', { animate: false });
} else {
  say('This browser cannot draw the letters because WebGL 2 is off or missing. Try a current Chrome, Edge, Firefox or Safari.');
}
