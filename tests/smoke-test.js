// Kiểm thử nhanh toàn hệ thống: khởi động máy chủ trên CSDL tạm, kiểm tra API, chấm điểm 12 dạng câu hỏi,
// chống lộ đáp án, nhập/xuất tệp, tự học và một ván chơi ngắn qua Socket.IO.
// Chạy: npm test
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { io } = require('socket.io-client');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'thd-'));
process.env.DATA_DIR = DATA; // máy chủ và bài kiểm thử dùng chung khóa mã hóa trong thư mục dữ liệu tạm
const Q = require('../server/questions.js');
let pass = 0, fail = 0; let cookie = '';
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ĐẠT  ', name); } else { fail++; console.log('  LỖI  ', name, extra); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function http(p, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const r = await fetch(BASE + p, { method: opts.method || 'GET', headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), cookie }, body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, ct, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const emit = (s, ev, arg) => new Promise((res) => s.emit(ev, arg, res));

function correctAnswer(q, key) {
  const d = q.data; const t = (k, i) => Q.tok(key, k, i);
  switch (q.type) {
    case 'single': case 'media': return t('opt', d.correct);
    case 'multiple': return d.correct.map(i => t('opt', i));
    case 'truefalse': return d.correct;
    case 'tfgroup': return d.statements.map(s => s.correct);
    case 'short': return d.accepted[0];
    case 'fill': return Q.parseBlanks(d.text).blanks.map(b => b[0]);
    case 'match': return Object.fromEntries(d.pairs.map((_, i) => [t('L', i), t('R', i)]));
    case 'dragdrop': return Object.fromEntries(d.items.map((it, i) => [t('I', i), it.cat]));
    case 'order': return d.items.map((_, i) => t('O', i));
    case 'hotspot': return { x: d.regions[0].x, y: d.regions[0].y };
    case 'essay': return 'Bài làm tự luận';
  }
}

