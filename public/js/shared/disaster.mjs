// Thảm Họa Học Đường – 360 Giây Sinh Tồn: dữ liệu và luật cốt truyện dùng chung cho máy chủ và trình duyệt.
// Mỗi ván: cơn lốc cuốn ngôi trường lên trời → mỗi vòng một câu hỏi (trả lời đúng nạp năng lượng)
// → một sự cố bất ngờ → cả lớp bỏ phiếu → phân cảnh diễn đúng phương án được chọn → … → cú hạ cánh → kết thúc.
// Cốt truyện phân nhánh thật: sự cố của vòng sau được chọn theo các quyết định trước đó (cờ trạng thái),
// mỗi phương án có ba mức diễn (xuất sắc / ổn / chao đảo) theo năng lượng của lớp, và kết thúc phụ thuộc
// vào năng lượng cùng mọi lựa chọn. Máy chủ quyết định; trình duyệt chỉ dựng lại đúng diễn biến đó.

export const DEFAULTS = { joinSec: 60, introSec: 15, answerSec: 20, revealSec: 5, voteSec: 10, sceneSec: 10, endingSec: 40, resultsSec: 20, startEnergy: 20 };
export const MAX_ROUNDS = 10;

export const PHASES = {
  lobby: 'Phòng chờ', intro: 'Cơn lốc ập đến', question: 'Câu hỏi', reveal: 'Đáp án', vote: 'Bỏ phiếu', scene: 'Diễn biến',
  ending: 'Kết thúc', results: 'Kết quả', ended: 'Đã kết thúc',
};

