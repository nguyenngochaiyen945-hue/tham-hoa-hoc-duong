// Thiết bị học sinh – Thảm Họa Học Đường: vào phòng không cần tài khoản, chọn nhân vật, trả lời câu hỏi
// (đúng → nạp năng lượng cho cả lớp), xem đáp án và lời giải, bỏ phiếu chọn cách xử lý sự cố,
// rồi xem phân cảnh của lớp ngay trên máy. Không ai bị loại vì trả lời sai; tự kết nối lại khi rớt mạng.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as D from './shared/disaster.mjs';
import { $, $$, esc, api, toast, renderMath, icon, rich } from './common.js';
import { sfx, playMusic, ensureAudio, audioSettings, setMuted, setVolume, setCalm, setDuck, setTempo } from './audio.js';
import { renderAnswerUI, questionHeader } from './qrender.js';
import { avatarSvg, COLORS } from './art.js';
import { SkyView, optionThumb, eventThumb } from './sky.js';

const qs = new URLSearchParams(location.search);
let code = qs.get('code') || ''; const practice = qs.get('tuhoc') || qs.get('practice') || '';
let sock = null, myKey = null, me = null, ph = null, offset = 0, finalData = null;
let qUI = null, qCur = null, submitted = false, timerInt = null, lastVote = null;
const keyFor = (c) => `th_key_${c}`;
const ENCOURAGE = ['Không sao cả! Đọc lời giải rồi câu sau sẽ đúng.', 'Cố lên! Cả lớp vẫn đang bay cùng em.', 'Mỗi lần sai là một lần học thêm điều mới.', 'Người hùng nào cũng từng vấp ngã!'];
const serverNow = () => Date.now() + offset;

