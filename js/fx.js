// 音・振動・紙吹雪・ポップアップ（すべて WebAudio と canvas で生成。素材ファイルなし）
let ac, soundOn = true, fxOn = true, hapticOn = true;
export function setOptions({ sound, fx, haptic }) { soundOn = sound; fxOn = fx; hapticOn = haptic; document.documentElement.classList.toggle('no-fx', !fx); }

function ctx() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function tone(freq, dur = .12, type = 'square', vol = .07, when = 0, slide = 0) {
  if (!soundOn) return; const c = ctx(); if (!c) return;
  const t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .02);
}
function noise(dur = .15, vol = .08, when = 0) {
  if (!soundOn) return; const c = ctx(); if (!c) return;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = vol;
  s.connect(g).connect(c.destination); s.start(c.currentTime + when);
}
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];
export const sfx = {
  tap() { tone(900, .03, 'square', .03); },
  correct(combo = 1) { const n = SCALE[Math.min(SCALE.length - 1, Math.max(0, combo - 1))]; tone(n, .09, 'square', .06); tone(n * 1.5, .16, 'square', .05, .07); },
  wrong() { tone(220, .22, 'sawtooth', .07, 0, .5); tone(160, .3, 'sawtooth', .05, .1, .6); },
  coin() { tone(1319, .06, 'square', .04); tone(1760, .18, 'square', .04, .06); },
  crit() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .1, 'square', .05, i * .05)); noise(.2, .04); },
  jackpot() { for (let i = 0; i < 14; i++) tone(SCALE[i % SCALE.length] * (i > 6 ? 2 : 1), .08, 'square', .045, i * .05); noise(.4, .05, .2); },
  levelup() { [523, 659, 784, 1047, 0, 784, 1047].forEach((f, i) => f && tone(f, .18, 'triangle', .1, i * .11)); tone(1568, .5, 'square', .04, .8); },
  combo() { tone(1047, .06, 'square', .045); tone(1568, .06, 'square', .045, .05); tone(2093, .15, 'square', .045, .1); },
  hit() { noise(.12, .12); tone(120, .15, 'sine', .2, 0, .4); },
  guard() { tone(660, .08, 'triangle', .08); tone(990, .2, 'triangle', .08, .08); },
  drum() { for (let i = 0; i < 16; i++) tone(140 + i * 12, .05, 'triangle', .07, i * .055); },
  tick() { tone(1800, .02, 'square', .02); },
  stamp() { noise(.18, .12); tone(90, .25, 'sine', .18, 0, .5); },
  win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, .16, 'square', .05, i * .08)); tone(2093, .6, 'triangle', .07, .5); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, .25, 'triangle', .08, i * .18)); },
};
export const buzz = p => { if (!hapticOn) return; try { navigator.vibrate?.(p); } catch { } };

/* ---------- 紙吹雪 ---------- */
let canvas, cx, parts = [], raf = 0;
function layer() {
  if (!canvas) {
    canvas = document.createElement('canvas'); canvas.id = 'fx-canvas'; document.body.appendChild(canvas);
    cx = canvas.getContext('2d'); addEventListener('resize', size); size();
  }
}
function size() { const r = devicePixelRatio || 1; canvas.width = innerWidth * r; canvas.height = innerHeight * r; cx.setTransform(r, 0, 0, r, 0, 0); }
const COLORS = ['#ff4fd8', '#ffe14f', '#4fffd2', '#6ec6ff', '#c9a2ff', '#ffffff', '#ffad5c'];
export function burst(x = innerWidth / 2, y = innerHeight / 2, n = 60, power = 1, colors = COLORS) {
  if (!fxOn) return; layer();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (3 + Math.random() * 7) * power;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4 * power, g: .25, s: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: colors[i % colors.length], life: 60 + Math.random() * 50, round: Math.random() < .4 });
  }
  if (!raf) raf = requestAnimationFrame(step);
}
export function rain(n = 120) {
  if (!fxOn) return; layer();
  for (let i = 0; i < n; i++) parts.push({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * .6, vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3, g: .05, s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: COLORS[i % COLORS.length], life: 220 });
  if (!raf) raf = requestAnimationFrame(step);
}
function step() {
  cx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.vy += p.g; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life--;
    cx.globalAlpha = Math.min(1, p.life / 30); cx.fillStyle = p.c;
    cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r);
    if (p.round) { cx.beginPath(); cx.arc(0, 0, p.s / 2, 0, 7); cx.fill(); } else cx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    cx.restore();
  }
  cx.globalAlpha = 1;
  raf = parts.length ? requestAnimationFrame(step) : 0;
  if (!raf) cx.clearRect(0, 0, innerWidth, innerHeight);
}

/* ---------- 画面演出 ---------- */
export function popup(html, cls = '', ms = 1200, x, y) {
  const el = document.createElement('div');
  el.className = 'pop ' + cls; el.innerHTML = html;
  if (x != null) { el.style.left = x + 'px'; el.style.top = y + 'px'; el.classList.add('at'); }
  document.body.appendChild(el);
  if (ms) setTimeout(() => el.remove(), ms);
  return el;
}
export function flash(color) {
  if (!fxOn) return;
  const el = document.createElement('div'); el.className = 'flash'; el.style.background = color;
  document.body.appendChild(el); setTimeout(() => el.remove(), 450);
}
export function shake(level = 1) {
  if (!fxOn) return;
  const a = document.getElementById('app'); a.classList.remove('shake', 'shake2'); void a.offsetWidth;
  a.classList.add(level > 1 ? 'shake2' : 'shake'); setTimeout(() => a.classList.remove('shake', 'shake2'), 500);
}
export function center(el) {
  if (!el) return [innerWidth / 2, innerHeight / 2];
  const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];
}
// 数字をカウントアップ表示する
export function countUp(el, to, dur = 900) {
  if (!el) return;
  const t0 = performance.now();
  const f = now => {
    const p = Math.min(1, (now - t0) / dur), v = Math.round(to * (1 - Math.pow(1 - p, 3)));
    el.textContent = v.toLocaleString();
    if (p < 1) { if (Math.random() < .3) sfx.tick(); requestAnimationFrame(f); }
  };
  requestAnimationFrame(f);
}
