// Face: Muse가 그린 로빈. 기준 그림 위에 눈 조각과 입 조각을 갈아 끼운다.
// 밖에서는 mount, setState, setEmotion, listenTo(소리 분석기)만 쓴다.
const EMOTIONS = ['happy', 'laugh', 'surprised', 'thinking', 'concerned'];
const MOUTHS = ['closed', 'small', 'open', 'wide', 'round', 'teeth'];
const AT = { eyes: [215, 410], mouth: [235, 685] };
const img = {}, load = n => { const i = new Image(); i.src = new URL(`robin/${n}.webp`, import.meta.url); img[n] = i; return i; };
load('base'); for (const e of EMOTIONS) { load('eyes-' + e); load('mouth-' + e); } for (const m of MOUTHS) load('mouth-' + m);
const ok = i => i?.complete && i.naturalWidth;

const cv = document.createElement('canvas'); cv.width = 960; cv.height = 1280; cv.className = 'face'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'AI 튜터 로빈');
const cx = cv.getContext('2d');
let emotion = 'neutral', state = 'idle', meter = null, bins, back, shut = false;
const layer = () => ({ now: null, old: null, at: -1e9 });
const eyes = layer(), mouth = layer();

const swap = (l, n, t, hold) => { if (n !== l.now && t - l.at >= hold) { l.old = l.now; l.now = n; l.at = t; return true; } };
function paint(l, xy, t, fade) {
  const k = Math.min(1, (t - l.at) / fade), a = img[l.old], b = img[l.now];
  if (k < 1 && ok(a)) { cx.globalAlpha = l.now ? 1 : 1 - k; cx.drawImage(a, ...xy); }
  if (ok(b)) { cx.globalAlpha = k; cx.drawImage(b, ...xy); }
  cx.globalAlpha = 1; return k < 1;
}
const band = (a, b) => { const hz = meter.context.sampleRate / meter.fftSize, i = Math.round(a / hz), j = Math.round(b / hz); let s = 0; for (let k = i; k < j; k++) s += bins[k]; return s / (j - i) / 255; };
// 지금 나오는 소리의 높낮이 성분으로 입 모양을 고른다.
function viseme() {
  meter.getByteFrequencyData(bins);
  const low = band(200, 700), mid = band(700, 1500), high = band(1700, 3200), hiss = band(4500, 8000), loud = (low + mid + high) / 3;
  if (loud < .12 && hiss < .14) return 'closed';
  if (hiss > low && hiss > mid) return 'teeth';
  if (loud < .3) return 'small';
  if (high > mid && loud > .4) return 'wide';
  if (low > mid * 1.4) return 'round';
  return loud > .42 ? 'open' : 'small';
}
let dirty = true;
function frame(t) {
  if (cv.isConnected && ok(img.base)) {
    const e = shut ? 'eyes-laugh' : emotion === 'neutral' ? null : 'eyes-' + emotion;
    const m = meter && state === 'speaking' ? 'mouth-' + viseme() : emotion === 'neutral' ? null : 'mouth-' + emotion;
    if (swap(eyes, e, t, 60)) dirty = true;
    if (swap(mouth, m, t, 75)) dirty = true;
    if (dirty) { cx.drawImage(img.base, 0, 0); const a = paint(eyes, AT.eyes, t, shut ? 50 : 130), b = paint(mouth, AT.mouth, t, state === 'speaking' ? 55 : 160); dirty = a || b; }
  }
  requestAnimationFrame(frame);
}
for (const i of Object.values(img)) i.onload = () => dirty = true;
requestAnimationFrame(frame);
(function blink() { setTimeout(() => { if (emotion !== 'laugh') { shut = true; setTimeout(() => shut = false, 130); } blink(); }, 2400 + Math.random() * 3200); })();
(function nod() { setTimeout(() => { if (state === 'listening') { cv.classList.add('nod'); setTimeout(() => cv.classList.remove('nod'), 700); } nod(); }, 3500 + Math.random() * 3500); })();

export const Face = {
  mount(el) { el.append(cv); dirty = true; },
  setState(s) { state = s; cv.dataset.s = s; if (s === 'thinking') this.setEmotion('thinking'); else if (emotion === 'thinking') this.setEmotion('neutral'); },
  setEmotion(e) { emotion = EMOTIONS.includes(e) ? e : 'neutral'; clearTimeout(back); if (!['neutral', 'thinking'].includes(emotion)) back = setTimeout(() => this.setEmotion('neutral'), 4500); },
  listenTo(a) { meter = a; bins = a && new Uint8Array(a.frequencyBinCount); }
};
// 로빈이 하는 말에서 표정을 고른다. 추가 요청이 없어 무료 한도를 쓰지 않는다.
export function feel(t) {
  if (/[ぁ-ヿ]/.test(t)) {
    if (/ははは|あはは|ふふ|面白い/.test(t)) return 'laugh';
    if (/えっと|うーん|と言いましたか|ということですか/.test(t)) return 'thinking';
    if (/大変|残念|心配|お大事に|大丈夫ですか|つらい|痛いですね/.test(t)) return 'concerned';
    if (/えっ|びっくり|本当ですか|すごい/.test(t)) return 'surprised';
    if (/いいですね|よかった|こんにちは|おはよう|こんばんは|いらっしゃい|ありがとう|素敵|はじめまして|楽しそう/.test(t)) return 'happy';
    return null;
  }
  if (/\b(ha ?ha|haha|hehe|so funny|hilarious)\b/i.test(t)) return 'laugh';
  if (/\b(hmm+|let me (see|think|check)|did you (say|mean))\b/i.test(t)) return 'thinking';
  if (/\b(sorry|oh no|too bad|sad|hurts?|worried|take care|feel better|don't worry)\b/i.test(t)) return 'concerned';
  if (/\b(wow|no way|oh my|amazing|surpris\w+)\b|\breally\?/i.test(t)) return 'surprised';
  if (/\b(great|good|nice|perfect|love|awesome|welcome|hi|hello|thank\w*|well done|yay)\b/i.test(t)) return 'happy';
  return null;
}