// ---------------- Sự cố và phương án ----------------
// need: năng lượng cần để phương án diễn ra hoàn hảo; delta: năng lượng thay đổi sau phân cảnh; flag: dấu ấn để lại cho cốt truyện.
// lines: lời dẫn theo 3 mức diễn [xuất sắc, ổn, chao đảo].
export const EVENTS = {
  tornado: {
    name: 'Cơn lốc khổng lồ', short: 'Cơn lốc', desc: 'Cơn lốc cuốn ngôi trường lên tận mây xanh và quay tít! Làm sao giữ thăng bằng?',
    options: {
      jet: { name: 'Bật động cơ phản lực', need: 45, delta: -4, flag: 'engine', lines: ['Bốn động cơ phản lực gầm vang, ngôi trường lao vút khỏi tâm lốc!', 'Động cơ khục khặc nhưng vẫn kéo được ngôi trường ra khỏi lốc.', 'Thiếu năng lượng! Động cơ hắt xì mấy cái… ngôi trường quay vòng vòng rồi mới thoát.'] },
      parachute: { name: 'Bung dù khổng lồ', need: 30, delta: 0, flag: 'parachute', lines: ['Chiếc dù sặc sỡ bung rộng, ngôi trường lơ lửng êm ru giữa trời.', 'Dù bung hơi lệch, ngôi trường đung đưa như chiếc xích đu.', 'Dù bị gió lật ngược! Cả trường lộn một vòng rồi mới đứng yên.'] },
      balloons: { name: 'Thả chùm bóng bay', need: 20, delta: 2, flag: 'balloons', lines: ['Hàng trăm quả bóng bay nâng ngôi trường nhẹ tênh như chiếc lông vũ.', 'Bóng bay kéo ngôi trường lên cao, vài quả nổ đánh bốp!', 'Bóng bay nổ lụp bụp, may mà vẫn còn đủ để giữ trường lơ lửng.'] },
    },
  },
  bubbles: {
    name: 'Động cơ phun bong bóng', short: 'Bong bóng', desc: 'Động cơ trục trặc, không phun lửa mà phun ra toàn bong bóng xà phòng!', when: (s) => s.flags.includes('engine'),
    options: {
      fix: { name: 'Sửa động cơ', need: 55, delta: -3, flag: 'mechanic', lines: ['Đội cơ khí siết ốc thần tốc, động cơ khỏe lại và còn nhanh hơn trước!', 'Sửa xong một nửa, động cơ vừa phun lửa vừa phun bong bóng.', 'Cờ lê bay tứ tung! Động cơ chỉ chịu chạy sau một cú gõ thật mạnh.'] },
      ride: { name: 'Cưỡi bong bóng bay tiếp', need: 30, delta: 3, flag: 'bubbles', lines: ['Một bong bóng khổng lồ bọc lấy ngôi trường, trôi êm như mơ.', 'Bong bóng nâng trường lên, rung rinh lắc lư.', 'Bong bóng vỡ bụp từng quả, ngôi trường tụt xuống rồi lại được nâng lên.'] },
      sail: { name: 'Giương buồm đón gió', need: 35, delta: 0, flag: 'sail', lines: ['Cánh buồm căng gió, ngôi trường lướt đi như thuyền trên mây.', 'Buồm phồng lên phập phồng, trường đi chậm mà chắc.', 'Buồm quấn vào cột cờ! Phải mất một lúc mới gỡ ra được.'] },
    },
  },
  monster: {
    name: 'Quái vật đòi ăn bánh', short: 'Quái vật', desc: 'Một quái vật mây khổng lồ chặn đường, bụng kêu ọc ọc đòi ăn bánh!',
    options: {
      cake: { name: 'Dụ bằng bánh khổng lồ', need: 35, delta: 0, flag: 'friend', lines: ['Quái vật chén sạch chiếc bánh khổng lồ, cười toe toét và vẫy tay chào bạn mới.', 'Quái vật ăn bánh ngon lành rồi ợ một hơi làm trường rung lên.', 'Bánh hơi nhỏ! Quái vật vẫn ăn, rồi hắt xì làm trường xoay một vòng.'] },
      shield: { name: 'Kích hoạt lá chắn', need: 50, delta: -5, flag: 'shield', lines: ['Lá chắn ánh sáng bật lên, quái vật bật ngược ra và bỏ đi.', 'Lá chắn chập chờn nhưng vẫn đẩy được quái vật ra xa.', 'Lá chắn chỉ bật lên một nửa! Quái vật liếm thử một cái rồi chán, bỏ đi.'] },
      song: { name: 'Hát ru quái vật ngủ', need: 25, delta: 0, flag: 'lullaby', lines: ['Cả trường đồng thanh hát ru, quái vật ngáp dài rồi ngủ khò trên mây.', 'Quái vật gật gù theo nhịp rồi ngủ thiếp đi.', 'Hát lệch tông! Quái vật bịt tai chạy mất.'] },
    },
  },
  candy: {
    name: 'Mưa kẹo từ trên trời', short: 'Mưa kẹo', desc: 'Trời đổ mưa kẹo ngọt! Kẹo rơi lộp độp khắp mái và sân trường.',
    options: {
      umbrella: { name: 'Bung ô kẹo khổng lồ', need: 30, delta: 0, flag: 'umbrella', lines: ['Chiếc ô khổng lồ che kín trường, kẹo trượt xuống thành dòng sông kẹo.', 'Ô che được gần hết, chỉ vài viên kẹo lọt vào sân.', 'Ô bị kẹo đè cong! Sân trường ngập kẹo đến mắt cá chân.'] },
      collect: { name: 'Mở cửa sổ hứng kẹo', need: 20, delta: 10, flag: 'candy', lines: ['Mọi cửa sổ mở toang, kẹo bay vào thành nguồn năng lượng ngọt ngào!', 'Hứng được nhiều kẹo, năng lượng tăng vọt.', 'Kẹo bay vào nhiều quá, cả lớp bận nhặt kẹo đến chóng mặt!'] },
      dodge: { name: 'Lượn tránh mưa kẹo', need: 45, delta: -3, flag: 'pilot', lines: ['Ngôi trường lượn zíc zắc điệu nghệ, không một viên kẹo nào trúng.', 'Lượn tránh được phần lớn, chỉ bị vài viên kẹo gõ cốc cốc.', 'Lượn chậm quá! Kẹo rơi lộp bộp như mưa đá ngọt.'] },
    },
  },
  ducks: {
    name: 'Đàn vịt có cánh', short: 'Đàn vịt', desc: 'Một đàn vịt có cánh bay tới, kêu cạc cạc ầm ĩ quanh ngôi trường.',
    options: {
      follow: { name: 'Bay theo đàn vịt', need: 25, delta: 2, flag: 'ducks', lines: ['Đàn vịt xếp hình chữ V dẫn đường, ngôi trường bay theo thật thẳng hàng.', 'Đàn vịt dẫn đường hơi vòng vèo nhưng vẫn đúng hướng.', 'Vịt bay lung tung! Ngôi trường đi theo một vòng rồi mới tìm ra lối.'] },
      bread: { name: 'Thả bánh mì kết bạn', need: 20, delta: 0, flag: 'duckFriend', lines: ['Đàn vịt ăn bánh mì xong đậu kín mái trường, thành bạn thân của cả lớp.', 'Vài chú vịt ở lại làm bạn, số còn lại bay đi.', 'Vịt tranh nhau bánh mì kêu inh ỏi, lông bay đầy sân.'] },
      horn: { name: 'Bấm còi xin đường', need: 40, delta: 0, flag: 'horn', lines: ['Tiếng còi vang lừng, đàn vịt dạt sang hai bên nhường đường lịch sự.', 'Còi kêu hơi khàn nhưng vịt vẫn tránh đường.', 'Còi phát ra tiếng cạc cạc! Đàn vịt tưởng là bạn và bay theo luôn.'] },
    },
  },
  portal: {
    name: 'Cổng không gian bí ẩn', short: 'Cổng không gian', desc: 'Một cánh cổng phát sáng xuất hiện giữa trời. Ngôi trường đang lạc hướng!',
    options: {
      enter: { name: 'Bay xuyên qua cổng', need: 40, delta: 2, flag: 'portal', lines: ['Vút! Ngôi trường xuyên qua cổng và hiện ra ngay trên thành phố quê nhà.', 'Qua cổng hơi chóng mặt, nhưng đường về đã gần hơn nhiều.', 'Cổng chớp tắt! Ngôi trường ra ở phía bên kia và… lộn ngược một lúc.'] },
      rainbow: { name: 'Đi đường hầm cầu vồng', need: 30, delta: 3, flag: 'rainbow', lines: ['Đường hầm cầu vồng lấp lánh đưa ngôi trường trượt đi như cầu trượt.', 'Cầu vồng hơi mờ nhưng vẫn đủ đường đi.', 'Cầu vồng tan dần sau lưng! Phải chạy đua với màu sắc.'] },
      cloud: { name: 'Bay vào đám mây bí ẩn', need: 20, delta: 0, flag: 'cloud', lines: ['Trong đám mây là một vương quốc bông mềm, có cả biển chỉ đường về nhà.', 'Đám mây mù mịt nhưng phía cuối có ánh sáng dẫn lối.', 'Trong mây toàn sấm nhỏ kêu lục bục! Trường lách mãi mới ra.'] },
    },
  },
  ship: {
    name: 'Ngôi trường biến thành tàu bay', short: 'Tàu bay', desc: 'Ngôi trường rung lên rồi biến hình thành một con tàu bay! Lái thế nào đây?', when: (s) => !s.flags.includes('ship'),
    options: {
      captain: { name: 'Lái tàu bay vững vàng', need: 45, delta: 0, flag: 'ship', lines: ['Bánh lái xoay tròn, tàu bay học đường lướt đi oai phong như tàu cướp biển.', 'Tàu bay lắc lư một chút rồi đi đúng hướng.', 'Bánh lái quay tít! Tàu bay xoay ba vòng rồi mới chịu đi thẳng.'] },
      wings: { name: 'Mọc thêm đôi cánh', need: 35, delta: 0, flag: 'wings', lines: ['Đôi cánh khổng lồ dang rộng, ngôi trường vỗ cánh bay như đại bàng.', 'Đôi cánh vỗ hơi lệch nhịp nhưng vẫn bay được.', 'Cánh mọc ngược! Phải đập cánh thật nhanh mới không bị rơi.'] },
      propeller: { name: 'Lắp cánh quạt khổng lồ', need: 25, delta: 0, flag: 'propeller', lines: ['Cánh quạt trên nóc quay vù vù, ngôi trường bay như trực thăng.', 'Cánh quạt quay hơi chậm, trường bay lừ đừ.', 'Cánh quạt quay ngược! Ngôi trường xoay tít như con quay.'] },
    },
  },
  landing: {
    name: 'Cú hạ cánh đầy bất ngờ', short: 'Hạ cánh', desc: 'Mặt đất đã ở ngay bên dưới! Cả lớp chọn cách hạ cánh nào?', last: true,
    options: {
      field: { name: 'Hạ cánh xuống sân trường', need: 60, delta: 0, flag: 'field', lines: ['Ngôi trường đáp nhẹ nhàng đúng chỗ cũ, cây cối còn chẳng rung lá.', 'Đáp hơi mạnh tay, sân trường nảy lên một cái.', 'Hụt năng lượng! Ngôi trường chao đảo trên sân…'] },
      cushion: { name: 'Hạ cánh lên đệm khổng lồ', need: 35, delta: 0, flag: 'cushion', lines: ['Một tấm đệm hơi khổng lồ bung ra, ngôi trường đáp xuống nảy tưng tưng.', 'Đệm hơi xẹp một chút nhưng vẫn đỡ được trường.', 'Đệm phồng quá! Ngôi trường nảy ngược lên trời…'] },
      sky: { name: 'Ở lại làm thành phố bay', need: 50, delta: 0, flag: 'stay', lines: ['Cả lớp quyết định: ngôi trường sẽ ở lại trên trời!', 'Ngôi trường dừng lại lơ lửng giữa trời…', 'Ngôi trường muốn ở lại nhưng năng lượng đang cạn dần…'] },
      friend: { name: 'Gọi bạn kỳ ảo giúp đỡ', need: 20, delta: 0, flag: 'call', when: (s) => hasFriend(s), lines: ['Cả lớp gọi to, người bạn kỳ ảo lập tức bay tới.', 'Người bạn kỳ ảo nghe thấy và đang bay tới.', 'Gọi mãi mới nghe thấy tiếng đáp lại từ xa…'] },
    },
  },
};
export const EVENT_KEYS = Object.keys(EVENTS);
export const MIDDLE_EVENTS = ['bubbles', 'monster', 'candy', 'ducks', 'portal', 'ship'];
export const QUALITY = ['great', 'ok', 'wobbly'];
export const QUALITY_NAMES = { great: 'Hoàn hảo', ok: 'Ổn', wobbly: 'Chao đảo' };
export const hasFriend = (s) => s.flags.some(f => ['friend', 'duckFriend', 'ducks', 'lullaby'].includes(f));

