// Báo cáo kết quả học tập: thống kê, xuất Excel / CSV / PDF
'use strict';
const path = require('path');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');
const { db } = require('./db');
const Q = require('./questions');
const M = require('../public/js/shared/disaster.mjs');

function buildReport(sessionId, teacherId) {
  const s = db.prepare('SELECT * FROM game_sessions WHERE id=? AND teacher_id=?').get(sessionId, teacherId);
  if (!s) return null;
  const settings = JSON.parse(s.settings);
  const allQs = JSON.parse(s.questions_snapshot);
  const questions = allQs;
  // chỉ các câu đã phát trong lượt chơi (theo đúng thứ tự)
  const played = Array.isArray(settings.played) ? settings.played : [];
  const nPlayed = played.length;
  const players = db.prepare('SELECT * FROM session_players WHERE session_id=? ORDER BY knowledge DESC, correct DESC, name').all(sessionId);
  const allAnswers = db.prepare('SELECT * FROM answers WHERE session_id=?').all(sessionId);
  const answers = allAnswers.filter(a => a.round !== 'rescue');
  const rescueAns = allAnswers.filter(a => a.round === 'rescue');
  const qkey = (i) => `${s.code}:${s.id}:${i}`;

  const byPlayer = new Map(players.map(p => [p.id, []]));
  answers.forEach(a => byPlayer.get(a.player_id)?.push(a));

  const playerRows = players.map((p, i) => {
    const list = byPlayer.get(p.id) || [];
    const objective = list.filter(a => !a.needs_grading);
    const correct = objective.filter(a => a.is_correct).length;
    const knowledge = list.reduce((s2, a) => s2 + a.points + a.speed_bonus, 0);
    const avgTime = list.length ? list.reduce((s2, a) => s2 + a.time_ms, 0) / list.length / 1000 : 0;
    const detail = (() => { try { return JSON.parse(p.race_detail || '{}'); } catch { return {}; } })();
    let avatar = ''; try { avatar = JSON.parse(p.hero || '{}').avatar || ''; } catch { /* bỏ qua */ }
    return {
      rank: i + 1, id: p.id, name: p.name, studentCode: p.student_code, avatar, avatarName: M.AVATARS[avatar]?.name || '',
      knowledge: Math.round(knowledge * 10) / 10, answered: list.length, correct, wrong: objective.length - correct,
      unanswered: Math.max(0, nPlayed - list.length), accuracy: objective.length ? Math.round(correct / objective.length * 100) : 0,
      avgTime: Math.round(avgTime * 10) / 10, bestStreak: p.best_streak || 0,
      items: (detail.items || []).map(k => M.ITEMS[k]?.name || k),
      votes: p.coins || 0, votesWon: p.popped || 0, energy: p.gold || 0, voteMap: detail.votes || {},
      pendingEssays: list.filter(a => a.needs_grading && !a.graded).length,
    };
  }).sort((a, b) => b.knowledge - a.knowledge || b.correct - a.correct).map((r, i) => ({ ...r, rank: i + 1 }));

  const qStats = played.map((i, n) => {
    const q = questions[i];
    const list = answers.filter(a => a.q_index === i);
    const correct = list.filter(a => a.is_correct).length;
    const avgRatio = list.length ? list.reduce((s2, a) => s2 + a.ratio, 0) / list.length : 0;
    return {
      index: i, number: n + 1, type: q.type, typeName: Q.TYPES[q.type], level: q.level, levelName: Q.LEVELS[q.level], text: q.type === 'fill' ? String(q.data.text).replace(/\[([^\]]+)\]/g, (m, a) => `[${a.split('|')[0].trim()}]`) : q.data.text,
      answered: list.length, correct, wrong: list.length - correct, rate: list.length ? Math.round(correct / list.length * 100) : 0,
      avgScore: Math.round(avgRatio * 100), avgTime: list.length ? Math.round(list.reduce((s2, a) => s2 + a.time_ms, 0) / list.length / 100) / 10 : 0,
      answerText: Q.answerText(q), points: q.points,
    };
  });
  const levelStats = [1, 2, 3].map(l => {
    const idx = new Set(played.filter(i => questions[i].level === l));
    const list = answers.filter(a => idx.has(a.q_index) && !a.needs_grading);
    const c = list.filter(a => a.is_correct).length;
    return { level: l, name: Q.LEVELS[l], questions: idx.size, answers: list.length, correct: c, rate: list.length ? Math.round(c / list.length * 100) : 0 };
  });
  const hardest = qStats.filter(q => q.answered > 0 && q.type !== 'essay').sort((a, b) => a.rate - b.rate).slice(0, 5).filter(q => q.rate < 70);
  const essays = answers.filter(a => a.needs_grading).map(a => {
    const p = players.find(x => x.id === a.player_id); const q = questions[a.q_index];
    return { answerId: a.id, player: p?.name, qNumber: played.indexOf(a.q_index) + 1, question: q?.data.text, rubric: q?.data.rubric, answer: JSON.parse(a.answer || 'null'), maxPoints: q?.points, points: a.points, graded: !!a.graded, comment: a.teacher_comment };
  });
  const total = answers.filter(a => !a.needs_grading);
  let info = {}; try { info = JSON.parse(s.case_info || '{}'); } catch { /* bỏ qua */ }
  const story = (info.story || []).map(x => {
    const E = M.EVENTS[x.event]; const opts = E ? Object.keys(x.counts || {}) : [];
    return { round: x.round, event: x.event, eventName: E?.name || x.eventName || '', option: x.option, optionName: E?.options[x.option]?.name || x.optionName || '', quality: x.quality, qualityName: M.QUALITY_NAMES[x.quality] || '',
      total: x.total || 0, tie: !!x.tie, random: !!x.random, energyBefore: x.energyBefore, energyAfter: x.energyAfter, line: x.line || '',
      counts: opts.map(k => ({ key: k, name: E.options[k]?.name || k, n: x.counts[k] || 0 })) };
  });
  for (const p of playerRows) p.voteList = story.map(x => { const k = p.voteMap[x.round]; return k ? (M.EVENTS[x.event]?.options[k]?.name || k) : ''; });
  const ending = info.ending ? { key: info.ending.key, name: M.ENDINGS[info.ending.key]?.name || info.ending.name, title: info.ending.title, energy: info.ending.energy } : null;
  const adventure = { finished: ['finished', 'ended'].includes(s.status) || !!ending, story, ending, energy: info.state?.energy ?? null, ballots: story.reduce((a, x) => a + x.total, 0),
    settings: { minutes: settings.minutes, answerSec: settings.answerSec, voteSec: settings.voteSec, className: settings.className || '' } };
  const maxKnowledge = played.reduce((s2, i) => s2 + questions[i].points, 0);
  return {
    session: { id: s.id, code: s.code, title: s.set_title, created_at: s.created_at, started_at: s.started_at, ended_at: s.ended_at, status: s.status, minutes: settings.minutes },
    summary: {
      players: players.length, questions: nPlayed, maxKnowledge,
      accuracy: total.length ? Math.round(total.filter(a => a.is_correct).length / total.length * 100) : 0,
      avgKnowledge: playerRows.length ? Math.round(playerRows.reduce((s2, p) => s2 + p.knowledge, 0) / playerRows.length) : 0,
      avgTime: answers.length ? Math.round(answers.reduce((s2, a) => s2 + a.time_ms, 0) / answers.length / 100) / 10 : 0,
    },
    players: playerRows, questions: qStats, levels: levelStats, hardest, essays, adventure,
    detail: answers.map(a => ({ player: a.player_id, q: played.indexOf(a.q_index), ratio: a.ratio, text: Q.describeAnswer(questions[a.q_index], qkey(a.q_index), JSON.parse(a.answer || 'null')) })),
  };
}

