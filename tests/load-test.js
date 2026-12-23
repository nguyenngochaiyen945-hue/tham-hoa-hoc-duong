// Kiểm thử tải: 1 giáo viên + N học sinh mô phỏng chơi trọn Thảm Họa Học Đường qua HTTP và Socket.IO thật.
// Mỗi học sinh mô phỏng: trả lời câu hỏi (đúng/sai ngẫu nhiên), bỏ phiếu xử lý sự cố (đôi khi đổi ý, thử phiếu
// không hợp lệ – phải bị chặn), kết nối lại giữa chừng, xem phân cảnh và cái kết, nhận kết quả cuối.
// Chỉ dùng cho kiểm thử – các phòng chơi thực tế không bao giờ có học sinh ảo.
// Cách dùng: node tests/load-test.js [URL] [số học sinh]   (mặc định http://localhost:3000, 45)
// Biến môi trường: QCOUNT=5 ANSWER_SEC=12 VOTE_SEC=8
'use strict';
const { io } = require('socket.io-client');
const M = require('../public/js/shared/disaster.mjs');

const BASE = process.argv[2] || process.env.TEST_URL || 'http://localhost:3000';
const N = +(process.argv[3] || process.env.PLAYERS || 45);
const QCOUNT = +(process.env.QCOUNT || 5);
const ANSWER_SEC = +(process.env.ANSWER_SEC || 12);
const VOTE_SEC = +(process.env.VOTE_SEC || 8);
const AGENT = process.env.HTTPS_AGENT ? require(process.env.HTTPS_AGENT) : null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lat = { answer: [], join: [], vote: [] };
const stats = { answers: 0, correct: 0, rejected: 0, errors: [], reconnects: 0, phases: {}, dupBlocked: 0, votes: 0, changes: 0, badVoteBlocked: 0, items: 0, finals: 0, actErr: {}, myVotes: {}, voteResults: 0, autoRejoin: 0, scenes: 0 };
let cookie = '';
async function http(path, opts = {}) {
  const r = await fetch(BASE + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.arrayBuffer();
  if (!r.ok) throw new Error(`${path}: ${data.error || r.status}`);
  return { status: r.status, data };
}
const sock = (extra = {}) => io(BASE, { transports: ['websocket'], forceNew: true, ...(AGENT ? { agent: AGENT } : {}), ...extra });
const emit = (s, ev, d) => new Promise(res => { const t = setTimeout(() => res({ error: 'timeout' }), 15000); s.emit(ev, d, (r) => { clearTimeout(t); res(r); }); });
const err = (k, r) => { if (r && r.error) { const key = `${k}: ${r.error}`; stats.actErr[key] = (stats.actErr[key] || 0) + 1; } };

// câu trả lời ngẫu nhiên hợp lệ theo dạng câu hỏi (đúng hay sai tùy may mắn)
function randomAnswer(q) {
  switch (q.type) {
    case 'single': case 'media': return pick(q.options).id;
    case 'multiple': return q.options.filter(() => Math.random() < 0.5).map(o => o.id).concat(q.options[0].id).filter((x, i, a) => a.indexOf(x) === i);
    case 'truefalse': return Math.random() < 0.5;
    case 'tfgroup': return (q.statements || []).map(() => Math.random() < 0.5);
    case 'short': return 'đáp án';
    case 'fill': return (q.blanks || [1]).map(() => 'x');
    case 'match': return (q.left || []).map((l, i) => [l.id, (q.right || [])[i]?.id]);
    case 'order': return (q.items || []).map(x => x.id);
    case 'dragdrop': return Object.fromEntries((q.items || []).map(it => [it.id, (q.zones || [])[0]?.id]));
    case 'hotspot': return { x: Math.random(), y: Math.random() };
    case 'essay': return 'Bài làm của em.';
    default: return null;
  }
}

class Bot {
  constructor(i, code) { this.i = i; this.code = code; this.s = null; this.key = null; this.id = null; this.self = null; this.phase = null; this.final = null; this.answerFn = null; this.voteFn = null; this.offset = 0; this.answeredQ = new Set(); this.votedR = new Set(); this.myVote = {}; this.attach(); }
  attach() {
    this.s = sock();
    this.s.on('self', d => { this.self = d; if (d.serverNow) this.offset = d.serverNow - Date.now(); });
    this.s.on('phase', d => {
      this.phase = d; if (d.serverNow) this.offset = d.serverNow - Date.now(); if (this.i === 0) stats.phases[d.phase] = (stats.phases[d.phase] || 0) + 1;
      if (d.vote && (d.vote.counts || d.vote.total != null)) stats.errors.push('học sinh nhận được số phiếu đang bầu');
      this.onPhase(d);
    });
    this.s.on('final', d => { if (!this.final) stats.finals++; this.final = d; });
    this.s.on('cresult', r => { if (r.correct) stats.correct++; if (r.item) stats.items++; if (r.correct && !(r.energy > 0)) stats.errors.push('trả lời đúng mà không góp năng lượng'); if (!r.answered && r.energy) stats.errors.push('không trả lời mà vẫn góp năng lượng'); this.lastResult = r; });
    this.s.on('voteResult', v => { if (this.i === 0) stats.voteResults++; const mine = this.myVote[v.round]; if (mine && v.mine !== mine) stats.errors.push(`vòng ${v.round}: phiếu của bạn ${this.i + 1} bị ghi sai`); });
    this.s.on('votes', () => stats.errors.push('học sinh nhận được bảng phiếu của màn chiếu'));
    // mạng chập chờn: socket tự nối lại thì vào lại phòng bằng khóa cũ, như điện thoại thật
    this.s.io.on('reconnect', () => { stats.autoRejoin++; this.join().catch(() => {}); });
    this.s.on('kicked', () => stats.errors.push(`học sinh ${this.i + 1} bị mời ra`));
  }
  async join() {
    const t = Date.now();
    const r = await emit(this.s, 'player:join', this.key ? { code: this.code, key: this.key } : { code: this.code, name: `Học sinh thử ${this.i + 1}`, look: { avatar: M.AVATAR_KEYS[this.i % M.AVATAR_KEYS.length], color: this.i % 8 } });
    lat.join.push(Date.now() - t);
    if (r.error) { stats.errors.push('vào phòng: ' + r.error); return; }
    this.key = r.key; this.id = r.playerId;
  }
  reconnect() { const old = this.s; old.disconnect(); this.attach(); stats.reconnects++; return this.join(); }
  onPhase(p) {
    if (p.paused) return;
    if (p.phase === 'question' && p.cq && !this.answeredQ.has(p.cq.qIndex)) { this.answeredQ.add(p.cq.qIndex); setTimeout(() => this.answer(p.cq).catch(e => stats.errors.push('bot: ' + e.message)), 1500 + Math.random() * Math.min(9000, (p.cq.deadline - p.cq.startsAt) * 0.6)); }
    if (p.phase === 'vote' && p.vote && !this.votedR.has(p.vote.round)) {
      this.votedR.add(p.vote.round);
      const ms = Math.max(400, Math.min((p.vote.until - Date.now() - this.offset) * 0.7, 400 + Math.random() * 5000));
      setTimeout(() => this.vote(p.vote).catch(e => stats.errors.push('bot bỏ phiếu: ' + e.message)), ms);
    }
    if (p.phase === 'scene' && this.i === 0) stats.scenes++;
  }
  async answer(pl) {
    const q = pl.question;
    const ans = this.answerFn ? this.answerFn(pl.qIndex, q) : (Math.random() < 0.92 ? randomAnswer(q) : null);
    if (ans === null || ans === undefined) return;
    const t = Date.now(); const r = await emit(this.s, 'player:answer', { qIndex: pl.qIndex, answer: ans }); lat.answer.push(Date.now() - t);
    if (r?.error) { stats.rejected++; err('answer', r); } else stats.answers++;
    if (!r?.error && Math.random() < 0.05) { const d = await emit(this.s, 'player:answer', { qIndex: pl.qIndex, answer: ans }); if (d?.error) stats.dupBlocked++; else stats.errors.push('nhận trả lời trùng'); }
  }
  async vote(v) {
    if (!this.voteFn && Math.random() > 0.93) return; // vài bạn không kịp bỏ phiếu
    if (Math.random() < 0.05) { const r = await emit(this.s, 'player:vote', { round: v.round, key: 'khong-co' }); if (r?.error) stats.badVoteBlocked++; else stats.errors.push('nhận phương án không hợp lệ'); await sleep(150); }
    const key = this.voteFn ? this.voteFn(v) : pick(v.options);
    const t = Date.now(); const r = await emit(this.s, 'player:vote', { round: v.round, key }); lat.vote.push(Date.now() - t);
    if (r?.error) { err('vote', r); return; }
    stats.votes++; this.myVote[v.round] = r.key; (stats.myVotes[v.round] ||= {})[r.key] = ((stats.myVotes[v.round] || {})[r.key] || 0) + 1;
    if (!this.voteFn && Math.random() < 0.15 && v.options.length > 1) { // đổi ý
      await sleep(300); const k2 = v.options.find(k => k !== key); const r2 = await emit(this.s, 'player:vote', { round: v.round, key: k2 });
      if (!r2?.error) { stats.changes++; stats.myVotes[v.round][key]--; stats.myVotes[v.round][k2] = (stats.myVotes[v.round][k2] || 0) + 1; this.myVote[v.round] = k2; } else err('vote2', r2);
    }
  }
}

async function main() {
  console.log(`Kiểm thử tải ${BASE} với ${N} học sinh mô phỏng, ${QCOUNT} câu, trả lời ${ANSWER_SEC}s, bỏ phiếu ${VOTE_SEC}s`);
  await http('/api/auth/register', { method: 'POST', body: { email: `tai${Date.now()}@kiem-thu.vn`, name: 'Giáo viên kiểm thử', password: 'matkhau123' } });
  const sets = (await http('/api/sets')).data; const set = sets.find(s => /Khởi động/.test(s.title)) || sets[0];
  const room = (await http('/api/rooms', { method: 'POST', body: { setId: set.id, settings: { minutes: 6, questionCount: QCOUNT, answerSec: ANSWER_SEC, voteSec: VOTE_SEC, className: '7A' } } })).data;
  const host = sock({ extraHeaders: { cookie } });
  let hphase = null, hstate = null; const hPhases = []; let hostVotes = 0, lastCounts = {};
  host.on('phase', p => { hphase = p; if (hPhases[hPhases.length - 1] !== p.phase) hPhases.push(p.phase); });
  host.on('state', s => { hstate = s; }); host.on('votes', v => { hostVotes++; lastCounts[v.round] = v; });
  const hj = await emit(host, 'host:join', room.code); if (hj?.error) throw new Error(hj.error);
  const bots = [];
  for (let i = 0; i < N; i++) { const b = new Bot(i, room.code); bots.push(b); await b.join(); await sleep(20); }
  console.log(`Đã vào phòng ${room.code}: ${bots.length} học sinh`);
  await sleep(1000);
  if (hstate?.connectedCount !== N) stats.errors.push(`màn chiếu thấy ${hstate?.connectedCount}/${N} học sinh`);
  const t0 = Date.now();
  const st = await emit(host, 'host:start'); if (st?.error) throw new Error(st.error);
  setTimeout(() => { for (const b of bots.slice(0, 5)) b.reconnect(); }, 30000);
  let resWait = 0;
  while (true) {
    await sleep(1000);
    if (hphase?.phase === 'results' && bots.every(b => b.final || !b.id)) break;
    if (hphase?.phase === 'results') { resWait = resWait || Date.now(); if (Date.now() - resWait > 20000) { stats.errors.push(`${bots.filter(b => !b.final).length} học sinh chưa nhận kết quả cuối`); break; } }
    if ((Date.now() - t0) % 30000 < 1000) console.log(`  … ${Math.round((Date.now() - t0) / 1000)}s: ${hphase?.phase} vòng ${hphase?.round ?? '-'}, ${bots.filter(b => b.s.connected).length}/${bots.length} đang kết nối`);
    if (Date.now() - t0 > 15 * 60000) { stats.errors.push('quá thời gian chờ'); break; }
  }
  const dur = (Date.now() - t0) / 1000;
  if (stats.finals < bots.filter(b => b.id).length) stats.errors.push(`chỉ ${stats.finals}/${bots.length} học sinh nhận kết quả cuối`);
  const log = hstate?.storyLog || [];
  if (log.length !== QCOUNT) stats.errors.push(`chỉ có ${log.length}/${QCOUNT} sự cố`);
  if (log.length && log[0].event !== 'tornado') stats.errors.push('sự cố đầu tiên không phải cơn lốc');
  if (log.length && log[log.length - 1].event !== 'landing') stats.errors.push('sự cố cuối không phải màn hạ cánh');
  for (const x of log) {
    const mine = stats.myVotes[x.round] || {}; for (const k of Object.keys(x.counts)) if ((mine[k] || 0) !== x.counts[k]) stats.errors.push(`vòng ${x.round}: máy chủ đếm ${k}=${x.counts[k]}, bot bầu ${mine[k] || 0}`);
    const max = Math.max(...Object.values(x.counts)); if (x.counts[x.option] !== max) stats.errors.push(`vòng ${x.round}: phương án thắng không có nhiều phiếu nhất`);
  }
  const res = hphase?.results; if (!res?.ending?.key) stats.errors.push('chưa có cái kết');
  if (res && res.ballots !== log.reduce((a, x) => a + x.total, 0)) stats.errors.push('tổng phiếu lệch');
  await emit(host, 'host:finish');
  const rep = (await http(`/api/sessions/${room.sessionId}/report`)).data;
  for (const f of ['xlsx', 'csv', 'pdf']) { const r = await http(`/api/sessions/${room.sessionId}/export.${f}`); if (!r.data.byteLength) stats.errors.push('xuất ' + f + ' rỗng'); }
  if ((rep.adventure?.story?.length || 0) !== log.length) stats.errors.push('báo cáo thiếu các sự cố');
  const sv = (await http(`/api/sessions/${room.sessionId}/story`)).data; if (!sv.story?.length || !sv.ending) stats.errors.push('không xem lại được câu chuyện');
  const q = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? `trung vị ${s[Math.floor(s.length / 2)]} ms, lớn nhất ${s[s.length - 1]} ms` : '-'; };
  console.log(`\nHoàn thành sau ${dur.toFixed(0)} giây (${(dur / 60).toFixed(1)} phút)`);
  console.log('Giai đoạn:', hPhases.join(' → '));
  console.log(`Đáp án: ${stats.answers} (đúng ${stats.correct}), bị từ chối ${stats.rejected}, chặn gửi trùng ${stats.dupBlocked}, trang bị ${stats.items}`);
  console.log(`Phiếu: ${stats.votes} (đổi ý ${stats.changes}), chặn phiếu sai ${stats.badVoteBlocked}; màn chiếu nhận ${hostVotes} cập nhật số phiếu`);
  console.log('Câu chuyện:', log.map(x => `${x.round}:${x.eventName} → ${x.optionName} (${M.QUALITY_NAMES[x.quality]}, ${x.total} phiếu${x.tie ? ', hòa' : ''})`).join(' | '));
  console.log(`Cái kết: ${res?.ending?.name} · năng lượng cuối ${res?.energy} · đúng cả lớp ${res?.classAccuracy}%`);
  console.log(`Kết nối lại ${stats.reconnects} (tự nối lại ${stats.autoRejoin}); nhận kết quả cuối ${stats.finals}`);
  console.log('Lỗi hành động (bình thường khi bấm sát giờ):', JSON.stringify(stats.actErr));
  console.log(`Độ trễ: vào phòng ${q(lat.join)}; gửi đáp án ${q(lat.answer)}; bỏ phiếu ${q(lat.vote)}`);
  console.log(`Báo cáo: ${rep.players.length} học sinh, ${rep.questions.length} câu hỏi, ${rep.adventure.story.length} sự cố`);
  if (stats.errors.length) console.log('LỖI:', stats.errors.slice(0, 20)); else console.log('Không có lỗi.');
  for (const b of bots) b.s.disconnect(); host.disconnect();
  process.exit(stats.errors.length ? 1 : 0);
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { Bot, stats, randomAnswer };
