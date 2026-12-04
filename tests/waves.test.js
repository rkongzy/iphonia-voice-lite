import test from 'node:test';
import assert from 'node:assert/strict';
import {decorateState,playedKey,createWaveMotion} from '../core/waves.js';

test('heard lines stay played when cache misses or is off',()=>{
 assert.equal(decorateState('ungenerated',{heard:true}),'played');
 assert.equal(decorateState('ready',{heard:true}),'played');
 assert.equal(decorateState('unbound',{heard:true}),'played');
 assert.equal(decorateState('ungenerated',{heard:false}),'ungenerated');
 assert.equal(decorateState('ready',{heard:false}),'ready');
});

test('live playback phases win over the played underline',()=>{
 for(const phase of ['generating','playing','paused','waiting']){
  assert.equal(decorateState('ungenerated',{heard:true,phase}),phase);
 }
 assert.equal(decorateState('ready',{heard:true,phase:'played'}),'played');
 assert.equal(playedKey(3,1),'3:1');
});

function bar(){
 const style={transform:'',removeProperty(name){if(name==='transform')this.transform='';}};
 return {style};
}
function clock(){
 const queue=[];let next=1;
 return {
  raf(fn){const id=next++;queue.push({id,fn});return id;},
  caf(id){const i=queue.findIndex(item=>item.id===id);if(i>=0)queue.splice(i,1);},
  pending(){return queue.length;},
  tick(now){const batch=queue.splice(0);for(const item of batch)item.fn(now);}
 };
}
function doc(playing,rest=[]){
 return {
  querySelectorAll(sel){
   if(sel==='[data-ivl-state="playing"] [data-ivl-bar]')return playing;
   if(sel==='[data-ivl-bar]')return [...playing,...rest];
   return [];
  }
 };
}

test('playing bars take scaleY from stubbed levels()',()=>{
 const playing=[bar(),bar(),bar(),bar(),bar()],idle=bar();
 idle.style.transform='scaleY(0.9)';
 const time=clock();
 let isPlaying=true,reduced=false,hidden=false;
 const motion=createWaveMotion({
  document:doc(playing,[idle]),
  requestAnimationFrame:time.raf,cancelAnimationFrame:time.caf,
  levels:()=>[0,0.5,1,0.5,0],
  playing:()=>isPlaying,reducedMotion:()=>reduced,hidden:()=>hidden
 });
 motion.animateLines();
 time.tick(40);
 const scale=el=>Number((/scaleY\(([^)]+)\)/.exec(el.style.transform)||[])[1]);
 assert.equal(scale(playing[0]),0.2);
 assert.equal(scale(playing[1]),0.2+0.8*0.5);
 assert.equal(scale(playing[2]),1);
 assert.equal(scale(playing[3]),0.2+0.8*0.5);
 assert.equal(scale(playing[4]),0.2);
 assert.equal(idle.style.transform,'');
 assert.ok(time.pending()>0);

 isPlaying=false;
 motion.animateLines();
 assert.equal(time.pending(),0);
 for(const el of playing)assert.equal(el.style.transform,'');
});

test('transforms are cleared when not playing or reduced motion or hidden',()=>{
 const playing=[bar(),bar(),bar(),bar(),bar()];
 for(const el of playing)el.style.transform='scaleY(0.9)';
 const time=clock();
 const motion=createWaveMotion({
  document:doc(playing),
  requestAnimationFrame:time.raf,cancelAnimationFrame:time.caf,
  levels:()=>[1,1,1,1,1],
  playing:false,reducedMotion:false,hidden:false
 });
 motion.animateLines();
 assert.equal(time.pending(),0);
 for(const el of playing)assert.equal(el.style.transform,'');

 for(const el of playing)el.style.transform='scaleY(0.9)';
 const reduced=createWaveMotion({
  document:doc(playing),requestAnimationFrame:time.raf,cancelAnimationFrame:time.caf,
  levels:()=>[1,1,1,1,1],playing:true,reducedMotion:true,hidden:false
 });
 reduced.animateLines();
 assert.equal(time.pending(),0);
 for(const el of playing)assert.equal(el.style.transform,'');

 for(const el of playing)el.style.transform='scaleY(0.9)';
 const hidden=createWaveMotion({
  document:doc(playing),requestAnimationFrame:time.raf,cancelAnimationFrame:time.caf,
  levels:()=>[1,1,1,1,1],playing:true,reducedMotion:false,hidden:true
 });
 hidden.animateLines();
 assert.equal(time.pending(),0);
 for(const el of playing)assert.equal(el.style.transform,'');
});

test('stale bars lose their transform when they leave the playing set',()=>{
 const first=[bar(),bar(),bar(),bar(),bar()];
 const second=[bar(),bar(),bar(),bar(),bar()];
 let current=first;
 const time=clock();
 const motion=createWaveMotion({
  document:{querySelectorAll(sel){return sel.includes('playing')?current:[...first,...second];}},
  requestAnimationFrame:time.raf,cancelAnimationFrame:time.caf,
  levels:()=>[1,1,1,1,1],playing:true,reducedMotion:false,hidden:false
 });
 motion.animateLines();
 time.tick(40);
 assert.equal(first[2].style.transform,'scaleY(1)');
 current=second;
 time.tick(500);
 assert.equal(first[2].style.transform,'');
 assert.equal(second[2].style.transform,'scaleY(1)');
});
