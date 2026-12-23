// Danh mục trò chơi: nhân vật đại diện và thiết lập mặc định của phòng
'use strict';
const F = require('../../public/js/shared/disaster.mjs');

const LOOKS = {
  avatars: Object.fromEntries(Object.entries(F.AVATARS).map(([k, v]) => [k, v.name])),
  colors: ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'],
};
function sanitizeLook(l) {
  l = l && typeof l === 'object' ? l : {};
  const idx = (v, n, d) => { v = Math.floor(+v); return Number.isFinite(v) ? Math.max(0, Math.min(n - 1, v)) : d; };
  return { avatar: Object.prototype.hasOwnProperty.call(F.AVATARS, l.avatar) ? l.avatar : 'bunny', color: idx(l.color, LOOKS.colors.length, 0) };
}

const DEFAULT_SETTINGS = {
  minutes: 6,                // thời lượng dự kiến (mặc định 6 phút = 360 giây)
  questionCount: 5,          // mặc định 5 câu hỏi = 5 vòng sự cố
  answerSec: 20,             // thời gian trả lời mỗi câu (0 = dùng thời gian riêng của từng câu)
  voteSec: 10,               // thời gian bỏ phiếu chọn cách xử lý sự cố
  className: '',             // tên lớp hiện trên màn kết thúc
  speedBonus: false,
  showLeaderboard: true,
  shuffleQuestions: false,
  shuffleOptions: true,
  showExplanation: true,
  requireStudentCode: false,
};

module.exports = { LOOKS, sanitizeLook, DEFAULT_SETTINGS };
