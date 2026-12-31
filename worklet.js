// 마이크 소리를 16kHz, 16비트 조각(40ms)으로 바꿔 보낸다.
class MicIn extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(640); this.i = 0; }
  process(inputs) {
    const ch = inputs[0][0]; if (!ch) return true;
    for (const v of ch) {
      this.sum += v; this.n++; this.pos++;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        const s = Math.max(-1, Math.min(1, this.sum / this.n)); this.sum = this.n = 0;
        this.out[this.i++] = s < 0 ? s * 32768 : s * 32767;
        if (this.i === 640) { this.port.postMessage(this.out.buffer, [this.out.buffer]); this.out = new Int16Array(640); this.i = 0; }
      }
    }
    return true;
  }
}
registerProcessor('mic-in', MicIn);
