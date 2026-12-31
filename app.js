import { CallEngine, checkKey, askJson } from './engine.js?v=3';
import { Face, feel } from './face.js?v=3';
import * as P from './prompts.js?v=3';
import { Practice, speak, alike } from './practice.js?v=3';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('robin.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('robin.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('robin.' + k); } catch {} }
};
const show = id => { for (const s of ['setup', 'home', 'practice', 'call', 'review']) $(s).hidden = s !== id; const f = $(id + 'Face'); if (f) Face.mount(f); scrollTo(0, 0); };

/* ---------- 배울 언어와 일본어 읽기 ---------- */
let lang = store.get('lang', 'en'); if (!P.LANGS[lang]) lang = 'en';
const yomi = { w: null, n: 0, wait: new Map() };
function readJa(text, mode = $('yomi').value) {
  if (mode === 'none') return Promise.resolve('');
  if (!yomi.w) {
    yomi.w = new Worker('yomi.js?v=3'); const fail = () => { yomi.wait.forEach(f => f('')); yomi.wait.clear(); yomi.w = null; };
    yomi.w.onmessage = e => { yomi.wait.get(e.data.id)?.(e.data.error ? null : e.data.out); yomi.wait.delete(e.data.id); }; yomi.w.onerror = fail;
  }
  return new Promise(ok => { const id = ++yomi.n; yomi.wait.set(id, ok); yomi.w.postMessage({ id, text, mode }); });
}
// 일본어 문장 아래 줄에 읽는 법을 적는다. 한자가 없으면 히라가나 줄은 필요 없다.
function under(node, text) {
  const n = node.reading = (node.reading || 0) + 1, need = P.isJa(text) && $('yomi').value !== 'none' && !($('yomi').value === 'kana' && !/[一-龯]/.test(text));
  if (!need) { node.textContent = ''; node.hidden = true; return; }
  readJa(text).then(r => { if (node.reading !== n) return; node.textContent = r || ''; node.hidden = !r; });
}
const yomiOf = text => { const p = el('small', 'yomi'); p.hidden = true; under(p, text); return p; };
// 일본어를 고르면 통화 전에 읽기 사전을 미리 받는다.
function warm() {
  const n = $('yomiNote'), on = lang === 'ja' && $('yomi').value !== 'none'; n.hidden = !on; if (!on) return;
  n.textContent = '읽기 사전을 준비하고 있어요. 처음에는 약 17MB를 받으니 와이파이가 좋아요.';
  readJa('').then(r => n.textContent = r === null ? '읽기 사전을 받지 못했어요. 통화는 읽기 없이 할 수 있어요.' : '읽기 준비가 됐어요. 자동으로 붙이는 읽기라 가끔 틀릴 수 있어요.');
}

/* ---------- 키 ---------- */
let key = store.get('key', '');
function setup() { show('setup'); $('key').value = ''; $('keyNote').textContent = ''; $('keyBack').hidden = $('keyDel').hidden = !key; }
$('keyForm').onsubmit = async e => {
  e.preventDefault(); const k = $('key').value.trim(); if (!k) return; $('keyNote').textContent = '확인하고 있어요.';
  let r; try { r = await checkKey(k); } catch { r = 'net'; }
  if (r === 'key') { $('keyNote').textContent = '키가 맞지 않아요. 앞뒤가 빠지지 않게 다시 복사해 주세요.'; return; }
  if (r === 'net') { $('keyNote').textContent = '인터넷 연결을 확인하고 다시 눌러 주세요.'; return; }
  key = k; $('key').value = ''; if (!store.set('key', k)) console.warn('storage blocked'); home();
};
$('keyBack').onclick = () => home();
$('keyDel').onclick = () => { store.del('key'); key = ''; setup(); };
$('openSetup').onclick = setup;

