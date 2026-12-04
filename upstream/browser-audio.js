// Extracted from hey8v0/ST-iPhonie @ e38c1b4d79f8b1a33cccd978aa31bc18c3823f17. See NOTICE.
// Modified: visual-novel mouth tracking and phone/emotion DSP removed; Web Audio playback retained.
import {unpacked,audioKind,mp3FromFrame,undecodable} from './audio-bytes.js';
const stopped = () => new DOMException('已停止','AbortError');
const volumeValue = v => { const n=Number(v); if(!Number.isFinite(n))throw Error('音量无效'); return Math.max(0,Math.min(1,n)); };
export class BrowserAudio {
 constructor() {
  this.context = null;
  this.analyser = null;
  this.gain = null;
  this.source = null;
  this.finish = null;
  this.volume = 1;
  this.playEpoch = 0;
  this.pausedByUser = false;
  this.decoded = new Map();
  this.decodeBytes = 0;
 }
 unlock() {
  this.pausedByUser=false;
  this.context ??= new AudioContext();
  if (!this.analyser) {
   this.gain = this.context.createGain();
   this.gain.gain.value = this.volume;
   this.analyser = this.context.createAnalyser();
   this.analyser.fftSize = 128;
   this.analyser.smoothingTimeConstant = .72;
   // A finer one for the 视觉小说 models' lips (the vowels need more than the wave's five bars).
   this.lips = this.context.createAnalyser();
   this.lips.fftSize = 1024;
   this.lips.smoothingTimeConstant = .45;
   this.gain.connect(this.lips);
   this.lips.connect(this.analyser);
   this.analyser.connect(this.context.destination);
  }
  return this.context.resume();
 }
 /** Decode ahead without resuming the audio device or playing any sound. Bounded PCM cache. */
 async warm(blob) {
  this.context ??= new AudioContext();
  const ctx = this.context;
  let entry = this.decoded.get(blob);
  if (entry) return entry.job;
  entry = {bytes: 0, job: null};
  // decodeAudioData takes the bytes away, so each try gets its own copy; a refused MP3 is tried again from its first whole frame.
  entry.job = blob.arrayBuffer().then(async raw => {
   let bytes = new Uint8Array(raw);
   bytes = await unpacked(bytes) || bytes;
   try { return await ctx.decodeAudioData(bytes.slice().buffer); }
   catch (error) {
    const cut = audioKind(bytes) === 'mp3' ? mp3FromFrame(bytes) : null;
    if (cut) try { return await ctx.decodeAudioData(cut.slice().buffer); } catch { /* said below */ }
    throw Object.assign(Error(undecodable(bytes)), {code: 'UNDECODABLE', cause: error});
   }
  }).then(buffer => {
   if (ctx !== this.context || this.decoded.get(blob) !== entry) return buffer;
   entry.bytes = (buffer.length || 0) * (buffer.numberOfChannels || 1) * 4;
   this.decodeBytes += entry.bytes;
   while (this.decodeBytes > 32 * 1024 * 1024 || this.decoded.size > 24) {
    const [old, row] = this.decoded.entries().next().value;
    this.decoded.delete(old); this.decodeBytes -= row.bytes;
   }
   return buffer;
  }).catch(error => { if (this.decoded.get(blob) === entry) this.decoded.delete(blob); throw error; });
  this.decoded.set(blob, entry);
  return entry.job;
 }
 setVolume(value) {
  this.volume = volumeValue(value);
  if (this.gain) {
   const parameter = this.gain.gain;
   if (parameter.setTargetAtTime) parameter.setTargetAtTime(this.volume, this.context.currentTime, .015);
   else parameter.value = this.volume;
  }
  return this.volume;
 }
 getVolume() { return this.volume; }
 /** effect: 'phone' | 'inner' | '' (core/voice-fx.js), put between the line and the volume. */
 async play(blob, signal = new AbortController().signal, { effect = '' } = {}) {
  signal.throwIfAborted();
  const ctx = this.context;
  if (!ctx || ctx.state !== 'running') throw Error('请再点一次播放，允许浏览器开启声音');
  this.stop();
  const epoch = this.playEpoch;
  const check = () => {
   signal.throwIfAborted();
   if (epoch !== this.playEpoch || ctx !== this.context) throw stopped();
  };
  let buffer;
  try {
   buffer = await this.warm(blob);
  } catch (error) {
   check();
   throw error?.code === 'UNDECODABLE' ? error : Error('浏览器无法播放此音频格式，请在引擎配置改选 MP3 或 WAV');
  }
  check();
  if(ctx.state!=='running'&&!this.pausedByUser){let timer;try{await Promise.race([ctx.resume(),new Promise(resolve=>{timer=setTimeout(resolve,2000);})]);}catch{}finally{clearTimeout(timer);}check();if(ctx.state!=='running')throw Error('音频设备已暂停或被系统打断，请回到页面再点一次播放');}
  return new Promise((resolve, reject) => {
   const source = ctx.createBufferSource(), fx = null;
   let settled = false;
   const finish = error => {
    if (settled) return;
    settled = true;
    signal.removeEventListener('abort', abort);
    source.onended = null;
    try { source.disconnect(); } catch {}
    // An echo rings on a little after the line; stopped, it stops with it.
    if (fx) { if (error) fx.dispose(); else setTimeout(() => fx.dispose(), fx.tail * 1000 + 200); }
    if (this.source === source) this.source = null;
    if (this.finish === finish) this.finish = null;
    if (error) reject(error); else resolve();
   };
   const abort = () => {
    source.onended = null;
    try { source.stop(); } catch {}
    finish(stopped());
   };
   try {
    source.buffer = buffer;
    source.connect(fx ? fx.input : this.gain);
    this.source = source;
    this.finish = finish;
    source.onended = () => finish();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort(); else source.start();
   } catch (error) { finish(error); }
  });
 }
 /** How loud the voice is now, 0–1: the last 21 ms of sound in decibels against the loudest of late, so the line's
  *  loudest syllables fill the wave and one 26 dB quieter leaves it empty, whether the voice or the volume is loud or
  *  quiet. It rises in a hundredth of a second or two and falls in a few, like a meter. 0 before anything played. */
 loudness(now = performance.now()) {
  if (!this.analyser || !this.lips) return 0;
  const m = this.meter ??= { at: now, level: 0, peak: -30, wave: new Float32Array(this.lips.fftSize), trail: [] };
  // Several waves read it in one frame (the floating ball, the story's wave, the phone): the first reading counts.
  if (m.trail.length && now - m.at < 8) return m.level;
  this.lips.getFloatTimeDomainData(m.wave);
  let sum = 0;
  for (const v of m.wave) sum += v * v;
  const db = 10 * Math.log10(sum / m.wave.length + 1e-10), dt = Math.min(.1, Math.max(0, now - m.at) / 1000);
  // The loudest of late sinks 4 dB a second once the voice drops, never below −42 dB, so a pause stays a pause.
  m.peak = Math.max(db, -42, m.peak - 4 * dt);
  const target = db < -66 ? 0 : Math.min(1, Math.max(0, (db - m.peak + 26) / 26));
  m.level += (target - m.level) * (1 - Math.exp(-dt / (target > m.level ? .018 : .07)));
  m.at = now;
  m.trail.push([now, m.level]);
  while (m.trail.length > 2 && now - m.trail[1][0] > 100) m.trail.shift();
  return m.level;
 }
 /** The wave's five bars, 0–1, from how loud the voice is: the middle bar is the voice now, the bars beside it what it
  *  was 35 and 70 ms before, so each syllable runs out from the middle. [] before anything played. */
 levels(now = performance.now()) {
  if (!this.analyser || !this.lips) return [];
  this.loudness(now);
  const trail = this.meter.trail;
  const then = ago => { for (let i = trail.length - 1; i > 0; i--) if (now - trail[i][0] >= ago) return trail[i][1]; return trail[0][1]; };
  return [.74, .9, 1, .9, .74].map((gain, i) => gain * then(Math.abs(i - 2) * 35));
 }
 pause() { this.pausedByUser=true;return this.context?.suspend(); }
 resume() { this.pausedByUser=false;return this.context?.resume(); }
 stop() {
  this.playEpoch++;
  if (this.source) {
   this.source.onended = null;
   try { this.source.stop(); } catch {}
  }
  this.finish?.(stopped());
 }
 close() {
  this.stop();
  const context = this.context;
  this.gain?.disconnect();
  this.analyser?.disconnect();
  this.context = this.analyser = this.gain = this.lips = this.meter = null;
  this.decoded.clear(); this.decodeBytes = 0;
  return context?.close();
 }
}
