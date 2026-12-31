// 일본어 문장을 한글 발음이나 히라가나로 바꾸는 작업자(Web Worker). 사전이 저장소에 있어 무료 한도를 쓰지 않는다.
importScripts('lib/kuromoji.js');
const ROW = { 가: 'ガギグゲゴ', 카: 'カキクケコ', 사: 'サ__セソ', 자: 'ザ__ゼゾ', 타: 'タ__テト', 다: 'ダ__デド', 나: 'ナニヌネノ', 하: 'ハヒフヘホ', 바: 'バビブベボ', 파: 'パピプペポ', 마: 'マミムメモ', 라: 'ラリルレロ', 아: 'アイウエオ' };
const V = [0, 20, 13, 5, 8]; // ㅏ ㅣ ㅜ ㅔ ㅗ
const M = { シ: '시', ス: '스', ジ: '지', ヂ: '지', ズ: '즈', ヅ: '즈', チ: '치', ツ: '츠', ヤ: '야', ユ: '유', ヨ: '요', ワ: '와', ヲ: '오', ヴ: '부',
  ウィ: '위', ウェ: '웨', ウォ: '워', ヴァ: '바', ヴィ: '비', ヴェ: '베', ヴォ: '보', ファ: '화', フィ: '휘', フェ: '훼', フォ: '훠', ティ: '티', ディ: '디', トゥ: '투', ドゥ: '두', デュ: '듀', シェ: '셰', ジェ: '제', チェ: '체', ツァ: '차' };
for (const [h, kana] of Object.entries(ROW)) [...kana].forEach((k, i) => { if (k !== '_') M[k] = String.fromCharCode(h.charCodeAt(0) + V[i] * 28); });
for (const [k, h] of Object.entries({ キ: '캬큐쿄', ギ: '갸규교', シ: '샤슈쇼', ジ: '자주조', チ: '차추초', ニ: '냐뉴뇨', ヒ: '햐휴효', ビ: '뱌뷰뵤', ピ: '퍄퓨표', ミ: '먀뮤묘', リ: '랴류료' })) [...'ャュョ'].forEach((y, i) => M[k + y] = h[i]);
for (const [s, b] of [['ァ', 'ア'], ['ィ', 'イ'], ['ゥ', 'ウ'], ['ェ', 'エ'], ['ォ', 'オ']]) M[s] = M[b];
const kata = t => t.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
function hangul(t) {
  t = kata(t); let out = '';
  const tail = n => { const c = out.charCodeAt(out.length - 1); if (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 0) out = out.slice(0, -1) + String.fromCharCode(c + n); else if (n !== 19) out += '응'; };
  for (let i = 0; i < t.length; i++) {
    const two = t.slice(i, i + 2), c = t[i], next = t[i + 1] || '';
    if (M[two]) { out += M[two]; i++; }
    else if (c === 'ン') tail(/[カ-ゴ]/.test(next) ? 21 : /[バ-ポマ-モ]/.test(next) && !/[ハヒフヘホ]/.test(next) ? 16 : 4);
    else if (c === 'ッ') tail(19);
    else if (c === 'ー') out += '-';
    else out += M[c] || c;
  }
  return out;
}
const PUNCT = { '、': ', ', '。': '. ', '？': '? ', '！': '! ', '「': '"', '」': '"', '・': ' ' };
// 사전이 틀리기 쉬운 말만 바로잡는다.
const FIX = { 一人: 'ヒトリ', 二人: 'フタリ', 四人: 'ヨニン', 四時: 'ヨジ', 七時: 'シチジ', 九時: 'クジ', 四月: 'シガツ', 七月: 'シチガツ', 九月: 'クガツ', 試着: 'シチャク', 何時: 'ナンジ', 何分: 'ナンプン', 今: 'イマ', 日本: 'ニホン', 明日: 'アシタ', 上手: 'ジョウズ',
  三分: 'サンプン', 四分: 'ヨンプン', 三本: 'サンボン', 三杯: 'サンバイ' };
