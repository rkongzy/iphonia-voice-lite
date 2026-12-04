// In-chat wave motion and played-state, aligned with ST-iPhonie animateLines / lineState.
const LIVE=new Set(['generating','playing','paused','waiting']);
const ALL_BARS='[data-ivl-bar]';
const PLAYING_BARS='[data-ivl-state="playing"] [data-ivl-bar]';

/** Cache or policy state, then heard/live playback. A heard line stays played even if cache is off or misses. */
export function decorateState(base,{heard=false,phase=null}={}){
 if(phase&&LIVE.has(phase))return phase;
 if(heard)return 'played';
 return base;
}
export const playedKey=(id,index)=>String(id)+':'+String(index);

function asFn(value){return typeof value==='function'?value:()=>value;}
function clearTransform(el){el?.style?.removeProperty?.('transform');}

export function createWaveMotion(options={}){
 const doc=()=>asFn(options.document)()||globalThis.document;
 const raf=fn=>(options.requestAnimationFrame||globalThis.requestAnimationFrame)(fn);
 const caf=id=>(options.cancelAnimationFrame||globalThis.cancelAnimationFrame)?.(id);
 const levels=()=>{try{return asFn(options.levels)()||[];}catch{return [];}};
 const isPlaying=()=>asFn(options.playing)()===true;
 const reduced=()=>!!asFn(options.reducedMotion)();
 const hidden=()=>!!asFn(options.hidden)();
 const allSel=options.barSelector||ALL_BARS;
 const playSel=options.playingSelector||PLAYING_BARS;
 let rafId=0;

 function bars(sel){return [...(doc()?.querySelectorAll?.(sel)||[])];}
 function clearAll(){for(const el of bars(allSel))clearTransform(el);}
 function stop(){if(rafId)caf(rafId);rafId=0;clearAll();}
 function animateLines(){
  if(rafId)caf(rafId);rafId=0;clearAll();
  if(!isPlaying()||reduced()||hidden())return;
  let previous=0,looked=-1e9,live=[];
  const draw=now=>{
   if(now-previous>=32){
    if(now-looked>400){
     const playing=bars(playSel);
     for(const bar of live)if(!playing.includes(bar))clearTransform(bar);
     live=playing;looked=now;
    }
    const values=levels();
    live.forEach((bar,i)=>{if(bar?.style)bar.style.transform='scaleY('+(.2+.8*(values[i%5]||0))+')';});
    previous=now;
   }
   rafId=raf(draw);
  };
  rafId=raf(draw);
 }
 return {animateLines,stop};
}
