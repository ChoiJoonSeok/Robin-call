// 글을 못 읽는 아이를 위한 놀이. AI, 받아쓰기, 녹음, 통신을 쓰지 않는다.
import { Face } from '../face.js?v=4';
import { TOPICS } from './topics.js?v=1';
const $ = id => document.getElementById(id);
const T = window.__FAST__ || 1; // 시험할 때만 빠르게
const pause = ms => new Promise(r => setTimeout(r, ms / T));
const pick = a => a[Math.random() * a.length | 0];
const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const get = (k, d) => { try { return localStorage.getItem('robinKids.' + k) || d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem('robinKids.' + k, v); } catch {} };
let lang = get('lang', ''), mic = get('mic', 'on');
const at = () => lang === 'ja' ? 1 : 0, CODE = () => lang === 'ja' ? 'ja-JP' : 'en-US', NAME = () => lang === 'ja' ? '일본어' : '영어';

/* ---------- 로빈의 목소리와 입 ---------- */
// 읽어 주기 소리는 분석할 수 없어서, 말하는 동안 입 모양에 쓸 가짜 소리 성분을 만든다.
const mouth = { context: { sampleRate: 48000 }, fftSize: 1024, on: false, until: 0, now: null,
  getByteFrequencyData(b) {
    b.fill(0); if (!this.on) return; const t = performance.now();
    if (t > this.until) { this.until = t + 90 + Math.random() * 110; this.now = pick([[190, 90, 60], [130, 130, 90], [150, 90, 160], [60, 40, 30], [90, 80, 60], [0, 0, 0]]); }
    this.now.forEach((v, i) => b.fill(v, [4, 15, 36][i], [15, 33, 69][i]));
  } };
Face.listenTo(mouth);
let voiceRun = 0;
const voiceFor = code => { const all = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith(code.slice(0, 2))); return all.find(v => v.localService && v.lang.replace('_', '-') === code) || all.find(v => v.localService) || all[0]; };
speechSynthesis.getVoices();
// 한 마디를 읽고 끝나면 풀린다. 끝났다는 신호가 안 오는 폰을 위해 시간으로도 푼다.
function utter(text, code, rate) {
  return new Promise(ok => {
    const u = new SpeechSynthesisUtterance(text), v = voiceFor(code); let began = false; u.lang = code; if (v) u.voice = v; u.rate = rate; u.pitch = 1.1;
    const end = () => { clearTimeout(t); mouth.on = false; ok(began); }, t = setTimeout(end, (2500 + text.length * 330) / T);
    u.onstart = () => { began = true; mouth.on = true; }; u.onend = u.onerror = end; utter.keep = u; speechSynthesis.speak(u);
  });
}
const K = text => [text, 'ko-KR', .95], L = (pair, slow) => [pair[at()], CODE(), slow ? .6 : .78];

/* ---------- 놀이의 흐름을 멈추고 잇는 장치 ---------- */
class Left extends Error {}
let play = null; // 지금 놀이. 바뀌면 앞의 놀이는 다음 걸음에서 멈춘다.
const check = p => { if (p !== play) throw new Left(); };
let last = [];
async function say(p, ...parts) {
  check(p); last = parts; const n = ++voiceRun; speechSynthesis.cancel(); p.talking = true; Face.setState('speaking');
  for (const [text, code, rate] of parts) { await utter(text, code, rate); check(p); if (n !== voiceRun) return; await pause(160); check(p); if (n !== voiceRun) return; }
  p.talking = false; Face.setState('listening');
}
function quietAll() { voiceRun++; speechSynthesis.cancel(); mouth.on = false; Face.setState('idle'); }