// ---------------- Kết thúc ----------------
export const ENDINGS = {
  safe: { name: 'Hạ cánh an toàn', title: 'NGÔI TRƯỜNG ĐÃ VỀ NHÀ AN TOÀN!', desc: 'Ngôi trường đáp xuống đúng chỗ cũ, cả lớp ùa ra sân reo hò.' },
  city: { name: 'Thành phố bay', title: 'THÀNH PHỐ BAY HỌC ĐƯỜNG RA ĐỜI!', desc: 'Ngôi trường mọc thêm nhà cửa, cầu treo và vườn trên mây – trở thành thành phố bay đầu tiên.' },
  cloud: { name: 'Vương quốc trên mây', title: 'HẠ CÁNH TRÊN ĐÁM MÂY KHỔNG LỒ!', desc: 'Ngôi trường đậu êm trên một đám mây khổng lồ mềm như bông – lớp học trên mây thật đặc biệt.' },
  creature: { name: 'Người bạn kỳ ảo', title: 'NGƯỜI BẠN KỲ ẢO ĐƯA TRƯỜNG VỀ!', desc: 'Một sinh vật kỳ ảo nhẹ nhàng ôm lấy ngôi trường và đưa cả lớp về nhà.' },
};
export const ENDING_KEYS = Object.keys(ENDINGS);
// kết thúc phụ thuộc phương án hạ cánh, năng lượng còn lại và những người bạn đã kết giao trên đường
export function pickEnding(state) {
  const e = state.energy, land = state.landing, f = hasFriend(state);
  if (land === 'call') return 'creature';
  if (land === 'stay') return e >= 45 ? 'city' : 'cloud';
  if (land === 'field') return e >= 55 ? 'safe' : f ? 'creature' : 'cloud';
  if (land === 'cushion') return e >= 30 ? 'safe' : 'cloud';
  return e >= 60 ? 'safe' : f ? 'creature' : 'cloud';
}
// sinh vật đưa trường về: quái vật nếu đã kết bạn với quái vật, ngược lại là vịt khổng lồ
export const creatureOf = (state) => (state.flags.includes('friend') || state.flags.includes('lullaby')) ? 'monster' : 'duck';