/* ---------- 통화 ---------- */
let call = null, engine = null, quiet = null, clock = 0, cam = null, lock = null, fresh = true;
const LABEL = { connecting: '연결 중', listening: '듣고 있어요', thinking: '생각하는 중', speaking: '말하는 중', stuck: '멈춤' };
const WHY = {
  key: '키를 쓸 수 없어요. 끊고 키 설정을 확인해 주세요.',
  limit: '오늘 또는 지금의 무료 한도에 닿았어요. 요금은 나오지 않아요. 1분 뒤에 다시 연결해 보고, 그래도 안 되면 내일 이어서 해요.',
  model: '이 키로는 실시간 음성을 쓸 수 없어요. 이 화면을 캡처해서 알려 주세요.',
  net: '연결이 끊겼어요. 인터넷을 확인하고 다시 눌러 주세요.'
};
const note = t => { $('note').textContent = t; $('note').hidden = !t; };
// 일본어 받아쓰기에 끼는 빈칸을 없앤다.
const tidy = t => t.replace(/([ぁ-ヿ一-龯、。？！])\s+(?=[ぁ-ヿ一-龯])/g, '$1');
const secs = () => call ? Math.round((Date.now() - call.began) / 1000) : 0;
function addText(who, text) {
  const t = call.turns, last = t.at(-1);
  if (last?.who === who && !(fresh && who === 'tutor')) last.text = tidy(last.text + text); else t.push({ who, text: text.trimStart(), at: secs() });
  if (who === 'tutor') { fresh = false; $('say').textContent = t.at(-1).text; under($('sayYomi'), t.at(-1).text); const f = feel(text.length > 12 ? text : t.at(-1).text.slice(-40)); if (f) Face.setEmotion(f); }
  else { fresh = true; $('me').textContent = t.at(-1).text; $('me').hidden = false; }
}
/* 말이 막혔을 때의 도움과 통화 시간. 0.25초마다 본다. */
const mmss = s => String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
const showHint = p => { $('hint').hidden = !p; if (p) { $('hintEn').textContent = p.en; under($('hintYomi'), p.en); $('hintKo').textContent = p.ko; } };
const newQuiet = () => ({ since: 0, step: 0, shown: 0, heard: 0, bye: 0 });
function watch() {
  const e = engine, q = quiet; if (!call || !e) return;
  const now = Date.now(), s = secs(), limit = call.minutes * 60;
  $('clock').textContent = mmss(s) + (limit ? ' / ' + mmss(limit) : ''); if (s !== q.saved && s % 10 === 0) { q.saved = s; save(call); }
  if (e.heardAt > q.heard) { q.heard = e.heardAt; if (e.state === 'listening') q.step = 0; }
  if (e.state !== 'listening') { q.since = 0; return; }
  q.since ||= now;
  if (now - q.since > 1500) Face.setEmotion('neutral');
  // 방금 말했다면 로빈의 대답을 기다릴 시간을 더 준다.
  const idle = now - Math.max(q.since, q.heard ? q.heard + 5000 : 0);
  if (q.bye) { if (now - q.since > 1200) hangUp(); return; }
  if (limit && s >= limit) {
    $('more').hidden = false; note('정한 시간이 됐어요. 로빈이 인사하고 끊을게요.');
    if (now - q.since > 2500 && (now - q.heard > 4000 || s >= limit + 25) && e.say(P.BYE)) { fresh = true; q.bye = now; showHint(null); }
    return;
  }
  if (e.muted || document.hidden) { q.since = now; return; }
  if (q.step === 0 && idle > 5000) { q.step = 1; showHint(P.hint(call.topic, call.turns, q.shown++, call.lang, call.practice)); }
  else if (q.step === 1 && idle > 8000) { if (e.say(P.asks(call.lang).choices)) { q.step = 2; call.helped++; fresh = true; } }
  else if (q.step === 2 && idle > 4000) { if (e.say(P.asks(call.lang).repeat)) { q.step = 3; fresh = true; } }
}
$('more').onclick = () => { if (!call) return; call.minutes = 0; quiet.bye = 0; $('more').hidden = true; note(''); };
/* 통화 전 연습 */
async function practise(topic, l = lang) {
  if (!key) return setup();
  const minutes = +$('minutes').value, n = P.drillCount(minutes), level = l === lang ? $('level').value : store.get(levelKey(l), 'easy');
  show('practice'); $('pTitle').textContent = topic; $('pBody').hidden = true; $('pWait').hidden = false; $('pWait').textContent = '연습할 문장을 준비하고 있어요.'; const mine = practise.now = {};
  let list = P.drills(topic, minutes, l);
  if (!list) {
    const id = [l, level, n, topic].join('|'), kept = store.get('drills', {}); list = kept[id];
    if (!list) try {
      list = (await askJson(key, P.makeDrills(topic, level, l, n)))?.phrases; list = listOf(list, n);
      if (!list.length) throw new Error('net'); store.set('drills', Object.fromEntries([[id, list], ...Object.entries(kept)].slice(0, 20)));
    } catch (e) {
      if (practise.now !== mine) return;
      $('pWait').textContent = e.message === 'limit' ? '직접 적은 상황은 문장을 새로 만들어야 하는데, 오늘의 무료 한도에 닿았어요. 목록에 있는 상황은 지금도 연습할 수 있어요.' : '연습할 문장을 만들지 못했어요. 인터넷을 확인하고 다시 해 주세요.'; return;
    }
  }
  if (practise.now !== mine) return;
  $('pWait').hidden = true; $('pBody').hidden = false;
  // 한자와 가나 차이로 틀렸다고 하지 않게 일본어는 읽는 소리로 견준다.
  const sound = async t => l === 'ja' && $('yomi').value !== 'none' ? await readJa(t, 'kana') || t : t;
  Practice.start({ list, code: P.LANGS[l].code, under, key: sound, go: done => begin(topic, l, done) });
}
const listOf = (v, n) => list((Array.isArray(v) ? v : []).map(x => ({ en: x?.phrase, ko: x?.ko })), n, ['en', 'ko']);
$('pBack').onclick = () => { practise.now = null; Practice.stop(); home(); };
function begin(topic, l = lang, practice = []) {
  if (!key) return setup();
  call = { id: String(Date.now()), began: Date.now(), startedAt: new Date().toISOString(), seconds: 0, topic, lang: l, level: l === lang ? $('level').value : store.get(levelKey(l), 'easy'), minutes: +$('minutes').value, helped: 0, practice, turns: [] }; fresh = true;
  call.goals = P.goalsFor(topic, call.minutes); quiet = newQuiet(); showHint(null); $('more').hidden = true;
  $('say').textContent = ''; under($('sayYomi'), ''); for (const i of ['say', 'me', 'hintEn']) $(i).lang = l; $('me').hidden = true; note(''); $('retry').hidden = true; mute(false); show('call');
  clearInterval(clock); clock = setInterval(watch, 250); $('clock').textContent = '00:00';
  navigator.wakeLock?.request('screen').then(l => call ? lock = l : l.release()).catch(() => {});
  const mine = engine = new CallEngine(key, {
    state(s) { if (engine !== mine) return; Face.setState(s); $('stateText').textContent = mine.muted && s === 'listening' ? '마이크 꺼짐' : LABEL[s]; $('mic').classList.toggle('on', s === 'listening' && !mine.muted); for (const b of ['help', 'mean', 'slow']) $(b).disabled = s === 'connecting' || s === 'stuck'; if (s === 'speaking' && quiet.step === 0) showHint(null); if (s === 'listening') { $('retry').hidden = true; if (!quiet.bye && $('more').hidden) note(''); } },
    text: (who, t) => engine === mine && addText(who, t),
    turn() { fresh = true; save(call); },
    interrupt() { fresh = true; },
    lostContext() { mine.say(`[The connection was reset. Continue the same situation from here, without greeting again. Recent lines: ${JSON.stringify(call.turns.slice(-6).map(t => t.who + ': ' + t.text))}]`); },
    error(why, raw) { if (engine === mine) { note(WHY[why] + (why === 'model' && raw ? ` (${raw.slice(0, 120)})` : '')); $('retry').hidden = why === 'key' || why === 'model'; } }
  });
  mine.start({ system: P.system(topic, call.level, call.minutes, l, practice), opening: P.OPENING, wait: +$('wait').value, code: P.LANGS[l].code }).catch(e => {
    if (engine !== mine) return; mine.stop(); Face.setState('stuck'); $('stateText').textContent = LABEL.stuck;
    note(e?.name === 'NotAllowedError' ? '마이크 권한이 필요해요. 주소창 왼쪽 아이콘을 눌러 마이크를 허용한 뒤, 끊고 다시 시작해 주세요.' : e?.name === 'NotFoundError' ? '마이크를 찾지 못했어요.' : '소리를 열지 못했어요. 크롬 최신 버전에서 다시 시작해 주세요.');
  });
  Face.listenTo(mine.meter);
}
function save(c) { if (!c?.turns.some(t => t.who === 'me')) return; c.seconds = c === call ? secs() : c.seconds; store.set('records', [c, ...store.get('records', []).filter(r => r.id !== c.id)].slice(0, 40)); }
function hangUp() {
  const c = call; save(c); clearInterval(clock); engine?.stop(); engine = null; Face.listenTo(null); Face.setState('idle'); Face.setEmotion('neutral'); camOff(); lock?.release().catch(() => {}); lock = null; call = null;
  c?.turns.some(t => t.who === 'me') ? review(c) : home();
}
function mute(on) { if (engine) engine.muted = on; $('mic').classList.toggle('off', on); $('mic').classList.toggle('on', !on && engine?.state === 'listening'); $('slash').setAttribute('visibility', on ? 'visible' : 'hidden'); $('mic').setAttribute('aria-label', on ? '마이크 켜기' : '마이크 끄기'); if (engine?.state === 'listening') $('stateText').textContent = on ? '마이크 꺼짐' : LABEL.listening; }
const camOff = () => { cam?.getTracks().forEach(t => t.stop()); cam = null; $('self').srcObject = null; $('self').hidden = true; $('cam').setAttribute('aria-pressed', false); };
$('cam').onclick = async () => { if (cam) return camOff(); try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 320 } }); if (!call) return s.getTracks().forEach(t => t.stop()); cam = s; $('self').srcObject = s; $('self').hidden = false; $('cam').setAttribute('aria-pressed', true); } catch { note('카메라를 켜지 못했어요. 통화는 그대로 할 수 있어요.'); } };
$('mic').onclick = () => engine && mute(!engine.muted);
for (const b of ['help', 'mean', 'slow']) $(b).onclick = () => { fresh = true; if (engine?.say(P.asks(call.lang)[b]) && b === 'help' && call) { call.helped++; quiet.step = 0; } };
$('retry').onclick = () => { note(''); $('retry').hidden = true; engine?.retry(); };
$('cap').onclick = () => { const off = !$('capBox').hidden; $('capBox').hidden = off; $('cap').textContent = off ? '자막 켜기' : '자막 끄기'; $('cap').setAttribute('aria-pressed', !off); };
$('end').onclick = hangUp;