/* ---------- 아이 차례: 소리 크기만 잰다 ---------- */
const ear = { stream: null, ctx: null, node: null, floor: .01,
  async open() {
    if (mic !== 'on' || this.stream) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (!play) return s.getTracks().forEach(t => t.stop());
      this.stream = s; this.ctx = new AudioContext(); this.ctx.resume(); this.node = this.ctx.createAnalyser(); this.node.fftSize = 1024; this.ctx.createMediaStreamSource(s).connect(this.node); this.buf = new Float32Array(1024);
    } catch { this.stream = null; }
  },
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.ctx?.close().catch(() => {}); this.stream = this.ctx = this.node = null; },
  loud() { this.node.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; const r = Math.sqrt(s / 1024); this.floor = Math.min(.05, r < this.floor ? r : this.floor * 1.004 + 1e-6); return r > Math.max(.015, this.floor * 3); }
};
// 아이가 말을 마치거나 마이크 그림을 누르면 true, 조용하면 false
async function child(p, ms = 7000) {
  check(p); $('mine').hidden = $('again').hidden = false; let tapped = false; $('mine').onclick = () => tapped = true;
  let left = ms, voiced = 0, still = 0; const step = 50;
  while (left > 0) {
    await pause(step); check(p); if (p.talking) continue; if (tapped) break;
    if (ear.node && ear.loud()) { voiced += step; still = 0; } else if (voiced) { still += step; if (still > 800) { if (voiced >= 200) break; voiced = still = 0; } }
    if (!voiced) left -= step;
  }
  $('mine').hidden = $('again').hidden = true; $('mine').onclick = null;
  if (p.talking) { voiceRun++; speechSynthesis.cancel(); p.talking = false; }
  return tapped || voiced >= 200;
}
$('again').onclick = () => { const p = play; if (p && last.length) say(p, ...last).catch(() => {}); };

/* ---------- 그림 ---------- */
// 별이 여러 개인 그림은 잘리지 않게 두 줄로 놓는다. 세어 보는 그림이라 모두 보여야 한다.
const drawPic = (box, s) => { const n = s.split('⭐').length - 1; if (n < 2) { box.textContent = s; box.className = ''; return; } const d = document.createElement('div'); d.className = 'stars'; d.append(...Array.from({ length: n }, () => { const i = document.createElement('span'); i.textContent = '⭐'; return i; })); box.replaceChildren(d); box.className = 'many'; };
function card(w) { $('choices').hidden = $('tiles').hidden = $('wake').hidden = true; $('card').hidden = false; const c = $('pic').cloneNode(); drawPic(c, w[0]); $('pic').replaceWith(c); $('word').textContent = `${w[1]}, ${w[2 + at()]}`; $('word').lang = 'ko'; }
// 그림 가운데 하나를 고르게 한다. 오래 고르지 않으면 물음을 다시 들려준다.
async function choose(p, words, right, ...ask) {
  check(p); $('card').hidden = $('tiles').hidden = $('wake').hidden = true; const box = $('choices'); box.hidden = false; let got = null;
  box.replaceChildren(...words.map(w => { const b = document.createElement('button'); drawPic(b, w[0]); b.setAttribute('aria-label', w[1]); b.onclick = () => { got = [w, b]; }; return b; }));
  await say(p, ...ask); $('again').hidden = false; let idle = 0;
  for (;;) {
    await pause(60); check(p); if (!p.talking) idle += 60;
    if (idle > 9000) { idle = -9000; await say(p, ...ask); }
    if (!got) continue;
    const [w, b] = got; got = null; idle = 0;
    if (!right || w === right) { b.classList.add('glow'); for (const o of box.children) if (o !== b) o.classList.add('dim'); $('again').hidden = true; return w; }
    b.classList.add('dim'); b.disabled = true; Face.setEmotion('neutral');
    await say(p, K(`그건 ${w[1]}!`), L([w[2], w[3]]), K('다시 찾아볼까?'), L([right[2], right[3]])); got = null;
    if ([...box.children].filter(o => !o.disabled).length === 1) { [...box.children].find(o => !o.disabled).classList.add('glow'); }
  }
}
const dots = (n, i) => $('dots').replaceChildren(...Array.from({ length: n }, (_, k) => { const d = document.createElement('i'); if (k < i) d.className = 'on'; return d; }));

