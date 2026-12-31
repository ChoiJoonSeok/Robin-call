// 통화 전 연습. 듣기는 폰의 읽어 주기, 말하기 확인은 브라우저의 받아쓰기를 써서 Gemini 무료 한도를 쓰지 않는다.
import { plain } from './prompts.js?v=3';
const $ = id => document.getElementById(id);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let run = null, rec = null, srBad = !SR, sayId = 0;

export function speak(text, code, rate = .85, silent) {
  const n = ++sayId; let began = false; speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = code; u.rate = rate;
  const v = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === code); if (v) u.voice = v;
  u.onstart = () => began = true; speechSynthesis.speak(u);
  if (silent) setTimeout(() => { if (n === sayId && !began) silent(); }, 3000);
}
// 0(다름)부터 1(같음)까지. 한 글자씩 견준다.
export function alike(a, b) {
  if (!a || !b) return 0; let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}
const tell = (t, good) => { $('pTell').textContent = t; $('pTell').classList.toggle('good', !!good); };
const stopRec = () => { const r = rec; rec = null; clearTimeout(r?.timer); try { r?.abort(); } catch {} $('pMic').classList.remove('on'); $('pMicText').textContent = '눌러서 말하기'; };

function draw(play) {
  stopRec(); tell(''); const r = run, n = r.list.length;
  if (r.i >= n * 2) {
    $('pCard').hidden = $('pTools').hidden = true; $('pDone').hidden = false; $('pStep').textContent = '연습 끝'; $('pBar').value = 1; $('pNext').hidden = true; $('pGo').className = 'primary'; $('pGo').textContent = '이제 통화하기'; return;
  }
  const x = r.list[r.i % n], recall = r.i >= n;
  $('pCard').hidden = $('pTools').hidden = $('pNext').hidden = false; $('pDone').hidden = true; $('pGo').className = 'second'; $('pGo').textContent = '연습 그만하고 통화하기';
  $('pStep').textContent = `${recall ? '2단계: 뜻만 보고 말하기' : '1단계: 듣고 따라 말하기'} (${r.i % n + 1}/${n})`; $('pBar').value = r.i / (n * 2);
  $('pKo').textContent = x.ko; $('pText').textContent = x.en; $('pText').lang = r.code.slice(0, 2); r.under($('pYomi'), x.en);
  open(!recall); $('pMicBox').hidden = srBad; $('pAloud').hidden = !srBad;
  if (play && !recall) hear();
}
function open(on) { $('pAnswer').hidden = !on; $('pShow').hidden = on; run.open = on; }
const now = () => run.list[run.i % run.list.length];
const hear = (rate) => { stopRec(); speak(now().en, run.code, rate, () => tell('소리가 안 나면 폰의 음량과, 설정의 "텍스트 음성 변환"에 이 언어가 있는지 확인해 주세요.')); };

function listen() {
  if (rec) return stopRec();
  sayId++; speechSynthesis.cancel(); const r = rec = new SR(), x = now(); r.lang = run.code; r.maxAlternatives = 3; r.interimResults = false;
  const give = () => { srBad = true; stopRec(); $('pMicBox').hidden = true; $('pAloud').hidden = false; tell('이 브라우저에서는 말한 것을 확인할 수 없어요. 소리 내어 말한 뒤 다음을 눌러 주세요.'); };
  r.onresult = async e => {
    if (rec !== r) return; const heard = [...e.results[0]].map(a => a.transcript), key = run.key; stopRec();
    const want = await key(x.en), scores = await Promise.all(heard.map(async h => alike(plain(await key(h)), plain(want))));
    if (!run || now() !== x) return;
    if (Math.max(...scores) >= .75) { x.ok = true; open(true); tell('잘 들렸어요. 다음으로 가요.', true); }
    else tell(`이렇게 들렸어요: ${heard[0]}. 다시 해 보거나 넘어가도 돼요.`);
  };
  r.onerror = e => {
    if (rec !== r) return;
    if (e.error === 'not-allowed') { stopRec(); tell('마이크를 허용해야 확인할 수 있어요. 허용하지 않아도 소리 내어 연습하고 넘어가면 돼요.'); }
    else if (['service-not-allowed', 'language-not-supported', 'audio-capture'].includes(e.error)) give();
    else { stopRec(); tell(e.error === 'network' ? '인터넷 연결 때문에 확인하지 못했어요.' : '잘 안 들렸어요. 다시 눌러서 말해 주세요.'); }
  };
  r.onend = () => { if (rec === r) { stopRec(); tell('잘 안 들렸어요. 다시 눌러서 말해 주세요.'); } };
  $('pMic').classList.add('on'); $('pMicText').textContent = '듣고 있어요'; tell('');
  try { r.start(); r.timer = setTimeout(() => rec === r && give(), 15000); } catch { give(); }
}

export const Practice = {
  // list: [{en, ko}], code: 말소리 언어, under: 읽기 줄, key: 견줄 글, go(연습한 문장): 통화 시작
  start(o) { run = { ...o, list: o.list.map(x => ({ en: x.en, ko: x.ko })), i: 0 }; draw(true); },
  stop() { if (!run) return; stopRec(); sayId++; speechSynthesis.cancel(); run = null; }
};
$('pHear').onclick = () => { open(true); hear(); };
$('pSlow').onclick = () => { open(true); hear(.55); };
$('pShow').onclick = () => { open(true); hear(); };
$('pMic').onclick = listen;
$('pNext').onclick = () => { run.i++; draw(true); };
$('pGo').onclick = () => { const r = run, n = r.list.length, done = r.list.slice(0, Math.min(n, r.i)); Practice.stop(); r.go(done.map(({ en, ko }) => ({ en, ko }))); };