for (const [n, y] of [['一', 'イッ'], ['六', 'ロッ'], ['八', 'ハッ'], ['十', 'ジュッ']]) for (const [c, z] of [['分', 'プン'], ['本', 'ポン'], ['杯', 'パイ'], ['個', 'コ'], ['回', 'カイ'], ['階', 'カイ'], ...(n === '六' ? [] : [['歳', 'サイ'], ['冊', 'サツ'], ['週間', 'シュウカン']])]) FIX[n + c] = y + z;
const say = y => y.replace(/([ョュ])ウ/g, '$1ー');
const NUM = '〇一二三四五六七八九';
const kanjiNum = d => { const n = +d; if (n > 9999 || d[0] === '0') return d; if (!n) return d; let s = ''; for (const [v, k] of [[1000, '千'], [100, '百'], [10, '十'], [1, '']]) { const q = Math.floor(n / v) % 10; if (q) s += (q > 1 || v === 1 ? NUM[q] : '') + k; } return s; };
const half = t => t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/\d+/g, kanjiNum);
const HAN = /[一-龯々〇]/;
const hira = t => t.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
function tokens(tk, text) {
  const raw = tk.tokenize(half(text)), out = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[i + 1], two = a.surface_form + (b?.surface_form || ''), before = raw[i - 1]?.surface_form || '';
    const num = /[十百千]$/.test(before) && /人$/.test(two);
    if (b && FIX[two] && !num) { out.push({ ...a, surface_form: two, reading: FIX[two], pronunciation: say(FIX[two]) }); i++; }
    else if (FIX[a.surface_form]) out.push({ ...a, reading: FIX[a.surface_form], pronunciation: say(FIX[a.surface_form]) });
    else if (a.surface_form === '何' && b && /^(です|でしょ|の|と|だ|で)/.test(b.surface_form)) out.push({ ...a, reading: 'ナン', pronunciation: 'ナン' });
    else if (a.surface_form === 'う' && a.pos === '助動詞') out.push({ ...a, pronunciation: 'ー' });
    else out.push(a);
  }
  return out;
}
function read(tk, text, mode) {
  let s = '', word = '', prev = null;
  const kana = mode === 'kana';
  const flush = () => { if (word) { s += (s && !/[\s"「]$/.test(s) ? ' ' : '') + (kana ? word : hangul(word)); word = ''; } };
  for (const t of tokens(tk, text)) {
    const f = t.surface_form;
    if (/^[\s\p{P}\p{S}]+$/u.test(f)) { const open = /^[「『("]/.test(f); flush(); s = (open ? s.trimEnd() + (s ? ' ' : '') : s.trimEnd()) + (kana ? f : [...f].map(c => PUNCT[c] ?? c).join('')); prev = null; continue; }
    const joins = prev && (['助詞', '助動詞'].includes(t.pos) || ['接尾', '非自立'].includes(t.pos_detail_1) || prev.pos === '接頭詞' || (prev.pos_detail_1 === '数' && t.pos_detail_1 === '数') || (t.pos_detail_1 === 'サ変接続' && prev.pos_detail_1 === 'サ変接続') || (t.basic_form === 'する' && prev.pos_detail_1 === 'サ変接続') || (/^(ごはん|ご飯)$/.test(f) && /^[朝昼晩夕]$/.test(prev.surface_form)));
    if (!joins) flush();
    const y = kana ? (HAN.test(f) && t.reading && t.reading !== '*' ? hira(t.reading) : f) : (t.pronunciation && t.pronunciation !== '*' ? t.pronunciation : f);
    word += y; prev = t;
  }
  flush(); return s.replace(/\s+/g, ' ').trim();
}
let ready;
const load = () => ready ||= new Promise((ok, no) => kuromoji.builder({ dicPath: 'lib/dict/' }).build((e, tk) => e ? no(e) : ok(tk)));
onmessage = async e => { const { id, text, mode } = e.data; try { const tk = await load(); postMessage({ id, out: text ? read(tk, text, mode) : '' }); } catch (x) { ready = null; postMessage({ id, error: String(x) }); } };