// ---------------- Lựa chọn sự cố theo tiến trình ----------------
// vòng đầu luôn là cơn lốc, vòng cuối luôn là cú hạ cánh; các vòng giữa chọn ngẫu nhiên trong những sự cố
// hợp với các quyết định trước đó (ví dụ: chỉ có "động cơ phun bong bóng" nếu lớp đã bật động cơ).
export function pickEvent(state, round, total, seed) {
  if (total <= 1 || round >= total) return 'landing';
  if (round === 1) return 'tornado';
  const used = state.events || [];
  let pool = MIDDLE_EVENTS.filter(k => !used.includes(k) && (!EVENTS[k].when || EVENTS[k].when(state)));
  if (!pool.length) pool = MIDDLE_EVENTS.filter(k => !EVENTS[k].when || EVENTS[k].when(state));
  const r = rng(hashSeed(seed, 'event', round, state.flags.join(',')));
  // cổng không gian hợp nhất với vòng ngay trước khi hạ cánh (lúc ngôi trường lạc hướng)
  const w = pool.map(k => (k === 'portal' && round === total - 1 ? 3 : 1) * (k === 'bubbles' ? 1.6 : 1));
  let x = r() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x <= 0) return pool[i]; }
  return pool[0];
}
export function optionKeys(event, state) {
  const E = EVENTS[event]; if (!E) return [];
  return Object.keys(E.options).filter(k => !E.options[k].when || E.options[k].when(state));
}
export function quality(event, option, energy) {
  const need = EVENTS[event]?.options[option]?.need ?? 30;
  return energy >= need ? 'great' : energy >= need - 25 ? 'ok' : 'wobbly';
}
// áp dụng một quyết định: trả về trạng thái mới và mô tả phân cảnh
export function applyChoice(state, event, option, sceneSeed) {
  const O = EVENTS[event].options[option];
  const q = quality(event, option, state.energy);
  const delta = (O.delta || 0) + (q === 'great' ? 2 : q === 'wobbly' ? -3 : 0);
  const next = { ...state, energy: clamp(state.energy + delta, 0, 100), flags: [...state.flags, O.flag], events: [...(state.events || []), event], choices: [...(state.choices || []), { event, option, quality: q }] };
  if (event === 'landing') next.landing = O.flag;
  const scene = { event, option, quality: q, line: O.lines[QUALITY.indexOf(q)], energyBefore: state.energy, energyAfter: next.energy, flags: next.flags, seed: sceneSeed };
  return { state: next, scene };
}
export const newState = () => ({ energy: DEFAULTS.startEnergy, flags: [], events: [], choices: [], landing: null });
// năng lượng mỗi vòng: cả lớp trả lời đúng 100% → +80/N, để 100% đúng cả buổi đầy bình
export const energyGain = (rate, total) => Math.round(clamp(rate, 0, 1) * 80 / Math.max(1, total));
// mô tả kết thúc để dựng hoạt hình: loại kết thúc, sinh vật, các dấu ấn trên ngôi trường
export function endingInfo(state) {
  const key = pickEnding(state);
  return { key, ...ENDINGS[key], energy: state.energy, creature: creatureOf(state), flags: state.flags, choices: state.choices, landing: state.landing };
}

