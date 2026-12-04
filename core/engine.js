import {policy} from './settings.js';
import {buildRequest,fingerprint,VoiceError} from './request.js';
import {fetchAudio,abortError,raceAbort} from './transport.js';
import {sha256Hex} from '../upstream/hash.js';
// One admission gate for clicks, whole replies, pre-generation and lookahead. Never auto-retry.
export class VoiceEngine{
 constructor({settings,key,cache,sink,fetcher=globalThis.fetch,notice=()=>{},storage=null,scope='local',transport=fetchAudio,cacheWaitMs=2000}){Object.assign(this,{settings,key,cache,sink,fetcher,notice,transport,storage,cacheWaitMs});this.lockKey='iphoniaVoiceLite.uncertain.'+scope;this.inflight=new Map();this.uncertain=new Set();this.epoch=0;this.prepareEpoch=0;this.controller=new AbortController();this.prepareController=new AbortController();try{this.uncertain=new Set(JSON.parse(storage?.getItem(this.lockKey)||'[]'));}catch{}}
 remember(){try{this.storage?.setItem(this.lockKey,JSON.stringify([...this.uncertain].slice(-500)));}catch{this.notice('失败保护只保留在当前会话；请勿刷新后自动重复生成');}}
 acknowledge(){this.uncertain.clear();this.remember();}
 stop({all=false}={}){this.epoch++;this.controller.abort(abortError());this.controller=new AbortController();this.sink.stop();if(all)this.abortPrepare();}
 abortPrepare(){this.prepareEpoch++;this.prepareController.abort(abortError());this.prepareController=new AbortController();if(typeof this.cache.epoch==='number')this.cache.epoch++;}
 ticket(valid=()=>true,{prepare=false}={}){return prepare?{epoch:this.prepareEpoch,signal:this.prepareController.signal,valid,kind:'prepare'}:{epoch:this.epoch,signal:this.controller.signal,valid,kind:'play'};}
 check(t){const epoch=t.kind==='prepare'?this.prepareEpoch:this.epoch;if(t.signal.aborted||t.epoch!==epoch||!t.valid())throw abortError();}
 async cacheWork(work,t){let timer;try{return await raceAbort(Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('cache timeout')),this.cacheWaitMs);})]),t.signal);}finally{clearTimeout(timer);}}
 async make(line,t=this.ticket()){
  this.check(t);if(!policy(this.settings(),line).allowed)return null;
  const request=buildRequest(this.settings(),line),key=await sha256Hex(fingerprint(request));this.check(t);
  if(!policy(this.settings(),line).allowed)return null;
  const cached=this.settings().cache?await this.cacheWork(()=>this.cache.get(key),t).catch(()=>null):null;this.check(t);
  if(!policy(this.settings(),line).allowed)return null;if(cached)return cached;
  if(this.uncertain.has(key))throw new VoiceError('UNCERTAIN_LOCK','这句曾发生结果未知的请求，已阻止再次扣费；查看 Fish 记录后手动解除失败保护');
  if(this.inflight.has(key))return this.inflight.get(key).promise;
  const apiKey=this.key();if(!apiKey)throw new VoiceError('KEY','请先填写 API Key（不会发送请求）');
  this.check(t);if(!policy(this.settings(),line).allowed)return null;
  // A captured request cannot outlive config changes: UI must stop() before changing settings.
  const entry={promise:null};
  const job=Promise.resolve().then(async()=>{
   let sent=false;
   try{
    const blob=await this.transport(request,apiKey,{signal:t.signal,fetcher:this.fetcher,timeoutMs:this.settings().timeoutMs,onSent:()=>{sent=true;}});
    this.check(t);if(!policy(this.settings(),line).allowed)return null;
    if(this.settings().cache){try{await this.cacheWork(()=>this.cache.put(key,blob),t);}catch{this.notice('缓存保存失败，仍可播放');}}
    this.check(t);if(!policy(this.settings(),line).allowed)return null;return blob;
   }catch(e){if(e.unknown||(sent&&(t.signal.aborted||e.name==='AbortError'))){this.uncertain.add(key);this.remember();}throw e;}
   finally{if(this.inflight.get(key)===entry)this.inflight.delete(key);}
  });entry.promise=job;this.inflight.set(key,entry);return job;
 }
 async run(lines,{play=true,valid=()=>true,prefetch=false,onLine=()=>{},prepare=!play}={}){
  if(play)prepare=false;
  if(prepare){this.prepareEpoch++;this.prepareController.abort(abortError());this.prepareController=new AbortController();}
  const t=this.ticket(valid,{prepare});let ahead=null,count=0,skipped=0;
  try{
  if(play){await this.sink.unlock();this.check(t);}
  for(let i=0;i<lines.length;i++){
   this.check(t);if(!policy(this.settings(),lines[i]).allowed){skipped++;continue;}
   // Capture both success and failure. A failed prefetch is surfaced, NEVER remade here.
   const prepared=ahead?.index===i?await ahead.result:null;ahead=null;
   if(prepared?.error)throw prepared.error;
   onLine(i,'generating',lines[i]);
   const blob=prepared?prepared.blob:await this.make(lines[i],t);this.check(t);if(!blob)continue;
   if(play&&prefetch&&i+1<lines.length){const n=i+1;ahead={index:n,result:this.make(lines[n],t).then(blob=>({blob}),error=>({error}))};}
   if(play){if(!policy(this.settings(),lines[i]).allowed){skipped++;continue;}onLine(i,'playing',lines[i]);await this.sink.play(blob,t.signal);this.check(t);onLine(i,'played',lines[i]);}
   else {onLine(i,'ready',lines[i]);}
   count++;
  }
  return {count,skipped};
  }catch(error){if(t.kind==='prepare'){if(t.epoch===this.prepareEpoch)this.abortPrepare();}else if(t.epoch===this.epoch)this.stop();throw error;}
 }
 async close(){this.stop({all:true});await Promise.allSettled([Promise.resolve().then(()=>this.sink.close?.()),Promise.resolve().then(()=>this.cache.close?.())]);}
}
