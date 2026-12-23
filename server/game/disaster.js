// Phòng chơi Thảm Họa Học Đường – 360 Giây Sinh Tồn.
// Nhịp chơi: cơn lốc ập đến → (câu hỏi → đáp án + nạp năng lượng → sự cố + bỏ phiếu → phân cảnh) × N
// → hoạt hình kết thúc → kết quả. Máy chủ quyết định thời gian, chấm điểm, nạp năng lượng theo kết quả
// trả lời của cả lớp, chọn sự cố theo các quyết định trước, đếm phiếu và quyết định diễn biến, kết thúc.
'use strict';
const crypto = require('crypto');
const { db } = require('../db');
const Q = require('../questions');
const D = require('../../public/js/shared/disaster.mjs');
const { sanitizeLook, DEFAULT_SETTINGS } = require('./catalog');

const GRACE_MS = 1500;
const now = () => Date.now();
const r2 = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const stmt = {
  insPlayer: db.prepare(`INSERT INTO session_players (session_id, player_key, name, student_code, hero, team, joined_at) VALUES (?,?,?,?,?,?,?)`),
  updPlayer: db.prepare(`UPDATE session_players SET name=?, hero=?, knowledge=?, correct=?, wrong=?, answered=?, total_time_ms=?, best_streak=?, coins=?, popped=?, gold=?, race_detail=? WHERE id=?`),
  delPlayer: db.prepare(`DELETE FROM session_players WHERE id=?`),
  insAnswer: db.prepare(`INSERT INTO answers (session_id, player_id, q_index, question_id, round, answer, ratio, is_correct, points, speed_bonus, time_ms, needs_grading, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`),
  sessSettings: db.prepare('UPDATE game_sessions SET settings=? WHERE id=?'),
  sessStatus: db.prepare(`UPDATE game_sessions SET status=?, started_at=COALESCE(started_at, ?), ended_at=?, boss_defeated=? WHERE id=?`),
  sessCase: db.prepare('UPDATE game_sessions SET case_info=? WHERE id=?'),
};

class DisasterRoom {
  constructor({ io, code, sessionId, teacherId, setTitle, questions, settings, solo = false }) {
    this.io = io; this.code = code; this.sessionId = sessionId; this.teacherId = teacherId; this.setTitle = setTitle; this.solo = solo;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.questions = questions;
    const n = clamp(this.settings.questionCount || D.suggestCount(this.settings.minutes || 6, this.settings.answerSec || D.DEFAULTS.answerSec, this.voteSec()), 1, Math.min(D.MAX_ROUNDS, questions.length));
    let idx = questions.map((_, i) => i);
    if (this.settings.shuffleQuestions) for (let i = idx.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    this.order = idx.slice(0, n);
    this.seed = crypto.randomInt(1, 2 ** 31);
    this.story = D.newState(); this.storyLog = []; this.vote = null; this.scene = null; this.ending = null;
    this.players = new Map(); this.byKey = new Map();
    this.phase = 'lobby'; this.phaseAt = now(); this.phaseUntil = 0; this.locked = false; this.paused = false; this.pausedAt = 0; this.pausedRemain = -1;
    this.createdAt = now(); this.lastActivity = now(); this.timer = null; this.timerFn = null; this.timerAt = 0;
    this.round = 0; this.cq = null; this.summary = null; this.history = []; this.results = null;
    this.classStats = { correctSum: 0, possible: 0 };
    this.leaderboardVisible = this.settings.showLeaderboard;
    this.slowTimer = setInterval(() => this.slowTick(), 300); this.slowTimer.unref?.();
  }
  get rid() { return `room:${this.code}`; }
  get hostRoom() { return `host:${this.code}`; }
  dbOn() { return !!this.sessionId; }
  qkey(i) { return `${this.code}:${this.sessionId || 'solo'}:${i}`; }
  connectedPlayers() { return [...this.players.values()].filter(p => p.connected); }
  qTime(qi) { const s = this.settings.answerSec || this.questions[qi].time_limit || D.DEFAULTS.answerSec; return clamp(s, 5, 300); }
  voteSec() { return clamp(this.settings.voteSec || D.DEFAULTS.voteSec, 5, 30); }

  // ---------------- Người chơi ----------------
  newPlayer({ name, studentCode, look }) {
    const key = crypto.randomBytes(18).toString('base64url');
    let id;
    if (this.dbOn()) id = Number(stmt.insPlayer.run(this.sessionId, key, name, studentCode || '', JSON.stringify(look), -1, now()).lastInsertRowid);
    else id = this.players.size + 1;
    const p = {
      id, key, name, studentCode: studentCode || '', look, socketId: null, connected: false,
      knowledge: 0, correct: 0, wrong: 0, answered: 0, totalTime: 0, streak: 0, bestStreak: 0,
      items: [], ratios: [], lastResult: null, votes: {}, energy: 0,
    };
    this.players.set(p.id, p); this.byKey.set(key, p);
    return p;
  }
  votesWon(p) { return this.storyLog.filter(s => p.votes[s.round] === s.option).length; }
  persist(p) {
    if (!this.dbOn()) return;
    stmt.updPlayer.run(p.name, JSON.stringify(p.look), r2(p.knowledge), p.correct, p.wrong, p.answered, p.totalTime, p.bestStreak, Object.keys(p.votes).length, this.votesWon(p), Math.round(p.energy),
      JSON.stringify({ items: p.items, ratios: p.ratios, votes: p.votes }).slice(0, 6000), p.id);
  }
  persistAll() { if (!this.dbOn()) return; db.exec('BEGIN'); try { for (const p of this.players.values()) this.persist(p); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); console.error(e); } }

