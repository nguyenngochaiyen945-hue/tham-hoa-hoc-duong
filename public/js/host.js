// Màn hình trình chiếu – Thảm Họa Học Đường: ngôi trường bay toàn màn hình, mã QR lớn, số học sinh đã vào,
// câu hỏi + đồng hồ + biểu đồ đáp án + lời giải, thanh năng lượng cả lớp, sự cố bất ngờ với số phiếu trực tiếp,
// phân cảnh của lựa chọn thắng, cái kết toàn màn hình (pháo giấy, pháo hoa, âm thanh, máy quay chuyển động),
// bảng xếp hạng kiến thức cá nhân và thành tích của cả lớp; chiếu lại toàn bộ câu chuyện.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as D from './shared/disaster.mjs';
import { $, $$, esc, api, toast, icon, copyText, rich, renderMath, confirmBox } from './common.js';
import { sfx, playMusic, audioSettings, setMuted, ensureAudio, setDuck, setTempo } from './audio.js';
import { renderQuestionDisplay } from './qrender.js';
import { avatarSvg, COLORS } from './art.js';
import { SkyView, optionThumb, eventThumb } from './sky.js';

const code = new URLSearchParams(location.search).get('code');
if (!code) location.href = '/giao-vien';
const OPT_COLORS = ['#e8455a', '#2f86e8', '#e8a21f', '#23a85d', '#b27cff', '#ff8a3d', '#3bc4ff', '#ff4f8b'];
let st = null, ph = null, offset = 0, info = null, roster = [], lastQ = null, timerInt = null, replay = null, crewKey = '';
const serverNow = () => Date.now() + offset;
const nameOf = (id) => st?.players.find(p => p.id === id)?.name || roster.find(p => p.id === id)?.name || '';

// ================= Bầu trời toàn màn hình =================
const sky = new SkyView($('#skyCanvas'), { mode: 'host', sound: true, serverNow });
sky.set({ kind: 'ground', startAt: Date.now() });
const dimEl = document.createElement('div'); dimEl.className = 'stage-dim'; $('#stage').appendChild(dimEl);
const setDim = (v) => { dimEl.style.opacity = v; };
function updateCrew() {
  const list = (st?.players || roster).filter(p => p.connected !== false);
  const key = list.map(p => p.id + ':' + p.avatar + ':' + (p.items || []).length).join(',');
  if (key === crewKey) return; crewKey = key;
  // ưu tiên các bạn có nhiều trang bị cứu hộ lên sân thượng
  sky.setCrew(list.slice().sort((a, b) => (b.items?.length || 0) - (a.items?.length || 0)).map(p => ({ avatar: p.avatar, color: p.color, items: p.items })));
}