const soundIcon = () => { $('#btnSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIcon();
$('#btnSettings').innerHTML = icon('settings');
$('#btnSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIcon(); };
$('#btnSettings').onclick = openSettings;
$('#sheetX').onclick = () => $('#sheet').classList.add('hidden');

// ================= Nền trời (một khung hình tĩnh, nhẹ cho điện thoại) =================
const bg = new SkyView($('#bgCanvas'), { mode: 'phone', serverNow });
bg.set({ kind: 'ground', startAt: serverNow() });
// nền sân trường chạy ở màn tham gia và phòng chờ; khi cơn lốc ập tới thì tắt hẳn cho nhẹ máy
let bgStopped = false; const stopBg = () => { if (!bgStopped) { bgStopped = true; bg.destroy(); $('#bgSky').classList.add('hidden'); } };

// ================= Tham gia =================
$('#inCode').value = code;
$('#btnCode').onclick = checkCode;
$('#inCode').addEventListener('keydown', e => { if (e.key === 'Enter') checkCode(); });
let roomInfo = null; let look = JSON.parse(localStorage.getItem('th_look') || 'null') || { avatar: D.AVATAR_KEYS[Math.floor(Math.random() * D.AVATAR_KEYS.length)], color: Math.floor(Math.random() * COLORS.length) };
if (!D.AVATARS[look.avatar]) look.avatar = D.AVATAR_KEYS[0];
async function checkCode() {
  ensureAudio();
  code = $('#inCode').value.replace(/\D/g, '');
  if (code.length !== 6) return toast('Mã phòng gồm 6 chữ số', 'err');
  const r = await api(`/api/public/room/${code}`).catch(() => ({}));
  if (!r.exists) return toast('Không tìm thấy phòng. Kiểm tra lại mã nhé.', 'err');
  history.replaceState(null, '', `/play?code=${code}`);
  if (localStorage.getItem(keyFor(code))) return connect({ key: localStorage.getItem(keyFor(code)) });
  if (r.locked) return toast('Phòng đã khóa. Nhờ thầy cô mở khóa nhé.', 'err');
  roomInfo = r; showProfile();
}
function showProfile() {
  $('#stepCode').classList.add('hidden'); $('#stepHero').classList.remove('hidden');
  $('#roomTitle').textContent = roomInfo?.title || '';
  if (roomInfo?.requireStudentCode) { $('#codeLbl').textContent = 'Mã học sinh (bắt buộc)'; $('#inSid').placeholder = 'Nhập mã học sinh'; }
  $('#inName').value = $('#inName').value || localStorage.getItem('th_name') || '';
  renderLook();
}
function renderLook() {
  $('#avGrid').innerHTML = D.AVATAR_KEYS.map(k => `<button type="button" class="av ${look.avatar === k ? 'on' : ''}" data-a="${k}">${avatarSvg(k, 58, COLORS[look.color])}<span>${esc(D.AVATARS[k].name)}</span></button>`).join('');
  $('#colGrid').innerHTML = COLORS.map((c, i) => `<button type="button" class="${look.color === i ? 'on' : ''}" data-c="${i}" style="background:${c}" aria-label="Màu ${i + 1}"></button>`).join('');
  $$('#avGrid .av').forEach(b => b.onclick = () => { look.avatar = b.dataset.a; sfx.select(); renderLook(); });
  $$('#colGrid button').forEach(b => b.onclick = () => { look.color = +b.dataset.c; sfx.select(); renderLook(); });
}
if (practice) api(`/api/practice/${encodeURIComponent(practice)}`).then(p => { roomInfo = { title: `Tự luyện: ${p.title}` }; showProfile(); }).catch(e => toast(e.message, 'err'));
else if (code.length === 6) checkCode();
$('#btnJoin').onclick = () => {
  ensureAudio();
  const name = $('#inName').value.trim(); if (!name) return toast('Em hãy nhập tên hoặc biệt danh nhé', 'err');
  if (roomInfo?.requireStudentCode && !$('#inSid').value.trim()) return toast('Em hãy nhập mã học sinh', 'err');
  localStorage.setItem('th_name', name); localStorage.setItem('th_look', JSON.stringify(look));
  if (practice) return connect({ solo: true, name, look, studentCode: $('#inSid').value.trim() });
  connect({ name, studentCode: $('#inSid').value.trim(), look });
};

function connect(data) {
  if (sock) sock.disconnect();
  sock = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  let first = true;
  sock.on('connect', () => {
    if (data.solo) {
      if (!first) { showOverlay(`<div class="panel fancy center"><h2>Mất kết nối</h2><p>Buổi tự luyện đã dừng. Em hãy bắt đầu lại nhé.</p><button class="btn gold" onclick="location.reload()">Chơi lại</button></div>`); return; }
      sock.emit('solo:join', { practiceCode: practice, name: data.name, look: data.look, studentCode: data.studentCode }, (r) => { if (r.error) { toast(r.error, 'err'); return; } myKey = r.key; enterGame(); setTimeout(() => sock.emit('solo:start', null, () => {}), 400); });
      first = false; return;
    }
    const payload = first ? { code, ...data } : { code, key: myKey };
    sock.emit('player:join', payload, (r) => {
      if (r.error) { if (data.key && first) { localStorage.removeItem(keyFor(code)); location.reload(); return; } toast(r.error, 'err'); return; }
      myKey = r.key; localStorage.setItem(keyFor(code), r.key); if (first) enterGame(); else toast('Đã kết nối lại – điểm của em vẫn còn nguyên', 'ok');
      first = false;
    });
  });
  sock.on('disconnect', () => { if (ph?.phase !== 'ended') toast('Mất kết nối… đang thử kết nối lại', 'err'); });
  sock.on('kicked', (d) => { localStorage.removeItem(keyFor(code)); showOverlay(`<div class="panel fancy center"><h2>Đã rời phòng</h2><p>${esc(d.reason)}</p><button class="btn gold" onclick="location.href='/play'">Tham gia lại</button></div>`); sock.disconnect(); });
  sock.on('phase', onPhase);
  sock.on('self', onSelf);
  sock.on('cresult', onResult);
  sock.on('voteResult', (v) => { lastVote = v; if (ph?.phase === 'scene') showScene(ph.scene || v, false); });
  sock.on('final', (d) => { finalData = d; if (ph && ['results', 'ended'].includes(ph.phase)) showFinal(); });
}

function enterGame() {
  $('#joinView').classList.add('hidden'); $('#gameView').classList.remove('hidden');
  playMusic('lobby');
}
function onSelf(s) {
  if (s.serverNow) offset = s.serverNow - Date.now();
  const first = !me; me = s; renderStats();
  if (first && ph?.phase === 'lobby') showOverlay(lobbyHtml(), 'lobby');
  if (ph?.phase === 'vote') markVote(s.vote_now);
}
function renderStats() {
  if (!me) return;
  $('#hStats').innerHTML = `<span class="chip-s" title="Điểm kiến thức">${icon('star')}<b>${me.knowledge}</b></span><span class="me-mini">${avatarSvg(me.look.avatar, 34, COLORS[me.look.color], me.items)}</span>`;
}
function renderEnergy(e, gain) {
  const v = Math.round(e ?? 0); $('#ehFill').style.width = v + '%'; $('#ehVal').textContent = v;
  $('#energyHud').classList.toggle('hi', v >= 60); $('#energyHud').classList.toggle('lo', v < 30);
  if (gain) { $('#energyHud').classList.remove('bump'); void $('#energyHud').offsetWidth; $('#energyHud').classList.add('bump'); }
}

// ================= Giai đoạn =================
let timerTick = null;
function onPhase(p) {
  if (p.serverNow) offset = p.serverNow - Date.now();
  const prev = ph; ph = p; const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  $('#hRound').textContent = p.total && p.round && ['question', 'reveal', 'vote', 'scene'].includes(p.phase) ? `Vòng ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#hPhase').textContent = p.paused ? 'Tạm dừng' : (D.PHASES[p.phase] || p.name || '');
  clearInterval(timerTick); const tt = () => { const l = p.until && !p.paused ? Math.max(0, Math.ceil((p.until - serverNow()) / 1000)) : null; $('#hTimer').textContent = l != null && !['scene', 'ending', 'intro', 'results', 'ended'].includes(p.phase) ? `${l}s` : ''; $('#hTimer').classList.toggle('low', l != null && l <= 3); }; tt(); timerTick = setInterval(tt, 250);
  if (p.phase !== 'lobby') stopBg();
  renderStats(); renderEnergy(p.energy);
  $('#energyHud').classList.toggle('hidden', ['lobby', 'results', 'ended'].includes(p.phase));
  if (p.paused) { showOverlay(`<div class="panel fancy center"><h2>${icon('pause')} Tạm dừng</h2><p>Thầy cô đang tạm dừng chuyến bay. Em chờ một chút nhé.</p></div>`); return; }
  if (p.phase !== 'vote') hideVote();
  if (!['intro', 'scene', 'ending'].includes(p.phase)) hideMovie();
  switch (p.phase) {
    case 'lobby': hideQuestion(); showOverlay(lobbyHtml(), 'lobby'); playMusic('lobby'); break;
    case 'intro': hideQuestion(); hideOverlay(); if (changed) { playMusic('storm'); } showMovie({ kind: 'intro', startAt: p.intro?.startAt || (p.until - D.DEFAULTS.introSec * 1000) }, 'Cơn lốc khổng lồ đang cuốn cả ngôi trường lên trời!'); break;
    case 'question': hideOverlay(); if (p.cq && (!qCur || qCur.qIndex !== p.cq.qIndex)) showQuestion(p.cq); playMusic('adventure'); setTempo(1); break;
    case 'reveal': hideOverlay(); break;
    case 'vote': hideQuestion(); hideOverlay(); showVote(p.vote, changed); playMusic('storm'); break;
    case 'scene': hideQuestion(); hideOverlay(); setTempo(1); showScene(p.scene, changed); playMusic('adventure'); break;
    case 'ending': hideQuestion(); hideOverlay(); if (changed) playMusic('climax'); showEnding(p.ending); break;
    case 'results': case 'ended':
      hideQuestion(); hideMovie();
      if (changed && p.phase === 'results') { sfx.victory(); playMusic('results'); }
      if (finalData) showFinal(); else showOverlay(`<div class="panel fancy center"><h2>Đang tổng kết…</h2></div>`);
      break;
  }
}
function lobbyHtml() {
  return `<div class="panel fancy center lobby-card"><div class="me-av">${avatarSvg(me?.look?.avatar || look.avatar, 96, COLORS[me?.look?.color ?? look.color], me?.items || [])}</div><h2>Chào ${esc(me?.name || '')}!</h2>
    <p>Em đã có mặt ở sân trường. Chờ thầy cô bắt đầu nhé – hình như sắp có bão…</p>
    <div class="how-grid"><div>${icon('check')}<b>Trả lời câu hỏi</b><span>đúng càng nhiều, năng lượng cả lớp càng cao</span></div><div>${icon('flag')}<b>Bỏ phiếu</b><span>chọn cách xử lý từng sự cố bất ngờ</span></div><div>${icon('play')}<b>Xem phim của lớp</b><span>mỗi lựa chọn dẫn tới một cái kết khác</span></div></div>
    <p class="muted small">Không ai bị loại khi trả lời sai. Điểm kiến thức tính riêng, không phụ thuộc kết quả bỏ phiếu.</p></div>`;
}

// ================= Câu hỏi =================
function showQuestion(p) {
  const q = p.question; if (!q) return;
  qCur = { qIndex: p.qIndex, deadline: p.deadline, startsAt: p.startsAt };
  submitted = !!me?.answered_now;
  setDuck(true);
  const box = $('#qcard'); const lv = { 1: 'Nhận biết', 2: 'Thông hiểu', 3: 'Vận dụng' }[q.level] || '';
  const head = `<div class="q-mission">${icon('star')}<span>Trả lời đúng để <b>nạp năng lượng</b> cho ngôi trường bay!</span></div>`;
  box.innerHTML = `${head}<div class="q-top"><span class="badge">Câu ${Math.min(ph?.round || 1, ph?.total || 1)}/${ph?.total || 1}</span>${lv ? `<span class="badge l${q.level}">${lv}</span>` : ''}<span class="grow"></span><div class="q-timer"><i id="qBar"></i><b id="qSec"></b></div></div>
    <div class="q-body">${q.type === 'hotspot' ? `<div class="q-text rich">${rich(q.text || '')}</div>` : questionHeader(q)}<div id="qAns"></div></div>
    <div class="q-foot"><button class="btn gold lg" id="qSubmit" disabled>Gửi đáp án</button></div>`;
  renderMath(box);
  qUI = renderAnswerUI($('#qAns'), q, { onChange: (ok) => { $('#qSubmit').disabled = !ok || submitted; sfx.select(); } });
  $('#qSubmit').onclick = submit;
  if (submitted) waitingState();
  $('#qwrap').classList.remove('hidden'); $('#qwrap').scrollTop = 0;
  clearInterval(timerInt);
  const tick = () => {
    const total = qCur.deadline - qCur.startsAt; const left = Math.max(0, qCur.deadline - serverNow());
    const b = $('#qBar'); if (!b) return clearInterval(timerInt);
    b.style.width = (left / total * 100) + '%'; $('#qSec').textContent = Math.ceil(left / 1000); b.classList.toggle('low', left < 5000);
    if (left < 5000 && left > 0 && Math.ceil(left / 1000) !== tick.last) { tick.last = Math.ceil(left / 1000); sfx.tick(); }
    if (left <= 0) { clearInterval(timerInt); if (!submitted) { qUI.lock(); $('#qSubmit').disabled = true; $('#qSubmit').textContent = 'Hết giờ'; } }
  };
  tick(); timerInt = setInterval(tick, 200);
}
function submit() {
  if (submitted || !qUI) return;
  submitted = true; $('#qSubmit').disabled = true; sfx.submit();
  sock.emit('player:answer', { qIndex: qCur.qIndex, answer: qUI.getAnswer() }, (r) => {
    if (r.error) { toast(r.error, 'err'); if (!/đã gửi/.test(r.error) && !/hết thời gian|thay đổi|chưa nhận/i.test(r.error)) { submitted = false; $('#qSubmit').disabled = false; } return; }
    waitingState();
  });
}
function waitingState() { qUI?.lock(); const f = $('#qSubmit'); if (f) { f.disabled = true; f.textContent = 'Đã gửi – chờ các bạn…'; } }
function onResult(r) {
  clearInterval(timerInt); setDuck(false);
  const ok = r.correct, part = !ok && r.ratio > 0;
  if (!r.restored) { if (ok || r.pending) sfx.correct(); else if (r.answered) sfx.wrong(); else sfx.encourage(); }
  const head = !r.answered ? `<h3 class="res-h">Em chưa trả lời câu này</h3><p class="muted">Câu sau nhớ trả lời để giúp cả lớp nhé!</p>` : r.pending ? `<h3 class="res-h ok">Đã ghi nhận bài làm – thầy cô sẽ chấm sau</h3>`
    : ok ? `<h3 class="res-h ok">Chính xác!${r.knowledge ? ` +${r.knowledge} điểm kiến thức` : ''}</h3>` : part ? `<h3 class="res-h part">Đúng một phần (${Math.round(r.ratio * 100)}%)${r.knowledge ? ` +${r.knowledge} điểm` : ''}</h3>` : `<h3 class="res-h bad">Chưa đúng rồi</h3><p class="muted">${esc(ENCOURAGE[Math.floor(Math.random() * ENCOURAGE.length)])}</p>`;
  const item = r.item ? `<div class="item-won">${avatarSvg(me?.look?.avatar || 'bunny', 70, COLORS[me?.look?.color ?? 0], [...(me?.items || []).filter(x => x !== r.item), r.item])}<div><small>Trang bị cứu hộ mới</small><b>${esc(D.ITEMS[r.item].name)}</b></div></div>` : '';
  if (r.item && !r.restored) setTimeout(() => sfx.item(), 500);
  const en = `<div class="en-line"><div><small>Năng lượng em góp</small><b>+${(r.energy || 0).toFixed(1)}</b></div><div><small>Cả lớp nạp thêm</small><b>+${r.gain ?? 0}</b></div><div><small>Năng lượng hiện có</small><b>${r.classEnergy ?? ph?.energy ?? 0}/100</b></div></div>`;
  if (r.gain && !r.restored) setTimeout(() => sfx.energy(), 300);
  renderEnergy(r.classEnergy, r.gain);
  const ans = `<div class="ans-line"><b>Đáp án đúng:</b> <span class="rich">${rich(r.answerText || '', { inline: true })}</span></div>${r.explanation ? `<div class="explain-box"><b>Giải thích:</b> <span class="rich">${rich(r.explanation, { inline: true })}</span></div>` : ''}`;
  $('#qcard').innerHTML = `<div class="result-card ${ok ? 'ok' : part ? 'part' : 'bad'}">${head}${en}${item}${ans}<p class="next-k">${icon('flag')} Chuẩn bị: một sự cố bất ngờ sắp xuất hiện!</p></div>`;
  renderMath($('#qcard'));
  $('#qwrap').classList.remove('hidden');
}
function hideQuestion() { $('#qwrap').classList.add('hidden'); clearInterval(timerInt); setDuck(false); qCur = null; qUI = null; }

// ================= Bỏ phiếu =================
let vCur = null, vTimer = null, myVote = null, sendingVote = false;
function showVote(v, changed) {
  if (!v) return; const E = D.EVENTS[v.event];
  const fresh = !vCur || vCur.round !== v.round; vCur = v;
  if (fresh) { myVote = me?.vote_now || null; if (changed) { sfx.alarm(); vibrate([60, 40, 60]); } }
  $('#voteView').classList.remove('hidden');
  $('#vRound').innerHTML = `${icon('flag')} Sự cố vòng ${v.round}/${ph?.total || ''}`;
  $('#vTitle').textContent = E.name; $('#vDesc').textContent = E.desc; $('#vPic').src = eventThumb(v.event, 480, 270);
  $('#vGrid').innerHTML = v.options.map(k => { const O = E.options[k]; const ready = (v.energy ?? 0) >= O.need; return `<button type="button" class="vopt" data-k="${k}"><img alt="" src="${optionThumb(v.event, k, 200)}"><b>${esc(O.name)}</b><small>${ready ? 'Đủ năng lượng để làm thật đẹp' : `Cần ${O.need} năng lượng để hoàn hảo`}</small><span class="tick hidden">${icon('check')} Em chọn</span></button>`; }).join('');
  $$('#vGrid .vopt').forEach(b => b.onclick = () => castVote(b.dataset.k));
  markVote(myVote);
  clearInterval(vTimer);
  const tick = () => { const l = Math.max(0, Math.ceil((v.until - serverNow()) / 1000)); $('#vTimer').textContent = l; $('#vTimer').classList.toggle('low', l <= 3); setTempo(l <= 3 ? 1.35 : 1.1); if (l <= 0) { clearInterval(vTimer); $$('#vGrid .vopt').forEach(b => { b.disabled = true; }); } };
  tick(); vTimer = setInterval(tick, 250);
}
function markVote(k) {
  myVote = k || myVote;
  $$('#vGrid .vopt').forEach(b => { const on = b.dataset.k === myVote; b.classList.toggle('mine', on); b.classList.toggle('dim', !!myVote && !on); b.querySelector('.tick').classList.toggle('hidden', !on); });
  $('#vNote').innerHTML = myVote ? `${icon('check')} Em đã chọn <b>${esc(D.EVENTS[vCur.event].options[myVote].name)}</b> – vẫn có thể đổi ý trước khi hết giờ` : 'Chạm để chọn cách xử lý. Em có thể đổi ý trước khi hết giờ.';
}
function castVote(k) {
  if (!vCur || sendingVote || k === myVote) return; ensureAudio();
  sendingVote = true; sfx.vote(); vibrate(15);
  sock.emit('player:vote', { round: vCur.round, key: k }, (r) => { sendingVote = false; if (r?.error) { toast(r.error, 'err'); return; } markVote(r.key); });
}
function hideVote() { $('#voteView').classList.add('hidden'); clearInterval(vTimer); vCur = null; }

// ================= Phim của lớp trên điện thoại =================
let mv = null;
function showMovie(shot, note) {
  $('#movieView').classList.remove('hidden');
  if (!mv) { mv = new SkyView($('#mvCanvas'), { mode: 'phone', sound: false, serverNow }); mv.setCrew(me ? [{ avatar: me.look.avatar, color: me.look.color, items: me.items }] : []); }
  mv.set(shot); $('#mvNote').innerHTML = note || '';
}
function showScene(s, changed) {
  if (!s) return; const E = D.EVENTS[s.event]; const O = E?.options[s.option]; if (!O) return;
  const mine = lastVote?.round === s.round ? lastVote.mine : null;
  const after = s.flags || ph?.flags || []; const i = after.lastIndexOf(O.flag); const flagsBefore = i >= 0 ? after.filter((_, k) => k !== i) : after;
  showMovie({ kind: 'scene', event: s.event, option: s.option, quality: s.quality, startAt: s.startAt, flags: after, flagsBefore, energy: s.energyAfter, creature: D.creatureOf({ flags: after }) },
    `<b>Cả lớp chọn: ${esc(O.name)}</b><br><small>${esc(s.line)}</small><br><small class="${mine === s.option ? 'ok-t' : ''}">${mine ? (mine === s.option ? 'Giống lựa chọn của em!' : `Em đã chọn: ${esc(E.options[mine]?.name || '')}`) : 'Em chưa bỏ phiếu ở vòng này'}${s.tie ? ' · hòa phiếu nên bốc thăm' : ''}</small>`);
  if (changed) { vibrate(20); renderEnergy(s.energyAfter); }
}
function showEnding(e) {
  if (!e) return;
  showMovie({ kind: 'ending', startAt: e.startAt, ending: e, flags: e.flags }, `<b class="gold-t">${esc(e.title)}</b><br><small>${esc(e.desc)}</small>`);
}
function hideMovie() { $('#movieView').classList.add('hidden'); if (mv) { mv.destroy(); mv = null; } }

// ================= Kết quả =================
function showFinal() {
  const d = finalData; if (!d) return;
  const badges = [];
  if (d.top3) badges.push(`<span class="title-badge">${icon('trophy')} Top ${d.top3} điểm kiến thức</span>`);
  if (d.improved) badges.push(`<span class="title-badge gold">${icon('up')} Tiến bộ vượt bậc</span>`);
  if (d.star) badges.push(`<span class="title-badge rainbow">${icon('star')} Ngôi sao chính xác</span>`);
  if (d.votes && d.votesWon === d.votes && d.votes >= 3) badges.push(`<span class="title-badge">${icon('flag')} Thuyền trưởng hiểu ý cả lớp</span>`);
  const story = (d.story || []).map(s => `<li><b>Vòng ${s.round}: ${esc(s.eventName)}</b><span>${esc(s.optionName)} · ${esc(D.QUALITY_NAMES[s.quality] || '')}</span></li>`).join('');
  showOverlay(`<div class="panel fancy center final-card"><div class="me-av">${avatarSvg(d.avatar, 100, COLORS[d.color ?? 0], d.items)}</div><h2>${esc(d.ending?.title || 'CHUYẾN BAY KẾT THÚC!')}</h2><p class="muted">${esc(d.name)} · hạng ${d.rank} về điểm kiến thức</p>
    <div class="final-grid"><div><b>${d.knowledge}</b><span>Điểm kiến thức</span></div><div><b>${d.correct}/${d.total}</b><span>Câu đúng</span></div><div><b>${d.accuracy}%</b><span>Độ chính xác</span></div><div><b>+${d.energy}</b><span>Năng lượng em góp</span></div></div>
    <div class="titles">${badges.join('')}</div>
    <div class="story-recap"><small>Câu chuyện của lớp · năng lượng cuối ${d.classEnergy}/100</small><ol>${story}</ol></div>
    <p class="small muted">Em đã bỏ ${d.votes} phiếu, ${d.votesWon} lần trùng lựa chọn của cả lớp. Kết quả bỏ phiếu không ảnh hưởng điểm kiến thức.</p>
    ${practice ? `<button class="btn gold" onclick="location.reload()">Bay chuyến mới</button>` : ''}</div>`, 'final');
}

// ================= Giao diện phụ =================
function showOverlay(html, cls = '') { const o = $('#ov'); o.className = 'overlay ' + cls; o.innerHTML = html; o.classList.remove('hidden'); }
function hideOverlay() { $('#ov').classList.add('hidden'); }
function vibrate(ms) { try { if (!audioSettings.calm) navigator.vibrate?.(ms); } catch { /* bỏ qua */ } }
function openSettings() {
  const s = audioSettings; $('#sheet').classList.remove('hidden');
  $('#sheetBody').innerHTML = `<h2>Cài đặt</h2>
    <label class="f">Âm lượng nhạc nền</label><input type="range" min="0" max="1" step="0.05" value="${s.music}" id="stMusic">
    <label class="f">Âm lượng hiệu ứng</label><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" id="stSfx">
    <label class="tog"><input type="checkbox" id="stCalm" ${s.calm ? 'checked' : ''}> Giảm hiệu ứng nhấp nháy và rung</label>
    <p class="muted small">Nhạc nền tự nhỏ lại khi em đang đọc câu hỏi.</p>`;
  $('#stMusic').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
  $('#stSfx').oninput = (e) => { ensureAudio(); setVolume('sfx', +e.target.value); sfx.select(); };
  $('#stCalm').onchange = (e) => setCalm(e.target.checked);
}