  join(socket, { name, studentCode, look, key }) {
    this.lastActivity = now();
    let p = key ? this.byKey.get(key) : null;
    if (!p) {
      if (this.phase === 'ended') return { error: 'Trò chơi đã kết thúc.' };
      if (this.locked) return { error: 'Phòng đã khóa. Hãy nhờ giáo viên mở khóa.' };
      name = String(name || '').trim().slice(0, 40);
      if (!name) return { error: 'Vui lòng nhập tên hoặc biệt danh.' };
      if (this.settings.requireStudentCode && !String(studentCode || '').trim()) return { error: 'Vui lòng nhập mã học sinh.' };
      if (this.players.size >= (this.solo ? 1 : 200)) return { error: 'Phòng đã đủ người chơi.' };
      p = this.newPlayer({ name, studentCode: String(studentCode || '').trim().slice(0, 30), look: sanitizeLook(look) });
    }
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) { old.emit('kicked', { reason: 'Em vừa vào từ thiết bị khác.' }); old.leave(this.rid); old.data.playerId = null; }
    }
    p.socketId = socket.id; p.connected = true;
    socket.join(this.rid); socket.data.room = this.code; socket.data.playerId = p.id;
    this.fx({ type: 'join', id: p.id, name: p.name, avatar: p.look.avatar });
    this.pushState(); this.pushRoster();
    return { ok: true, key: p.key, playerId: p.id };
  }
  leave(socket) {
    const p = this.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) { p.connected = false; this.pushState(); this.maybeAllAnswered(); this.maybeAllVoted(); }
  }
  kick(id) {
    const p = this.players.get(id); if (!p) return;
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
    if (s) { s.emit('kicked', { reason: 'Giáo viên đã mời em rời phòng (có thể do tên chưa đúng). Hãy tham gia lại.' }); s.leave(this.rid); s.data.playerId = null; }
    this.players.delete(id); this.byKey.delete(p.key);
    if (this.phase === 'lobby' && this.dbOn()) stmt.delPlayer.run(id);
    this.pushState(); this.pushRoster();
  }
  setLook(p, look) {
    if (!['lobby', 'intro'].includes(this.phase)) return { error: 'Chỉ đổi nhân vật khi đang ở phòng chờ.' };
    p.look = sanitizeLook(look); this.persist(p); this.pushState(); this.pushRoster(); this.sendSelf(p);
    return { ok: true };
  }

  // ---------------- Hẹn giờ ----------------
  schedule(ms, fn) { clearTimeout(this.timer); this.timerFn = fn; this.timerAt = now() + ms; this.timer = setTimeout(() => { this.timer = null; if (!this.paused) fn(); }, ms); }
  unschedule() { clearTimeout(this.timer); this.timer = null; this.timerFn = null; this.timerAt = 0; }
  go(phase, ms, fn, extra) {
    this.phase = phase; this.phaseAt = now(); this.phaseUntil = ms ? now() + ms : 0; this.lastActivity = now();
    if (ms) this.schedule(ms, fn); else this.unschedule();
    this.broadcastPhase(extra); this.broadcastSelves(); this.pushState(true);
  }

  // ---------------- Điều khiển của giáo viên ----------------
  start() {
    if (this.phase !== 'lobby') return;
    if (!this.players.size) return { error: 'Chưa có học sinh nào tham gia.' };
    if (!this.order.length) return { error: 'Bộ câu hỏi chưa có câu hỏi.' };
    if (this.dbOn()) stmt.sessStatus.run('running', now(), null, 0, this.sessionId);
    this.persistAll(); this.saveCase();
    this.go('intro', (this.solo ? 8 : D.DEFAULTS.introSec) * 1000, () => this.nextQuestion(), { intro: { startAt: now() + 300 } });
  }
  pause() {
    if (this.paused || ['lobby', 'ended', 'results', 'ending', 'scene', 'intro'].includes(this.phase)) return;
    this.paused = true; this.pausedAt = now(); this.pausedRemain = this.timerAt ? Math.max(0, this.timerAt - now()) : -1; clearTimeout(this.timer);
    this.broadcastPhase(); this.pushState(true);
  }
  resume() {
    if (!this.paused) return;
    const dur = now() - this.pausedAt; this.paused = false;
    if (this.phaseUntil) this.phaseUntil += dur;
    if (this.cq) { this.cq.deadline += dur; this.cq.startsAt += dur; }
    if (this.vote) this.vote.until += dur;
    if (this.timerFn && this.pausedRemain >= 0) this.schedule(this.pausedRemain, this.timerFn);
    this.broadcastPhase(); this.broadcastSelves(); this.pushState(true);
  }
  setLock(v) { this.locked = !!v; this.pushState(true); }
  next() {
    if (this.paused) return { error: 'Trò chơi đang tạm dừng.' };
    if (now() - this.phaseAt < 800) return { error: 'Vừa chuyển bước, vui lòng bấm lại sau giây lát.' };
    if (['lobby', 'ended'].includes(this.phase)) return;
    if (this.phase === 'results') return this.finish();
    const fn = this.timerFn; this.unschedule(); if (fn) fn();
  }
  extend(sec) {
    if (!this.phaseUntil || !this.timerFn || this.paused || !['question', 'vote', 'reveal'].includes(this.phase)) return;
    const ms = (+sec || 10) * 1000; this.phaseUntil += ms;
    if (this.cq) this.cq.deadline += ms; if (this.vote) this.vote.until += ms;
    this.schedule(this.phaseUntil - now(), this.timerFn); this.broadcastPhase();
  }
  // kết thúc sớm: chiếu luôn hoạt hình kết thúc theo trạng thái hiện tại; bấm lần nữa → kết quả
  end() {
    if (['lobby', 'results', 'ended'].includes(this.phase)) return;
    this.paused = false;
    if (this.phase === 'ending') return this.toResults();
    if (this.cq && !this.cq.revealed) this.reveal(true);
    if (this.vote && !this.vote.closed) this.closeVote(true);
    return this.startEnding();
  }
  finish() {
    this.unschedule(); this.phase = 'ended'; this.phaseUntil = 0; this.persistAll();
    if (this.dbOn()) stmt.sessStatus.run('ended', now(), now(), this.ending?.key === 'safe' ? 1 : 0, this.sessionId);
    this.broadcastPhase(); this.pushState(true);
  }
  destroy() { clearInterval(this.slowTimer); clearTimeout(this.timer); }

  // ---------------- Câu hỏi ----------------
  nextQuestion() {
    if (this.round >= this.order.length) return this.startEnding();
    const qi = this.order[this.round]; this.round++;
    const t = now(); const ms = this.qTime(qi) * 1000;
    this.cq = { qIndex: qi, startsAt: t + 400, deadline: t + 400 + ms, answers: new Map(), revealed: false };
    this.summary = null; this.vote = null; this.scene = null;
    this.go('question', ms + 400 + GRACE_MS, () => this.reveal());
  }
  submit(p, { qIndex, answer } = {}) {
    const cq = this.cq;
    if (!cq || cq.revealed || this.paused || this.phase !== 'question') return { error: 'Hiện chưa nhận đáp án.' };
    if (qIndex !== cq.qIndex) return { error: 'Câu hỏi đã thay đổi.' };
    if (cq.answers.has(p.id)) return { error: 'Em đã gửi đáp án cho câu này.' };
    const t = now(); if (t > cq.deadline + GRACE_MS) return { error: 'Đã hết thời gian.' };
    let ansStr; try { ansStr = JSON.stringify(answer ?? null); } catch { return { error: 'Đáp án không hợp lệ.' }; }
    if (ansStr.length > 20000) return { error: 'Đáp án quá dài.' };
    const q = this.questions[qIndex]; const g = Q.grade(q, this.qkey(qIndex), answer);
    const timeMs = Math.max(0, Math.min(t, cq.deadline) - cq.startsAt);
    let points = 0, speed = 0;
    if (!g.needsGrading) { points = q.points * g.ratio; if (this.settings.speedBonus && g.correct) speed = Math.round(q.points * 0.2 * Math.max(0, (cq.deadline - t) / (cq.deadline - cq.startsAt))); }
    if (this.dbOn()) {
      try { stmt.insAnswer.run(this.sessionId, p.id, qIndex, q.id || null, 'main', ansStr, g.ratio, g.correct ? 1 : 0, points, speed, timeMs, g.needsGrading ? 1 : 0, t); }
      catch (e) { if (String(e.message).includes('UNIQUE')) return { error: 'Em đã gửi đáp án cho câu này.' }; throw e; }
    }
    cq.answers.set(p.id, { ...g, points, speed, timeMs, answer });
    this.lastActivity = t; this.fx({ type: 'answered', id: p.id, avatar: p.look.avatar }); this.pushState(); this.maybeAllAnswered();
    return { ok: true };
  }
  maybeAllAnswered() {
    const cq = this.cq; if (!cq || cq.revealed || this.paused || this.phase !== 'question') return;
    const conn = this.connectedPlayers();
    if (conn.length && conn.every(p => cq.answers.has(p.id)) && this.timerAt - now() > 1200) this.schedule(900, () => this.reveal());
  }
  reveal(silent) {
    const cq = this.cq; if (!cq || cq.revealed) return;
    cq.revealed = true;
    const q = this.questions[cq.qIndex];
    let correctCount = 0, ratioSum = 0;
    const n = this.connectedPlayers().length || this.players.size;
    const perHead = 80 / Math.max(1, this.order.length) / Math.max(1, n); // phần năng lượng mỗi bạn đóng góp khi đúng hoàn toàn
    for (const p of this.players.values()) {
      const a = cq.answers.get(p.id);
      const res = { qIndex: cq.qIndex, answered: !!a, correct: !!a?.correct, ratio: a ? (a.needsGrading ? 0 : a.ratio) : 0, pending: !!a?.needsGrading, knowledge: 0, item: null, energy: 0 };
      if (a) {
        if (a.correct) correctCount++; ratioSum += a.needsGrading ? 0 : a.ratio;
        p.answered++; p.totalTime += a.timeMs; p.knowledge += a.points + a.speed; res.knowledge = Math.round(a.points + a.speed);
        if (!a.needsGrading) { if (a.correct) p.correct++; else p.wrong++; p.ratios.push(r2(a.ratio)); res.energy = r2(perHead * a.ratio); p.energy += perHead * a.ratio; }
        if (a.correct) {
          p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak);
          const it = D.ITEM_ORDER.find(k => !p.items.includes(k)); if (it) { p.items.push(it); res.item = it; }
        } else if (!a.needsGrading) p.streak = 0;
      } else if (p.connected) { p.streak = 0; p.ratios.push(0); }
      res.explanation = this.settings.showExplanation ? q.data.explanation || '' : '';
      res.reveal = Q.reveal(q, this.qkey(cq.qIndex)); res.answerText = Q.answerText(q, true);
      res.total = Math.round(p.knowledge);
      p.lastResult = res;
    }
    const rate = n ? correctCount / n : 0;
    const gain = D.energyGain(n ? ratioSum / n : 0, this.order.length);
    const before = this.story.energy;
    this.story.energy = clamp(this.story.energy + gain, 0, 100);
    for (const p of this.players.values()) { p.lastResult.classEnergy = this.story.energy; p.lastResult.gain = gain; this.toPlayer(p, 'cresult', p.lastResult); }
    this.classStats.correctSum += ratioSum; this.classStats.possible += n;
    const summary = { qIndex: cq.qIndex, answeredCount: cq.answers.size, correctCount, correctRate: Math.round(rate * 100), dist: this.distribution(q, cq),
      reveal: Q.reveal(q, this.qkey(cq.qIndex)), explanation: this.settings.showExplanation ? q.data.explanation || '' : '', answerText: Q.answerText(q, true), question: Q.sanitize(q, this.qkey(cq.qIndex)),
      energyBefore: before, gain, energy: this.story.energy };
    this.summary = summary;
    this.history.push({ qIndex: cq.qIndex, round: this.round, correctRate: summary.correctRate, answeredCount: summary.answeredCount, gain });
    if (this.dbOn()) stmt.sessSettings.run(JSON.stringify({ ...this.settings, played: this.history.map(h => h.qIndex) }), this.sessionId);
    this.persistAll(); this.saveCase();
    if (silent) return;
    this.go('reveal', D.DEFAULTS.revealSec * 1000, () => this.startVote(), { summary });
  }
  distribution(q, cq) {
    const counts = {}; let correct = 0, partial = 0, wrong = 0, pending = 0;
    for (const a of cq.answers.values()) {
      if (a.needsGrading) pending++; else if (a.correct) correct++; else if (a.ratio > 0) partial++; else wrong++;
      if (['single', 'media'].includes(q.type)) counts[a.answer] = (counts[a.answer] || 0) + 1;
      else if (q.type === 'multiple' && Array.isArray(a.answer)) a.answer.forEach(t => { counts[t] = (counts[t] || 0) + 1; });
      else if (q.type === 'truefalse') { const k = String(a.answer === true || a.answer === 'true'); counts[k] = (counts[k] || 0) + 1; }
    }
    return { counts, correct, partial, wrong, pending, noAnswer: Math.max(0, this.players.size - cq.answers.size) };
  }

  // ---------------- Sự cố & bỏ phiếu ----------------
  startVote() {
    this.cq = null;
    const event = D.pickEvent(this.story, this.round, this.order.length, this.seed);
    const ms = this.voteSec() * 1000; const t = now();
    this.vote = { round: this.round, event, options: D.optionKeys(event, this.story), ballots: new Map(), changes: new Map(), startAt: t, until: t + ms, closed: false };
    this.go('vote', ms + 300, () => this.closeVote(), { vote: this.votePayload(false) });
  }
  counts() { const c = {}; for (const k of this.vote.options) c[k] = 0; for (const k of this.vote.ballots.values()) c[k]++; return c; }
  votePayload(host) {
    const v = this.vote; if (!v) return null;
    const out = { round: v.round, event: v.event, options: v.options, startAt: v.startAt, until: v.until, energy: this.story.energy, closed: v.closed };
    if (host) { out.counts = this.counts(); out.total = v.ballots.size; }
    return out;
  }
  castVote(p, { round, key } = {}) {
    const v = this.vote;
    if (!v || v.closed || this.phase !== 'vote' || this.paused) return { error: 'Hiện chưa mở bỏ phiếu.' };
    if (round !== v.round) return { error: 'Vòng bỏ phiếu đã thay đổi.' };
    if (!v.options.includes(key)) return { error: 'Phương án không hợp lệ.' };
    if (now() > v.until + GRACE_MS) return { error: 'Đã hết thời gian bỏ phiếu.' };
    const prev = v.ballots.get(p.id);
    if (prev === key) return { ok: true, key };
    if (prev) { const c = (v.changes.get(p.id) || 0) + 1; if (c > 3) return { error: 'Em đã đổi phiếu quá nhiều lần.' }; v.changes.set(p.id, c); }
    v.ballots.set(p.id, key); p.votes[v.round] = key;
    this.lastActivity = now(); this._voteDirty = true; this.pushState(); this.maybeAllVoted();
    return { ok: true, key };
  }
  maybeAllVoted() {
    const v = this.vote; if (!v || v.closed || this.paused || this.phase !== 'vote') return;
    const conn = this.connectedPlayers();
    if (conn.length && conn.every(p => v.ballots.has(p.id)) && this.timerAt - now() > 2500) this.schedule(1800, () => this.closeVote());
  }
  closeVote(silent) {
    const v = this.vote; if (!v || v.closed) return;
    v.closed = true;
    const counts = this.counts(); const max = Math.max(0, ...Object.values(counts));
    const top = v.options.filter(k => counts[k] === max);
    // bằng phiếu (hoặc chưa ai bỏ phiếu): bốc thăm công bằng bằng bộ sinh số ngẫu nhiên an toàn
    const option = top[crypto.randomInt(top.length)];
    const { state, scene } = D.applyChoice(this.story, v.event, option, crypto.randomInt(1, 2 ** 31));
    this.story = state;
    const entry = { round: v.round, event: v.event, eventName: D.EVENTS[v.event].name, option, optionName: D.EVENTS[v.event].options[option].name, counts, total: v.ballots.size,
      tie: top.length > 1 && max > 0, random: max === 0, ...scene };
    this.storyLog.push(entry); this.scene = { ...entry, startAt: now() + 300 };
    for (const p of this.players.values()) this.toPlayer(p, 'voteResult', { ...entry, mine: v.ballots.get(p.id) || null });
    this.persistAll(); this.saveCase();
    if (silent) return;
    this.go('scene', (this.solo ? 9 : D.DEFAULTS.sceneSec) * 1000, () => (v.event === 'landing' ? this.startEnding() : this.nextQuestion()), { scene: this.scene });
  }

  // ---------------- Kết thúc ----------------
  startEnding() {
    this.unschedule(); this.cq = null; this.vote = null;
    this.ending = { ...D.endingInfo(this.story), story: this.storyLog.map(s => ({ round: s.round, event: s.event, option: s.option, quality: s.quality })), startAt: now() + 400, classAccuracy: this.classAccuracy() };
    this.saveCase();
    if (this.dbOn()) stmt.sessStatus.run('running', now(), null, this.ending.key === 'safe' ? 1 : 0, this.sessionId);
    this.go('ending', (this.solo ? 30 : D.DEFAULTS.endingSec) * 1000, () => this.toResults(), { ending: this.ending });
  }
  toResults() {
    this.unschedule(); this.vote = null;
    if (!this.ending) this.ending = { ...D.endingInfo(this.story), story: [], startAt: now(), classAccuracy: this.classAccuracy() };
    this.results = this.buildResults();
    this.persistAll(); this.saveCase();
    for (const p of this.players.values()) this.toPlayer(p, 'final', this.personalFinal(p));
    this.go('results', (this.solo ? 90 : 240) * 1000, () => this.finish(), { results: this.results });
  }

  // ---------------- Thống kê ----------------
  improvement(p) {
    const r = p.ratios; if (r.length < 2) return 0;
    const h = Math.floor(r.length / 2); const avg = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
    return avg(r.slice(h)) - avg(r.slice(0, h));
  }
  accuracy(p) { return p.ratios.length ? p.ratios.reduce((s, x) => s + x, 0) / p.ratios.length : 0; }
  buildResults() {
    const ps = [...this.players.values()];
    const card = (p) => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, knowledge: Math.round(p.knowledge), correct: p.correct, accuracy: Math.round(this.accuracy(p) * 100), energy: Math.round(p.energy) });
    const ranked = ps.slice().sort((a, b) => b.knowledge - a.knowledge || b.correct - a.correct || a.totalTime - b.totalTime).filter(p => p.knowledge > 0);
    const top = ranked.slice(0, 3).map(card);
    const topIds = new Set(top.map(t => t.id));
    const imp = ps.filter(p => !topIds.has(p.id) && this.improvement(p) > 0.2).sort((a, b) => this.improvement(b) - this.improvement(a))[0];
    const stars = ps.filter(p => !topIds.has(p.id) && p.ratios.length >= 2 && this.accuracy(p) >= 0.8).sort((a, b) => this.accuracy(b) - this.accuracy(a) || b.knowledge - a.knowledge).slice(0, 8).map(card);
    const ballots = this.storyLog.reduce((s, x) => s + x.total, 0);
    const voters = ps.filter(p => Object.keys(p.votes).length).length;
    return { top, board: ranked.slice(0, 10).map(card), improved: imp ? { ...card(imp), delta: Math.round(this.improvement(imp) * 100) } : null, stars, classAccuracy: this.classAccuracy(), rounds: this.history.length, players: ps.length,
      energy: this.story.energy, ending: this.ending ? { key: this.ending.key, name: this.ending.name, title: this.ending.title } : null, story: this.storyLog.map(s => ({ round: s.round, eventName: s.eventName, optionName: s.optionName, quality: s.quality, total: s.total })),
      ballots, voters, className: this.settings.className || '' };
  }
  personalFinal(p) {
    const r = this.results || this.buildResults();
    const rank = [...this.players.values()].sort((a, b) => b.knowledge - a.knowledge).findIndex(x => x.id === p.id) + 1;
    return { name: p.name, avatar: p.look.avatar, color: p.look.color, knowledge: Math.round(p.knowledge), correct: p.correct, answered: p.answered, total: this.history.length,
      accuracy: Math.round(this.accuracy(p) * 100), bestStreak: p.bestStreak, items: p.items, energy: Math.round(p.energy), votes: Object.keys(p.votes).length, votesWon: this.votesWon(p),
      rank, top3: r.top.some(t => t.id === p.id) ? rank : 0, improved: r.improved?.id === p.id, star: r.stars.some(s => s.id === p.id), ending: r.ending, classEnergy: r.energy, story: r.story };
  }
  classAccuracy() { return this.classStats.possible ? Math.round(this.classStats.correctSum / this.classStats.possible * 100) : 0; }
  saveCase() {
    if (!this.dbOn()) return;
    stmt.sessCase.run(JSON.stringify({ story: this.storyLog, state: this.story, ending: this.ending, history: this.history, classAccuracy: this.classAccuracy(), seed: this.seed, className: this.settings.className || '' }), this.sessionId);
  }
  // chiếu lại toàn bộ câu chuyện (các phân cảnh + kết thúc) trên màn chiếu
  replay() {
    if (!this.storyLog.length && !this.ending) return { error: 'Chưa có phân cảnh nào.' };
    this.io.to(this.hostRoom).emit('replay', { story: this.storyLog, ending: this.ending, startAt: now() + 500 }); return { ok: true };
  }

  slowTick() {
    if (this._voteDirty && this.vote && this.phase === 'vote') { this._voteDirty = false; this.io.to(this.hostRoom).emit('votes', { round: this.vote.round, counts: this.counts(), total: this.vote.ballots.size }); }
    if (this._stateDirty) this.pushState(true);
  }

  // ---------------- Gửi dữ liệu ----------------
  toPlayer(p, ev, data) { if (p.socketId) this.io.to(p.socketId).emit(ev, data); }
  fx(ev) { this.io.to(this.hostRoom).emit('fx', ev); }
  leaderboard(limit = 10) { return [...this.players.values()].sort((a, b) => b.knowledge - a.knowledge).slice(0, limit).map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, avatar: p.look.avatar, knowledge: Math.round(p.knowledge) })); }
  cqPayload() {
    const cq = this.cq; if (!cq || cq.revealed) return null;
    return { qIndex: cq.qIndex, question: Q.sanitize(this.questions[cq.qIndex], this.qkey(cq.qIndex)), startsAt: cq.startsAt, deadline: cq.deadline };
  }
  storyBrief() { return this.storyLog.map(s => ({ round: s.round, event: s.event, option: s.option, quality: s.quality })); }
  phasePayload(extra = {}, host = false) {
    const base = {
      phase: this.phase, name: D.PHASES[this.phase] || '', round: this.round, total: this.order.length,
      until: this.phaseUntil, serverNow: now(), paused: this.paused, solo: this.solo, title: this.setTitle, className: this.settings.className || '',
      energy: this.story.energy, flags: this.story.flags, story: this.storyBrief(), cq: this.cqPayload(), leaderboard: this.leaderboardVisible ? this.leaderboard(5) : null,
    };
    if (this.phase === 'reveal' && this.summary) base.summary = this.summary;
    if (this.phase === 'vote' && this.vote) base.vote = this.votePayload(host);
    if (this.phase === 'scene' && this.scene) base.scene = this.scene;
    if (this.phase === 'ending' && this.ending) base.ending = this.ending;
    if (this.phase === 'results' || this.phase === 'ended') { base.results = this.results; base.ending = this.ending; }
    const out = { ...base, ...extra };
    if (out.vote) out.vote = this.votePayload(host); // không bao giờ gửi số phiếu tới điện thoại học sinh
    return out;
  }
  broadcastPhase(extra = {}) {
    this.io.to(this.rid).emit('phase', this.phasePayload(extra, false));
    this.io.to(this.hostRoom).emit('phase', this.phasePayload(extra, true));
  }
  selfPayload(p) {
    const v = this.vote && !this.vote.closed ? this.vote : null;
    return {
      id: p.id, name: p.name, look: p.look, knowledge: Math.round(p.knowledge), correct: p.correct, answered: p.answered, streak: p.streak, items: p.items, energy: Math.round(p.energy * 10) / 10,
      answered_now: !!(this.cq && !this.cq.revealed && this.cq.answers.has(p.id)),
      vote_now: v ? v.ballots.get(p.id) || null : null, serverNow: now(),
    };
  }
  sendSelf(p) { if (p.socketId) this.io.to(p.socketId).emit('self', this.selfPayload(p)); }
  broadcastSelves() { for (const p of this.players.values()) this.sendSelf(p); }
  rosterPayload() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, connected: p.connected })); }
  pushRoster() {
    if (this._rosterTimer) return; this._rosterTimer = setTimeout(() => { this._rosterTimer = null; this.io.to(this.hostRoom).emit('roster', this.rosterPayload()); }, 400);
  }
  hostState() {
    const v = this.vote && !this.vote.closed ? this.vote : null;
    const players = [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, connected: p.connected, knowledge: Math.round(p.knowledge),
      answered: !!(this.cq && !this.cq.revealed && this.cq.answers.has(p.id)), voted: !!(v && v.ballots.has(p.id)) }));
    return {
      code: this.code, sessionId: this.sessionId, setTitle: this.setTitle, settings: this.settings, phase: this.phase, paused: this.paused, locked: this.locked,
      round: this.round, total: this.order.length, players, connectedCount: this.connectedPlayers().length,
      answeredCount: this.cq && !this.cq.revealed ? this.cq.answers.size : 0, votedCount: v ? v.ballots.size : 0,
      leaderboard: this.leaderboard(10), leaderboardVisible: this.leaderboardVisible, classAccuracy: this.classAccuracy(), energy: this.story.energy, flags: this.story.flags, storyLog: this.storyLog,
      history: this.history, estimateSec: D.estimateSec(this.order.length, this.settings.answerSec || D.DEFAULTS.answerSec, this.voteSec()), seed: this.seed,
    };
  }
  pushState(immediate) {
    if (!immediate) { this._stateDirty = true; return; }
    this._stateDirty = false; this.io.to(this.hostRoom).emit('state', this.hostState());
  }
}

module.exports = { DisasterRoom };
