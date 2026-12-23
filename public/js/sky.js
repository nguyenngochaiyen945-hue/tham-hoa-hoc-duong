// Đồ họa hoạt hình 2.5D (Canvas) của Thảm Họa Học Đường: ngôi trường nhiều tầng bay trên một hòn đảo đất,
// bầu trời nhiều lớp mây chuyển động, máy quay tự đổi góc / thu phóng / rung, và toàn bộ phân cảnh phân nhánh:
// mỗi sự cố có cảnh "nguy cơ", mỗi phương án có cảnh xử lý riêng với 3 mức diễn (hoàn hảo / ổn / chao đảo),
// các bộ phận gắn thêm lên trường (động cơ, dù, bóng bay, buồm, cánh, cánh quạt, thân tàu…) tồn tại qua các vòng,
// và 4 cái kết 40 giây. Tất cả vẽ bằng mã, nguyên bản; không dùng hình ảnh hay biểu tượng cảm xúc làm nhân vật.
import { blob, lin, rrect, star, hrand, ease, easeOutBack, shade, drawCake, drawCandy, TAU } from './film.js';
import { sfx, cue as audioCue } from './audio.js';
import { avatarImage, COLORS } from './art.js';
import * as D from './shared/disaster.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const E = (t, a, b) => ease(seg(t, a, b));
const wrap = (v, m) => ((v % m) + m) % m;
const SX = 800, SY = 560; // vị trí mặc định của ngôi trường (mép trên hòn đảo)