const fmtDate = (t) => t ? new Date(t).toLocaleString('vi-VN', { timeZone: process.env.TZ_DISPLAY || 'Asia/Ho_Chi_Minh' }) : '';

function playersTable(r) {
  return [['Hạng', 'Họ tên', 'Mã HS', 'Nhân vật', 'Điểm kiến thức', 'Số câu trả lời', 'Đúng', 'Sai', 'Chưa làm', 'Tỉ lệ chính xác (%)', 'TG trả lời TB (giây)', 'Chuỗi đúng dài nhất', 'Tự luận chờ chấm', 'Năng lượng đóng góp', 'Số lần bỏ phiếu', 'Phiếu trùng lựa chọn của lớp', 'Trang bị nhận được'],
    ...r.players.map(p => [p.rank, p.name, p.studentCode, p.avatarName, p.knowledge, p.answered, p.correct, p.wrong, p.unanswered, p.accuracy, p.avgTime, p.bestStreak, p.pendingEssays, p.energy, p.votes, p.votesWon, p.items.join(', ')])];
}

function toXlsx(r) {
  const wb = XLSX.utils.book_new(); const mt = r.adventure;
  const info = [['BÁO CÁO KẾT QUẢ – THẢM HỌA HỌC ĐƯỜNG – 360 GIÂY SINH TỒN'], [], ['Bộ câu hỏi', r.session.title], ['Mã phòng', r.session.code], ['Lớp', mt.settings.className], ['Thời gian', fmtDate(r.session.started_at || r.session.created_at)], ['Thời lượng dự kiến (phút)', mt.settings.minutes],
    ['Số học sinh', r.summary.players], ['Số câu hỏi đã chơi', r.summary.questions], ['Tỉ lệ chính xác cả lớp (%)', r.summary.accuracy], ['Điểm kiến thức TB', r.summary.avgKnowledge], ['Điểm tối đa', r.summary.maxKnowledge],
    ['Năng lượng cuối của lớp', mt.energy ?? ''], ['Tổng số phiếu bầu', mt.ballots], ['Kết thúc của câu chuyện', mt.ending ? mt.ending.name : '(chưa tới cảnh kết thúc)'],
    [], ['Theo mức độ', 'Số câu', 'Lượt trả lời', 'Đúng', 'Tỉ lệ (%)'], ...r.levels.map(l => [l.name, l.questions, l.answers, l.correct, l.rate]),
    [], ['Câu hỏi nhiều học sinh trả lời sai', 'Tỉ lệ đúng (%)'], ...r.hardest.map(q => [`Câu ${q.number}: ${q.text}`, q.rate])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Tổng quan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(playersTable(r)), 'Học sinh');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Câu', 'Dạng', 'Mức độ', 'Nội dung', 'Đáp án đúng', 'Lượt trả lời', 'Đúng', 'Sai', 'Tỉ lệ đúng (%)', 'Điểm TB (%)', 'TG TB (giây)'],
    ...r.questions.map(q => [q.number, q.typeName, q.levelName, q.text, q.answerText, q.answered, q.correct, q.wrong, q.rate, q.avgScore, q.avgTime])]), 'Câu hỏi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Vòng', 'Sự cố', 'Lựa chọn của lớp', 'Mức diễn', 'Số phiếu', 'Chi tiết phiếu', 'Năng lượng trước', 'Năng lượng sau', 'Ghi chú', 'Diễn biến'],
    ...mt.story.map(x => [x.round, x.eventName, x.optionName, x.qualityName, x.total, x.counts.map(c => `${c.name}: ${c.n}`).join('; '), x.energyBefore, x.energyAfter, x.random ? 'Không ai bỏ phiếu – bốc thăm' : x.tie ? 'Hòa phiếu – bốc thăm' : '', x.line]),
    ...(mt.ending ? [[], ['Kết thúc', mt.ending.name, mt.ending.title]] : [])]), 'Câu chuyện');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Học sinh', ...mt.story.map(x => `Vòng ${x.round}: ${x.eventName}`)], ...r.players.map(p => [p.name, ...p.voteList])]), 'Phiếu bầu');
  const pname = new Map(r.players.map(p => [p.id, p.name]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Học sinh', 'Câu', 'Câu trả lời', 'Tỉ lệ điểm'], ...r.detail.map(d => [pname.get(d.player), d.q + 1, d.text, d.ratio])]), 'Chi tiết');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function toCsv(r) {
  const rows = playersTable(r);
  const esc = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map(row => row.map(esc).join(',')).join('\r\n');
}

function toPdf(r, res) {
  const fonts = path.join(__dirname, '..', 'fonts');
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Báo cáo Thảm Họa Học Đường' } });
  doc.registerFont('R', path.join(fonts, 'DejaVuSans.ttf'));
  doc.registerFont('B', path.join(fonts, 'DejaVuSans-Bold.ttf'));
  doc.pipe(res);
  const W = doc.page.width - 80;
  doc.font('B').fontSize(17).fillColor('#9b2fc4').text('BÁO CÁO KẾT QUẢ – THẢM HỌA HỌC ĐƯỜNG', { align: 'center' });
  doc.moveDown(0.3).font('R').fontSize(10).fillColor('#333')
    .text(`Bộ câu hỏi: ${r.session.title}   •   Mã phòng: ${r.session.code}`, { align: 'center' })
    .text(`Thời gian: ${fmtDate(r.session.started_at || r.session.created_at)}`, { align: 'center' });
  doc.moveDown(0.8);
  const box = (label, val, x, y) => { doc.roundedRect(x, y, 120, 46, 6).fillAndStroke('#eaf2ff', '#a9c6ff'); doc.fillColor('#1f4fc4').font('B').fontSize(16).text(val, x, y + 6, { width: 120, align: 'center' }); doc.font('R').fontSize(8).fillColor('#555').text(label, x, y + 29, { width: 120, align: 'center' }); };
  const y0 = doc.y;
  box('Học sinh', String(r.summary.players), 40, y0); box('Câu hỏi', String(r.summary.questions), 170, y0); box('Tỉ lệ chính xác', r.summary.accuracy + '%', 300, y0); box('Điểm TB / tối đa', `${r.summary.avgKnowledge}/${r.summary.maxKnowledge}`, 430, y0);
  doc.y = y0 + 60;
  // biểu đồ theo mức độ
  doc.font('B').fontSize(12).fillColor('#222').text('Kết quả theo mức độ nhận thức', 40);
  doc.moveDown(0.3);
  r.levels.forEach(l => {
    const y = doc.y; doc.font('R').fontSize(9).fillColor('#333').text(`${l.name} (${l.questions} câu)`, 40, y + 2, { width: 120 });
    doc.rect(165, y, 300, 12).fill('#eee'); doc.rect(165, y, 3 * l.rate, 12).fill(['#4caf50', '#2196f3', '#ff9800'][l.level - 1]);
    doc.fillColor('#333').text(`${l.rate}%`, 472, y + 2); doc.y = y + 18;
  });
  doc.moveDown(0.5);
  const table = (headers, widths, rows) => {
    const draw = (cells, bold, fill) => {
      const y = doc.y; const h = Math.max(16, ...cells.map((c, i) => doc.font(bold ? 'B' : 'R').fontSize(8).heightOfString(String(c), { width: widths[i] - 6 }) + 6));
      if (y + h > doc.page.height - 50) { doc.addPage(); return draw(cells, bold, fill); }
      if (fill) doc.rect(40, y, W, h).fill(fill);
      let x = 40; cells.forEach((c, i) => { doc.fillColor('#222').font(bold ? 'B' : 'R').fontSize(8).text(String(c), x + 3, y + 3, { width: widths[i] - 6 }); x += widths[i]; });
      doc.y = y + h; return null;
    };
    draw(headers, true, '#dce8ff'); rows.forEach((r2, i) => draw(r2, false, i % 2 ? '#f6f9ff' : null));
  };
  doc.font('B').fontSize(12).fillColor('#222').text('Kết quả từng học sinh', 40); doc.moveDown(0.3);
  table(['#', 'Họ tên', 'Mã HS', 'Điểm KT', 'Đúng', 'Sai', 'Chính xác', 'TG TB'], [26, 160, 70, 60, 45, 45, 55, 54],
    r.players.map(p => [p.rank, p.name, p.studentCode, p.knowledge, p.correct, p.wrong, p.accuracy + '%', p.avgTime + 's']));
  doc.moveDown(0.8); doc.font('B').fontSize(12).text('Thống kê theo câu hỏi', 40); doc.moveDown(0.3);
  table(['Câu', 'Nội dung', 'Mức độ', 'Đáp án đúng', 'Tỉ lệ đúng'], [30, 220, 65, 145, 55], r.questions.map(q => [q.number, q.text.slice(0, 200), q.levelName, q.answerText.slice(0, 150), q.rate + '%']));
  const mt = r.adventure;
  doc.moveDown(0.8); doc.font('B').fontSize(12).text('Câu chuyện của lớp (kết quả bỏ phiếu không tính vào điểm kiến thức)', 40); doc.moveDown(0.3);
  doc.font('R').fontSize(10).text(`Kết thúc: ${mt.ending ? mt.ending.name + ' – ' + mt.ending.title : 'chưa tới cảnh kết thúc'}. Năng lượng cuối: ${mt.energy ?? '–'}. Tổng số phiếu: ${mt.ballots}.`, 40);
  doc.moveDown(0.3);
  table(['Vòng', 'Sự cố', 'Lựa chọn', 'Mức diễn', 'Phiếu', 'Chi tiết phiếu', 'Năng lượng'], [36, 100, 110, 55, 40, 124, 50], mt.story.map(x => [x.round, x.eventName, x.optionName, x.qualityName, x.total, x.counts.map(c => `${c.name}: ${c.n}`).join('; '), `${x.energyBefore}→${x.energyAfter}`]));
  if (r.hardest.length) { doc.moveDown(0.8); doc.font('B').fontSize(12).text('Câu hỏi cần ôn tập lại (nhiều học sinh trả lời sai)', 40); doc.moveDown(0.3); r.hardest.forEach(q => doc.font('R').fontSize(9).text(`• Câu ${q.number} (${q.rate}% đúng): ${q.text.slice(0, 160)}`, 48)); }
  doc.end();
}

module.exports = { buildReport, toXlsx, toCsv, toPdf };