/* ---------- 놀이 한 판 ---------- */
const HEARD = ['우와, 목소리 멋지다!', '말해 줘서 고마워!', '신난다! 잘 따라 했어!', '좋아 좋아!'];
async function repeat(p, pair) { // 따라 말하기. 조용하면 한 번 더 같이 하고 넘어간다.
  if (await child(p)) { Face.setEmotion('happy'); await say(p, K(pick(HEARD))); return; }
  await say(p, K('로빈이랑 같이 해 보자.'), L(pair, true));
  if (await child(p, 5000)) { Face.setEmotion('happy'); await say(p, K(pick(HEARD))); } else await say(p, K(pick(['괜찮아. 듣기만 해도 좋아.', '천천히 해도 돼.', '좋아, 이어서 해 보자.'])));
}
async function lesson(p, t) {
  const words = mix(t.words).slice(0, 4), total = 9; let done = 0; const tick = () => dots(total, ++done); dots(total, 0);
  const teach = async w => { card(w); await say(p, K(`${w[1]}!`), K(`${NAME()}로는 이렇게 말해.`), L([w[2], w[3]]), L([w[2], w[3]], true), K('따라 해 볼까?'), L([w[2], w[3]])); await repeat(p, [w[2], w[3]]); tick(); };
  const find = async (from, w) => { await choose(p, mix(from), w, K('어디 있을까?'), L([w[2], w[3]])); Face.setEmotion('happy'); await say(p, K('딩동댕! 찾았다!'), L([w[2], w[3]])); tick(); };
  await say(p, K(`${t.ko} 놀이를 하자!`));
  await teach(words[0]); await teach(words[1]); await find(words.slice(0, 2), pick(words.slice(0, 2)));
  await teach(words[2]); await teach(words[3]); await find(words.slice(1), words[2 + (Math.random() * 2 | 0)]);
  // 로빈이 묻고 아이가 그림으로 고른 뒤 말로 대답한다.
  const three = mix(words).slice(0, 3); Face.setEmotion('happy');
  const w = await choose(p, three, null, K('이제 로빈이 물어볼게.'), L(t.ask), K(`${t.ask[2]} 그림을 눌러 봐!`)); tick();
  card(w); await say(p, K('이렇게 대답하면 돼.'), L([w[4], w[5]]), K('네가 말해 줘!'), L([w[4], w[5]], true)); await repeat(p, [w[4], w[5]]);
  const r = w[6] || t.reply; Face.setEmotion(w[6] && t.id === 'feelings' ? 'concerned' : 'happy'); await say(p, L(r), K(r[2])); tick();
  // 이번에는 아이가 로빈에게 묻는다.
  const mine = pick(words.filter(x => x !== w)); card([t.id === 'hello' ? '👋' : '❓', t.ask[2], t.ask[0], t.ask[1]]);
  if (t.id === 'hello') { card(mine); await say(p, K('이번에는 로빈이 인사할게.'), L([mine[2], mine[3]]), K('너도 말해 줘!'), L([mine[2], mine[3]])); await repeat(p, [mine[2], mine[3]]); }
  else { await say(p, K('이번에는 네가 로빈한테 물어봐! 이렇게 물어보면 돼.'), L(t.ask), L(t.ask, true)); await repeat(p, t.ask); card(mine); Face.setEmotion('laugh'); await say(p, L([mine[4], mine[5]]), K(`로빈은 ${mine[1]}!`)); }
  tick(); card(['🌟', '참 잘했어요', 'Great!', 'よくできました！']); Face.setEmotion('laugh');
  await say(p, L(['Great job! Bye-bye!', 'よくできました！またね！']), K('오늘 정말 재미있었어! 또 놀자!')); await pause(800);
}