// ---------------- Thời lượng ----------------
export function roundSec(answerSec = DEFAULTS.answerSec, voteSec = DEFAULTS.voteSec) { return answerSec + DEFAULTS.revealSec + voteSec + DEFAULTS.sceneSec; }
const FIXED = () => DEFAULTS.introSec + DEFAULTS.endingSec;
export function suggestCount(minutes, answerSec = DEFAULTS.answerSec, voteSec = DEFAULTS.voteSec) {
  const play = minutes * 60 - DEFAULTS.joinSec - FIXED() - DEFAULTS.resultsSec;
  return Math.max(2, Math.min(MAX_ROUNDS, Math.round(play / roundSec(answerSec, voteSec))));
}
export function estimateSec(n, answerSec = DEFAULTS.answerSec, voteSec = DEFAULTS.voteSec) {
  return DEFAULTS.joinSec + n * roundSec(answerSec, voteSec) + FIXED() + DEFAULTS.resultsSec;
}
export const SLOW_TYPES = { essay: 'Tự luận', order: 'Sắp xếp', match: 'Nối cặp', dragdrop: 'Kéo thả', tfgroup: 'Đúng/sai nhiều nhận định' };

// ---------------- Nhân vật học sinh ----------------
export const AVATARS = {
  bunny: { name: 'Thỏ Bông', color: '#ffb3d1' }, bear: { name: 'Gấu Mật', color: '#c98a52' }, cat: { name: 'Mèo Mây', color: '#ffcf6b' },
  pup: { name: 'Cún Nhí', color: '#f4e1c1' }, frog: { name: 'Ếch Xanh', color: '#7ad96b' }, chick: { name: 'Gà Con', color: '#ffe14d' },
  panda: { name: 'Gấu Trúc', color: '#f5f5f5' }, fox: { name: 'Cáo Lửa', color: '#ff8a3d' },
};
export const AVATAR_KEYS = Object.keys(AVATARS);
// trả lời đúng → nhận một món trang bị cứu hộ (theo thứ tự)
export const ITEMS = {
  helmet: { name: 'Mũ bảo hộ' }, goggles: { name: 'Kính phi công' }, badge: { name: 'Huy hiệu cứu hộ' },
  medal: { name: 'Huy chương dũng cảm' }, star: { name: 'Ngôi sao anh hùng' }, crown: { name: 'Vương miện người hùng' },
};
export const ITEM_ORDER = ['helmet', 'goggles', 'badge', 'medal', 'star', 'crown'];

// ---------------- Tiện ích ----------------
export function hashSeed(...xs) { let h = 2166136261; for (const x of xs) { const s = String(x); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x9e37; } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
