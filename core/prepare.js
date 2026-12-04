// Background cache-ahead for a settled assistant reply. Does not play audio.
export function createPrepareHost(options={}){
 const asFn=value=>typeof value==='function'?value:()=>value;
 const wanted=()=>asFn(options.wanted)()===true;
 const wait=ms=>(options.wait||(n=>new Promise(r=>setTimeout(r,n))))(ms);
 const delay=options.delay??80,checks=options.checks??6,retries=options.retries??6;
 let seq=0,job=null;const done=new Set();
 const keyOf=snap=>String(snap.id)+'\0'+String(snap.raw);
 function cancel(){seq++;if(job){job.controller.aborted=true;job=null;}}
 function reset(){cancel();done.clear();}
 function touched(id){
  if(!job)return 'idle';
  if(id!=null&&Number.isInteger(Number(id))&&Number(id)!==job.id)return 'other';
  if(job.snap.valid())return 'keep';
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
 async function consider(id){
  if(!wanted()||!Number.isInteger(id)||id<0)return {started:false,reason:'skip'};
  const mine=++seq;
  const alive=()=>mine===seq&&wanted();
  let snap=await settle(id,alive);
  if(!snap||!alive())return {started:false,reason:'unsettled'};
  let lines=options.parseLines(snap.raw);
  if(!lines.length){
   for(let i=0;i<retries;i++){
    await wait(delay);if(!alive())return {started:false,reason:'unsettled'};
    snap=options.snapshot(id);if(!snap)return {started:false,reason:'unsettled'};
    lines=options.parseLines(snap.raw);if(lines.length)break;
   }
   if(!lines.length)return {started:false,reason:'empty'};
  }
  const playable=lines.filter(options.policy);
  if(!playable.length)return {started:false,reason:'blocked'};
  const key=keyOf(snap);
  if(done.has(key))return {started:false,reason:'done'};
  if(job?.key===key)return {started:false,reason:'running'};
  if(job)job.controller.aborted=true;
  const controller={aborted:false};
  job={id:snap.id,key,snap,controller};
  options.note?.('提前生成中（不会播放）');
  try{
   const result=await options.run(playable,{play:false,prepare:true,valid:()=>alive()&&!controller.aborted&&snap.valid(),onLine:(i,phase,line)=>options.onLine?.(snap,i,phase,line)});
   if(!alive()||controller.aborted)return {started:true,aborted:true};
   done.add(key);
   options.decorate?.(snap,result);
   options.note?.(`提前生成完成 ${result.count} 句，跳过 ${result.skipped} 句`);
   return {started:true,result};
  }catch(error){
   if(error?.name==='AbortError'||controller.aborted||!alive())return {started:true,aborted:true};
   options.note?.(error.message||String(error));
   return {started:true,error};
  }finally{if(job?.key===key)job=null;}
 }
 return {consider,cancel,reset,touched,job:()=>job,done};
}