/* ---------- 화면 ---------- */
function leave() { play = null; quietAll(); $('mine').hidden = $('again').hidden = true; }
function parent() { leave(); ear.close(); $('play').hidden = true; $('parent').hidden = false; paint(); }
function paint() { for (const [box, v] of [['langs', lang], ['mics', mic]]) for (const b of $(box).children) b.setAttribute('aria-pressed', b.dataset.v === v); $('tLang').textContent = NAME(); $('go').disabled = false; }
function start() { leave(); $('parent').hidden = true; $('play').hidden = false; Face.mount($('face')); $('card').hidden = $('choices').hidden = $('tiles').hidden = true; $('wake').hidden = false; dots(0, 0); }
async function menu(first) {
  leave(); const p = play = { talking: false }; dots(0, 0); $('card').hidden = $('choices').hidden = $('wake').hidden = true; $('tiles').hidden = false; $('again').hidden = false;
  Face.setEmotion('happy');
  try { await say(p, ...(first ? [L(['Hello!', 'こんにちは！']), K('안녕! 나는 로빈이야. 뭐 하고 놀까? 그림을 하나 눌러 봐!')] : [K('이번에는 뭐 하고 놀까? 그림을 눌러 봐!')]));
    for (let i = 0; i < 3; i++) { await pause(12000); check(p); await say(p, K('하고 싶은 그림을 눌러 봐!')); }
  } catch (e) { if (!(e instanceof Left)) throw e; }
}
async function open(t) {
  leave(); const p = play = { talking: false }; $('tiles').hidden = true; await ear.open();
  try { await lesson(p, t); menu(false); } catch (e) { if (!(e instanceof Left)) { console.error(e); if (p === play) menu(false); } }
}
$('tiles').replaceChildren(...TOPICS.map(t => { const b = document.createElement('button'); b.textContent = t.pic; b.setAttribute('aria-label', t.ko); b.onclick = () => open(t); return b; }));
$('wake').onclick = () => menu(true);
$('home').onclick = () => $('wake').hidden && menu(false);
let hold = 0; const drop = () => { clearTimeout(hold); $('gear').classList.remove('hold'); };
$('gear').onpointerdown = () => { $('gear').classList.add('hold'); hold = setTimeout(() => { drop(); parent(); }, 2000); };
$('gear').onpointerup = $('gear').onpointerleave = $('gear').onpointercancel = drop; $('gear').onclick = e => { if (e.detail === 0) parent(); };
$('gear').oncontextmenu = e => e.preventDefault();
for (const b of $('langs').children) b.onclick = () => { set('lang', lang = b.dataset.v); paint(); };
for (const b of $('mics').children) b.onclick = () => { set('mic', mic = b.dataset.v); paint(); };
const test = async (text, code, name) => { speechSynthesis.cancel(); $('tNote').textContent = `${name} 소리를 내고 있어요.`; const ok = await utter(text, code, .85); $('tNote').textContent = ok ? `${name} 소리가 들렸으면 준비됐어요. 안 들렸거나 이상하면 음량과, 폰 설정의 "텍스트 음성 변환"에서 ${name} 음성을 확인해 주세요.` : `${name} 소리를 내지 못했어요. 폰 설정의 "텍스트 음성 변환"에서 ${name} 음성을 받아 주세요.`; };
$('tKo').onclick = () => test('안녕! 나는 로빈이야.', 'ko-KR', '한국어'); $('tLang').onclick = () => test(['Hello! I am Robin.', 'こんにちは！ロビンです。'][at()], CODE(), NAME());
$('go').onclick = () => { if (!lang) lang = 'en'; set('lang', lang); set('mic', mic); start(); };
document.addEventListener('visibilitychange', () => { if (document.hidden && !$('play').hidden) { ear.close(); start(); } });
addEventListener('pagehide', () => { quietAll(); ear.close(); });
lang ? start() : parent();