/* ---------- 교정 ---------- */
let seen = null;
const str = v => typeof v === 'string' ? v.trim() : '';
const list = (v, n, keys) => (Array.isArray(v) ? v : []).slice(0, n).map(o => Object.fromEntries(keys.map(k => [k, str(o?.[k])]))).filter(o => o[keys[0]] && o[keys[1]]);
const read = t => speak(t, P.isJa(t) ? 'ja-JP' : 'en-US');
// 앱이 직접 센 사실만 적는다.
function facts(c) {
  const n = c.turns.filter(t => t.who === 'me' && (c.lang === 'ja' ? P.isJa(t.text) : /[a-z]{2}/i.test(t.text))).length, s = c.seconds;
  return el('p', 'facts', `통화 ${s >= 60 ? (s / 60 | 0) + '분 ' : ''}${s % 60}초, ${P.LANGS[c.lang || 'en'].name}로 ${n}번 말했어요.`);
}
// 연습한 문장 가운데 통화에서 쓴 것
function practised(c, f) {
  if (!c.practice?.length) return [];
  const mine = c.turns.filter(t => t.who === 'me').flatMap(t => t.text.split(/[.!?。！？]/)).map(P.plain).filter(Boolean);
  const u = el('ul', 'goals'); c.practice.forEach((p, i) => {
    const ok = f?.used?.includes(i) || P.reallySaid(p.en, c.turns) || mine.some(m => alike(m, P.plain(p.en)) >= .8);
    const li = el('li', ok ? 'done' : ''), d = el('div'); d.append(el('b', '', p.en), yomiOf(p.en), el('small', '', p.ko)); li.append(d, el('span', '', ok ? '통화에서 썼어요' : '다음에 써 봐요')); u.append(li);
  });
  return [el('h2', '', '연습한 문장'), u];
}
async function review(c) {
  seen = c; show('review'); $('rTitle').textContent = c.topic; $('rSum').textContent = c.feedback?.summary || '방금 나눈 대화를 정리하고 있어요.';
  $('turns').replaceChildren(...c.turns.map(t => el('p', t.who, (t.who === 'me' ? '나: ' : '로빈: ') + t.text)));
  if (c.lang === 'ja') [...$('turns').children].forEach((p, i) => p.append(yomiOf(c.turns[i].text)));
  $('fbBody').replaceChildren(facts(c)); $('next').textContent = '한 번 더 통화하기'; $('next').onclick = () => begin(c.topic, c.lang || 'en'); $('drillNext').onclick = () => practise(c.topic, c.lang || 'en');
  if (!c.feedback) try {
    const r = await askJson(key, P.review(c));
    c.feedback = { summary: str(r.summary) || '수고했어요.', good: list(r.good, 3, ['said', 'why']).filter(x => P.reallySaid(x.said, c.turns)), used: (Array.isArray(r.practisedUsed) ? r.practisedUsed : []).filter(x => c.practice?.[x?.n] && P.reallySaid(str(x.said), c.turns)).map(x => x.n), goalsDone: (Array.isArray(r.goalsDone) ? r.goalsDone : []).filter(n => Number.isInteger(n) && c.goals?.[n]), corrections: list(r.corrections, 3, ['said', 'better', 'why']).filter(x => P.reallySaid(x.said, c.turns)), expressions: list((Array.isArray(r.expressions) ? r.expressions : []).map(x => ({ en: x?.phrase ?? x?.en, ko: x?.ko })), 5, ['en', 'ko']), nextTopic: P.find(str(r.nextTopic)) ? str(r.nextTopic) : '' }; save(c);
  } catch (e) {
    if (seen !== c) return; $('rSum').textContent = e.message === 'limit' ? '오늘의 무료 교정 한도에 닿았어요. 대화는 저장했으니 내일 지난 통화에서 열어 보세요.' : '정리를 가져오지 못했어요. 대화는 저장되어 있어요.';
    const b = el('button', 'primary', '다시 정리하기'); b.style.marginTop = '20px'; b.onclick = () => review(c); $('fbBody').append(...practised(c), b); return;
  }
  if (seen !== c) return;
  const f = c.feedback, box = $('fbBody'); $('rSum').textContent = f.summary; box.replaceChildren(facts(c));
  if (c.goals?.length && f.goalsDone) { const u = el('ul', 'goals'); c.goals.forEach((g, i) => { const ok = f.goalsDone.includes(i), li = el('li', ok ? 'done' : '', g); li.append(el('span', '', ok ? '해냈어요' : '다음에 해 봐요')); u.append(li); }); box.append(el('h2', '', '오늘의 목표'), u); }
  box.append(...practised(c, f));
  if (f.good?.length) { box.append(el('h2', '', '오늘 해낸 말')); for (const x of f.good) { const d = el('div', 'fix'); d.append(el('p', 'better', x.said), yomiOf(x.said), el('p', '', x.why)); box.append(d); } }
  box.append(el('h2', '', '다음에는 이렇게 말해 보세요'));
  if (!f.corrections.length) box.append(el('p', '', '꼭 고칠 문장은 없었어요.'));
  for (const x of f.corrections) { const d = el('div', 'fix'); d.append(el('p', 'said', x.said), el('p', 'better', x.better), yomiOf(x.better), el('p', '', x.why)); const b = el('button', 'link', '들어 보기'); b.onclick = () => read(x.better); d.append(b); box.append(d); }
  if (f.expressions.length) { const u = el('div', 'exp'); for (const x of f.expressions) { const b = el('button'); b.append(el('b', '', x.en), el('span', '', x.ko), yomiOf(x.en)); b.onclick = () => read(x.en); u.append(b); } box.append(el('h2', '', '새 표현, 눌러서 들어 보세요'), u); }
  if (f.nextTopic) { $('next').textContent = '다음 통화: ' + f.nextTopic; $('next').onclick = () => begin(f.nextTopic, c.lang || 'en'); $('drillNext').onclick = () => practise(f.nextTopic, c.lang || 'en'); }
}
$('toHome').onclick = () => home();