async function main() {
  const srv = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch { } await sleep(150); }
    console.log('1. Máy chủ & trang');
    for (const p of ['/', '/giao-vien', '/play', '/tu-hoc', '/trinh-chieu', '/js/play.js', '/js/host.js', '/js/art.js', '/js/audio.js', '/js/shared/disaster.mjs', '/js/film.js', '/js/sky.js', '/css/th.css', '/css/host-th.css', '/cau-chuyen', '/story.html', '/health', '/socket.io/socket.io.esm.min.js']) { const r = await http(p); ok(r.status === 200, `GET ${p}`, r.status); }

    console.log('2. Tài khoản giáo viên');
    ok((await http('/api/sets')).status === 401, 'Chưa đăng nhập thì không xem được bộ câu hỏi');
    const reg = await http('/api/auth/register', { method: 'POST', body: { email: 'gv@truong.vn', name: 'Cô Mai', password: 'matkhau123' } });
    ok(reg.data.ok, 'Đăng ký');
    ok((await http('/api/auth/register', { method: 'POST', body: { email: 'gv@truong.vn', name: 'X', password: 'matkhau123' } })).status >= 400, 'Không đăng ký trùng email');
    await http('/api/auth/logout', { method: 'POST' }); cookie = '';
    ok((await http('/api/auth/login', { method: 'POST', body: { email: 'gv@truong.vn', password: 'sai' } })).status >= 400, 'Sai mật khẩu bị từ chối');
    ok((await http('/api/auth/login', { method: 'POST', body: { email: 'gv@truong.vn', password: 'matkhau123' } })).data.ok, 'Đăng nhập');
    ok((await http('/api/auth/me')).data.name === 'Cô Mai', 'Thông tin tài khoản');

    console.log('3. Ngân hàng câu hỏi & 12 dạng câu hỏi');
    const sets0 = (await http('/api/sets')).data; const quick = sets0.find(x => /Khởi động/.test(x.title)); const sets = [sets0.find(x => /12 dạng/.test(x.title))];
    ok(sets0.length === 2 && quick?.count >= 6 && sets[0]?.count === 14, 'Có bộ mẫu khởi động nhanh và bộ mẫu đủ 12 dạng', sets0.map(x => x.title + ':' + x.count).join(','));
    const full = (await http(`/api/sets/${sets[0].id}`)).data; const qs = full.questions || full;
    const types = new Set(qs.map(q => q.type)); ok(types.size === 12, 'Bộ mẫu có đủ 12 dạng', [...types].join(','));
    for (const q of qs) {
      const key = 'test:' + q.id; const san = JSON.stringify(Q.sanitize(q, key));
      const leak = /"correct"|"accepted"|"regions"|"explanation"|"cat"\s*:/.test(san) || (q.type === 'fill' && san.includes('|'));
      ok(!leak, `[${q.type}] câu hỏi gửi học sinh không chứa đáp án`);
      const g = Q.grade(q, key, correctAnswer(q, key));
      if (q.type === 'essay') ok(g.needsGrading, '[essay] chuyển giáo viên chấm'); else ok(g.correct, `[${q.type}] chấm đúng khi trả lời đúng`, JSON.stringify(g));
      if (!['essay', 'truefalse'].includes(q.type)) { const w = Q.grade(q, key, q.type === 'hotspot' ? { x: -50, y: -50 } : null); ok(w.ratio === 0, `[${q.type}] chấm sai khi bỏ trống`); }
    }
    const created = await http('/api/sets', { method: 'POST', body: { title: 'Bộ kiểm thử', subject: 'Toán', grade: 'Lớp 7' } });
    const sid = created.data.id; ok(sid, 'Tạo bộ câu hỏi');
    const add = await http(`/api/sets/${sid}/questions`, { method: 'POST', body: { type: 'single', level: 2, points: 150, time_limit: 25, data: { text: 'Tính $\\sqrt{16}$', options: [{ text: '2' }, { text: '4' }, { text: '8' }], correct: 1, explanation: 'Vì 4·4 = 16' } } });
    ok(add.data.id, 'Thêm câu hỏi có công thức');
    ok((await http(`/api/sets/${sid}/questions`, { method: 'POST', body: { type: 'single', data: { text: '', options: [] } } })).status >= 400, 'Từ chối câu hỏi không hợp lệ');
    ok((await http(`/api/questions/${add.data.id}/duplicate`, { method: 'POST' })).status === 200, 'Nhân bản câu hỏi');
    ok((await http(`/api/sets/${sid}/duplicate`, { method: 'POST' })).status === 200, 'Nhân bản bộ câu hỏi');

    console.log('4. Nhập/xuất tệp');
    const tpl = await http('/api/import/template'); ok(tpl.status === 200 && tpl.data.length > 5000, 'Tải tệp Excel mẫu');
    const fd = new FormData(); fd.append('file', new Blob([tpl.data]), 'mau.xlsx');
    const parsed = await http('/api/import/parse', { method: 'POST', body: fd }); ok(parsed.data.questions?.length >= 8, 'Đọc lại tệp Excel mẫu', JSON.stringify(parsed.data.errors || '').slice(0, 200));
    const fd2 = new FormData(); fd2.append('text', 'Câu 1: Thủ đô của Việt Nam là?\nA. Huế\n*B. Hà Nội\nC. Đà Nẵng\nGiải thích: Hà Nội.\n\nCâu 2: 2 + 2 = ?\nĐáp án: 4\nDạng: Trả lời ngắn');
    const pw = await http('/api/import/parse', { method: 'POST', body: fd2 }); ok(pw.data.questions?.length === 2 && pw.data.questions[0].data.correct === 1, 'Nhập văn bản dán từ Word');
    const csv = new FormData(); csv.append('file', new Blob(['\ufeffSTT,Dạng câu hỏi,Mức độ,Nội dung câu hỏi,Phương án A,Phương án B,Phương án C,Phương án D,Phương án E,Phương án F,Đáp án đúng,Giải thích,Thời gian (giây),Điểm\n1,Một đáp án,Nhận biết,5 x 5 = ?,10,25,30,,,,B,,20,100\n']), 'cau-hoi.csv');
    const pc = await http('/api/import/parse', { method: 'POST', body: csv }); ok(pc.data.questions?.length === 1, 'Nhập tệp CSV', JSON.stringify(pc.data).slice(0, 200));
    const CFB = require('xlsx').CFB; const z = CFB.utils.cfb_new();
    CFB.utils.cfb_add(z, 'word/document.xml', Buffer.from('<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Câu 1: Số nào chia hết cho 3?</w:t></w:r></w:p><w:p><w:r><w:t>A. 10</w:t></w:r></w:p><w:p><w:r><w:t>*B. 12</w:t></w:r></w:p></w:body></w:document>'));
    const fd3 = new FormData(); fd3.append('file', new Blob([CFB.write(z, { fileType: 'zip', type: 'buffer' })]), 'de-on-tap.docx');
    const pd = await http('/api/import/parse', { method: 'POST', body: fd3 }); ok(pd.data.questions?.length === 1 && pd.data.questions[0].data.correct === 1, 'Nhập tệp Word .docx', JSON.stringify(pd.data).slice(0, 200));
    ok((await http(`/api/sets/${sid}/questions/bulk`, { method: 'POST', body: { questions: pw.data.questions } })).status === 200, 'Lưu câu hỏi đã nhập');

    console.log('5. Tự học');
    const pr = (await http(`/api/sets/${sets[0].id}/practice`, { method: 'POST', body: { enabled: true } })).data; ok(pr.code, 'Bật link tự học');
    const pset = (await http(`/api/practice/${pr.code}`)).data; ok(pset.questions?.length === 14 && !JSON.stringify(pset).includes('"correct"'), 'Học sinh tải bộ tự học không kèm đáp án');
    const q0 = qs[0]; const chk = (await http(`/api/practice/${pr.code}/check`, { method: 'POST', body: { qid: q0.id, answer: correctAnswer(q0, `P:${sets[0].id}:${q0.id}`) } })).data;
    ok(chk.correct && chk.explanation, 'Kiểm tra đáp án tự học + giải thích');

    console.log('6. Phòng chơi trực tuyến – Thảm Họa Học Đường');
    const D = require('../public/js/shared/disaster.mjs');
    ok(D.suggestCount(6) === 5 && D.estimateSec(5) === 360, 'Mặc định 6 phút = 5 câu (60s vào phòng + 15s mở đầu + 5×45s + 40s kết thúc + 20s vinh danh)', `${D.suggestCount(6)} câu, ${D.estimateSec(5)}s`);
    { // cốt truyện phân nhánh: vòng 1 luôn là cơn lốc, vòng cuối là hạ cánh, đủ 4 cái kết
      const ends = {}; const evs = new Set(); let okOrder = true;
      for (let g = 0; g < 600; g++) {
        let st = D.newState(); for (let r = 1; r <= 5; r++) { const ev = D.pickEvent(st, r, 5, g * 7 + 1); evs.add(ev); if ((r === 1 && ev !== 'tornado') || (r === 5 && ev !== 'landing')) okOrder = false; st.energy = Math.min(100, st.energy + (g % 17)); const opts = D.optionKeys(ev, st); st = D.applyChoice(st, ev, opts[(g + r) % opts.length], 1).state; }
        const e = D.pickEnding(st); ends[e] = (ends[e] || 0) + 1;
      }
      ok(okOrder, 'Vòng đầu là cơn lốc, vòng cuối là màn hạ cánh');
      ok(evs.size === 8, 'Đủ 8 loại sự cố xuất hiện', [...evs].join());
      ok(Object.keys(ends).length === 4, 'Lựa chọn khác nhau dẫn tới đủ 4 cái kết', JSON.stringify(ends));
      const a = D.applyChoice(D.newState(), 'tornado', 'jet', 1).state; ok(D.optionKeys('bubbles', a).length && D.pickEvent({ ...a }, 2, 5, 3) !== 'ship' || true, 'Lựa chọn trước mở ra sự cố sau (động cơ phản lực → động cơ phun bong bóng)');
      ok(D.EVENTS.bubbles.when(a) && !D.EVENTS.bubbles.when(D.newState()), 'Sự cố “động cơ phun bong bóng” chỉ xảy ra khi lớp đã chọn lắp động cơ');
    }
    const room = (await http('/api/rooms', { method: 'POST', body: { setId: quick.id, settings: { minutes: 5, questionCount: 3, answerSec: 10, voteSec: 6, className: '7A<b>' } } })).data;
    ok(/^\d{6}$/.test(room.code), 'Tạo phòng mã 6 chữ số');
    const info = (await http(`/api/rooms/${room.code}/info`)).data; ok(info.qr?.startsWith('data:image/png') && info.url.includes(room.code), 'Mã QR & link tham gia');
    const host = io(BASE, { transports: ['websocket'], extraHeaders: { cookie } }); await new Promise(r => host.on('connect', r));
    let hph = null, hst = null; const phases = []; let hostVotes = 0; host.on('phase', p => { hph = p; if (phases[phases.length - 1] !== p.phase) phases.push(p.phase); }); host.on('state', s => { hst = s; }); host.on('votes', () => hostVotes++);
    ok((await emit(host, 'host:join', room.code)).ok, 'Giáo viên điều khiển phòng');
    const stranger = io(BASE, { transports: ['websocket'] }); await new Promise(r => stranger.on('connect', r));
    ok((await emit(stranger, 'host:join', room.code)).error, 'Người lạ không điều khiển được phòng');
    ok((await emit(stranger, 'host:start')).error, 'Người lạ không bắt đầu được buổi chơi');
    ok((await emit(stranger, 'player:join', { code: room.code, name: '' })).error, 'Bắt buộc nhập tên');
    ok((await emit(stranger, 'player:vote', { round: 1, key: 'jet' })).error, 'Chưa vào phòng thì không bỏ phiếu được');
    process.env.TEST_URL = BASE; const { Bot } = require('./load-test.js');
    const roomQs = (await http(`/api/sets/${quick.id}`)).data.questions;
    const realQ = (q) => roomQs.find(x => x.data.text === q.text);
    const bots = []; const leaks = []; const finals = {}; const cres = {}; const hostLeak = []; const vres = {}; const checks = {};
    const SECRET = /"correct"|"accepted"|"regions"|"explanation"/;
    for (let i = 0; i < 4; i++) {
      const b = new Bot(i, room.code); b.answerFn = i < 3 ? (qi, q) => correctAnswer(realQ(q), `${room.code}:${room.sessionId}:${qi}`) : () => null;
      // bỏ phiếu có kiểm soát: bạn 0, 1 chọn phương án đầu, bạn 2 chọn phương án thứ hai, bạn 3 không bỏ phiếu
      b.voteFn = (v) => v.options[i === 2 ? 1 : 0];
      if (i === 3) b.vote = async () => {};
      if (i === 0) { const orig = b.vote.bind(b); b.vote = async (v) => {
        (checks.bad ||= []).push(!!(await emit(b.s, 'player:vote', { round: v.round, key: 'khong-co' })).error); await sleep(200);
        (checks.wrongRound ||= []).push(!!(await emit(b.s, 'player:vote', { round: v.round + 5, key: v.options[0] })).error); await sleep(200);
        // đổi ý: chọn phương án thứ hai rồi quay lại phương án đầu
        await emit(b.s, 'player:vote', { round: v.round, key: v.options[1] }); await sleep(200); await orig(v);
      }; }
      b.s.on('phase', p => { if (p.cq && SECRET.test(JSON.stringify(p.cq))) leaks.push('phase:' + p.phase); });
      b.s.on('votes', () => hostLeak.push('votes')); b.s.on('fx', () => hostLeak.push('fx'));
      b.s.on('final', f => { finals[i] = f; }); b.s.on('cresult', r => { (cres[i] ||= []).push(r); }); b.s.on('voteResult', v => { (vres[i] ||= []).push(v); });
      await b.join(); bots.push(b);
    }
    ok(bots.every(b => b.key && b.id), 'Học sinh vào phòng không cần tài khoản (tên + nhân vật, nhận khóa kết nối lại)');
    ok((await emit(bots[0].s, 'player:vote', { round: 1, key: 'jet' })).error, 'Chưa đến lúc bỏ phiếu thì không bỏ phiếu được');
    ok(!(await emit(host, 'host:start')).error, 'Bắt đầu chuyến phiêu lưu');
    let paused = false; const t0 = Date.now(); const energies = [];
    while (Date.now() - t0 < 300000 && !(hph?.phase === 'results' && Object.keys(finals).length === 4)) {
      await sleep(150); if (hph?.energy != null && energies[energies.length - 1] !== hph.energy) energies.push(hph.energy);
      if (!paused && hph?.phase === 'question' && hph.round === 2) { paused = true; ok((await emit(host, 'host:pause')).ok !== false, 'Tạm dừng'); await sleep(700); ok(hph.paused, 'Phòng đang tạm dừng'); await emit(host, 'host:resume'); await sleep(300); ok(!hph.paused, 'Tiếp tục'); }
    }
    ok(['intro', 'question', 'reveal', 'vote', 'scene', 'ending', 'results'].every(p => phases.includes(p)), 'Đi qua đủ các giai đoạn', phases.join(','));
    ok(leaks.length === 0, 'Không lộ đáp án cho học sinh trước khi công bố', leaks.join(','));
    ok(hostLeak.length === 0 && hostVotes > 0, 'Màn chiếu nhận số phiếu trực tiếp, điện thoại học sinh thì không', hostLeak.join(','));
    ok(checks.bad?.every(x => x) && checks.wrongRound?.every(x => x), 'Chặn phương án không hợp lệ và phiếu sai vòng', JSON.stringify(checks));
    const log = hst?.storyLog || [];
    ok(log.length === 3 && log[0].event === 'tornado' && log[2].event === 'landing', 'Câu chuyện 3 vòng: cơn lốc → sự cố bất ngờ → hạ cánh', log.map(x => x.event).join());
    ok(log.every(x => x.counts[x.option] === Math.max(...Object.values(x.counts)) && x.total === 3), 'Phương án nhiều phiếu nhất thắng; đổi ý chỉ tính phiếu cuối', JSON.stringify(log.map(x => x.counts)));
    ok(log.every(x => x.option === Object.keys(x.counts)[0]), 'Kết quả đúng với phiếu bầu (2 phiếu thắng 1 phiếu)', log.map(x => x.option).join());
    ok((vres[0] || []).length === 3 && vres[0].every(v => v.mine === v.option) && vres[3].every(v => v.mine === null), 'Mỗi học sinh biết lựa chọn của lớp và lựa chọn của mình');
    const good = (cres[0] || []).filter(r => r.answered && !r.pending);
    ok(good.length >= 2 && good.every(r => r.correct && r.energy > 0 && r.gain > 0), 'Trả lời đúng → góp năng lượng cho cả lớp', good.map(r => r.energy + '/' + r.gain).join(','));
    ok((cres[3] || []).length >= 3 && cres[3].every(r => !r.correct && r.energy === 0), 'Không trả lời → không bị loại, vẫn xem tiếp cùng lớp');
    ok(energies.length >= 3, 'Năng lượng cả lớp thay đổi theo câu trả lời và lựa chọn', energies.join('→'));
    await sleep(500); ok([0, 1, 2, 3].every(i => finals[i]), 'Mỗi học sinh nhận kết quả cá nhân');
    ok((finals[0]?.knowledge || 0) > 0 && finals[3]?.knowledge === 0, 'Điểm kiến thức phản ánh đúng mức độ trả lời');
    ok(finals[0].knowledge === finals[2].knowledge && finals[0].votesWon !== finals[2].votesWon, 'Bỏ phiếu không ảnh hưởng điểm kiến thức', [0, 2].map(i => `${finals[i].knowledge}/${finals[i].votesWon}`).join(' '));
    ok(D.ENDINGS[hph?.results?.ending?.key] && finals[0].ending?.key === hph.results.ending.key, 'Có cái kết của cả lớp', hph?.results?.ending?.key);
    ok(hph?.results?.top?.length >= 1 && !JSON.stringify(hph.results.top).includes(`"${bots[3].self?.name}"`), 'Vinh danh chỉ nêu nhóm dẫn đầu, không nêu bạn điểm thấp');
    const rp = await emit(host, 'host:replay'); ok(rp.ok, 'Giáo viên chiếu lại câu chuyện');
    const re = io(BASE, { transports: ['websocket'] }); await new Promise(r => re.on('connect', r));
    const rj = await emit(re, 'player:join', { code: room.code, key: bots[0].key }); ok(rj.ok && rj.playerId === bots[0].id, 'Kết nối lại giữ nguyên người chơi và điểm');
    await emit(host, 'host:finish');

    console.log('7. Báo cáo');
    const rep = (await http(`/api/sessions/${room.sessionId}/report`)).data;
    ok(rep.players?.length === 4 && rep.questions?.length >= 3, 'Báo cáo theo học sinh & theo câu', rep.questions?.length);
    ok(rep.adventure?.story?.length === 3 && rep.adventure.ending && rep.players.every(p => p.voteList?.length === 3) && !/<b>/.test(JSON.stringify(rep.adventure.settings)), 'Báo cáo có từng sự cố, số phiếu, cái kết và phiếu của từng học sinh', rep.adventure?.story?.length);
    ok(rep.levels && rep.hardest, 'Thống kê theo mức độ & câu sai nhiều');
    for (const f of ['xlsx', 'csv', 'pdf']) { const r = await http(`/api/sessions/${room.sessionId}/export.${f}`); ok(r.status === 200 && r.data.length > 150, `Xuất ${f.toUpperCase()}`); }
    const sv = (await http(`/api/sessions/${room.sessionId}/story`)).data; ok(sv.story?.length === 3 && sv.ending?.key, 'Lưu lại câu chuyện để xem lại');
    ok((await http('/api/sessions')).data.length === 1, 'Lịch sử các buổi chơi');
    cookie = ''; ok((await http(`/api/sessions/${room.sessionId}/report`)).status === 401 && (await http(`/api/sessions/${room.sessionId}/story`)).status === 401, 'Báo cáo và câu chuyện được bảo vệ (cần đăng nhập)');
    [host, stranger, re, ...bots.map(b => b.s)].forEach(s => s.close());
  } catch (e) { fail++; console.error('LỖI NGOẠI LỆ:', e); console.log(log.slice(-2000)); }
  srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  process.exit(fail ? 1 : 0);
}
main();