// ---------------- Bầu trời ----------------
const SKIES = {
  day: ['#3f9dff', '#8fd0ff', '#e2f5ff'], storm: ['#262a48', '#4b5577', '#8c95ab'], pink: ['#ff7fc0', '#ffbfe0', '#fff1f8'],
  dusk: ['#33267a', '#ff78a6', '#ffd38a'], night: ['#0b1238', '#262668', '#5b3f90'], mist: ['#7d8db6', '#b9c4de', '#e8edf6'],
  gold: ['#ff9f43', '#ffd27a', '#fff4d6'], portal: ['#2c1460', '#6d43c9', '#c5a6ff'], dawn: ['#5f8fe8', '#ffb3c7', '#ffe9b8'],
};
const hex2 = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mixC = (a, b, k) => { const x = hex2(a), y = hex2(b); return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], k))).join(',')})`; };

// ---------------- Nhân vật & đạo cụ ----------------
// quái vật mây: thân bông xù tím nhạt, hai mắt to, sừng nhỏ, miệng rộng hai răng
export function drawMonster(c, x, y, s, t, o = {}) {
  const mood = o.mood || 'hungry';
  c.save(); c.translate(x, y); c.scale(s * (o.facing === -1 ? -1 : 1), s); c.rotate(o.rot || 0);
  const br = Math.sin(t * 2.2) * 6; const col = o.col || '#b89cff';
  // tay
  const wave = mood === 'happy' ? Math.sin(t * 7) * 0.6 : mood === 'ears' ? -1.9 : 0;
  for (const sx of [-1, 1]) {
    c.save(); c.translate(sx * 150, -40); c.rotate(sx * (0.5 + (sx > 0 ? wave : mood === 'ears' ? wave : 0)) + (mood === 'hungry' ? Math.sin(t * 5 + sx) * 0.2 : 0));
    blob(c, sx * 40, 0, 62, 36, shade(col, -0.05)); c.restore();
  }
  // thân bông
  const puffs = [[0, -60, 175, 150], [-120, -10, 90, 80], [120, -10, 90, 80], [-70, 70, 100, 70], [70, 70, 100, 70], [0, -170, 110, 70]];
  for (const [px, py, rx, ry] of puffs) blob(c, px, py + br * (py < 0 ? 1 : 0.4), rx, ry, col, { line: false });
  c.strokeStyle = shade(col, -0.4); c.lineWidth = 6; c.beginPath(); c.ellipse(0, -40 + br * 0.6, 200, 175, 0, 0.15, Math.PI - 0.15); c.stroke();
  // sừng
  for (const sx of [-1, 1]) { c.fillStyle = '#ffe08a'; c.beginPath(); c.moveTo(sx * 60, -225); c.quadraticCurveTo(sx * 90, -300, sx * 110, -280); c.quadraticCurveTo(sx * 92, -240, sx * 95, -210); c.fill(); c.strokeStyle = '#b7892a'; c.lineWidth = 4; c.stroke(); }
  // mắt
  const ey = -110 + br;
  for (const sx of [-1, 1]) {
    if (mood === 'sleep') { c.strokeStyle = '#2a1840'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.arc(sx * 55, ey, 26, 0.2, Math.PI - 0.2); c.stroke(); continue; }
    if (mood === 'happy') { c.strokeStyle = '#2a1840'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.arc(sx * 55, ey + 10, 26, Math.PI + 0.3, -0.3); c.stroke(); continue; }
    blob(c, sx * 55, ey, 40, 46, '#ffffff', { stroke: '#4a3570', lw: 4 });
    const lx = (o.look || 0) * 10; c.fillStyle = '#26163a'; c.beginPath(); c.arc(sx * 55 + lx, ey + 6, mood === 'scared' ? 10 : 20, 0, TAU); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(sx * 55 + lx - 6, ey - 2, 6, 0, TAU); c.fill();
  }
  if (mood === 'happy' || mood === 'sleep') { c.fillStyle = 'rgba(255,120,170,.55)'; for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(sx * 105, ey + 40, 24, 14, 0, 0, TAU); c.fill(); } }
  // miệng
  const my = -20 + br; const open = mood === 'hungry' ? 0.6 + Math.abs(Math.sin(t * 3)) * 0.4 : mood === 'chew' ? Math.abs(Math.sin(t * 9)) * 0.7 : mood === 'yawn' ? 1 : mood === 'sneeze' ? 0.9 : mood === 'lick' ? 0.7 : 0;
  if (open > 0.05) {
    c.fillStyle = '#5a1838'; c.beginPath(); c.ellipse(0, my, 80, 16 + open * 50, 0, 0, TAU); c.fill(); c.strokeStyle = '#2a0a1c'; c.lineWidth = 5; c.stroke();
    c.fillStyle = '#ff7aa0'; c.beginPath(); c.ellipse(0, my + open * 30, 46, 16 * open + 4, 0, 0, TAU); c.fill();
    c.fillStyle = '#fff'; for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * 30, my - 14 - open * 40); c.lineTo(sx * 14, my - 14 - open * 40); c.lineTo(sx * 22, my + 6 - open * 36); c.fill(); }
    if (mood === 'lick') { c.fillStyle = '#ff7aa0'; c.beginPath(); c.ellipse(20, my + 60, 36, 50, 0.2, 0, TAU); c.fill(); }
    if (mood === 'hungry') { c.strokeStyle = 'rgba(160,220,255,.8)'; c.lineWidth = 6; c.beginPath(); c.moveTo(50, my + 20); c.lineTo(52, my + 50 + Math.sin(t * 4) * 10); c.stroke(); }
  } else { c.strokeStyle = '#2a1840'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.arc(0, my - 20, 50, 0.4, Math.PI - 0.4); c.stroke(); }
  c.restore();
}
// vịt bay nhỏ có cánh vỗ
export function drawFlyDuck(c, x, y, s, t, o = {}) {
  c.save(); c.translate(x, y); c.scale(s * (o.facing === -1 ? -1 : 1), s);
  const f = Math.sin(t * 14 + (o.ph || 0));
  blob(c, 0, 0, 34, 20, o.col || '#ffd23f');
  blob(c, 30, -16, 16, 15, o.col || '#ffd23f');
  c.fillStyle = '#ff9b1f'; c.beginPath(); c.moveTo(42, -16); c.lineTo(60, -12); c.lineTo(42, -8); c.fill();
  c.fillStyle = '#26163a'; c.beginPath(); c.arc(34, -20, 3, 0, TAU); c.fill();
  c.fillStyle = shade(o.col || '#ffd23f', -0.12); c.beginPath(); c.moveTo(-8, -6); c.quadraticCurveTo(-4, -40 * f - 6, 14, -50 * f - 4); c.quadraticCurveTo(14, -10, 10, -4); c.fill();
  c.strokeStyle = '#b8901b'; c.lineWidth = 2; c.stroke();
  if (o.hat) { c.fillStyle = '#ff4b5c'; c.beginPath(); c.moveTo(22, -28); c.lineTo(38, -28); c.lineTo(30, -46); c.fill(); }
  c.restore();
}
// vịt khổng lồ – người bạn kỳ ảo
function drawGiantDuck(c, x, y, s, t, o = {}) {
  c.save(); c.translate(x, y); c.scale(s * (o.facing === -1 ? -1 : 1), s);
  const f = Math.sin(t * 5);
  for (const sx of [-1, 1]) { c.save(); c.translate(-30, -80); c.rotate(sx * 0.2 - f * 0.6 * sx - 0.4); c.fillStyle = lin(c, 0, -200, 0, 0, [[0, '#fff3a8'], [1, '#f0bf1d']]); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-120, -260, -340, -230); c.quadraticCurveTo(-260, -160, -300, -120); c.quadraticCurveTo(-200, -90, -220, -40); c.quadraticCurveTo(-100, -30, 0, 0); c.fill(); c.strokeStyle = '#b08410'; c.lineWidth = 6; c.stroke(); c.restore(); }
  blob(c, 0, 0, 230, 140, '#ffd23f');
  blob(c, 190, -170, 100, 92, '#ffd23f');
  c.fillStyle = '#ff9b1f'; c.beginPath(); c.moveTo(270, -170); c.quadraticCurveTo(370, -160, 360, -128); c.quadraticCurveTo(300, -120, 262, -140); c.fill(); c.strokeStyle = '#b45f00'; c.lineWidth = 5; c.stroke();
  c.fillStyle = '#26163a'; c.beginPath(); c.arc(220, -200, 14, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(215, -205, 5, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,120,150,.5)'; c.beginPath(); c.ellipse(240, -150, 20, 12, 0, 0, TAU); c.fill();
  // chân
  if (o.feet) for (const sx of [-60, 60]) { c.strokeStyle = '#ff9b1f'; c.lineWidth = 16; c.lineCap = 'round'; c.beginPath(); c.moveTo(sx, 120); c.lineTo(sx, 210); c.stroke(); c.fillStyle = '#ff9b1f'; c.beginPath(); c.moveTo(sx - 40, 220); c.lineTo(sx + 40, 220); c.lineTo(sx, 196); c.fill(); }
  c.restore();
}
function drawTornado(c, x, y, h, t, a = 1, spin = 1) {
  c.save(); c.globalAlpha = a; c.translate(x, y);
  const rings = 26;
  for (let i = rings; i >= 0; i--) {
    const k = i / rings; const yy = -k * h; const w = 40 + Math.pow(k, 1.6) * h * 0.55; const sway = Math.sin(t * 2 + k * 5) * 40 * k;
    c.fillStyle = `rgba(${lerp(90, 170, k) | 0},${lerp(95, 170, k) | 0},${lerp(120, 190, k) | 0},${0.55 - k * 0.2})`;
    c.beginPath(); c.ellipse(sway, yy, w, w * 0.18 + 10, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(230,235,255,.35)'; c.lineWidth = 3; c.beginPath(); const ph = t * 6 * spin + i; c.ellipse(sway, yy, w * 0.9, w * 0.15 + 8, 0, ph % TAU, ph % TAU + 2.2); c.stroke();
  }
  // mảnh vụn bay quanh
  for (let i = 0; i < 18; i++) { const k = hrand(i, 3); const ang = t * (2 + k * 2) * spin + i; const yy = -h * (0.15 + k * 0.8); const w = 40 + Math.pow(1 - yy / -h, 1) * 0 + Math.pow(k, 1.6) * h * 0.55 + 30; c.fillStyle = ['#7a5a3a', '#4c8f3a', '#c94f3d', '#e8e0d0'][i % 4]; c.save(); c.translate(Math.cos(ang) * w, yy + Math.sin(ang) * w * 0.18); c.rotate(ang * 3); c.fillRect(-8, -5, 16, 10); c.restore(); }
  c.restore();
}
function drawCloud(c, x, y, s, col = '#ffffff', a = 1, shadow = 'rgba(150,170,210,.5)') {
  c.save(); c.globalAlpha = a; c.translate(x, y); c.scale(s, s);
  c.fillStyle = shadow; for (const [px, py, r] of [[-60, 14, 50], [0, 18, 64], [64, 16, 46]]) { c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill(); }
  c.fillStyle = col; for (const [px, py, r] of [[-60, 0, 48], [-10, -26, 62], [52, -6, 50], [0, 10, 56]]) { c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill(); }
  c.restore();
}
function drawPortal(c, x, y, r, t, a = 1) {
  c.save(); c.globalAlpha = a; c.translate(x, y);
  const g = c.createRadialGradient(0, 0, r * 0.1, 0, 0, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, '#c9a2ff'); g.addColorStop(0.7, '#5a2bd0'); g.addColorStop(1, 'rgba(40,10,120,0)');
  c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, r, r * 1.1, 0, 0, TAU); c.fill();
  for (let i = 0; i < 6; i++) { c.strokeStyle = `hsla(${(t * 80 + i * 60) % 360},90%,75%,.8)`; c.lineWidth = 6; c.beginPath(); const a0 = t * 3 + i; for (let k = 0; k < 40; k++) { const rr = r * (1 - k / 44); const aa = a0 + k * 0.18; c.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr * 1.1); } c.stroke(); }
  c.strokeStyle = '#fff8c0'; c.lineWidth = 10; c.beginPath(); c.ellipse(0, 0, r, r * 1.1, 0, 0, TAU); c.stroke();
  c.restore();
}
function drawRainbow(c, x, y, r, a = 1, k = 1, w = 26) {
  c.save(); c.globalAlpha = a; ['#ff4b5c', '#ff9f1c', '#ffe14d', '#4cd964', '#2fa8ff', '#5b5bf0', '#a855f7'].forEach((col, i) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r - i * w, Math.PI, Math.PI + Math.PI * k); c.stroke(); }); c.restore();
}
function drawNote(c, x, y, s, col) { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 5; c.beginPath(); c.ellipse(0, 0, 14, 10, -0.4, 0, TAU); c.fill(); c.beginPath(); c.moveTo(12, -4); c.lineTo(12, -50); c.lineTo(30, -40); c.stroke(); c.restore(); }
function drawZ(c, x, y, s, a) { c.save(); c.globalAlpha = a; c.font = `900 ${40 * s}px system-ui`; c.fillStyle = '#fff'; c.strokeStyle = '#4a3570'; c.lineWidth = 5; c.strokeText('Z', x, y); c.fillText('Z', x, y); c.restore(); }
function drawHeart(c, x, y, s, col = '#ff4b8b') { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col; c.beginPath(); c.moveTo(0, 12); c.bezierCurveTo(-26, -6, -14, -28, 0, -14); c.bezierCurveTo(14, -28, 26, -6, 0, 12); c.fill(); c.restore(); }
function drawBread(c, x, y, s, rot) { c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); blob(c, 0, 0, 22, 14, '#e8a85a'); c.fillStyle = '#fff1d6'; c.beginPath(); c.ellipse(0, -2, 15, 8, 0, 0, TAU); c.fill(); c.restore(); }
function drawWrench(c, x, y, s, rot) { c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); c.fillStyle = '#c9d3e0'; c.strokeStyle = '#5b6778'; c.lineWidth = 3; rrect(c, -6, -40, 12, 70, 5); c.fill(); c.stroke(); c.beginPath(); c.arc(0, -44, 16, 0.6, Math.PI * 2 - 0.6 + Math.PI); c.lineTo(0, -44); c.fill(); c.stroke(); c.restore(); }
function sparkle(c, x, y, r, col = '#fff7b0') { c.fillStyle = col; star(c, x, y, r, r * 0.35, 4); c.fill(); }
function speech(c, x, y, text, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s); c.font = '900 46px system-ui'; const w = c.measureText(text).width + 50;
  c.fillStyle = '#fff'; c.strokeStyle = '#2a1146'; c.lineWidth = 6; rrect(c, -w / 2, -80, w, 80, 30); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-20, -2); c.lineTo(0, 30); c.lineTo(14, -2); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillRect(-18, -8, 30, 10);
  c.fillStyle = '#2a1146'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, -40); c.restore();
}
function puff(c, x, y, r, a) { c.save(); c.globalAlpha = a; c.fillStyle = '#f4f1ea'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(x + Math.cos(i * 1.3) * r * 0.6, y + Math.sin(i * 1.3) * r * 0.3, r * (0.5 + hrand(i, 2) * 0.4), 0, TAU); c.fill(); } c.restore(); }

// ---------------- Ngôi trường ----------------
function windowGlass(c, x, y, w, h, lit, t, i) {
  c.fillStyle = lit ? lin(c, x, y, x, y + h, [[0, '#fff7c2'], [1, '#ffc35a']]) : lin(c, x, y, x + w, y + h, [[0, '#bfe9ff'], [0.5, '#6cc2f2'], [1, '#3d8fd0']]);
  rrect(c, x, y, w, h, 6); c.fill(); c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + w / 2, y); c.lineTo(x + w / 2, y + h); c.moveTo(x, y + h * 0.45); c.lineTo(x + w, y + h * 0.45); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(x + 4, y + 4); c.lineTo(x + w * 0.45, y + 4); c.lineTo(x + 4, y + h * 0.5); c.fill();
}
function drawIsland(c, t, ship) {
  if (ship > 0.01) {
    // thân tàu gỗ thay cho phần đất phía dưới
    c.save(); c.globalAlpha = ship;
    c.fillStyle = lin(c, 0, 0, 0, 200, [[0, '#a8652e'], [1, '#5e3416']]);
    c.beginPath(); c.moveTo(-420, -6); c.lineTo(470, -6); c.quadraticCurveTo(560, -40, 600, -110); c.lineTo(620, -100); c.quadraticCurveTo(560, 20, 470, 120); c.quadraticCurveTo(0, 210, -360, 130); c.quadraticCurveTo(-430, 60, -420, -6); c.fill();
    c.strokeStyle = '#3a1f0a'; c.lineWidth = 6; c.stroke();
    c.strokeStyle = 'rgba(60,30,10,.45)'; c.lineWidth = 3; for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(-410, -6 + i * 32); c.quadraticCurveTo(80, 30 + i * 40, 500 - i * 22, -6 + i * 26); c.stroke(); }
    for (let i = 0; i < 6; i++) { const px = -260 + i * 120; blob(c, px, 46 + Math.sin(i) * 4, 18, 18, '#ffe7a8', { stroke: '#3a1f0a', lw: 5 }); }
    c.fillStyle = '#ffcf3f'; c.fillRect(-420, -16, 890, 12);
    c.restore();
    if (ship > 0.99) return;
  }
  c.save(); c.globalAlpha = 1 - ship;
  // mặt dưới hòn đảo: đá, đất nhiều lớp, rễ cây
  c.fillStyle = lin(c, 0, 0, 0, 220, [[0, '#8a5a34'], [0.5, '#6b4226'], [1, '#432713']]);
  c.beginPath(); c.moveTo(-380, 6); c.bezierCurveTo(-300, 120, -140, 160, -40, 230); c.lineTo(20, 250); c.bezierCurveTo(120, 190, 300, 130, 400, 6); c.closePath(); c.fill();
  c.strokeStyle = '#3a2210'; c.lineWidth = 5; c.stroke();
  c.strokeStyle = 'rgba(255,220,170,.18)'; c.lineWidth = 6; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-360 + i * 60, 10 + i * 40); c.quadraticCurveTo(0, 40 + i * 52, 380 - i * 70, 10 + i * 36); c.stroke(); }
  for (let i = 0; i < 5; i++) { const rx = -200 + i * 100 + hrand(i, 3) * 30; const ry = 70 + (2 - Math.abs(i - 2)) * 30; const r = 22 + hrand(i, 4) * 14; c.fillStyle = ['#8d8f99', '#767884', '#a59a88'][i % 3]; c.beginPath(); for (let k = 0; k < 6; k++) { const an = k / 6 * TAU + hrand(i, k) * 0.5; c.lineTo(rx + Math.cos(an) * r * (0.8 + hrand(i + k, 6) * 0.4), ry + Math.sin(an) * r * 0.8); } c.closePath(); c.fill(); c.strokeStyle = 'rgba(40,30,20,.5)'; c.lineWidth = 3; c.stroke(); c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.ellipse(rx - r * 0.3, ry - r * 0.35, r * 0.35, r * 0.18, -0.4, 0, TAU); c.fill(); }
  c.strokeStyle = '#5a3a1a'; c.lineWidth = 4; c.lineCap = 'round'; for (let i = 0; i < 5; i++) { const rx = -200 + i * 110; c.beginPath(); c.moveTo(rx, 40); c.quadraticCurveTo(rx + 20 + Math.sin(t * 2 + i) * 6, 110, rx + 10, 150 + hrand(i, 5) * 40); c.stroke(); }
  c.restore();
}
function drawTree(c, x, y, s, t, col = '#4cbf5a') {
  c.save(); c.translate(x, y); c.scale(s, s); c.rotate(Math.sin(t * 1.6 + x) * 0.03);
  c.fillStyle = '#7a4a26'; c.fillRect(-9, -70, 18, 70);
  blob(c, 0, -110, 58, 52, col); blob(c, -32, -86, 38, 32, shade(col, -0.05)); blob(c, 34, -90, 40, 34, shade(col, 0.05));
  c.restore();
}
// vẽ ngôi trường tại gốc tọa độ (mép trên hòn đảo); o.att: các bộ phận gắn thêm 0..1
export function drawSchool(c, t, o = {}) {
  const A = o.att || {};
  // ---- phía sau trường
  if (A.chute > 0.01) drawParachute(c, t, A.chute, o.chuteFlip || 0);
  if (A.balloons > 0.01) drawBalloons(c, t, A.balloons, o.popped || 0);
  if (A.sail > 0.01) drawSail(c, t, A.sail);
  if (A.wings > 0.01) drawWings(c, t, A.wings, o.flap ?? 1, -1);
  if (A.rainbow > 0.01) { c.save(); c.globalAlpha = A.rainbow * 0.8; ['#ff4b5c', '#ff9f1c', '#ffe14d', '#4cd964', '#2fa8ff', '#a855f7'].forEach((col, i) => { c.fillStyle = col; c.fillRect(-1400, -230 + i * 26 + Math.sin(t * 2) * 6, 1000, 26); }); c.restore(); }
  drawIsland(c, t, A.hull || 0);
  // ---- sân trường
  c.fillStyle = lin(c, 0, -40, 0, 30, [[0, '#7fe07a'], [1, '#3e9e43']]); c.beginPath(); c.ellipse(10, 4, 395, 44, 0, 0, TAU); c.fill(); c.strokeStyle = '#2d7a33'; c.lineWidth = 4; c.stroke();
  c.fillStyle = '#e9d9b8'; c.beginPath(); c.moveTo(-50, 30); c.lineTo(50, 30); c.lineTo(36, 0); c.lineTo(-36, 0); c.fill();
  drawTree(c, -340, 10, 0.9, t); drawTree(c, -290, 30, 0.7, t, '#3fae4e'); drawTree(c, 350, 16, 0.85, t, '#5ccf62');
  // cột cờ sân trường
  c.fillStyle = '#d7dde6'; c.fillRect(-268, -190, 6, 200); c.fillStyle = '#ff7a3d'; c.beginPath(); c.moveTo(-262, -190); c.quadraticCurveTo(-220, -180 + Math.sin(t * 6) * 8, -186, -172); c.lineTo(-262, -150); c.fill();
  // ---- khối nhà: mặt bên (chiều sâu)
  c.fillStyle = lin(c, 230, 0, 300, 0, [[0, '#e9c48e'], [1, '#caa06a']]); c.beginPath(); c.moveTo(230, 0); c.lineTo(300, -40); c.lineTo(300, -330); c.lineTo(230, -290); c.closePath(); c.fill(); c.strokeStyle = '#8a6234'; c.lineWidth = 4; c.stroke();
  for (let f = 0; f < 3; f++) for (let k = 0; k < 2; k++) { const x0 = 240 + k * 30, y0 = -80 - f * 95 - k * 17; c.fillStyle = o.lit ? '#ffd56a' : '#6cb6e6'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + 20, y0 - 11); c.lineTo(x0 + 20, y0 + 39); c.lineTo(x0, y0 + 50); c.fill(); }
  // mái
  c.fillStyle = '#c4473f'; c.beginPath(); c.moveTo(-240, -290); c.lineTo(240, -290); c.lineTo(310, -332); c.lineTo(-170, -332); c.closePath(); c.fill(); c.strokeStyle = '#7a221d'; c.lineWidth = 4; c.stroke();
  // mặt tiền
  c.fillStyle = lin(c, -230, -290, 230, 0, [[0, '#fff2da'], [0.6, '#ffe2b6'], [1, '#f6cf98']]); c.fillRect(-230, -290, 460, 290); c.strokeStyle = '#8a6234'; c.lineWidth = 5; c.strokeRect(-230, -290, 460, 290);
  c.fillStyle = '#ff9f6b'; c.fillRect(-230, -100, 460, 8); c.fillRect(-230, -195, 460, 8); c.fillStyle = '#e85d4f'; c.fillRect(-238, -298, 476, 14);
  let wi = 0; for (let f = 0; f < 3; f++) for (let k = 0; k < 6; k++) { if (f === 0 && (k === 2 || k === 3)) continue; windowGlass(c, -210 + k * 72, -78 - f * 95, 48, 56, o.lit, t, wi++); }
  // cửa chính & biển trường
  c.fillStyle = '#7a4a26'; rrect(c, -40, -78, 80, 78, 10); c.fill(); c.fillStyle = '#9a6236'; c.fillRect(-36, -70, 34, 70); c.fillRect(2, -70, 34, 70); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(-6, -36, 4, 0, TAU); c.arc(6, -36, 4, 0, TAU); c.fill();
  c.fillStyle = '#2f7cf6'; rrect(c, -78, -108, 156, 26, 8); c.fill(); c.fillStyle = '#fff'; c.font = '800 17px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('TRƯỜNG HỌC', 0, -95);
  // tháp đồng hồ
  c.fillStyle = lin(c, -55, 0, 55, 0, [[0, '#fff2da'], [1, '#f2c98c']]); c.fillRect(-55, -400, 110, 110); c.strokeStyle = '#8a6234'; c.lineWidth = 4; c.strokeRect(-55, -400, 110, 110);
  c.fillStyle = '#c4473f'; c.beginPath(); c.moveTo(-72, -398); c.lineTo(72, -398); c.lineTo(0, -470); c.closePath(); c.fill(); c.strokeStyle = '#7a221d'; c.stroke();
  blob(c, 0, -345, 36, 36, '#ffffff', { stroke: '#5b4a3a', lw: 4 });
  c.strokeStyle = '#2a1a2e'; c.lineWidth = 5; c.lineCap = 'round'; const sp = o.clockSpin || 1; c.beginPath(); c.moveTo(0, -345); c.lineTo(Math.cos(t * 0.5 * sp - 1.5) * 20, -345 + Math.sin(t * 0.5 * sp - 1.5) * 20); c.moveTo(0, -345); c.lineTo(Math.cos(t * 3 * sp) * 28, -345 + Math.sin(t * 3 * sp) * 28); c.stroke();
  c.fillStyle = '#d7dde6'; c.fillRect(-2, -540, 5, 72); c.fillStyle = '#2fa8ff'; c.beginPath(); c.moveTo(3, -540); c.quadraticCurveTo(40, -530 + Math.sin(t * 7) * 6, 64, -522); c.lineTo(3, -505); c.fill(); c.fillStyle = '#fff'; star(c, 24, -524, 8, 3.5); c.fill();
  if (A.prop > 0.01) drawPropeller(c, t, A.prop, o.propSpeed ?? 1);
  if (A.candyDecor > 0.01) { for (let i = 0; i < 14; i++) drawCandy(c, -220 + hrand(i, 7) * 520, -300 - hrand(i, 8) * 30 + (i % 3) * 90 * (hrand(i, 9) > 0.7 ? 1 : 0), 0.45 * A.candyDecor, hrand(i, 4) * 6, i % 3, COLORS[i % 8]); }
  // ---- học sinh trên sân thượng và trong cửa sổ
  drawCrew(c, t, o);
  if (A.wheel > 0.01) drawWheel(c, t, A.wheel, o.wheelRot || 0);
  if (A.umbrella > 0.01) drawUmbrella(c, t, A.umbrella, o.bend || 0);
  if (A.ducks > 0.01) for (let i = 0; i < 6; i++) drawFlyDuck(c, -215 + i * 86, -296 - Math.abs(Math.sin(t * 3 + i)) * 6 * (o.duckHop || 0), 0.55 * A.ducks, i % 2 ? 0 : t, { ph: i, facing: i % 2 ? -1 : 1 });
  // ---- phía trước
  if (A.jets > 0.01) drawJets(c, t, A.jets, o.flame ?? 1, o.bubbleJets || 0);
  if (A.wings > 0.01) drawWings(c, t, A.wings, o.flap ?? 1, 1);
  if (A.bubble > 0.01) drawBigBubble(c, t, A.bubble);
  if (A.shield > 0.01) drawShield(c, t, A.shield, o.shieldFlick || 0);
}
function drawCrew(c, t, o) {
  const crew = o.crew || []; if (!crew.length) return;
  const pose = o.crewPose || 'idle'; const n = Math.min(crew.length, 10);
  for (let i = 0; i < n; i++) {
    const p = crew[i]; const img = p.img; if (!img || !img.complete) continue;
    const x = -190 + (i + 0.5) * (380 / n) + (i % 2 ? 6 : -6);
    const hop = pose === 'cheer' ? Math.abs(Math.sin(t * 7 + i * 1.3)) * 22 : pose === 'scared' ? Math.sin(t * 30 + i) * 3 : Math.abs(Math.sin(t * 2 + i)) * 4;
    const s = 46; c.save(); c.translate(x, -300 - hop); if (pose === 'scared') c.rotate(Math.sin(t * 20 + i) * 0.1);
    c.fillStyle = COLORS[p.color % 8] || '#3fa9f5'; rrect(c, -12, -12, 24, 16, 6); c.fill();
    if (pose === 'cheer' || pose === 'wave') { c.strokeStyle = COLORS[p.color % 8]; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(10, -8); c.lineTo(22, -28 - Math.sin(t * 10 + i) * 8); c.stroke(); }
    c.drawImage(img, -s / 2, -s - 6, s, s); c.restore();
  }
  // các bạn khác thò đầu ra cửa sổ
  for (let i = n; i < Math.min(crew.length, n + 8); i++) { const p = crew[i]; if (!p.img?.complete) continue; const k = i - n; const f = 1 + (k % 2); const col = [0, 1, 4, 5][k % 4]; c.drawImage(p.img, -210 + col * 72 + 6, -78 - f * 95 + 8 + Math.sin(t * 3 + i) * 3, 36, 36); }
}
function drawJets(c, t, a, flame, bub) {
  for (const [jx, jy] of [[-250, 52], [230, 52]]) {
    c.save(); c.translate(jx, jy); c.scale(a, a);
    // lửa / bong bóng
    if (bub > 0.01) { for (let i = 0; i < 10; i++) { const k = (t * 1.4 + hrand(i, jx)) % 1; c.globalAlpha = bub * (1 - k); c.strokeStyle = '#ffffff'; c.lineWidth = 3; c.fillStyle = `hsla(${(i * 50 + t * 60) % 360},90%,85%,.35)`; c.beginPath(); c.arc(-120 - k * 300, Math.sin(k * 8 + i) * 30 - k * 40, 10 + k * 26, 0, TAU); c.fill(); c.stroke(); } c.globalAlpha = 1; }
    if (flame > 0.02 && bub < 0.9) { const L = (90 + Math.sin(t * 40) * 14) * flame * (1 - bub); c.fillStyle = lin(c, -60, 0, -60 - L * 2, 0, [[0, '#fff6b0'], [0.3, '#ffb02e'], [0.7, '#ff5d3d'], [1, 'rgba(255,60,40,0)']]); c.beginPath(); c.moveTo(-58, -24); c.quadraticCurveTo(-60 - L * 2.2, 0, -58, 24); c.fill(); c.fillStyle = 'rgba(160,230,255,.8)'; c.beginPath(); c.moveTo(-58, -12); c.quadraticCurveTo(-60 - L * 0.9, 0, -58, 12); c.fill(); }
    c.fillStyle = lin(c, 0, -34, 0, 34, [[0, '#eef3fa'], [0.5, '#9aa8bc'], [1, '#56637a']]); rrect(c, -60, -32, 130, 64, 30); c.fill(); c.strokeStyle = '#3a4558'; c.lineWidth = 4; c.stroke();
    c.fillStyle = '#ff4b5c'; c.fillRect(20, -32, 12, 64); c.fillStyle = '#3a4558'; c.beginPath(); c.ellipse(-60, 0, 10, 26, 0, 0, TAU); c.fill();
    c.fillStyle = '#9aa8bc'; c.fillRect(-10, -60, 40, 30);
    c.restore();
  }
}
function drawParachute(c, t, a, flip) {
  const sway = Math.sin(t * 1.4) * 0.05; c.save(); c.rotate(sway);
  const cy = -820, R = 460 * a; const inv = flip;
  c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3; for (const x of [-230, -120, 120, 300]) { c.beginPath(); c.moveTo(x, -300); c.lineTo(x * 1.7 * a, cy + 20 * (1 - inv) - inv * 60); c.stroke(); }
  if (R > 4) {
    const cols = ['#ff4b5c', '#ffd23f', '#2fa8ff', '#4cd964', '#a855f7', '#ff9f1c'];
    for (let i = 0; i < 6; i++) { const a0 = Math.PI + i * Math.PI / 6, a1 = a0 + Math.PI / 6; c.fillStyle = cols[i]; c.beginPath(); c.moveTo(0, cy + 40); c.ellipse(0, cy + 40, R, R * (0.55 - inv * 1.0), 0, a0, a1); c.closePath(); c.fill(); }
    c.strokeStyle = '#5a2a4a'; c.lineWidth = 5; c.beginPath(); c.ellipse(0, cy + 40, R, Math.abs(R * (0.55 - inv * 1.0)), 0, inv > 0.5 ? 0 : Math.PI, inv > 0.5 ? Math.PI : TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.ellipse(-R * 0.3, cy - R * 0.25 * (1 - inv), R * 0.25, R * 0.08, -0.3, 0, TAU); c.fill();
  }
  c.restore();
}
function drawBalloons(c, t, a, popped) {
  const cols = ['#ff4b5c', '#ffd23f', '#2fa8ff', '#4cd964', '#a855f7', '#ff9f1c', '#22d3c5', '#ff7ac0'];
  for (let i = 0; i < 22; i++) {
    if (hrand(i, 11) < popped) continue;
    const ang = -Math.PI / 2 + (hrand(i, 1) - 0.5) * 1.6; const d = (320 + hrand(i, 2) * 300) * a;
    const bx = Math.cos(ang) * d * 0.9 + Math.sin(t * 1.8 + i) * 10, by = -300 + Math.sin(ang) * d;
    const ax = -200 + (i % 5) * 100;
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(ax, -300); c.quadraticCurveTo((ax + bx) / 2 + 20, (by - 300) / 2, bx, by + 40); c.stroke();
    blob(c, bx, by, 38 * a, 46 * a, cols[i % 8], { line: false });
    c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(bx - 12 * a, by - 16 * a, 8 * a, 13 * a, -0.4, 0, TAU); c.fill();
  }
}
function drawBigBubble(c, t, a) {
  const w = Math.sin(t * 3) * 14; c.save(); c.globalAlpha = a;
  const g = c.createRadialGradient(-140, -330, 40, 0, -150, 560); g.addColorStop(0, 'rgba(255,255,255,.45)'); g.addColorStop(0.75, 'rgba(180,230,255,.12)'); g.addColorStop(0.92, 'rgba(255,170,240,.28)'); g.addColorStop(1, 'rgba(255,255,255,.6)');
  c.fillStyle = g; c.beginPath(); c.ellipse(20, -150, 520 + w, 470 - w, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 5; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.ellipse(-240, -440, 70, 26, -0.6, 0, TAU); c.fill(); c.restore();
}
function drawSail(c, t, a) {
  c.save(); c.translate(140, -300); c.scale(1, a);
  c.fillStyle = '#7a4a26'; c.fillRect(-6, -420, 12, 420);
  const bl = Math.sin(t * 2) * 16; c.fillStyle = lin(c, 0, -400, 200, 0, [[0, '#ffffff'], [1, '#dfe8f5']]);
  c.beginPath(); c.moveTo(8, -400); c.quadraticCurveTo(200 + bl, -230, 8, -40); c.closePath(); c.fill(); c.strokeStyle = '#8796ad'; c.lineWidth = 4; c.stroke();
  c.fillStyle = '#ff4b5c'; c.beginPath(); c.moveTo(-8, -380); c.quadraticCurveTo(-150 - bl, -250, -8, -120); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(6, -420); c.lineTo(70, -405 + Math.sin(t * 8) * 6); c.lineTo(6, -392); c.fill();
  c.restore();
}
function drawWings(c, t, a, flap, side) {
  const f = Math.sin(t * 5 * flap) * 0.45;
  c.save(); c.translate(side * 240, -190); c.scale(side * a, a); c.rotate(-0.2 - f);
  const feather = (k, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(160 * k, -240 * k, 420 * k, -200 * k); c.quadraticCurveTo(330 * k, -120 * k, 380 * k, -70 * k); c.quadraticCurveTo(260 * k, -40 * k, 300 * k, 10 * k); c.quadraticCurveTo(160 * k, 30 * k, 0, 40); c.closePath(); c.fill(); c.strokeStyle = '#b0b9c8'; c.lineWidth = 4; c.stroke(); };
  feather(1, side < 0 ? '#e9eef6' : '#ffffff'); feather(0.7, side < 0 ? '#dfe6f1' : '#f2f6fb');
  c.restore();
}
function drawPropeller(c, t, a, sp) {
  c.save(); c.translate(0, -470); c.scale(a, a);
  c.fillStyle = '#5b6778'; c.fillRect(-8, -70, 16, 70); blob(c, 0, -74, 22, 14, '#9aa8bc');
  const ang = t * 18 * sp; c.save(); c.translate(0, -76); c.scale(1, 0.22);
  for (let i = 0; i < 3; i++) { c.save(); c.rotate(ang + i * TAU / 3); c.fillStyle = sp > 0.6 ? 'rgba(230,235,245,.55)' : '#d7dde6'; c.beginPath(); c.ellipse(170, 0, 170, 30, 0, 0, TAU); c.fill(); c.restore(); }
  c.restore(); c.restore();
}
function drawShield(c, t, a, flick) {
  const on = flick ? (Math.sin(t * 40) > -0.2 ? 1 : 0.35) : 1; c.save(); c.globalAlpha = a * on;
  const g = c.createRadialGradient(0, -200, 100, 0, -200, 560); g.addColorStop(0, 'rgba(120,230,255,.05)'); g.addColorStop(0.85, 'rgba(120,230,255,.25)'); g.addColorStop(1, 'rgba(200,250,255,.8)');
  c.fillStyle = g; c.beginPath(); c.ellipse(20, -160, 540 * a, 520 * a, 0, Math.PI * (flick > 0.5 ? 1.2 : 0.9), Math.PI * (flick > 0.5 ? 1.8 : 2.1)); c.lineTo(20, -160); c.fill();
  c.strokeStyle = 'rgba(200,250,255,.9)'; c.lineWidth = 6; c.stroke();
  c.strokeStyle = 'rgba(200,250,255,.35)'; c.lineWidth = 2; for (let i = 0; i < 8; i++) { c.beginPath(); c.ellipse(20, -160, 540 * a * (i / 8), 520 * a, 0, Math.PI, TAU); c.stroke(); }
  c.restore();
}
function drawUmbrella(c, t, a, bend) {
  c.save(); c.translate(-20, -320); c.scale(a, a);
  c.fillStyle = '#5b3a1e'; c.fillRect(-8, -440, 16, 440);
  const cols = ['#ff4b5c', '#ffffff']; const R = 520;
  for (let i = 0; i < 8; i++) { c.fillStyle = cols[i % 2]; c.beginPath(); c.moveTo(0, -440); const a0 = Math.PI + i * Math.PI / 8, a1 = a0 + Math.PI / 8; c.lineTo(Math.cos(a0) * R, -440 - Math.sin(a0) * -R * (0.5 - bend * 0.3) * -1); c.quadraticCurveTo(Math.cos((a0 + a1) / 2) * R * 0.95, -440 + Math.abs(Math.sin((a0 + a1) / 2)) * -R * (0.35 - bend * 0.3) + 40, Math.cos(a1) * R, -440 - Math.sin(a1) * -R * (0.5 - bend * 0.3) * -1); c.closePath(); c.fill(); }
  c.strokeStyle = '#7a1d27'; c.lineWidth = 5; c.beginPath(); c.moveTo(-R, -440 + 0); c.quadraticCurveTo(0, -440 - R * (0.6 - bend * 0.4), R, -440); c.stroke();
  c.restore();
}
function drawWheel(c, t, a, rot) {
  c.save(); c.translate(200, -330); c.scale(a, a);
  c.fillStyle = '#7a4a26'; c.fillRect(-8, -10, 16, 50); c.rotate(rot);
  c.strokeStyle = '#8b5a2b'; c.lineWidth = 10; c.beginPath(); c.arc(0, -40, 44, 0, TAU); c.stroke();
  for (let i = 0; i < 8; i++) { const an = i * TAU / 8; c.lineWidth = 7; c.beginPath(); c.moveTo(0, -40); c.lineTo(Math.cos(an) * 62, -40 + Math.sin(an) * 62); c.stroke(); }
  blob(c, 0, -40, 12, 12, '#ffd23f'); c.restore();
}
// mặt đất (dùng ở đầu và cuối phim): đồi, thị trấn, cây, nền đất trống chờ ngôi trường quay về
function drawGround(c, gy, t, camX, o = {}) {
  const x0 = camX - 2400, x1 = camX + 2400;
  c.fillStyle = '#8fd3a0'; c.beginPath(); c.moveTo(x0, gy); for (let x = x0; x <= x1; x += 80) c.lineTo(x, gy - 120 - Math.sin(x * 0.004) * 60 - Math.sin(x * 0.011) * 20); c.lineTo(x1, gy); c.fill();
  // nhà phố phía xa
  for (let i = -18; i < 18; i++) { const hx = 800 + i * 150 + (hrand(i, 3) - 0.5) * 40; if (Math.abs(hx - 800) < 380) continue; const hh = 70 + hrand(i, 4) * 90; c.fillStyle = ['#ffd7a8', '#ffc1c1', '#c9e3ff', '#fff1b8', '#d8ccff'][((i % 5) + 5) % 5]; c.fillRect(hx - 50, gy - 60 - hh, 100, hh); c.fillStyle = ['#d9534f', '#5b8def', '#8a5a34'][((i % 3) + 3) % 3]; c.beginPath(); c.moveTo(hx - 60, gy - 60 - hh); c.lineTo(hx, gy - 100 - hh); c.lineTo(hx + 60, gy - 60 - hh); c.fill(); c.fillStyle = o.lit ? '#ffe28a' : '#8cc8f0'; for (let k = 0; k < 2; k++) c.fillRect(hx - 30 + k * 36, gy - 40 - hh * 0.7, 22, 22); }
  c.fillStyle = lin(c, 0, gy - 60, 0, gy + 400, [[0, '#6fcf6a'], [1, '#2f8a3b']]); c.fillRect(x0, gy - 60, x1 - x0, 1200);
  c.fillStyle = '#d8c7a0'; c.fillRect(x0, gy + 60, x1 - x0, 50); c.fillStyle = '#fff'; for (let x = Math.floor(x0 / 120) * 120; x < x1; x += 120) c.fillRect(x, gy + 82, 60, 6);
  for (let i = -14; i < 14; i++) { const tx = 800 + i * 210 + 60; if (Math.abs(tx - 800) < 420) continue; drawTree(c, tx, gy - 40, 0.8 + hrand(i, 9) * 0.4, t); }
  if (o.lot !== false) { c.fillStyle = 'rgba(110,80,40,.35)'; c.beginPath(); c.ellipse(810, gy - 10, 400, 52, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(80,50,20,.4)'; c.setLineDash([16, 12]); c.lineWidth = 4; c.stroke(); c.setLineDash([]); }
}
function drawCushion(c, x, y, a, t, squash = 0) {
  c.save(); c.translate(x, y); c.scale(a * (1 + squash * 0.15), a * (1 - squash * 0.35));
  c.fillStyle = lin(c, 0, -160, 0, 0, [[0, '#ffb3d9'], [1, '#e2508f']]); rrect(c, -480, -160, 960, 160, 80); c.fill(); c.strokeStyle = '#8f1d55'; c.lineWidth = 7; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.4)'; rrect(c, -420, -146, 600, 34, 17); c.fill();
  c.fillStyle = '#8f1d55'; for (let i = -3; i <= 3; i++) { c.beginPath(); c.arc(i * 120, -80, 8, 0, TAU); c.fill(); }
  c.restore();
}
function drawGiantCloud(c, x, y, s, t) {
  c.save(); c.translate(x, y); c.scale(s, s);
  const parts = [[0, 0, 520, 150], [-380, -40, 220, 150], [380, -40, 240, 150], [-160, -120, 220, 140], [180, -110, 230, 150], [0, 90, 520, 120]];
  c.fillStyle = 'rgba(170,190,230,.6)'; for (const [px, py, rx, ry] of parts) { c.beginPath(); c.ellipse(px + 14, py + 26, rx, ry, 0, 0, TAU); c.fill(); }
  for (const [px, py, rx, ry] of parts) { const g = c.createRadialGradient(px - rx * 0.3, py - ry * 0.4, 10, px, py, rx); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e6edfb'); c.fillStyle = g; c.beginPath(); c.ellipse(px, py + Math.sin(t + px) * 4, rx, ry, 0, 0, TAU); c.fill(); }
  c.restore();
}
function drawSkyIsland(c, x, y, s, t, kind) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = lin(c, 0, 0, 0, 140, [[0, '#8a5a34'], [1, '#4a2b14']]); c.beginPath(); c.moveTo(-180, 0); c.quadraticCurveTo(-60, 120, 0, 160); c.quadraticCurveTo(80, 110, 190, 0); c.fill();
  c.fillStyle = '#6fd06a'; c.beginPath(); c.ellipse(5, 0, 190, 26, 0, 0, TAU); c.fill();
  if (kind === 0) { c.fillStyle = '#c9e3ff'; c.fillRect(-90, -180, 120, 180); c.fillStyle = '#5b8def'; c.beginPath(); c.moveTo(-100, -180); c.lineTo(-30, -230); c.lineTo(40, -180); c.fill(); for (let i = 0; i < 3; i++) windowGlass(c, -76, -160 + i * 54, 34, 38, true, t, i); drawTree(c, 110, 0, 0.7, t); }
  else if (kind === 1) { c.fillStyle = '#ffd7a8'; c.fillRect(-120, -110, 240, 110); c.fillStyle = '#ff7a3d'; c.beginPath(); c.arc(0, -110, 120, Math.PI, TAU); c.fill(); windowGlass(c, -90, -80, 50, 50, true, t, 1); windowGlass(c, 40, -80, 50, 50, true, t, 2); }
  else { for (let i = 0; i < 4; i++) drawTree(c, -130 + i * 85, 0, 0.6 + hrand(i, 2) * 0.3, t, ['#ff8fc8', '#7fe07a', '#ffd23f', '#5ccf62'][i]); c.fillStyle = '#2fa8ff'; c.beginPath(); c.ellipse(0, -6, 60, 12, 0, 0, TAU); c.fill(); }
  c.restore();
}
function drawHotBalloon(c, x, y, s, t, col) {
  c.save(); c.translate(x, y + Math.sin(t + x) * 10); c.scale(s, s);
  c.strokeStyle = '#5b3a1e'; c.lineWidth = 3; c.beginPath(); c.moveTo(-40, 60); c.lineTo(-20, 130); c.moveTo(40, 60); c.lineTo(20, 130); c.stroke();
  blob(c, 0, 0, 80, 92, col); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(-80, -10, 160, 16);
  c.fillStyle = '#a8652e'; c.fillRect(-24, 128, 48, 34); c.restore();
}
// ---------------- Hạt (pháo giấy, pháo hoa) – tính theo thời gian, không cần lưu trạng thái ----------------
function confetti(c, t, w, h, n, t0 = 0) {
  if (t < t0) return; const tt = t - t0;
  for (let i = 0; i < n; i++) {
    const born = hrand(i, 1) * 8; const age = (tt - born); if (age < 0) continue; const life = 5 + hrand(i, 2) * 3; const k = (age % life);
    const x = hrand(i, 3) * w + Math.sin(k * 2 + i) * 40; const y = -40 + k * (90 + hrand(i, 4) * 80);
    if (y > h + 40) continue;
    c.save(); c.translate(x, y); c.rotate(k * 4 + i); c.scale(1, Math.cos(k * 6 + i)); c.fillStyle = `hsl(${(i * 47) % 360},90%,60%)`; c.fillRect(-7, -4, 14, 8); c.restore();
  }
}
function fireworks(c, t, w, h, t0, n = 6) {
  if (t < t0) return;
  for (let i = 0; i < n; i++) {
    const per = 2.2 + hrand(i, 1); const k = ((t - t0 + hrand(i, 2) * per) % per) / per; const cycle = Math.floor((t - t0 + hrand(i, 2) * per) / per);
    const x = (0.15 + hrand(i, cycle + 3) * 0.7) * w, y = (0.12 + hrand(i, cycle + 5) * 0.3) * h; const hue = (i * 70 + cycle * 40) % 360;
    if (k < 0.25) { c.fillStyle = `hsla(${hue},100%,80%,.9)`; c.beginPath(); c.arc(x, y + (1 - k / 0.25) * h * 0.4, 4, 0, TAU); c.fill(); continue; }
    const kk = (k - 0.25) / 0.75; c.globalAlpha = 1 - kk;
    for (let j = 0; j < 22; j++) { const an = j * TAU / 22; const r = kk * (90 + hrand(i, 9) * 60); c.fillStyle = `hsl(${hue + j * 4},100%,${65 + (j % 2) * 15}%)`; c.beginPath(); c.arc(x + Math.cos(an) * r, y + Math.sin(an) * r + kk * kk * 30, 4.5 * (1 - kk * 0.5), 0, TAU); c.fill(); }
    c.globalAlpha = 1;
  }
}

// ---------------- Biên đạo các cảnh ----------------
// frame state S: vị trí trường (sx, sy, rot, sc), máy quay (cam), bầu trời, dòng mây, mặt đất, đạo cụ (back/front/screen)
function baseState(flags, energy) {
  return { sx: SX, sy: SY, rot: 0, sc: 1, cam: { x: 800, y: 420, z: 1, rot: 0 }, shake: 0, sky: 'day', sky2: null, skyK: 0, flow: 220, rise: 0, ground: null,
    back: [], front: [], screen: [], att: attFromFlags(flags), o: {}, flash: 0, dim: 0, energy: energy ?? 50, crewPose: 'idle', lowClouds: true };
}
export function attFromFlags(flags = []) {
  const f = new Set(flags); const a = {};
  if (f.has('engine')) a.jets = 1;
  if (f.has('balloons')) a.balloons = 1;
  if (f.has('sail')) a.sail = 1;
  if (f.has('ship')) { a.hull = 1; a.wheel = 1; }
  if (f.has('wings')) a.wings = 1;
  if (f.has('propeller')) a.prop = 1;
  if (f.has('duckFriend')) a.ducks = 1;
  if (f.has('candy')) a.candyDecor = 1;
  if (f.has('rainbow')) a.rainbow = 0.6;
  if (f.has('parachute') && !a.jets && !a.balloons && !a.wings && !a.prop && !a.sail) a.chute = 1;
  return a;
}
// mỗi phân cảnh trả về hàm vẽ theo thời gian; cue(at, tên) phát âm thanh đúng một lần khi thời gian đi qua mốc
const SCENES = {
  tornado: {
    threat(S, t, cue) { S.sky = 'storm'; S.flow = 420; S.rot = Math.sin(t * 2.4) * 0.16; S.sx = SX + Math.sin(t * 1.3) * 40; S.shake = 4; S.crewPose = 'scared'; S.o.clockSpin = 8;
      S.back.push((c) => drawTornado(c, SX - 40, SY + 420, 1300, t, 0.85, 1.6)); S.cam = { x: 800, y: 380, z: 0.82 + Math.sin(t * 0.5) * 0.04, rot: Math.sin(t * 1.1) * 0.03 }; cue(0.1, 'wind'); cue(5, 'wind'); },
    jet(S, t, q, cue) { S.sky = t < 5 ? 'storm' : 'day'; S.sky2 = 'day'; S.skyK = E(t, 3, 7); S.att.jets = easeOutBack(seg(t, 0.4, 1.8)); S.o.flame = t < 2 ? 0 : q === 2 && t < 5 ? (Math.sin(t * 20) > 0 ? 0.4 : 0) : 1.2;
      const go = E(t, 2.2, 6.5); const spin = q === 2 ? Math.sin(seg(t, 2, 6) * Math.PI) * TAU * 1.2 : q === 1 ? Math.sin(t * 8) * 0.08 * (1 - go) : 0;
      S.rot = (1 - go) * Math.sin(t * 2.4) * 0.16 + spin - go * 0.08; S.sx = SX - 120 + go * 260; S.sy = SY - go * 60; S.flow = 420 + go * 600; S.crewPose = t > 6 ? 'cheer' : 'scared';
      S.back.push((c) => drawTornado(c, SX - 300 - go * 900, SY + 420, 1300, t, 0.85 * (1 - E(t, 5, 8)), 1.6));
      S.cam = { x: 800 + go * 80, y: 400, z: lerp(1.25, 0.85, E(t, 1, 4)), rot: 0 }; S.shake = t > 2 && t < 6 ? 8 : 0;
      cue(0.4, 'clunk'); cue(1.9, 'jet'); if (q === 2) { cue(2.6, 'sputter'); cue(4.4, 'boing'); } cue(6.6, 'cheer'); },
    parachute(S, t, q, cue) { S.sky = 'storm'; S.sky2 = 'day'; S.skyK = E(t, 4, 8); const open = easeOutBack(seg(t, 1.2, 2.6)); S.att.chute = open; S.flow = lerp(420, 120, E(t, 2, 6)); S.rise = lerp(0, -80, E(t, 2, 5));
      S.o.chuteFlip = q === 2 ? Math.sin(seg(t, 2.6, 5.5) * Math.PI) : 0; S.rot = (1 - E(t, 2, 6)) * Math.sin(t * 2.4) * 0.16 + (q === 2 ? Math.sin(seg(t, 3, 5.5) * Math.PI) * TAU : 0) + Math.sin(t * 1.5) * (q === 1 ? 0.12 : 0.04);
      S.sy = SY + 60; S.back.push((c) => drawTornado(c, SX - 40, SY + 420, 1300 * (1 - E(t, 3, 7)), t, 0.85 * (1 - E(t, 3, 7)), 1.6));
      S.cam = { x: 800, y: lerp(400, 120, E(t, 1, 3.5)), z: lerp(1.1, 0.62, E(t, 0.8, 3.5)), rot: 0 }; S.crewPose = t > 6.5 ? 'cheer' : 'scared';
      cue(1.2, 'whoosh'); cue(1.6, 'flap'); if (q === 2) cue(3, 'slidewhistle'); cue(7, 'cheer'); },
    balloons(S, t, q, cue) { S.sky = 'storm'; S.sky2 = 'day'; S.skyK = E(t, 4, 8); S.att.balloons = easeOutBack(seg(t, 0.8, 3)); S.o.popped = q === 2 ? seg(t, 3, 5) * 0.4 : q === 1 ? seg(t, 3, 4) * 0.15 : 0;
      const up = E(t, 3, 8); S.sy = SY + 40 - up * 120; S.rise = 120 + up * 260; S.flow = lerp(420, 140, up); S.rot = (1 - up) * Math.sin(t * 2.4) * 0.14 + (q === 2 ? Math.sin(t * 9) * 0.06 * seg(t, 3, 5) : 0);
      S.back.push((c) => drawTornado(c, SX - 40, SY + 520, 1300, t, 0.85 * (1 - E(t, 4, 8)), 1.6));
      S.cam = { x: 800, y: lerp(300, 160, up), z: lerp(1.0, 0.66, E(t, 1, 4)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'scared';
      for (let i = 0; i < 5; i++) cue(0.9 + i * 0.35, 'pop'); if (q === 2) { cue(3.4, 'pop'); cue(3.7, 'pop'); cue(4.1, 'pop'); } cue(7, 'cheer'); },
  },
  bubbles: {
    threat(S, t, cue) { S.o.bubbleJets = 1; S.o.flame = 0.2; S.sy = SY + Math.sin(t * 1.5) * 50; S.rot = Math.sin(t * 1.8) * 0.08; S.crewPose = 'scared';
      S.front.push((c) => { for (let i = 0; i < 26; i++) { const k = (t * 0.25 + hrand(i, 1)) % 1; const x = SX - 300 - k * 900 + Math.sin(i + t) * 30, y = SY + 120 - k * 500 + hrand(i, 2) * 200; c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3; c.fillStyle = `hsla(${(i * 40) % 360},90%,85%,.3)`; c.beginPath(); c.arc(x, y, 14 + hrand(i, 3) * 30, 0, TAU); c.fill(); c.stroke(); } });
      S.cam = { x: 700, y: 470, z: 1.0 + Math.sin(t * 0.4) * 0.05, rot: -0.02 }; cue(0.2, 'bubbles'); cue(3, 'bubbles'); cue(6, 'sputter'); },
    fix(S, t, q, cue) { S.o.bubbleJets = 1 - E(t, 5, 6.5); S.o.flame = t > 6 ? (q === 0 ? 1.5 : 1.1) : 0.2; const go = E(t, 6, 9); S.sx = SX - 60 + go * 120; S.flow = 220 + go * 500;
      S.rot = q === 2 && t > 3 && t < 5 ? Math.sin(t * 30) * 0.05 : Math.sin(t * 1.8) * 0.06 * (1 - go);
      S.front.push((c) => { for (let i = 0; i < 4; i++) { const x = -250 + (i % 2) * 480 + Math.sin(t * 6 + i) * 20, y = 10; const p = (S.o.crew || [])[i]; c.save(); c.translate(S.sx, S.sy); if (p?.img?.complete) c.drawImage(p.img, x - 22, y - 70, 44, 44); drawWrench(c, x + 30, y - 50, 0.8, Math.sin(t * 14 + i) * 0.8); if (Math.sin(t * 14 + i) > 0.8 && t < 6) sparkle(c, x + 40, y - 20, 14, '#ffe14d'); c.restore(); }
        if (q === 2 && t > 3 && t < 5.5) { const k = seg(t, 3, 5.5); drawWrench(c, S.sx + 200 + k * 400, S.sy - 200 - Math.sin(k * Math.PI) * 300, 1.2, k * 20); } });
      S.cam = { x: lerp(620, 800, E(t, 4, 7)), y: lerp(520, 420, E(t, 4, 7)), z: lerp(1.25, 0.9, E(t, 4, 7.5)), rot: 0 }; S.shake = t > 6 && t < 7 ? 6 : 0; S.crewPose = t > 7 ? 'cheer' : 'idle';
      for (let i = 0; i < 8; i++) cue(0.6 + i * 0.6, 'clank'); if (q === 2) cue(3.2, 'boing'); cue(6, 'jet'); cue(7.5, 'cheer'); },
    ride(S, t, q, cue) { S.o.bubbleJets = 1 - E(t, 1, 3); S.o.flame = 0; S.att.jets = 1 - E(t, 2, 4) * 0.3; const b = easeOutBack(seg(t, 1, 3)); const pop = q === 2 ? (t > 4.5 && t < 6 ? 0 : 1) : 1; S.att.bubble = b * pop;
      const up = E(t, 2.5, 8); S.sy = SY - up * 80 + (q === 2 && t > 4.5 && t < 6 ? (t - 4.5) * 120 : 0); S.rise = up * 120; S.flow = 140; S.rot = Math.sin(t * 1.2) * (q === 1 ? 0.1 : 0.04);
      S.cam = { x: 800, y: 380, z: lerp(1.1, 0.72, E(t, 0.5, 4)), rot: Math.sin(t * 0.6) * 0.02 }; S.crewPose = t > 6.5 ? 'cheer' : 'idle';
      cue(1, 'bubbles'); cue(1.5, 'magic'); if (q === 2) { cue(4.5, 'pop'); cue(6, 'bubbles'); } cue(7, 'cheer'); },
    sail(S, t, q, cue) { S.o.bubbleJets = 1 - E(t, 1, 3); S.o.flame = 0; S.att.sail = easeOutBack(seg(t, 1, 3.2)) * (q === 2 && t > 3 && t < 5 ? 0.8 + Math.sin(t * 20) * 0.1 : 1);
      const go = E(t, 4, 8); S.sx = SX - 80 + go * 160; S.flow = 160 + go * (q === 0 ? 520 : 360); S.rot = -go * 0.06 + (q === 2 ? Math.sin(t * 6) * 0.05 * seg(t, 3, 5) : 0);
      S.front.push((c) => { c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 5; c.lineCap = 'round'; for (let i = 0; i < 8; i++) { const k = (t * 0.8 + hrand(i, 1)) % 1; const y = 100 + hrand(i, 2) * 500; const x = -200 + k * 2000; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 80, y - 20, x + 160, y); c.stroke(); } });
      S.cam = { x: lerp(900, 800, E(t, 0, 4)), y: lerp(260, 400, E(t, 2, 6)), z: lerp(1.2, 0.8, E(t, 0, 5)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'idle';
      cue(1, 'flap'); cue(3, 'wind'); cue(7, 'cheer'); },
  },
  monster: {
    threat(S, t, cue) { S.sky = 'mist'; S.flow = 120; const k = E(t, 0, 3); const mx = 1500 - k * 260, my = SY + 120;
      S.back.push((c) => { drawMonster(c, mx, my - Math.sin(t) * 10, 1.7, t, { mood: 'hungry', facing: -1, look: -1 }); if (t > 3) speech(c, mx - 60, my - 520, 'BÁNH! BÁNH!', 1); });
      S.crewPose = 'scared'; S.sx = SX - 140; S.cam = { x: lerp(1100, 900, E(t, 1, 5)), y: 340, z: lerp(1.15, 0.82, E(t, 0, 4)), rot: 0 }; cue(0.5, 'growl'); cue(3.2, 'tummy'); cue(6.5, 'growl'); },
    cake(S, t, q, cue) { S.sky = 'mist'; S.sky2 = 'day'; S.skyK = E(t, 6, 9); S.sx = SX - 140; const mx = 1240, my = SY + 120;
      const fly = seg(t, 1.5, 3.6); const cx = lerp(S.sx + 20, mx - 60, fly), cy = lerp(S.sy - 380, my - 260, fly) - Math.sin(fly * Math.PI) * 360;
      const mood = t < 3.6 ? 'hungry' : t < 6 ? 'chew' : q === 2 && t < 7.5 ? 'sneeze' : 'happy';
      if (q === 2) S.rot = Math.sin(seg(t, 6, 7.5) * Math.PI) * 0.8;
      S.back.push((c) => { drawMonster(c, mx + (t > 7.5 ? (t - 7.5) * 60 : 0), my - Math.sin(t) * 10, 1.7, t, { mood, facing: -1, look: -1 }); if (t > 6 && mood === 'happy') for (let i = 0; i < 6; i++) { const k = ((t - 6) * 0.5 + i / 6) % 1; drawHeart(c, mx - 100 + Math.sin(i * 3) * 120, my - 400 - k * 300, 1.2 + k, `rgba(255,80,140,${1 - k})`); } if (q === 2 && t > 6 && t < 7.5) puff(c, mx - 300, my - 200, 120, 1 - seg(t, 6, 7.5)); });
      S.front.push((c) => { if (t < 3.6) { if (t < 1.5) drawCake(c, S.sx + 20, S.sy - 300 - easeOutBack(seg(t, 0.3, 1.2)) * 80, 0.9 * easeOutBack(seg(t, 0.3, 1.2)), t, { legs: false }); else drawCake(c, cx, cy, 0.9, t, { legs: false }); } });
      S.cam = t < 1.5 ? { x: 700, y: 300, z: 1.4, rot: 0 } : { x: lerp(700, 950, E(t, 1.5, 3.6)), y: lerp(300, 380, E(t, 1.5, 3.6)), z: lerp(1.1, 0.8, E(t, 3.6, 7)), rot: 0 };
      S.crewPose = t > 6.5 ? 'cheer' : 'idle'; S.shake = q === 2 && t > 6 && t < 6.6 ? 14 : 0;
      cue(0.3, 'magic'); cue(1.5, 'whoosh'); cue(3.6, 'chomp'); cue(4.4, 'chomp'); cue(5.2, 'chomp'); if (q === 2) cue(6, 'sneeze'); cue(6.2, 'burp'); cue(7.8, 'cheer'); },
    shield(S, t, q, cue) { S.sky = 'mist'; S.sx = SX - 140; const mx0 = 1240; const hit = seg(t, 2.6, 3.6); const back = E(t, 3.8, 7); const mx = mx0 - Math.sin(hit * Math.PI) * 200 + back * 700, my = SY + 120 - back * 200;
      S.att.shield = easeOutBack(seg(t, 0.8, 2)) * (q === 2 ? 0.6 : 1); S.o.shieldFlick = q === 1 ? 0.3 : q === 2 ? 1 : 0;
      const mood = t < 2.6 ? 'hungry' : q === 2 && t < 5 ? 'lick' : 'scared';
      S.back.push((c) => drawMonster(c, mx, my, 1.7 * (1 - back * 0.4), t, { mood, facing: -1, rot: back * 0.6 }));
      S.cam = { x: lerp(700, 900, E(t, 0, 3)), y: 360, z: lerp(1.25, 0.8, E(t, 2, 6)), rot: 0 }; S.shake = t > 3 && t < 3.6 ? 12 : 0; S.flash = t > 3 && t < 3.3 ? 0.4 : 0; S.crewPose = t > 6 ? 'cheer' : 'scared';
      cue(0.8, 'shield'); cue(3, 'boing'); if (q === 2) cue(3.8, 'slurp'); cue(5, 'whistleDown'); cue(7, 'cheer'); },
    song(S, t, q, cue) { S.sky = 'mist'; S.sky2 = 'dusk'; S.skyK = E(t, 2, 6) * 0.5; S.sx = SX - 140; const mx = 1240 + (q === 2 ? E(t, 5, 8) * 900 : 0), my = SY + 120 + (q < 2 ? E(t, 5, 9) * 260 : 0);
      const mood = t < 2.5 ? 'hungry' : q === 2 ? (t < 4.5 ? 'scared' : 'ears') : t < 5 ? 'yawn' : 'sleep';
      S.back.push((c) => { drawMonster(c, mx, my, 1.7, t, { mood, facing: q === 2 && t > 5 ? 1 : -1, rot: q < 2 ? E(t, 5, 8) * 0.3 : 0 }); if (mood === 'sleep') for (let i = 0; i < 3; i++) { const k = ((t - 5) * 0.4 + i / 3) % 1; drawZ(c, mx + 120 + k * 120, my - 380 - k * 200, 1 + k, 1 - k); } });
      S.front.push((c) => { for (let i = 0; i < 10; i++) { const k = ((t - 0.8) * 0.35 + i / 10) % 1; if (t < 0.8) continue; const x = lerp(S.sx, mx - 120, k), y = S.sy - 340 - Math.sin(k * Math.PI) * 160 + Math.sin(k * 12 + i) * 30; drawNote(c, x, y, 1.2, q === 2 && i % 2 ? '#7a7a7a' : ['#ff4b8b', '#2fa8ff', '#ffd23f', '#a855f7'][i % 4]); } });
      S.cam = { x: 900, y: 360, z: lerp(0.85, 1.0, E(t, 3, 9)), rot: 0 }; S.crewPose = t < 7 ? 'wave' : 'cheer';
      cue(0.6, 'lullaby'); if (q === 2) cue(4, 'squeak'); else cue(4, 'yawn'); if (q < 2) cue(6, 'snore'); cue(8, 'cheer'); },
  },
  candy: {
    threat(S, t, cue) { S.sky = 'pink'; S.flow = 160; S.crewPose = 'scared';
      S.front.push((c) => rainCandy(c, t, 1, 0)); S.cam = { x: 800, y: lerp(300, 420, E(t, 0, 6)), z: 0.9, rot: Math.sin(t * 0.7) * 0.02 }; cue(0.3, 'candy'); cue(4, 'candy'); cue(7, 'bonk'); },
    umbrella(S, t, q, cue) { S.sky = 'pink'; S.att.umbrella = easeOutBack(seg(t, 0.8, 2.4)); S.o.bend = q === 2 ? Math.sin(seg(t, 3, 6) * Math.PI) * 0.8 : q === 1 ? 0.2 : 0; S.flow = 160;
      S.front.push((c) => rainCandy(c, t, 1, 0.8 * (q === 2 && t > 4 && t < 6 ? 0.4 : 1)));
      if (q === 2) S.back.push((c) => { for (let i = 0; i < 18; i++) drawCandy(c, SX - 300 + hrand(i, 3) * 600, SY - 5 - hrand(i, 4) * 20 * seg(t, 4, 6), 0.5 * seg(t, 4, 6), i, i % 3, COLORS[i % 8]); });
      S.cam = { x: 800, y: lerp(200, 380, E(t, 0, 3)), z: lerp(1.2, 0.85, E(t, 1, 5)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'idle';
      cue(0.8, 'whoosh'); cue(2.4, 'boing'); cue(4, 'candy'); if (q === 2) cue(4.2, 'squeak'); cue(7, 'cheer'); },
    collect(S, t, q, cue) { S.sky = 'pink'; S.att.candyDecor = E(t, 3, 7) * (q === 2 ? 1.3 : 1); S.flow = 160; S.o.lit = t > 4;
      S.front.push((c) => { rainCandy(c, t, 1, 0); for (let i = 0; i < 24; i++) { const k = ((t - 1) * 0.5 + hrand(i, 1)) % 1; if (t < 1) continue; const x0 = 200 + hrand(i, 2) * 1200, y0 = -200; const tx = SX - 200 + (i % 6) * 72, ty = SY - 50 - (i % 3) * 95; drawCandy(c, lerp(x0, tx, k), lerp(y0, ty, k * k), 0.5, k * 8, i % 3, COLORS[i % 8]); } });
      S.screen.push((c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 50, w / 2, h / 2, w * 0.6); g.addColorStop(0, `rgba(255,240,120,${0.25 * E(t, 3, 6)})`); g.addColorStop(1, 'rgba(255,240,120,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
      S.cam = { x: lerp(800, 720, E(t, 2, 6)), y: lerp(420, 480, E(t, 2, 6)), z: lerp(0.9, 1.35, E(t, 2, 6)), rot: 0 }; S.crewPose = 'cheer';
      cue(1, 'candy'); cue(2, 'candy'); cue(3, 'energy'); cue(4, 'item'); if (q === 2) cue(6, 'boing'); cue(7, 'cheer'); },
    dodge(S, t, q, cue) { S.sky = 'pink'; const z = Math.sin(t * (q === 0 ? 2.4 : 1.6)) ; S.sx = SX + z * 260; S.rot = Math.cos(t * 2.4) * 0.15; S.flow = 300;
      S.front.push((c) => rainCandy(c, t, 1, 0, S.sx, q)); S.cam = { x: 800 + z * 140, y: 420, z: 0.85, rot: -Math.cos(t * 2.4) * 0.03 };
      S.crewPose = q === 2 ? 'scared' : t > 7 ? 'cheer' : 'idle'; S.shake = q === 2 && (t % 1.3) < 0.12 ? 8 : 0;
      cue(0.5, 'whoosh'); cue(2.5, 'whoosh'); cue(4.6, 'whoosh'); if (q === 2) { cue(1.3, 'bonk'); cue(2.6, 'bonk'); cue(3.9, 'bonk'); } cue(7.5, 'cheer'); },
  },
  ducks: {
    threat(S, t, cue) { S.flow = 200; S.back.push((c) => flock(c, t, 1600 - E(t, 0, 4) * 500, 300, 14, 'chaos')); S.front.push((c) => flock(c, t + 3, 1400 - E(t, 0, 4) * 400, 520, 8, 'chaos'));
      S.cam = { x: lerp(1000, 820, E(t, 0, 5)), y: 380, z: 0.85, rot: 0 }; S.crewPose = 'wave'; cue(0.4, 'quack'); cue(2, 'quack'); cue(4.5, 'quack'); cue(7, 'quack'); },
    follow(S, t, q, cue) { const form = E(t, 1, 4); const go = E(t, 4, 9); S.sx = SX - 120 + go * 120; S.flow = 200 + go * 400;
      S.back.push((c) => flock(c, t, lerp(1300, 1300, form), lerp(300, 260, form), 14, q === 2 && t < 6 ? 'chaos' : form > 0.5 ? 'vee' : 'chaos', form));
      S.cam = { x: lerp(900, 1000, go), y: 340, z: lerp(0.85, 0.75, go), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'wave'; S.rot = q === 2 ? Math.sin(t * 2) * 0.08 * (1 - go) : -go * 0.05;
      cue(0.5, 'quack'); cue(4, 'honk'); cue(5, 'quack'); cue(7.5, 'cheer'); },
    bread(S, t, q, cue) { const land = E(t, 3, 6.5); S.att.ducks = land > 0.95 ? 1 : 0; S.o.duckHop = 1; S.flow = 180;
      S.front.push((c) => { for (let i = 0; i < 10; i++) { const k = seg(t, 0.8 + i * 0.12, 2.4 + i * 0.12); if (k <= 0 || k >= 1) continue; drawBread(c, S.sx + lerp(-100, 300 + i * 40, k), S.sy - 300 - Math.sin(k * Math.PI) * 200 + k * 200, 1, k * 9); }
        if (land < 0.95) for (let i = 0; i < 6; i++) { const x = lerp(1400 + i * 60, S.sx - 200 + i * 80, land), y = lerp(260 + (i % 3) * 40, S.sy - 312, land); drawFlyDuck(c, x, y, 0.9, t, { ph: i, facing: -1 }); }
        if (q === 2 && t > 6) for (let i = 0; i < 14; i++) { const k = ((t - 6) * 0.6 + hrand(i, 1)) % 1; c.fillStyle = '#fffbe8'; c.save(); c.translate(S.sx - 300 + hrand(i, 2) * 600, S.sy - 400 + k * 300); c.rotate(k * 6); c.beginPath(); c.ellipse(0, 0, 14, 5, 0, 0, TAU); c.fill(); c.restore(); } });
      S.back.push((c) => flock(c, t, 1500, 240, 8, 'chaos', 0, 6));
      S.cam = { x: lerp(900, 800, E(t, 2, 6)), y: lerp(380, 260, E(t, 4, 7)), z: lerp(0.85, 1.4, E(t, 4, 7.5)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'wave';
      cue(0.8, 'whoosh'); cue(3, 'flap'); cue(5, 'quack'); if (q === 2) cue(6.2, 'quack'); cue(7.5, 'cheer'); },
    horn(S, t, q, cue) { const split = E(t, 2, 5); S.flow = 260; S.o.horn = t > 1 && t < 2.5;
      S.back.push((c) => { if (q === 2) flock(c, t, lerp(1300, S.sx + 500, split), 300, 14, 'chaos'); else { flock(c, t, 1300 - split * 300, 300 - split * 300, 7, 'chaos'); flock(c, t + 1, 1300 - split * 300, 380 + split * 400, 7, 'chaos'); } });
      S.front.push((c) => { if (t > 1 && t < 3) { c.strokeStyle = 'rgba(255,240,140,.9)'; c.lineWidth = 8; for (let i = 0; i < 3; i++) { const r = ((t - 1) * 300 + i * 80) % 400; c.beginPath(); c.arc(S.sx + 60, S.sy - 400, r, -0.6, 0.6); c.stroke(); } } });
      S.cam = { x: 900, y: 360, z: lerp(1.05, 0.8, E(t, 1, 5)), rot: 0 }; S.shake = t > 1 && t < 1.6 ? 6 : 0; S.crewPose = t > 6 ? 'cheer' : 'idle';
      cue(1, 'horn'); if (q === 2) { cue(2.4, 'quack'); cue(3.5, 'quack'); cue(5, 'quack'); } else cue(3, 'flap'); cue(7, 'cheer'); },
  },
  portal: {
    threat(S, t, cue) { S.sky = 'portal'; S.flow = 140; S.rot = Math.sin(t) * 0.05; S.back.push((c) => drawPortal(c, 1350, 360, 220 + Math.sin(t * 2) * 14, t)); S.o.clockSpin = -6;
      S.front.push((c) => { for (let i = 0; i < 8; i++) drawCloud(c, wrap(i * 300 - t * 60, 2200) - 300, 700 + hrand(i, 2) * 200, 1.4, '#ece4ff', 0.6); });
      S.cam = { x: lerp(800, 1000, (Math.sin(t * 0.5) + 1) / 2), y: 380, z: 0.85, rot: Math.sin(t * 0.8) * 0.02 }; cue(0.3, 'portal'); cue(5, 'portal'); },
    enter(S, t, q, cue) { S.sky = t < 5 ? 'portal' : 'day'; const go = E(t, 1, 4.2); const out = E(t, 5, 7.5); const inPortal = t > 4.2 && t < 5;
      S.sx = t < 5 ? lerp(SX, 1350, go) : lerp(200, SX, out); S.sy = t < 5 ? lerp(SY, 420, go) : lerp(420, SY, out); S.sc = t < 5 ? lerp(1, 0.1, go) : lerp(0.1, 1, out); if (inPortal) S.sc = 0;
      S.rot = t >= 5 && q === 2 ? Math.PI * (1 - E(t, 6.5, 8.5)) : t >= 5 && q === 1 ? Math.sin(t * 6) * 0.1 * (1 - out) : 0;
      S.back.push((c) => { if (t < 5) drawPortal(c, 1350, 360, 220 * (1 - E(t, 4.3, 5)), t); else drawPortal(c, 200, 400, 200 * (1 - E(t, 6, 7.5)), t); });
      S.flash = inPortal ? 1 - Math.abs(t - 4.6) / 0.4 : 0; S.cam = { x: t < 5 ? lerp(800, 1150, go) : 800, y: 380, z: t < 5 ? lerp(0.85, 1.4, go) : lerp(1.4, 0.85, out), rot: 0 }; S.crewPose = t > 7 ? 'cheer' : 'idle';
      S.ground = t > 5 ? { y: 1900 - E(t, 5, 9) * 300 } : null;
      cue(1, 'whoosh'); cue(4.2, 'zap'); cue(5, 'magic'); if (q === 2) cue(6.5, 'slidewhistle'); cue(7.5, 'cheer'); },
    rainbow(S, t, q, cue) { S.sky = 'portal'; S.sky2 = 'day'; S.skyK = E(t, 1, 5); const k = E(t, 2, 8.5) * (q === 2 && t > 5 ? 1 - Math.sin(seg(t, 5, 7) * Math.PI) * 0.1 : 1);
      const ang = Math.PI + k * Math.PI; S.sx = 800 + Math.cos(ang) * 600; S.sy = 900 + Math.sin(ang) * 560 + 160; S.rot = (k - 0.5) * 0.7; S.att.rainbow = 0.8;
      S.back.push((c) => drawRainbow(c, 800, 1060, 900, 1, E(t, 0.5, 2.5) * (q === 2 ? 1 - E(t, 6, 9) * 0.6 : 1), 44));
      S.cam = { x: 800, y: 420, z: 0.58, rot: 0 }; S.flow = 120; S.crewPose = 'cheer';
      cue(0.5, 'shimmer'); cue(2, 'slidewhistle'); cue(6, 'shimmer'); cue(8, 'cheer'); },
    cloud(S, t, q, cue) { S.sky = 'mist'; S.sky2 = 'day'; S.skyK = E(t, 6, 9); const fog = Math.sin(seg(t, 1, 8) * Math.PI);
      S.screen.push((c, w, h) => { c.fillStyle = `rgba(240,244,255,${fog * 0.75})`; c.fillRect(0, 0, w, h); if (t > 5) { const g = c.createLinearGradient(w * 0.7, 0, w * 0.4, h); g.addColorStop(0, `rgba(255,240,170,${0.6 * seg(t, 5, 7)})`); g.addColorStop(1, 'rgba(255,240,170,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(w * 0.6, 0); c.lineTo(w * 0.9, 0); c.lineTo(w * 0.6, h); c.lineTo(w * 0.3, h); c.fill(); } });
      if (q === 2) S.front.push((c) => { if (t > 2 && t < 6) for (let i = 0; i < 5; i++) { const x = 300 + i * 300 + Math.sin(t * 3 + i) * 40, y = 200 + (i % 2) * 200; if (Math.sin(t * 11 + i * 2) > 0.7) { c.strokeStyle = '#ffe14d'; c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 20, y + 50); c.lineTo(x + 10, y + 50); c.lineTo(x - 10, y + 100); c.stroke(); } drawCloud(c, x, y, 0.8, '#8a8fa8', 0.9); } });
      S.flow = 300; S.rot = Math.sin(t * 1.5) * (q === 2 ? 0.1 : 0.03); S.cam = { x: 800, y: 420, z: lerp(1.1, 0.85, E(t, 5, 9)), rot: 0 }; S.crewPose = t > 7 ? 'cheer' : 'idle';
      cue(1, 'wind'); if (q === 2) { cue(3, 'thunder'); cue(4.5, 'thunder'); } cue(6, 'shimmer'); cue(8, 'cheer'); },
  },
  ship: {
    threat(S, t, cue) { const m = E(t, 1, 6); S.att.hull = m; S.att.wheel = E(t, 4, 6); S.rot = Math.sin(t * 2.2) * 0.12; S.sy = SY + Math.sin(t * 1.4) * 30; S.crewPose = 'scared';
      S.front.push((c) => { if (t < 7) for (let i = 0; i < 14; i++) { const k = (t * 0.6 + hrand(i, 1)) % 1; sparkle(c, S.sx - 400 + hrand(i, 2) * 900, S.sy + 120 - k * 300, 10 + 10 * (1 - k), '#fff7b0'); } });
      S.cam = { x: 800, y: lerp(560, 420, E(t, 0, 5)), z: lerp(1.2, 0.82, E(t, 0, 5)), rot: 0 }; cue(0.5, 'magic'); cue(2, 'creak'); cue(4.5, 'creak'); },
    captain(S, t, q, cue) { S.att.hull = 1; S.att.wheel = 1; const spin = q === 2 ? Math.sin(seg(t, 1.5, 5.5) * Math.PI) : 0; S.o.wheelRot = t * (q === 2 ? 6 : 1.5);
      S.rot = q === 2 ? spin * TAU * 1.5 : Math.sin(t * 1.2) * (q === 1 ? 0.12 : 0.05); const go = E(t, 5, 9); S.sx = SX - 60 + go * 120; S.flow = 220 + go * 420;
      S.cam = t < 3 ? { x: SX + 200, y: SY - 360, z: 2.1, rot: 0 } : { x: 820, y: 400, z: lerp(1.3, 0.8, E(t, 3, 6)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'idle';
      cue(0.4, 'creak'); if (q === 2) cue(2, 'slidewhistle'); cue(5, 'horn'); cue(7, 'cheer'); },
    wings(S, t, q, cue) { S.att.hull = 1; S.att.wheel = 1; S.att.wings = easeOutBack(seg(t, 1, 3)); S.o.flap = q === 2 && t < 5 ? 2.6 : 1; const go = E(t, 4, 9);
      S.sy = SY - go * 80 + (q === 2 && t > 3 && t < 5 ? Math.sin(t * 8) * 40 : 0); S.rise = go * 160; S.flow = 200 + go * 360; S.rot = q === 2 ? Math.sin(t * 5) * 0.08 * (1 - go) : 0;
      S.cam = { x: 800, y: 380, z: lerp(1.0, 0.7, E(t, 1, 5)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'idle';
      cue(1, 'magic'); cue(2.5, 'flap'); cue(4, 'flap'); cue(7, 'cheer'); },
    propeller(S, t, q, cue) { S.att.hull = 1; S.att.wheel = 1; S.att.prop = easeOutBack(seg(t, 0.8, 2.2)); S.o.propSpeed = t < 2.5 ? 0.2 : q === 2 && t < 5 ? -1.6 : 1.4;
      S.rot = q === 2 ? Math.sin(seg(t, 2.5, 5.5) * Math.PI) * TAU : 0; const up = E(t, 3, 8); S.sy = SY - up * 100; S.rise = up * 200; S.flow = 200;
      S.cam = t < 2.5 ? { x: SX, y: SY - 520, z: 1.8, rot: 0 } : { x: 800, y: 360, z: lerp(1.2, 0.78, E(t, 2.5, 6)), rot: 0 }; S.crewPose = t > 6 ? 'cheer' : 'idle';
      cue(0.8, 'clunk'); cue(2.5, 'rotor'); if (q === 2) cue(3, 'slidewhistle'); cue(7, 'cheer'); },
  },
  landing: {
    threat(S, t, cue) { S.ground = { y: lerp(2300, 1800, E(t, 0, 10)) }; S.rise = -260; S.flow = 160; S.rot = Math.sin(t * 1.6) * 0.06; S.crewPose = 'scared';
      S.cam = { x: 800, y: lerp(400, 600, E(t, 0, 10)), z: lerp(0.9, 0.6, E(t, 0, 8)), rot: 0 }; cue(0.3, 'wind'); cue(5, 'alarm'); },
    field(S, t, cue) { S.ground = { y: lerp(1800, 1400, E(t, 0, 10)) }; S.rise = -200; S.sy = SY + E(t, 0, 10) * 80; S.rot = Math.sin(t) * 0.03;
      S.cam = { x: 800, y: lerp(500, 700, E(t, 0, 10)), z: 0.6, rot: 0 }; S.crewPose = 'wave'; cue(0.5, 'wind'); cue(4, 'engine'); },
    cushion(S, t, cue) { S.ground = { y: lerp(1800, 1400, E(t, 0, 10)) }; S.rise = -200; S.back.push((c) => drawCushion(c, 810, S.ground.y - 20, easeOutBack(seg(t, 3, 6)), t));
      S.cam = { x: 800, y: lerp(500, 760, E(t, 2, 8)), z: lerp(0.8, 0.55, E(t, 2, 8)), rot: 0 }; S.crewPose = 'wave'; cue(3, 'inflate'); },
    sky(S, t, cue) { S.ground = { y: lerp(1800, 2200, E(t, 0, 8)) }; S.rise = lerp(-200, 0, E(t, 0, 4)); S.sky2 = 'dusk'; S.skyK = E(t, 4, 10) * 0.6;
      S.front.push((c) => { for (let i = 0; i < 16; i++) { const k = (t * 0.4 + hrand(i, 1)) % 1; sparkle(c, S.sx - 500 + hrand(i, 2) * 1000, S.sy - 500 + hrand(i, 3) * 600, 12 * (1 - k)); } });
      S.cam = { x: 800, y: 380, z: lerp(1.0, 0.75, E(t, 0, 8)), rot: 0 }; S.crewPose = 'cheer'; cue(1, 'magic'); cue(5, 'shimmer'); },
    friend(S, t, cue) { S.ground = { y: lerp(1800, 1600, E(t, 0, 10)) }; S.rise = -120;
      S.front.push((c) => { if (t > 0.5 && t < 5) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 8; for (let i = 0; i < 4; i++) { const r = ((t - 0.5) * 360 + i * 90) % 500; c.beginPath(); c.arc(S.sx + 160, S.sy - 420, r, -0.7, 0.7); c.stroke(); } } });
      S.back.push((c) => { if (t > 4) { c.save(); c.globalAlpha = 0.5 * seg(t, 4, 6); c.filter = 'blur(2px)'; if (S.o.creature === 'monster') drawMonster(c, 1700 - E(t, 4, 10) * 200, 260, 0.6, t, { mood: 'happy', facing: -1 }); else drawGiantDuck(c, 1700 - E(t, 4, 10) * 200, 260, 0.35, t, { facing: -1 }); c.restore(); } });
      S.cam = { x: lerp(800, 1000, E(t, 3, 7)), y: 380, z: 0.8, rot: 0 }; S.crewPose = 'wave'; cue(0.5, 'call'); cue(2.5, 'call'); cue(6, 'magic'); },
  },
};
// phân cảnh hạ cánh không có mức diễn riêng: cái kết 40 giây sẽ tiếp nối
for (const k of ['field', 'cushion', 'sky', 'friend']) { const f = SCENES.landing[k]; SCENES.landing[k] = (S, t, q, cue) => f(S, t, cue); }

function rainCandy(c, t, a, block = 0, schoolX = SX, q = 0) {
  for (let i = 0; i < 46; i++) {
    const sp = 300 + hrand(i, 2) * 200; const y = ((t * sp + hrand(i, 3) * 1400) % 1500) - 400; const x = -200 + hrand(i, 1) * 2000 + Math.sin(t + i) * 20;
    if (block > 0 && Math.abs(x - schoolX) < 500 && y > 0 && y < 260) { if (hrand(i, 6) < block) { drawCandy(c, x + (y - 0) * (x > schoolX ? 0.8 : -0.8), y, 0.55, t * 4 + i, i % 3, COLORS[i % 8]); continue; } }
    if (q === 0 && schoolX !== SX && Math.abs(x - schoolX) < 360 && y > 200 && y < 600) continue;
    drawCandy(c, x, y, 0.55 * a, t * 3 + i, i % 3, COLORS[i % 8]);
  }
}
function flock(c, t, cx, cy, n, mode, form = 0, ph = 0) {
  for (let i = 0; i < n; i++) {
    let x, y;
    if (mode === 'vee') { const side = i % 2 ? 1 : -1, row = Math.ceil(i / 2); x = cx + 120 - row * 70 + (1 - form) * Math.cos(t + i) * 80; y = cy + side * row * 40; }
    else { x = cx + Math.cos(t * 1.2 + i * 1.7 + ph) * (120 + (i % 4) * 50); y = cy + Math.sin(t * 1.7 + i * 2.3 + ph) * (60 + (i % 3) * 30); }
    drawFlyDuck(c, x, y + Math.sin(t * 4 + i) * 6, 0.9, t, { ph: i + ph, facing: mode === 'vee' ? 1 : Math.cos(t * 1.2 + i * 1.7) > 0 ? -1 : 1, hat: i === 0 && mode === 'vee' });
  }
}

// ---------------- Mở đầu & kết thúc ----------------
function introFrame(S, t, cue) {
  // 0–4 s: một ngày bình thường; 4–8 s: trời tối, cơn lốc tới; 8–12 s: cuốn trường lên; 12–15 s: bay giữa trời
  const lift = E(t, 8, 12.5);
  S.sky = t < 4 ? 'day' : 'storm'; S.sky2 = t < 4 ? 'storm' : 'day'; S.skyK = t < 4 ? E(t, 2.5, 4) : E(t, 12, 15) ; S.lowClouds = t > 11;
  S.ground = { y: SY + 70 + lift * 1500 }; S.flow = t < 8 ? 40 : 40 + lift * 360; S.rise = lift * 200;
  S.sy = SY + 70 - 70; S.rot = t > 8 ? Math.sin(t * 3) * 0.18 * (1 - E(t, 12, 14)) : 0; S.crewPose = t < 4 ? 'wave' : t < 13 ? 'scared' : 'idle'; S.o.clockSpin = t > 5 && t < 12 ? 10 : 1;
  const tx = lerp(-400, SX - 40, E(t, 4, 8.5));
  S.back.push((c) => { if (t > 3.5 && t < 13) drawTornado(c, tx, S.ground.y - 10, 1500, t, 0.9 * seg(t, 3.5, 5) * (1 - E(t, 11, 13)), 1.8); });
  if (t > 8 && t < 12) S.front.push((c) => { for (let i = 0; i < 6; i++) { c.strokeStyle = '#4a2b14'; c.lineWidth = 6; c.beginPath(); const x = SX - 380 + i * 150; c.moveTo(x, S.ground.y - 70); c.lineTo(x + 30, S.ground.y - 40 + (i % 2) * 20); c.lineTo(x + 10, S.ground.y - 10); c.stroke(); } });
  S.cam = t < 4 ? { x: 800 + Math.sin(t * 0.3) * 60, y: 430, z: lerp(1.5, 1.0, E(t, 0, 4)), rot: 0 } : t < 8 ? { x: lerp(800, 600, E(t, 4, 8)), y: 450, z: lerp(1.0, 0.75, E(t, 4, 8)), rot: -0.02 } : { x: 800, y: lerp(450, 380, lift), z: lerp(0.75, 0.85, E(t, 11, 15)), rot: Math.sin(t * 2) * 0.03 * (1 - E(t, 12, 14)) };
  S.shake = t > 7 && t < 12 ? 10 : 0;
  cue(0.2, 'bird'); cue(4, 'thunder'); cue(4.6, 'wind'); cue(7.5, 'wind'); cue(8.2, 'rumble'); cue(9, 'startle'); cue(12.5, 'whoosh'); cue(13.5, 'fanfare');
}
function endingFrame(S, t, info, cue) {
  const K = info.key, L = info.landing; const tt = Math.min(t, 40);
  S.crewPose = tt > 20 ? 'cheer' : 'wave'; S.lowClouds = true;
  if (K === 'safe' || K === 'creature') {
    // hạ dần xuống mặt đất rồi đáp xuống nền trường cũ
    const landAt = K === 'safe' ? 16 : 26; const d = E(tt, 2, landAt);
    const gyStart = 1500; const gy = lerp(gyStart, SY + 70, d); S.ground = { y: gy, lit: tt > 30 }; S.rise = -200 * (1 - d); S.flow = 120 * (1 - d) + 10;
    S.sky = 'day'; S.sky2 = 'dusk'; S.skyK = E(tt, 26, 34) * 0.8;
    if (K === 'safe' && L === 'cushion') {
      const bounce = tt > landAt - 2 && tt < landAt + 4 ? Math.abs(Math.sin((tt - landAt + 2) * 2.2)) * 160 * (1 - seg(tt, landAt - 2, landAt + 4)) : 0;
      S.sy = SY - bounce + (tt > landAt + 3 ? 0 : 0); S.back.push((c) => drawCushion(c, 810, S.ground.y - 0, easeOutBack(seg(tt, 6, 9)) * (1 - E(tt, landAt + 4, landAt + 7)), tt, bounce < 20 && tt > landAt - 2 && tt < landAt + 4 ? 0.6 : 0));
      cue(6, 'inflate'); for (let i = 0; i < 3; i++) cue(landAt - 1.4 + i * 1.42, 'boing');
    }
    if (K === 'creature') {
      const C = info.creature; const arrive = E(tt, 3, 9); const cx = lerp(2200, S.sx + 60, arrive), cy = lerp(-200, S.sy - (C === "monster" ? 560 : 470), arrive) + Math.sin(tt * 2) * 10; const leave = E(tt, landAt + 2, landAt + 8);
      const fx = lerp(cx, 2400, leave), fy = lerp(cy, -500, leave);
      S.back.push((c) => { if (C === 'monster') drawMonster(c, fx, fy + (C === 'monster' ? 80 : 0), 1.25, tt, { mood: 'happy', facing: -1 }); else drawGiantDuck(c, fx, fy, 0.95, tt, { facing: -1, feet: true }); });
      S.front.push((c) => { if (arrive > 0.95 && leave < 0.05) { c.strokeStyle = C === 'monster' ? '#a58bf0' : '#ff9b1f'; c.lineWidth = 18; c.lineCap = 'round'; for (const sx of [-260, 300]) { c.beginPath(); c.moveTo(fx + sx * 0.4, fy + 120); c.quadraticCurveTo(S.sx + sx, S.sy - 200, S.sx + sx, S.sy + 20); c.stroke(); } }
        if (tt > landAt + 2 && tt < landAt + 9) for (let i = 0; i < 5; i++) { const k = ((tt - landAt) * 0.5 + i / 5) % 1; drawHeart(c, fx - 100 + i * 50, fy - 200 - k * 200, 1.5, `rgba(255,80,140,${1 - k})`); } });
      cue(3, 'magic'); cue(4, C === 'monster' ? 'growl' : 'quack'); cue(9, 'flap'); cue(landAt + 3, 'call');
    }
    if (tt > landAt - 0.2 && tt < landAt + 1.5) { S.shake = 16 * (1 - seg(tt, landAt, landAt + 1.5)); S.front.push((c) => { puff(c, S.sx - 380, S.ground.y - 20, 120, 1 - seg(tt, landAt, landAt + 2)); puff(c, S.sx + 400, S.ground.y - 20, 120, 1 - seg(tt, landAt, landAt + 2)); }); }
    cue(landAt, 'thud');
    S.cam = tt < landAt ? { x: 800, y: lerp(380, 520, d), z: lerp(0.9, 0.62, E(tt, 0, landAt)), rot: Math.sin(tt * 0.4) * 0.015 } : { x: 800 + Math.sin((tt - landAt) * 0.25) * 160, y: lerp(520, 420, E(tt, landAt, landAt + 6)), z: lerp(0.62, 0.95, E(tt, landAt + 2, landAt + 10)), rot: 0 };
    S.o.lit = tt > 30;
  } else if (K === 'city') {
    S.sky = 'day'; S.sky2 = 'dusk'; S.skyK = E(tt, 14, 30); S.flow = lerp(160, 30, E(tt, 0, 8)); S.rise = 0; S.o.lit = tt > 22;
    const isl = [[-620, 120, 0], [640, 60, 1], [-200, -380, 2], [380, -420, 0], [-900, -200, 1], [980, -260, 2]];
    S.back.push((c) => { isl.forEach(([dx, dy, kind], i) => { const k = easeOutBack(seg(tt, 8 + i * 1.6, 11 + i * 1.6)); if (k <= 0) return; const x = S.sx + dx, y = S.sy + dy + (1 - k) * 900; drawSkyIsland(c, x, y, 0.9 * k + 0.01, tt, kind); if (k > 0.9 && i < 4) { c.strokeStyle = '#8b5a2b'; c.lineWidth = 6; c.beginPath(); c.moveTo(x - dx * 0.25, y); c.quadraticCurveTo((x + S.sx) / 2, y + 60, S.sx + Math.sign(dx) * 330, S.sy); c.stroke(); c.setLineDash([2, 18]); c.lineWidth = 14; c.stroke(); c.setLineDash([]); } });
      for (let i = 0; i < 5; i++) if (tt > 16 + i) drawHotBalloon(c, S.sx - 1100 + i * 520 + Math.sin(tt * 0.2 + i) * 60, S.sy - 700 + (i % 2) * 120, 0.8, tt, COLORS[i * 2 % 8]); });
    S.front.push((c) => { if (tt < 8) for (let i = 0; i < 16; i++) { const k = (tt * 0.4 + hrand(i, 1)) % 1; sparkle(c, S.sx - 600 + hrand(i, 2) * 1200, S.sy - 500 + hrand(i, 3) * 700, 14 * (1 - k)); } });
    for (let i = 0; i < 6; i++) cue(8 + i * 1.6 + 1, 'part'); cue(2, 'magic'); cue(16, 'fanfare');
    S.cam = { x: 800 + Math.sin(tt * 0.15) * 120, y: lerp(400, 260, E(tt, 6, 20)), z: lerp(1.0, 0.42, E(tt, 6, 22)), rot: 0 };
  } else {
    // vương quốc mây
    S.sky = 'day'; S.sky2 = 'dawn'; S.skyK = E(tt, 10, 26); S.flow = lerp(160, 20, E(tt, 0, 14)); const rise = E(tt, 4, 13); const sink = E(tt, 13, 16) * 50;
    S.sy = SY + sink; S.back.push((c) => { drawRainbow(c, S.sx + 500, S.sy + 400, 900, E(tt, 18, 24), E(tt, 18, 24), 34); drawRainbow(c, S.sx - 700, S.sy + 400, 600, E(tt, 21, 26), E(tt, 21, 26), 26); });
    S.front.push((c) => { drawGiantCloud(c, S.sx, lerp(S.sy + 1300, S.sy + 110, rise), 1.3, tt); for (let i = 0; i < 6; i++) { if (tt < 20 + i) continue; const x = S.sx - 900 + i * 360, y = S.sy + 20 + Math.sin(tt * 2 + i) * 10; drawCloud(c, x, y, 0.6, '#ffffff', 1); c.fillStyle = '#26163a'; c.beginPath(); c.arc(x - 12, y - 10, 5, 0, TAU); c.arc(x + 14, y - 10, 5, 0, TAU); c.fill(); c.strokeStyle = '#26163a'; c.lineWidth = 3; c.beginPath(); c.arc(x + 1, y + 2, 10, 0.3, Math.PI - 0.3); c.stroke(); } });
    if (tt > 13 && tt < 15) S.shake = 5;
    cue(4, 'whoosh'); cue(13, 'boing'); cue(18, 'shimmer'); cue(21, 'shimmer');
    S.cam = { x: 800 + Math.sin(tt * 0.18) * 140, y: lerp(400, 360, E(tt, 10, 24)), z: lerp(0.9, 0.55, E(tt, 14, 26)), rot: 0 };
  }
  // phần ăn mừng chung
  const party = K === 'creature' ? 30 : K === 'safe' ? 20 : 24;
  if (tt > party) { S.screen.push((c, w, h) => { confetti(c, tt, w, h, 120, party); fireworks(c, tt, w, h, party + 1, 7); }); }
  cue(party, 'confetti'); cue(party + 0.3, 'victory'); cue(party + 2.5, 'applause'); cue(party + 6, 'cheer');
  if (t > 40) { S.cam.x += Math.sin(t * 0.2) * 40; }
}

// ---------------- Lớp hiển thị ----------------
export class SkyView {
  constructor(canvas, o = {}) {
    this.cv = canvas; this.c = canvas.getContext('2d'); this.mode = o.mode || 'host'; this.sound = !!o.sound;
    this.serverNow = o.serverNow || (() => Date.now());
    this.shot = { kind: 'ground', startAt: Date.now() }; this.flags = []; this.energy = 20; this.crew = [];
    this.cam = { x: 800, y: 420, z: 1, rot: 0 }; this.flowPos = 0; this.risePos = 0; this.prevT = -1; this.idleSeed = 0; this.noCue = false;
    this.last = performance.now(); this.alive = true; this.resize(); this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
    this.raf = requestAnimationFrame(() => this.loop());
  }
  destroy() { this.alive = false; cancelAnimationFrame(this.raf); this.ro.disconnect(); }
  resize() { const r = this.cv.getBoundingClientRect(); this.dpr = Math.min(this.mode === 'phone' ? 1.5 : 1.5, window.devicePixelRatio || 1); this.w = Math.max(10, r.width); this.h = Math.max(10, r.height); this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr); }
  setCrew(list) { this.crew = (list || []).slice(0, 18).map(p => ({ ...p, img: avatarImage(p.avatar, COLORS[(p.color ?? 0) % 8], p.items || []) })); }
  // kind: ground | intro | idle | threat | scene | ending
  set(shot) {
    const same = this.shot && shot.kind === this.shot.kind && shot.startAt === this.shot.startAt && shot.event === this.shot.event && shot.option === this.shot.option && shot.ending?.key === this.shot.ending?.key && shot.quality === this.shot.quality;
    if (same) return; this.shot = { ...shot }; this.prevT = -1; if (shot.flags) this.flags = shot.flags; if (shot.energy != null) this.energy = shot.energy;
  }
  setEnergy(e) { this.energy = e; }
  time() { return (this.serverNow() - (this.shot.startAt || 0)) / 1000; }
  cue(at, name) { if (this.prevT < at && this.curT >= at && this.curT - at < 1.2 && this.sound && !this.noCue) playCue(name); }
  frame(t) {
    const sh = this.shot; const S = baseState(sh.flagsBefore || this.flags, this.energy); S.o.crew = this.crew;
    const cue = (at, n) => this.cue(at, n);
    if (sh.kind === 'ground') { S.ground = { y: SY + 70 }; S.flow = 30; S.lowClouds = false; S.crewPose = 'wave'; S.cam = { x: 800 + Math.sin(t * 0.2) * 80, y: 430, z: 0.95 + Math.sin(t * 0.13) * 0.06, rot: 0 }; }
    else if (sh.kind === 'intro') introFrame(S, t, cue);
    else if (sh.kind === 'threat') { const f = SCENES[sh.event]?.threat; if (f) f(S, t % 20, cue); }
    else if (sh.kind === 'scene') {
      const f = SCENES[sh.event]?.[sh.option]; const q = D.QUALITY.indexOf(sh.quality || 'ok');
      // bộ phận mới của lựa chọn này do phân cảnh tự xuất hiện; các bộ phận cũ giữ nguyên
      if (f) { const newAtt = attFromFlags(sh.flags || []); for (const k of Object.keys(newAtt)) if (S.att[k] == null) S.att[k] = 0; f(S, Math.min(t, 12), Math.max(0, q), cue); if (t > 9) for (const k of Object.keys(newAtt)) S.att[k] = Math.max(S.att[k] || 0, newAtt[k] * E(t, 9, 10)); }
    } else if (sh.kind === 'ending') { S.o.creature = sh.ending?.creature; S.att = attFromFlags(sh.ending?.flags || this.flags); endingFrame(S, t, sh.ending || { key: 'safe' }, cue); }
    else { // idle: bay êm giữa trời, máy quay đổi góc mỗi vài giây
      S.flow = 240; S.sy = SY + Math.sin(t * 0.9) * 16; S.rot = Math.sin(t * 0.7) * 0.03; S.o.flame = 0.8;
      const shots = [{ x: 800, y: 420, z: 0.9 }, { x: SX + 60, y: SY - 300, z: 1.6 }, { x: 600, y: 520, z: 1.15 }, { x: 900, y: 360, z: 0.75 }];
      const i = Math.floor(t / 7) % shots.length; const k = E(t % 7, 0, 2.2); const a = shots[(i + shots.length - 1) % shots.length], b = shots[i];
      S.cam = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), rot: 0 };
      if (this.energy >= 60) S.front.push((c) => { for (let j = 0; j < 10; j++) { const kk = (t * 0.3 + hrand(j, 1)) % 1; sparkle(c, S.sx - 420 + hrand(j, 2) * 840, S.sy + 80 - kk * 500, 10 * (1 - kk), '#fff7b0'); } });
    }
    if (sh.kind === 'scene' && sh.event === 'landing') S.o.creature = sh.creature;
    return S;
  }
  loop() {
    if (!this.alive) return; this.raf = requestAnimationFrame(() => this.loop());
    if (document.hidden) return;
    const nowP = performance.now(); const dt = Math.min(0.05, (nowP - this.last) / 1000); this.last = nowP;
    const t = Math.max(0, this.time()); this.curT = t;
    const S = this.frame(t); this.prevT = t;
    this.flowPos += S.flow * dt; this.risePos += S.rise * dt;
    // máy quay mượt
    const k = 1 - Math.pow(0.02, dt); for (const key of ['x', 'y', 'z', 'rot']) this.cam[key] = lerp(this.cam[key], S.cam[key], k);
    if (this.prevKind !== this.shot.kind + this.shot.startAt) { this.prevKind = this.shot.kind + this.shot.startAt; Object.assign(this.cam, S.cam); }
    this.draw(S, t);
  }
  draw(S, t) {
    const c = this.c, w = this.w, h = this.h; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // bầu trời
    const sk = SKIES[S.sky] || SKIES.day, sk2 = SKIES[S.sky2 || S.sky] || sk; const kk = S.sky2 ? S.skyK : 0;
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, mixC(sk[0], sk2[0], kk)); g.addColorStop(0.55, mixC(sk[1], sk2[1], kk)); g.addColorStop(1, mixC(sk[2], sk2[2], kk)); c.fillStyle = g; c.fillRect(0, 0, w, h);
    const sunny = ['day', 'gold', 'pink', 'dawn', 'dusk'].includes(kk > 0.5 ? S.sky2 : S.sky);
    if (sunny) { const sx = w * 0.82, sy = h * 0.18; const sg = c.createRadialGradient(sx, sy, 10, sx, sy, h * 0.3); sg.addColorStop(0, 'rgba(255,250,210,.95)'); sg.addColorStop(0.2, 'rgba(255,240,170,.5)'); sg.addColorStop(1, 'rgba(255,240,170,0)'); c.fillStyle = sg; c.fillRect(0, 0, w, h); }
    if ((S.sky === 'night' || S.sky2 === 'night' || S.sky2 === 'dusk') && kk > 0.3) { c.fillStyle = `rgba(255,255,255,${(kk - 0.3)})`; for (let i = 0; i < 60; i++) { c.beginPath(); c.arc(hrand(i, 1) * w, hrand(i, 2) * h * 0.5, 1 + hrand(i, 3) * 1.5, 0, TAU); c.fill(); } }
    // mây xa (cuộn ngang theo tốc độ bay)
    const storm = S.sky === 'storm' && kk < 0.5; const cloudCol = storm ? '#9aa3b8' : S.sky === 'pink' ? '#fff0f8' : '#ffffff'; const shadowCol = storm ? 'rgba(60,70,100,.5)' : 'rgba(150,170,210,.45)';
    const n1 = this.mode === 'phone' ? 6 : 10;
    for (let i = 0; i < n1; i++) { const x = wrap(hrand(i, 1) * (w + 400) - this.flowPos * 0.25, w + 400) - 200; const y = wrap(h * (0.1 + hrand(i, 2) * 0.6) + this.risePos * 0.25, h + 300) - 150; drawCloud(c, x, y, 0.5 + hrand(i, 3) * 0.5, cloudCol, 0.75, shadowCol); }
    // thế giới (theo máy quay)
    const fit = this.mode === 'phone' || h > w ? Math.min(w / 1100, h / 1000) : Math.min(w / 1600, h / 900) * 1.02;
    const sh = S.shake ? (Math.sin(t * 61) * S.shake + Math.sin(t * 37) * S.shake * 0.6) : 0;
    c.save(); c.translate(w / 2 + sh, h / 2 + sh * 0.6); c.scale(fit * this.cam.z, fit * this.cam.z); c.rotate(this.cam.rot); c.translate(-this.cam.x, -this.cam.y);
    if (S.ground) drawGround(c, S.ground.y, t, this.cam.x, { lit: S.ground.lit || S.o.lit, lot: S.ground.lot });
    for (const f of S.back) f(c);
    if (S.sc > 0.01) { c.save(); c.translate(S.sx, S.sy); c.rotate(S.rot); c.scale(S.sc, S.sc); drawSchool(c, t, { ...S.o, att: S.att, crewPose: S.crewPose }); c.restore(); }
    if (S.ground && S.ground.y < S.sy + 140 && S.sc > 0.5) { const gy = S.ground.y; c.fillStyle = lin(c, 0, gy - 60, 0, gy + 400, [[0, '#6fcf6a'], [1, '#2f8a3b']]); c.beginPath(); c.moveTo(S.sx - 700, gy - 60); c.lineTo(S.sx - 440, gy - 60); c.quadraticCurveTo(S.sx, gy - 6, S.sx + 460, gy - 60); c.lineTo(S.sx + 700, gy - 60); c.lineTo(S.sx + 700, gy + 700); c.lineTo(S.sx - 700, gy + 700); c.fill(); c.fillStyle = '#d8c7a0'; c.fillRect(S.sx - 700, gy + 60, 1400, 50); c.fillStyle = '#fff'; for (let x = Math.ceil((S.sx - 700) / 120) * 120; x < S.sx + 700; x += 120) c.fillRect(x, gy + 82, 60, 6); }
    for (const f of S.front) f(c);
    c.restore();
    // mây gần lướt qua ống kính khi đang bay
    if (S.lowClouds && S.flow > 60) { for (let i = 0; i < (this.mode === 'phone' ? 2 : 3); i++) { const span = w + 2400; const x = wrap(hrand(i, 7) * span - this.flowPos * 1.3, span) - 500; const y = h * (0.97 + hrand(i, 8) * 0.08); drawCloud(c, x, y, (1.6 + hrand(i, 9) * 0.6) * Math.max(0.6, h / 900), cloudCol, 0.7, shadowCol); } }
    for (const f of S.screen) f(c, w, h);
    if (S.flash > 0) { c.fillStyle = `rgba(255,255,255,${clamp(S.flash, 0, 1)})`; c.fillRect(0, 0, w, h); }
    const vg = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.8); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,10,40,.35)'); c.fillStyle = vg; c.fillRect(0, 0, w, h);
  }
}

// âm thanh của phân cảnh: ghép từ hiệu ứng tổng hợp
const CUE_MAP = { wind: 'wind', jet: 'jet', sputter: 'sputter', growl: 'growl', tummy: 'tummy', chomp: 'chomp', burp: 'burp', slurp: 'slurp', shield: 'shield', lullaby: 'lullaby', snore: 'snore', yawn: 'yawn', bonk: 'bonk', clank: 'clank', creak: 'creak', rotor: 'rotor', portal: 'portal', thunder: 'thunder', rumble: 'rumble', call: 'call', inflate: 'inflate', bird: 'bird' };
function playCue(name) { try { audioCue(CUE_MAP[name] || name); } catch { /* bỏ qua */ } }

// ---------------- Ảnh minh họa phương án / sự cố (cho thẻ bỏ phiếu, không dùng biểu tượng cảm xúc) ----------------
const thumbCache = new Map();
export function optionThumb(event, option, size = 160) {
  const key = event + ':' + option + ':' + size; if (thumbCache.has(key)) return thumbCache.get(key);
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d'); const s = size / 160;
  c.scale(s, s); c.translate(80, 80);
  const att = {}; const t = 1.3;
  const school = (k = 0.17, y = 40, extra = {}) => { c.save(); c.translate(0, y); c.scale(k, k); drawSchool(c, t, { att: { ...att, ...extra.att }, ...extra }); c.restore(); };
  switch (option) {
    case 'jet': school(0.13, 36, { att: { jets: 1 }, flame: 1.2 }); break;
    case 'parachute': c.save(); c.translate(0, 90); c.scale(0.14, 0.14); drawParachute(c, t, 1, 0); c.restore(); school(0.12, 60); break;
    case 'balloons': c.save(); c.translate(0, 70); c.scale(0.17, 0.17); drawBalloons(c, t, 1, 0); c.restore(); school(0.12, 66); break;
    case 'fix': drawWrench(c, -10, 20, 1.3, -0.6); drawWrench(c, 20, 20, 1.3, 0.6); sparkle(c, 30, -40, 14, '#ffd23f'); break;
    case 'ride': school(0.13, 40, { att: { bubble: 1 } }); break;
    case 'sail': c.save(); c.translate(-30, 150); c.scale(0.32, 0.32); drawSail(c, t, 1); c.restore(); break;
    case 'cake': drawCake(c, 0, 60, 0.42, t, { legs: false }); break;
    case 'shield': school(0.13, 40, { att: { shield: 1 } }); break;
    case 'song': drawNote(c, -24, 20, 1.6, '#ff4b8b'); drawNote(c, 26, -6, 1.3, '#2fa8ff'); break;
    case 'umbrella': c.save(); c.translate(10, 150); c.scale(0.24, 0.24); drawUmbrella(c, t, 1, 0); c.restore(); break;
    case 'collect': for (let i = 0; i < 5; i++) drawCandy(c, -40 + i * 20, -30 + (i % 2) * 40, 0.55, i, i % 3, COLORS[i * 2 % 8]); break;
    case 'dodge': c.strokeStyle = '#2fa8ff'; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(-50, 40); c.lineTo(-20, -10); c.lineTo(10, 30); c.lineTo(50, -30); c.stroke(); drawCandy(c, -30, -45, 0.5, 0.4, 1, '#ff4b8b'); break;
    case 'follow': for (let i = 0; i < 5; i++) drawFlyDuck(c, 30 - Math.ceil(i / 2) * 26, (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 18, 0.7, t, { ph: i, hat: i === 0 }); break;
    case 'bread': drawBread(c, -20, 30, 1.8, 0.2); drawFlyDuck(c, 20, -20, 1, t); break;
    case 'horn': c.fillStyle = '#ffd23f'; c.strokeStyle = '#a36b00'; c.lineWidth = 4; c.beginPath(); c.moveTo(-40, -12); c.lineTo(10, -40); c.lineTo(10, 40); c.lineTo(-40, 12); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = '#ff9f1c'; c.lineWidth = 6; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(10, 0, 22 + i * 14, -0.6, 0.6); c.stroke(); } break;
    case 'enter': drawPortal(c, 0, 0, 56, t); break;
    case 'rainbow': drawRainbow(c, 0, 50, 70, 1, 1, 11); break;
    case 'cloud': drawCloud(c, 0, 10, 0.8, '#f4f6ff', 1); c.fillStyle = '#7a5be0'; c.font = '900 40px system-ui'; c.textAlign = 'center'; c.fillText('?', 0, 22); break;
    case 'captain': c.save(); c.translate(-200 * 0.8, 330 * 0.8 + 20); c.scale(0.8, 0.8); drawWheel(c, t, 1, 0.3); c.restore(); break;
    case 'wings': c.save(); c.translate(-6, 30); c.scale(0.22, 0.22); drawWings(c, t, 1, 0, -1); drawWings(c, t, 1, 0, 1); c.restore(); school(0.1, 40); break;
    case 'propeller': c.save(); c.translate(0, 120); c.scale(0.3, 0.3); drawPropeller(c, 0.2, 1, 0); c.restore(); break;
    case 'field': c.fillStyle = '#6fcf6a'; c.fillRect(-80, 50, 160, 40); school(0.14, 52); break;
    case 'cushion': c.save(); c.translate(0, 70); c.scale(0.14, 0.14); drawCushion(c, 0, 0, 1, t); c.restore(); school(0.1, 44); break;
    case 'sky': c.save(); c.translate(-50, 30); c.scale(0.18, 0.18); drawSkyIsland(c, 0, 0, 1, t, 0); c.restore(); c.save(); c.translate(52, 20); c.scale(0.16, 0.16); drawSkyIsland(c, 0, 0, 1, t, 2); c.restore(); school(0.1, 30); break;
    case 'friend': drawGiantDuck(c, -10, 24, 0.2, t); break;
    default: school();
  }
  const url = cv.toDataURL(); thumbCache.set(key, url); return url;
}
export function eventThumb(event, w = 320, h = 180) {
  const key = 'ev:' + event + ':' + w; if (thumbCache.has(key)) return thumbCache.get(key);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
  const sk = SKIES[{ tornado: 'storm', candy: 'pink', portal: 'portal', monster: 'mist' }[event] || 'day']; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, sk[0]); g.addColorStop(1, sk[2]); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const s = h / 900; c.save(); c.scale(s, s); c.translate((w / s - 1600) / 2, 0);
  const S = baseState([], 50); SCENES[event]?.threat(S, 2.5, () => {}); for (const f of S.back) f(c);
  c.save(); c.translate(S.sx, S.sy); c.rotate(S.rot); drawSchool(c, 2.5, { ...S.o, att: S.att, crewPose: 'scared' }); c.restore(); for (const f of S.front) f(c);
  c.restore(); const url = cv.toDataURL(); thumbCache.set(key, url); return url;
}
