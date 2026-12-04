import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserAudio} from '../upstream/browser-audio.js';
class FakeAudioContext{
 constructor(){this.state='suspended';this.currentTime=0;this.decoded=0;this.stopped=0;}
 createGain(){return {gain:{value:1},connect(){},disconnect(){}};}
 createAnalyser(){return {connect(){},disconnect(){},getFloatTimeDomainData(){}};}
 async resume(){this.state='running';}async suspend(){this.state='suspended';}async close(){this.state='closed';}
 async decodeAudioData(){this.decoded++;return {length:100,numberOfChannels:1};}
 createBufferSource(){const ctx=this;return {connect(){},disconnect(){},start(){if(!ctx.hold)queueMicrotask(()=>this.onended?.());},stop(){ctx.stopped++;}};}
}
globalThis.AudioContext=FakeAudioContext;
const blob=()=>new Blob([new Uint8Array([73,68,51,0,0,0,0,0,0,0,0])],{type:'audio/mpeg'});
async function until(fn){for(let i=0;i<1000;i++){if(fn())return;await new Promise(r=>setImmediate(r));}throw Error('audio mock not ready');}
test('抽取WebAudio实际播放路径（模拟设备）',async()=>{const a=new BrowserAudio();await a.unlock();await a.play(blob());assert.equal(a.context.decoded,1);assert.equal(a.source,null);await a.close();});
test('抽取PCM缓存相同Blob只解码一次',async()=>{const a=new BrowserAudio();await a.unlock();const b=blob();await a.play(b);await a.play(b);assert.equal(a.context.decoded,1);await a.close();});
test('播放前需要用户手势unlock',async()=>{const a=new BrowserAudio();await assert.rejects(a.play(blob()),/开启声音/);await a.close();});
test('停止立即停止已有source并拒绝播放Promise',async()=>{const a=new BrowserAudio();await a.unlock();const c=a.context;c.hold=true;const job=a.play(blob());await until(()=>a.source);a.stop();await assert.rejects(job,e=>e.name==='AbortError');assert.equal(c.stopped,1);await a.close();});
test('AbortSignal取消播放',async()=>{const a=new BrowserAudio();await a.unlock();a.context.hold=true;const c=new AbortController(),job=a.play(blob(),c.signal);await until(()=>a.source);c.abort();await assert.rejects(job,e=>e.name==='AbortError');await a.close();});
test('close释放AudioContext和PCM引用',async()=>{const a=new BrowserAudio();await a.unlock();await a.play(blob());const c=a.context;await a.close();assert.equal(c.state,'closed');assert.equal(a.context,null);assert.equal(a.decoded.size,0);assert.equal(a.decodeBytes,0);});
test('解码失败不假装已播放',async()=>{const a=new BrowserAudio();await a.unlock();a.context.decodeAudioData=async()=>{throw Error('unsupported');};await assert.rejects(a.play(blob()),e=>e.code==='UNDECODABLE');await a.close();});
test('无Blob URL创建：播放后无需残留URL撤销',async()=>{const old=URL.createObjectURL;let created=0;URL.createObjectURL=()=>{created++;throw Error('should not use');};try{const a=new BrowserAudio();await a.unlock();await a.play(blob());await a.close();assert.equal(created,0);}finally{URL.createObjectURL=old;}});
