// CallEngine: Gemini Live API와 음성을 주고받는다. 화면과 얼굴은 콜백으로만 안다.
const HOST = 'generativelanguage.googleapis.com';
// 앞의 모델을 쓸 수 없거나 한도에 닿으면 다음 모델로 바꾼다. 모두 무료 등급이 있다.
export const LIVE_MODELS = ['gemini-4-live', 'gemini-live-1'];
export const TEXT_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'];

const b64 = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = t => { const s = atob(t), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Int16Array(a.buffer, 0, a.length >> 1); };
const reasonOf = e => { const r = (e.reason || '').toLowerCase();
  if (/api key|api_key|unauthenticated|permission|denied/.test(r)) return 'key';
  if (/quota|exhaust|rate|limit|billing|credit/.test(r)) return 'limit';
  if (/not found|not supported|unsupported|invalid model/.test(r)) return 'model';
  return 'net'; };

export class CallEngine {
  constructor(key, on) { Object.assign(this, { key, on, model: 0, handle: null, live: false, muted: false, sources: new Set(), playAt: 0, tries: 0, state: '', floor: .01, loud: 0, heardAt: 0 }); }

  // 사용자가 누른 순간에 불러야 소리와 마이크가 열린다.
  async start({ system, opening, wait, code = 'en-US' }) {
    Object.assign(this, { system, opening, wait, code, live: true });
    this.ctx = new AudioContext(); this.ctx.resume();
    this.out = this.ctx.createGain(); this.meter = this.ctx.createAnalyser(); this.meter.fftSize = 1024; this.meter.smoothingTimeConstant = .35;
    this.out.connect(this.meter); this.meter.connect(this.ctx.destination);
    this.set('connecting');
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (!this.live) { mic.getTracks().forEach(t => t.stop()); return; }
    this.mic = mic;
    await this.ctx.audioWorklet.addModule('worklet.js');
    if (!this.live) return;
    this.node = new AudioWorkletNode(this.ctx, 'mic-in', { numberOfOutputs: 0 });
    this.node.port.onmessage = e => { this.hear(e.data); this.send(e.data); };
    this.ctx.createMediaStreamSource(mic).connect(this.node);
    this.connect();
  }

  connect() {
    this.ready = false; this.set('connecting');
    const base = window.__LIVE_URL__ || `wss://${HOST}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`;
    const ws = this.ws = new WebSocket(`${base}?key=${encodeURIComponent(this.key)}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: 'models/' + LIVE_MODELS[this.model],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }, languageCode: this.code } },
      systemInstruction: { parts: [{ text: this.system }] },
      inputAudioTranscription: {}, outputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: this.wait } },
      // 매번 앞 대화를 다시 읽으므로, 짧게 유지해 분당 무료 한도 안에 머문다.
      contextWindowCompression: { triggerTokens: 12000, slidingWindow: { targetTokens: 6000 } },
      sessionResumption: this.handle ? { handle: this.handle } : {}
    } }));
    ws.onmessage = e => { if (ws === this.ws) this.read(JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data))); };
    ws.onclose = e => { if (ws === this.ws && this.live) this.lost(e); };
  }

  read(m) {
    if (m.setupComplete) {
      this.ready = true; this.set('listening');
      if (!this.greeted) { this.greeted = true; this.say(this.opening); }
      else if (!this.handle) this.on.lostContext?.();
    }
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) this.handle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway) { this.leaving = true; }
    const c = m.serverContent; if (!c) return;
    if (c.interrupted) { this.hush(); this.on.interrupt?.(); this.set('listening'); }
    if (c.inputTranscription?.text) { this.tries = 0; this.on.text('me', c.inputTranscription.text); }
    if (c.outputTranscription?.text) { this.tries = 0; this.on.text('tutor', c.outputTranscription.text); }
    for (const p of c.modelTurn?.parts || []) if (p.inlineData?.data) this.play(unb64(p.inlineData.data));
    if (c.turnComplete) { this.on.turn?.(); if (!this.sources.size) this.set('listening'); if (this.leaving) { this.leaving = false; this.reconnect(); } }
  }

  play(pcm) {
    if (!pcm.length) return;
    const buf = this.ctx.createBuffer(1, pcm.length, 24000), d = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] / 32768;
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(this.out);
    this.playAt = Math.max(this.playAt, this.ctx.currentTime + .06); s.start(this.playAt); this.playAt += buf.duration;
    this.sources.add(s); this.set('speaking');
    s.onended = () => { this.sources.delete(s); if (!this.sources.size && this.live && this.state === 'speaking') this.set('listening'); };
  }
  // 마이크에 말소리가 들어온 때를 기록한다. 주변 소음에 맞춰 기준이 움직인다.
  hear(buf) {
    const a = new Int16Array(buf); let s = 0; for (const v of a) s += v * v; const rms = Math.sqrt(s / a.length) / 32768;
    this.floor = Math.min(.05, rms < this.floor ? rms : this.floor * 1.004 + 1e-6);
    this.loud = !this.muted && rms > Math.max(.012, this.floor * 3) ? this.loud + 1 : 0;
    if (this.loud >= 4) this.heardAt = Date.now();
  }
  hush() { for (const s of this.sources) { s.onended = null; s.stop(); } this.sources.clear(); this.playAt = 0; }
  send(buf) { if (this.ready && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(this.muted ? new ArrayBuffer(buf.byteLength) : buf), mimeType: 'audio/pcm;rate=16000' } } })); }
  say(text) { if (!this.ready || this.ws?.readyState !== 1) return false; this.hush(); this.ws.send(JSON.stringify({ realtimeInput: { text } })); this.set('thinking'); return true; }
  set(s) { if (s !== this.state) { this.state = s; this.on.state(s); } }

  reconnect() { const old = this.ws; this.ws = null; old?.close(); this.connect(); }
  lost(e) {
    this.ready = false; let why = reasonOf(e);
    if ((why === 'model' || why === 'limit') && this.model < LIVE_MODELS.length - 1) { this.model++; this.handle = null; this.connect(); return; }
    if (why === 'net' && this.tries++ < 3) { this.set('connecting'); setTimeout(() => this.live && this.connect(), 700 * this.tries); return; }
    this.hush(); this.set('stuck'); this.on.error(why, e.reason);
  }
  retry() { this.tries = 0; this.model = 0; this.handle = null; this.connect(); }
  stop() {
    this.live = this.ready = false; this.hush(); const w = this.ws; this.ws = null; try { w?.close(1000); } catch {}
    this.mic?.getTracks().forEach(t => t.stop()); this.node?.disconnect(); this.ctx?.close().catch(() => {});
  }
}

const rest = () => window.__REST_URL__ || `https://${HOST}/v1beta`;
export async function checkKey(key) {
  const r = await fetch(`${rest()}/models?pageSize=1`, { headers: { 'x-goog-api-key': key } });
  return r.ok ? 'ok' : r.status === 429 ? 'limit' : 'key';
}
export async function askJson(key, prompt) {
  let last = 'net';
  for (const m of TEXT_MODELS) {
    let r; try { r = await fetch(`${rest()}/models/${m}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }) }); } catch { continue; }
    if (!r.ok) { last = r.status === 429 ? 'limit' : 'net'; continue; }
    const t = ((await r.json()).candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
    try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { last = 'net'; }
  }
  throw new Error(last);
}