/* ---------- 첫 화면 ---------- */
const levelKey = l => l === 'en' ? 'level' : 'level.' + l;
const LEVELS = { en: ['아주 쉽게', '보통', '어렵게'], ja: ['처음 배워요', '조금 알아요', '일상 대화가 돼요'] };
function drawLang() {
  for (const b of $('langs').children) b.setAttribute('aria-pressed', b.dataset.l === lang);
  $('hTitle').textContent = `로빈과 ${P.LANGS[lang].name}로 통화하기`; $('levelName').textContent = lang === 'ja' ? '일본어 수준' : '난이도';
  [...$('level').options].forEach((o, i) => o.textContent = LEVELS[lang][i]); $('level').value = store.get(levelKey(lang), 'easy'); if (!$('level').value) $('level').selectedIndex = 0;
  $('yomiBox').hidden = lang !== 'ja'; $('levelBox').className = lang === 'ja' ? '' : 'wide'; warm();
}
for (const b of $('langs').children) b.onclick = () => { lang = b.dataset.l; store.set('lang', lang); drawLang(); };
$('level').onchange = () => store.set(levelKey(lang), $('level').value);
let topic = store.get('topic', ''); if (topic !== P.FREE && !P.find(topic)) topic = P.TOPICS[0][1][0];
function drawTopics() {
  const typed = $('custom').value.trim();
  $('topics').replaceChildren(...[['', [P.FREE]], ...P.TOPICS].map(([g, items]) => { const d = el('div', 'group'), c = el('div', 'chips'); if (g) d.append(el('p', '', g));
    c.append(...items.map(t => { const b = el('button', '', t); b.setAttribute('aria-pressed', !typed && t === topic); b.onclick = () => { topic = t; $('custom').value = ''; store.set('topic', t); drawTopics(); }; return b; })); d.append(c); if (!typed && items.includes(topic)) { const gs = P.goalsFor(topic, +$('minutes').value); if (gs.length) d.append(el('p', 'aim', '목표: ' + gs.join(', '))); } return d; }));
}
function home() {
  if (!key) return setup();
  seen = null; show('home'); Face.setState('idle'); drawTopics(); const rs = store.get('records', []); $('logBox').hidden = !rs.length;
  $('log').replaceChildren(...rs.slice(0, 10).map(r => { const li = el('li'), b = el('button'), d = new Date(r.startedAt); b.append(el('span', '', (r.lang === 'ja' ? '일본어: ' : '') + r.topic), el('span', '', `${d.getMonth() + 1}월 ${d.getDate()}일, ${Math.max(1, Math.round(r.seconds / 60))}분`)); b.onclick = () => review(r); li.append(b); return li; }));
}
for (const i of ['yomi', 'wait', 'minutes']) { $(i).value = store.get(i, $(i).value); if (!$(i).value) $(i).selectedIndex = 0; $(i).onchange = () => store.set(i, $(i).value); }
$('custom').oninput = drawTopics; $('minutes').addEventListener('change', drawTopics); $('yomi').addEventListener('change', warm); drawLang();
$('start').onclick = () => begin($('custom').value.trim() || topic);
$('drill').onclick = () => practise($('custom').value.trim() || topic);
addEventListener('pagehide', () => call && save(call));
document.addEventListener('visibilitychange', () => { if (!document.hidden && call) { engine?.ctx?.resume(); navigator.wakeLock?.request('screen').then(l => lock = l).catch(() => {}); } });
Face.mount($('homeFace')); home();