// ================= Kết nối =================
$('#bSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIco(); };
const soundIco = () => { $('#bSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIco();
$('#bFull').innerHTML = icon('full'); $('#bFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
document.addEventListener('pointerdown', () => { ensureAudio(); if (ph) musicFor(ph); }, { once: true });

const socket = io({ transports: ['websocket', 'polling'] });
socket.on('connect', () => socket.emit('host:join', code, (r) => { if (r?.error) { toast(r.error, 'err'); setTimeout(() => { location.href = '/giao-vien'; }, 2000); } }));
socket.on('disconnect', () => toast('Mất kết nối máy chủ – đang kết nối lại…', 'err'));
api(`/api/rooms/${code}/info`).then(r => { info = r; $('#qrImg').src = r.qr; $('#qrBig').src = r.qr; $('#joinHost').textContent = r.url.replace(/^https?:\/\//, '').replace(/\?.*/, ''); $('#bigCode').textContent = r.code; $('#qrCode2').textContent = r.code; $('#tCode').textContent = r.code; }).catch(() => toast('Không tải được thông tin phòng', 'err'));
$('#bQrBig').onclick = () => $('#qrFull').classList.remove('hidden');
$('#qrFull').onclick = () => $('#qrFull').classList.add('hidden');
$('#bCopy').onclick = () => { if (info) copyText(info.url).then(() => toast('Đã sao chép đường link', 'ok')); };

socket.on('state', (s) => {
  const prevN = st?.players.length || 0; st = s;
  $('#tPlayers').textContent = s.connectedCount;
  $('#tAns').textContent = `${s.answeredCount}/${s.connectedCount}`;
  $('#tVote').textContent = `${s.votedCount}/${s.connectedCount}`;
  $('#tAcc').textContent = s.classAccuracy + '%'; $('#tAccBox').classList.toggle('hidden', !s.history?.length || ['lobby', 'intro', 'scene', 'ending'].includes(s.phase));
  if (s.players.length > prevN && s.phase === 'lobby') sfx.select();
  updateCrew(); renderLobby(); renderControls();
});
socket.on('roster', (l) => { roster = l; updateCrew(); renderLobby(); });
socket.on('phase', (p) => { const prev = ph; ph = p; offset = p.serverNow - Date.now(); onPhase(p, prev); });
socket.on('votes', (v) => { if (ph?.vote && v.round === ph.vote.round) { ph.vote.counts = v.counts; ph.vote.total = v.total; renderVoteCounts(); } });
socket.on('replay', (r) => playReplay(r));
socket.on('fx', (e) => { if (e.type === 'join') feed(`${e.name} đã có mặt ở trường`); });

// ================= Giai đoạn =================
function musicFor(p) {
  const m = { lobby: 'lobby', intro: 'storm', question: 'adventure', reveal: 'adventure', vote: 'storm', scene: 'adventure', ending: 'climax', results: 'results', ended: 'results' }[p.phase] ?? null;
  playMusic(p.paused ? 'lobby' : replay ? 'climax' : m); setDuck(p.phase === 'question'); if (p.phase !== 'vote') setTempo(1);
}
function onPhase(p, prev) {
  const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  if (changed && replay && !['results', 'ended'].includes(p.phase)) stopReplay();
  $('#tPhase').textContent = p.paused ? 'Tạm dừng' : (D.PHASES[p.phase] || p.name || '');
  $('#tRound').textContent = p.total && p.round && ['question', 'reveal', 'vote', 'scene'].includes(p.phase) ? `Vòng ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#tAnsBox').classList.toggle('hidden', p.phase !== 'question');
  $('#tVoteBox').classList.toggle('hidden', p.phase !== 'vote');
  musicFor(p);
  clearInterval(timerInt);
  const tick = () => { const l = p.until && !p.paused && !['scene', 'ending', 'intro'].includes(p.phase) ? Math.max(0, Math.ceil((p.until - serverNow()) / 1000)) : null; $('#tTimerBox').classList.toggle('hidden', l == null); $('#tTimer').textContent = l ?? ''; $('#tTimerBox').classList.toggle('low', l != null && l <= 5); const rn = $('#ringN'); if (rn && l != null) rn.textContent = l; const vt = $('#vpTime'); if (vt && l != null) { vt.textContent = l; vt.parentElement.classList.toggle('low', l <= 3); if (p.phase === 'vote') setTempo(l <= 3 ? 1.35 : 1.1); } };
  tick(); timerInt = setInterval(tick, 250);
  $('#lobby').classList.toggle('hidden', p.phase !== 'lobby');
  if (!['results', 'ended'].includes(p.phase)) $('#results').classList.add('hidden');
  if (!['question', 'reveal'].includes(p.phase)) $('#qpanel').classList.add('hidden');
  if (p.phase !== 'vote') $('#votePanel').classList.add('hidden');
  if (p.phase !== 'scene') $('#caption').classList.add('hidden');
  if (p.phase !== 'ending') $('#endingTitle').classList.add('hidden');
  if (p.phase !== 'intro') $('#intro').classList.add('hidden');
  document.body.classList.toggle('cine', ['intro', 'scene', 'ending'].includes(p.phase));
  setDim(['question', 'reveal'].includes(p.phase) ? 0.5 : ['results', 'ended'].includes(p.phase) && !replay ? 0.7 : p.phase === 'vote' ? 0.25 : p.phase === 'lobby' ? 0.35 : 0);
  renderEnergy(p.energy, null, p.phase); renderStory(p);
  if (p.paused) banner('Tạm dừng', 'Thầy cô đang giải thích – cả lớp chờ một chút nhé');
  // khung cảnh nền theo giai đoạn
  if (!replay) {
    if (p.phase === 'lobby') sky.set({ kind: 'ground', startAt: 0 });
    else if (p.phase === 'intro') sky.set({ kind: 'intro', startAt: p.intro?.startAt || (p.until - D.DEFAULTS.introSec * 1000) });
    else if (['question', 'reveal'].includes(p.phase)) sky.set({ kind: 'idle', startAt: 0, flags: p.flags, energy: p.energy });
    else if (p.phase === 'vote' && p.vote) sky.set({ kind: 'threat', event: p.vote.event, startAt: p.vote.startAt, flags: p.flags, energy: p.energy });
    else if (p.phase === 'scene' && p.scene) sky.set(sceneShot(p.scene, p.flags));
    else if (p.phase === 'ending' && p.ending) sky.set({ kind: 'ending', startAt: p.ending.startAt, ending: p.ending, flags: p.ending.flags });
    else if (['results', 'ended'].includes(p.phase) && p.ending && changed) sky.set({ kind: 'ending', startAt: serverNow() - 34000, ending: p.ending, flags: p.ending.flags });
  }
  switch (p.phase) {
    case 'intro': showIntro(p, changed); break;
    case 'question': if (p.cq) showQuestion(p.cq); break;
    case 'reveal': if (p.summary) showReveal(p.summary, changed); break;
    case 'vote': showVote(p.vote, changed); break;
    case 'scene': showCaption(p.scene, changed); break;
    case 'ending': showEndingTitle(p.ending, changed); break;
    case 'results': case 'ended': if (changed && p.phase === 'results') setTimeout(() => sfx.applause(3), 400); if (!replay) showResults(p.results); break;
  }
  renderControls();
}
function sceneShot(s, flags) {
  const O = D.EVENTS[s.event]?.options[s.option];
  const after = s.flags || flags || []; const i = after.lastIndexOf(O?.flag);
  const before = i >= 0 ? after.filter((_, k) => k !== i) : after;
  return { kind: 'scene', event: s.event, option: s.option, quality: s.quality, startAt: s.startAt, flags: after, flagsBefore: before, energy: s.energyAfter, creature: D.creatureOf({ flags: after }) };
}
function renderEnergy(e, gain, phase = ph?.phase) {
  const show = !['lobby', 'results', 'ended', 'ending', 'intro'].includes(phase);
  $('#energyBig').classList.toggle('hidden', !show); if (!show) return;
  const v = Math.round(e ?? 0); $('#ebFill').style.width = v + '%'; $('#ebVal').textContent = v;
  $('#energyBig').classList.toggle('hi', v >= 60); $('#energyBig').classList.toggle('lo', v < 30);
  if (gain) { $('#ebGain').textContent = `+${gain}`; $('#energyBig').classList.remove('bump'); void $('#energyBig').offsetWidth; $('#energyBig').classList.add('bump'); }
}
function renderStory(p) {
  const el = $('#storyStrip'); const list = p.story || [];
  const show = list.length > 0 && ['question', 'reveal'].includes(p.phase);
  el.classList.toggle('hidden', !show); if (!show) return;
  el.innerHTML = `<small>Câu chuyện của lớp</small>` + list.map(s => `<div class="ss"><img alt="" src="${optionThumb(s.event, s.option, 96)}"><span>${esc(D.EVENTS[s.event].options[s.option].name)}</span></div>`).join('');
}
const INTRO_LINES = [[0, 'Một buổi sáng đẹp trời ở trường…'], [4, 'Bỗng trời tối sầm – một cơn lốc khổng lồ ập tới!'], [8, 'Cơn lốc cuốn cả ngôi trường lên trời!'], [12, 'Cả lớp phải cùng nhau đưa trường về an toàn!']];
function showIntro(p, changed) {
  const el = $('#intro'); el.classList.remove('hidden');
  const start = p.intro?.startAt || (p.until - D.DEFAULTS.introSec * 1000);
  el.innerHTML = `<div class="intro-title"><small>${esc(p.className ? `LỚP ${p.className} · ` : '')}${p.total} SỰ CỐ · 360 GIÂY</small><b>THẢM HỌA HỌC ĐƯỜNG</b></div><p class="intro-line" id="introLine"></p>
    <p class="intro-note">Trả lời đúng → nạp năng lượng · Bỏ phiếu chọn cách xử lý sự cố · Mỗi lớp một cái kết riêng!</p>`;
  const upd = () => { const t = (serverNow() - start) / 1000; const ln = [...INTRO_LINES].reverse().find(([a]) => t >= a); const e = $('#introLine'); if (!e || ph?.phase !== 'intro') return clearInterval(introTimer); if (ln && e.textContent !== ln[1]) { e.textContent = ln[1]; e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); } };
  clearInterval(introTimer); upd(); introTimer = setInterval(upd, 300);
}
let introTimer = null;
const TYPE_NAMES = { single: 'Một đáp án', multiple: 'Nhiều đáp án', truefalse: 'Đúng/Sai', tfgroup: 'Đúng/sai nhiều nhận định', short: 'Trả lời ngắn', fill: 'Điền khuyết', match: 'Nối cặp', dragdrop: 'Kéo thả', order: 'Sắp xếp', hotspot: 'Câu hỏi hình ảnh', media: 'Âm thanh / video', essay: 'Tự luận' };
function showQuestion(cq) {
  const el = $('#qpanel'); const q = cq.question; lastQ = { qIndex: cq.qIndex, q };
  el.classList.remove('hidden'); el.className = 'qpanel panel fancy';
  el.innerHTML = `<div class="q-head"><span class="badge gold">Câu ${ph.round}/${ph.total}</span><span class="badge">${esc(TYPE_NAMES[q.type] || '')}</span><span class="grow"></span><div class="ring"><b class="n" id="ringN"></b><small>giây</small></div></div>
    <div id="qDisp"></div><div id="qOpts"></div><div class="q-note">Học sinh trả lời trên máy của mình · <b id="qAnsN">${st?.answeredCount || 0}/${st?.connectedCount || 0}</b> bạn đã trả lời · trả lời đúng để <b>nạp năng lượng</b> cho ngôi trường</div>`;
  renderQuestionDisplay($('#qDisp'), q);
  if (q.type === 'hotspot' && q.media?.url) $('#qDisp').insertAdjacentHTML('beforeend', `<div class="qmedia"><img src="${esc(q.media.url)}" alt=""></div>`);
  if (q.options && ['single', 'multiple', 'media'].includes(q.type)) $('#qOpts').innerHTML = `<div class="host-opts">${q.options.map((o, i) => `<div class="hopt" style="--c:${OPT_COLORS[i % 8]}"><b>${String.fromCharCode(65 + i)}</b><span class="rich">${rich(o.text || '', { inline: true })}</span></div>`).join('')}</div>`;
  else if (q.type === 'truefalse') $('#qOpts').innerHTML = `<div class="host-opts two"><div class="hopt" style="--c:#23a85d"><b>Đ</b><span>Đúng</span></div><div class="hopt" style="--c:#e8455a"><b>S</b><span>Sai</span></div></div>`;
  renderMath(el);
}
setInterval(() => { const n = $('#qAnsN'); if (n && st) n.textContent = `${st.answeredCount}/${st.connectedCount}`; }, 400);
function showReveal(s, changed) {
  const el = $('#qpanel'); el.classList.remove('hidden'); el.className = 'qpanel panel fancy reveal';
  const d = s.dist; const q = s.question || (lastQ?.qIndex === s.qIndex ? lastQ.q : null); let cols = [];
  if (q && ['single', 'media', 'multiple'].includes(q.type)) cols = q.options.map((o, i) => ({ k: String.fromCharCode(65 + i), v: d.counts?.[o.id] || 0, ok: s.reveal?.correct?.includes?.(o.id), c: OPT_COLORS[i % 8] }));
  else if (q && q.type === 'truefalse') cols = [{ k: 'Đúng', v: d.counts?.true || 0, ok: s.reveal?.correct === true, c: '#23a85d' }, { k: 'Sai', v: d.counts?.false || 0, ok: s.reveal?.correct === false, c: '#e8455a' }];
  else cols = [{ k: 'Đúng', v: d.correct, ok: true, c: '#23a85d' }, { k: 'Một phần', v: d.partial, c: '#e8a21f' }, { k: 'Chưa đúng', v: d.wrong, c: '#e8455a' }, ...(d.pending ? [{ k: 'Chờ chấm', v: d.pending, c: '#8f7bff' }] : [])];
  cols.push({ k: 'Chưa trả lời', v: d.noAnswer, c: '#7a86b8' });
  const max = Math.max(1, ...cols.map(c => c.v));
  el.innerHTML = `<div class="q-head"><span class="badge gold">Đáp án câu ${ph.round}</span><span class="grow"></span><span class="rate">${s.correctRate}% trả lời đúng</span></div>
    <div class="rev-grid"><div><div id="qDisp"></div><div class="ans-line big"><b>Đáp án đúng:</b> <span class="rich">${rich(s.answerText || '', { inline: true })}</span></div>${s.explanation ? `<div class="explain-box"><b>Giải thích:</b> <span class="rich">${rich(s.explanation, { inline: true })}</span></div>` : ''}</div>
    <div class="dist">${cols.map(c => `<div class="col ${c.ok ? 'ok' : ''}"><span class="v">${c.v}</span><i style="height:${Math.round(c.v / max * 100)}%;background:${c.c}"></i><span class="k">${esc(c.k)}${c.ok ? ' ✓' : ''}</span></div>`).join('')}</div></div>
    <div class="q-note">${icon('star')} Cả lớp nạp thêm <b>+${s.gain}</b> năng lượng · hiện có <b>${s.energy}/100</b> · một sự cố bất ngờ sắp xuất hiện!</div>`;
  if (q) renderQuestionDisplay($('#qDisp'), q);
  renderMath(el);
  if (changed) { renderEnergy(s.energy, s.gain); if (s.correctRate >= 70) sfx.correct(); else sfx.encourage(); if (s.gain) setTimeout(() => sfx.energy(), 500); }
}

// ================= Sự cố & bỏ phiếu =================
function showVote(v, changed) {
  if (!v) return; const E = D.EVENTS[v.event]; const el = $('#votePanel'); el.classList.remove('hidden');
  el.innerHTML = `<div class="vp-head"><img class="vp-ev" alt="" src="${eventThumb(v.event, 320, 180)}"><div><small>${icon('flag')} SỰ CỐ VÒNG ${v.round}/${ph.total}</small><h2>${esc(E.name)}</h2><p class="vp-desc">${esc(E.desc)}</p></div><div class="vp-count vp-timer"><b id="vpTime"></b><small>giây</small></div><div class="vp-count"><b id="vpTotal">${v.total || 0}</b><small>phiếu</small></div></div>
    <div class="vp-grid n${v.options.length}">${v.options.map(k => { const O = E.options[k]; return `<div class="vp-opt" data-k="${k}"><img alt="" src="${optionThumb(v.event, k, 240)}"><div class="vp-info"><b>${esc(O.name)}</b><span class="vp-v" data-v="${k}">0</span><div class="vp-bar"><i data-b="${k}"></i></div><small class="vp-need ${(v.energy ?? 0) >= O.need ? 'ok' : ''}">${(v.energy ?? 0) >= O.need ? 'Đủ năng lượng để làm hoàn hảo' : `Cần ${O.need} năng lượng để hoàn hảo`}</small></div></div>`; }).join('')}</div>
    <p class="vp-note">Cả lớp bỏ phiếu trên điện thoại · năng lượng hiện có <b>${v.energy}</b> quyết định phân cảnh đẹp hay chao đảo</p>`;
  renderVoteCounts();
  if (changed) { sfx.alarm(); banner(E.name.toUpperCase(), 'Cả lớp bỏ phiếu chọn cách xử lý!', 'event'); }
}
function renderVoteCounts() {
  const v = ph?.vote; if (!v) return; const c = v.counts || {}; const tot = Math.max(1, ...Object.values(c));
  const lead = Math.max(0, ...Object.values(c));
  for (const k of v.options) { const n = c[k] || 0; const e = $(`[data-v="${k}"]`); if (e) e.textContent = n; const b = $(`[data-b="${k}"]`); if (b) b.style.width = (n / tot * 100) + '%'; $(`.vp-opt[data-k="${k}"]`)?.classList.toggle('lead', lead > 0 && n === lead); }
  const t = $('#vpTotal'); if (t) t.textContent = v.total || 0;
}
function showCaption(s, changed) {
  if (!s) return; const E = D.EVENTS[s.event]; const O = E.options[s.option]; const el = $('#caption'); el.classList.remove('hidden');
  const counts = Object.entries(s.counts || {}).map(([k, n]) => `<span class="${k === s.option ? 'win' : ''}">${esc(E.options[k]?.name || k)}: <b>${n}</b></span>`).join('');
  el.innerHTML = `<div class="cap-top"><img alt="" src="${optionThumb(s.event, s.option, 96)}"><div><small>VÒNG ${s.round} · ${esc(E.name)}</small><b>Cả lớp chọn: ${esc(O.name)}</b></div><span class="q-${s.quality}">${esc(D.QUALITY_NAMES[s.quality])}</span></div>
    <p class="cap-line">${esc(s.line)}</p><div class="cap-votes">${counts}${s.tie ? '<em>Hòa phiếu – bốc thăm công bằng</em>' : s.random ? '<em>Chưa có phiếu – bốc thăm</em>' : ''}</div>`;
  if (changed) { renderEnergy(s.energyAfter); sfx.reveal(); }
}
let endTimers = [];
function showEndingTitle(e, changed) {
  if (!e || !changed) return; const el = $('#endingTitle'); endTimers.forEach(clearTimeout); endTimers = [];
  const party = e.key === 'creature' ? 30 : e.key === 'safe' ? 20 : 24; const at = (e.startAt || serverNow()) - serverNow();
  el.classList.add('hidden');
  endTimers.push(setTimeout(() => { el.innerHTML = `<small>CÁI KẾT CỦA LỚP${ph?.className ? ` ${esc(ph.className)}` : ''}</small><h1>${esc(e.title)}</h1><p>${esc(e.desc)}</p>`; el.className = 'ending-title in'; }, Math.max(0, at + party * 1000)));
  endTimers.push(setTimeout(() => { el.classList.add('out'); }, Math.max(0, at + (party + 9) * 1000)));
}

// ================= Kết quả =================
function showResults(r) {
  if (!r) return; const el = $('#results'); el.classList.remove('hidden');
  const pod = [r.top[1], r.top[0], r.top[2]];
  const board = (r.board || []).slice(3, 10);
  el.innerHTML = `<div class="res-title">${icon('trophy')} ${esc(r.ending?.title || 'CHUYẾN BAY KẾT THÚC!')}</div>
    <div class="res-sub">${esc(r.className ? `Lớp ${r.className} · ` : '')}${r.players} học sinh · ${r.rounds} câu hỏi · đúng ${r.classAccuracy}% · năng lượng cuối ${r.energy}/100 · ${r.ballots} phiếu bầu</div>
    <div class="res-grid">
      <div class="res-left">
        ${r.top.length ? `<div class="podium">${pod.map((p, i) => p ? `<div class="pd p${[2, 1, 3][i]}"><div class="av">${avatarSvg(p.avatar, 84, COLORS[p.color ?? 0], p.items)}</div><b>${esc(p.name)}</b><small>${p.knowledge} điểm · ${p.correct} câu đúng</small><div class="blk">${[2, 1, 3][i]}</div></div>` : '<div class="pd empty"></div>').join('')}</div>` : `<div class="no-top panel fancy">${icon('flag')}<b>Cả lớp đã cùng nhau bay về!</b><span>Lần sau mình cùng ôn lại để có thêm nhiều câu đúng nhé.</span></div>`}
        ${board.length ? `<div class="board-list">${board.map((p, i) => `<div class="lb-row"><span class="r">${i + 4}</span>${avatarSvg(p.avatar, 26, COLORS[p.color ?? 0], p.items)}<span class="nm">${esc(p.name)}</span><b>${p.knowledge}</b></div>`).join('')}</div>` : ''}
      </div>
      <div class="res-side">
        <div class="class-ach panel"><small>${icon('star')} Thành tích của cả lớp</small><b>${esc(r.ending?.name || '')}</b>
          <div class="ach-row"><div><b>${r.classAccuracy}%</b><span>trả lời đúng</span></div><div><b>${r.energy}</b><span>năng lượng cuối</span></div><div><b>${r.voters}/${r.players}</b><span>bạn bỏ phiếu</span></div></div>
          <ol class="story-path">${(r.story || []).map(s => `<li><b>${esc(s.eventName)}</b> → ${esc(s.optionName)} <em class="q-${s.quality}">${esc(D.QUALITY_NAMES[s.quality] || '')}</em></li>`).join('')}</ol></div>
        ${r.improved ? `<div class="honor panel">${avatarSvg(r.improved.avatar, 60, COLORS[r.improved.color ?? 0], r.improved.items)}<div><small>${icon('up')} Tiến bộ vượt bậc</small><b>${esc(r.improved.name)}</b><span>Nửa sau đúng nhiều hơn ${r.improved.delta}%</span></div></div>` : ''}
        ${r.stars?.length ? `<div class="stars panel"><small>${icon('star')} Ngôi sao chính xác (từ 80% trở lên)</small><div class="star-list">${r.stars.map(s => `<span>${avatarSvg(s.avatar, 30, COLORS[s.color ?? 0], s.items)}${esc(s.name)}</span>`).join('')}</div></div>` : ''}
      </div>
    </div>
    <p class="res-note">Điểm kiến thức tính riêng cho từng bạn – không phụ thuộc kết quả bỏ phiếu.</p>`;
}

// ================= Chiếu lại câu chuyện =================
let replayTimers = [];
function playReplay(r) {
  if (!r?.story) return; stopReplay(); replay = r; ensureAudio(); playMusic('adventure');
  $('#results').classList.add('hidden'); setDim(0); document.body.classList.add('cine');
  const t0 = serverNow() + 600; let flags = [];
  // cảnh mở đầu ngắn, từng phân cảnh 10 giây, rồi cái kết 40 giây
  sky.set({ kind: 'intro', startAt: t0 - 9000 });
  let at = 6000;
  r.story.forEach((s) => {
    const O = D.EVENTS[s.event].options[s.option]; const before = flags.slice(); flags = [...flags, O.flag]; const after = flags.slice();
    replayTimers.push(setTimeout(() => { sky.set({ kind: 'scene', event: s.event, option: s.option, quality: s.quality, startAt: serverNow(), flags: after, flagsBefore: before, energy: s.energyAfter, creature: D.creatureOf({ flags: after }) }); showCaption({ ...s }, true); }, at));
    at += 10000;
  });
  if (r.ending) replayTimers.push(setTimeout(() => { $('#caption').classList.add('hidden'); playMusic('climax'); const e = { ...r.ending, startAt: serverNow() }; sky.set({ kind: 'ending', startAt: e.startAt, ending: e, flags: e.flags }); showEndingTitle(e, true); }, at));
  replayTimers.push(setTimeout(() => stopReplay(true), at + 42000));
}
function stopReplay(show) {
  replayTimers.forEach(clearTimeout); replayTimers = []; const was = replay; replay = null; $('#caption').classList.add('hidden');
  if (was && show && ph && ['results', 'ended'].includes(ph.phase)) { document.body.classList.remove('cine'); setDim(0.7); showResults(ph.results); playMusic('results'); }
}

// ================= Phòng chờ, bảng, điều khiển =================
function renderLobby() {
  if (!st || st.phase !== 'lobby') return;
  const list = st.players;
  $('#plTitle').textContent = list.length ? `${st.connectedCount} học sinh đã vào phòng` : 'Đang chờ học sinh…';
  $('#estTxt').textContent = `${st.total} câu hỏi · dự kiến khoảng ${Math.round(st.estimateSec / 60)} phút`;
  $('#plist').innerHTML = list.map(p => `<div class="pl-w"><button class="pl ${p.connected ? '' : 'off'}" data-id="${p.id}" title="Mời ra khỏi phòng">${avatarSvg(p.avatar, 40, COLORS[p.color ?? 0], p.items)}<span>${esc(p.name)}</span></button></div>`).join('');
  $$('#plist .pl').forEach(b => b.onclick = async () => { if (await confirmBox(`Mời ${nameOf(+b.dataset.id)} ra khỏi phòng?`, 'Mời ra')) socket.emit('host:kick', +b.dataset.id); });
}
function feed(text, kind = '') {
  const el = document.createElement('div'); el.className = 'fd ' + kind; el.textContent = text; $('#feed').prepend(el);
  while ($('#feed').children.length > 5) $('#feed').lastChild.remove();
  setTimeout(() => el.classList.add('out'), 4000); setTimeout(() => el.remove(), 4600);
}
function banner(t, s, kind = '') {
  const el = document.createElement('div'); el.className = `th-banner ${kind}`; el.innerHTML = `<div class="t">${esc(t)}</div>${s ? `<div class="s">${esc(s)}</div>` : ''}`;
  $('#banners').innerHTML = ''; $('#banners').appendChild(el); setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3200);
}
function renderControls() {
  if (!st || !ph) return; const p = ph.phase;
  $('#cStart').classList.toggle('hidden', p !== 'lobby'); $('#cStart').disabled = !st.players.length;
  $('#cLock').textContent = st.locked ? 'Mở khóa phòng' : 'Khóa phòng';
  const live = !['lobby', 'results', 'ended'].includes(p);
  $('#cPause').classList.toggle('hidden', !live || ['scene', 'ending', 'intro'].includes(p)); $('#cPause').textContent = st.paused ? 'Tiếp tục' : 'Tạm dừng';
  $('#cNext').classList.toggle('hidden', !live && p !== 'results'); $('#cNext').textContent = p === 'results' ? 'Kết thúc buổi chơi' : 'Bỏ qua bước này';
  $('#cExtend').classList.toggle('hidden', !['question', 'reveal', 'vote'].includes(p));
  $('#cEnd').classList.toggle('hidden', !live || p === 'ending'); $('#cEnd').textContent = 'Hạ cánh ngay';
  $('#cReplay').classList.toggle('hidden', !['results', 'ended'].includes(p));
  $('#cBoard').textContent = `Bảng xếp hạng: ${st.leaderboardVisible ? 'Bật' : 'Tắt'}`; $('#cBoard').classList.add('hidden');
  $('#cReport').classList.toggle('hidden', !['results', 'ended'].includes(p));
}
const Hx = (ev, arg) => new Promise(res => socket.emit(ev, arg, (r) => { if (r?.error) toast(r.error, 'err'); res(r); }));
$('#cStart').onclick = () => { ensureAudio(); Hx('host:start'); };
$('#cLock').onclick = () => Hx('host:lock', !st?.locked);
$('#cPause').onclick = () => Hx(st?.paused ? 'host:resume' : 'host:pause');
$('#cNext').onclick = () => Hx('host:next');
$('#cExtend').onclick = () => Hx('host:extend', 10);
$('#cBoard').onclick = () => Hx('host:leaderboard', !st?.leaderboardVisible);
$('#cReplay').onclick = () => { ensureAudio(); Hx('host:replay'); };
$('#cEnd').onclick = async () => { if (await confirmBox('Hạ cánh ngay? Các vòng còn lại sẽ được bỏ qua và cái kết được chiếu theo năng lượng hiện tại.', 'Hạ cánh')) Hx('host:end'); };
$('#cReport').onclick = () => { if (st?.sessionId) window.open(`/giao-vien#bao-cao/${st.sessionId}`, '_blank'); };
