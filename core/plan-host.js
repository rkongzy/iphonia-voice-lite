// Orchestrates 回复后单独配音: settle, ask the host model, insert tags, write the message.
import {askHost,insertVoiced,PLAN_FORMAT,planLength,voicePlanBody,voicePlanRequest} from './voice-plan.js';

export function createPlanHost(options={}){
 const asFn=value=>typeof value==='function'?value:()=>value;
 const wanted=()=>asFn(options.wanted)()===true;
 const wait=ms=>(options.wait||(n=>new Promise(r=>setTimeout(r,n))))(ms);
 const delay=options.delay??80,checks=options.checks??6,retries=options.retries??6;
 const format=options.format||PLAN_FORMAT;
 let seq=0,job=null;const done=new Set();const pending=new Map();
 const keyOf=snap=>String(snap.id)+'\0'+String(snap.raw);
 function cancel(){seq++;if(job){job.controller.abort();job=null;}}
 function reset(){cancel();done.clear();pending.clear();}
 function touched(id){
  if(!job)return 'idle';
  if(id!=null&&Number.isInteger(Number(id))&&Number(id)!==job.id)return 'other';
  if(job.snap.valid())return 'keep';
  const now=options.snapshot(job.id);
  if(job.writtenText&&now&&now.raw===job.writtenText)return 'keep';
  cancel();
  return 'abort';
 }
 async function settle(id,alive){
  let snap=options.snapshot(id);
  if(!snap){
   for(let i=0;i<retries;i++){await wait(delay);if(!alive())return null;snap=options.snapshot(id);if(snap)break;}
   if(!snap)return null;
  }
  let previous=snap.raw;
  for(let i=0;i<checks;i++){
   await wait(delay);if(!alive())return null;
   const now=options.snapshot(id);if(!now)return null;
   if(now.raw===previous)return now;
   previous=now.raw;
  }
  return null;
 }
 async function consider(id,{force=false}={}){
  if(!wanted()||!Number.isInteger(id)||id<0)return {started:false,reason:'skip'};
  const mine=++seq;
  const alive=()=>mine===seq&&wanted();
  let snap=await settle(id,alive);
  if(!snap||!alive())return {started:false,reason:'unsettled'};
  if(!force&&options.parseLines(snap.raw).length){
   done.add(keyOf(snap));
   return {started:false,reason:'has-lines'};
  }
  let body=voicePlanBody(snap.raw);
  if(!body.length){
   for(let i=0;i<retries;i++){
    await wait(delay);if(!alive())return {started:false,reason:'unsettled'};
    snap=options.snapshot(id);if(!snap)return {started:false,reason:'unsettled'};
    if(!force&&options.parseLines(snap.raw).length){done.add(keyOf(snap));return {started:false,reason:'has-lines'};}
    body=voicePlanBody(snap.raw);if(body.length)break;
   }
   if(!body.length)return {started:false,reason:'empty'};
  }
  const key=keyOf(snap);
  if(!force&&done.has(key))return {started:false,reason:'done'};
  if(job?.key===key&&!force)return {started:false,reason:'running'};
  if(job)job.controller.abort();
  const controller=new AbortController();
  job={id:snap.id,key,snap,controller};
  options.note?.('正在给这条回复配音……');
  try{
   let answer,cached=pending.get(id);
   if(cached&&cached.raw===snap.raw&&Date.now()<cached.until)answer=cached.answer;
   else{
    const messages=voicePlanRequest({rules:options.rules(),format,body,before:options.before?.(id)||[]});
    answer=await options.generate(messages,{responseLength:planLength(snap.raw),valid:()=>alive()&&!controller.signal.aborted&&snap.valid(),signal:controller.signal});
   }
   if(!alive()||controller.signal.aborted||!snap.valid())return {started:true,aborted:true};
   if(String(answer??'').length<=512000)pending.set(id,{raw:snap.raw,answer,until:Date.now()+5*60000});
   if(String(answer).trim()==='无'){done.add(key);options.note?.('这条回复没有需要配音的台词');return {started:true,voiced:0,reason:'none'};}
   const inserted=insertVoiced(snap.raw,answer,format);
   if(!inserted.count){
    pending.delete(id);
    options.note?.('模型已返回，但这次没有匹配上正文台词，可用「给最新回复配音」重试');
    return {started:true,voiced:0,reason:'unmatched'};
   }
   if(!snap.valid())return {started:true,aborted:true};
   job.writtenText=inserted.text;
   await options.write({id:snap.id,from:snap.raw,text:inserted.text,snap});
   if(!alive()||controller.signal.aborted)return {started:true,aborted:true,voiced:inserted.count};
   done.add(key);done.add(String(snap.id)+'\0'+inserted.text);
   pending.delete(id);
   options.afterWrite?.(snap.id,inserted);
   options.note?.(`已给这条回复配上 ${inserted.count} 句台词`);
   return {started:true,voiced:inserted.count,written:true,text:inserted.text};
  }catch(error){
   if(error?.name==='AbortError'||controller.signal.aborted||!alive())return {started:true,aborted:true};
   options.note?.(error.message||String(error));
   return {started:true,error};
  }finally{if(job?.controller===controller)job=null;}
 }
 return {consider,ensure:(id,opts)=>consider(id,opts),cancel,reset,touched,job:()=>job,done,pending};
}

export {askHost};
