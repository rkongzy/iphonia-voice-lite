import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrepareHost} from '../core/prepare.js';
import {VoiceEngine} from '../core/engine.js';
import {defaults,policy} from '../core/settings.js';
import {parseLines} from '../core/parse.js';

const tagged='“你好”<tts>阿青|happy|こんにちは</tts>';
const audio=()=>new Blob([new Uint8Array([73,68,51,4,0,0,0,0,0,0])],{type:'audio/mpeg'});
const response=()=>new Response(audio(),{headers:{'Content-Type':'audio/mpeg'}});
const settings=()=>({...defaults(),cache:true,autoGenerate:true,enabled:true,roles:[{name:'阿青',aliases:[],voice:'voice-a',blocked:false}]});
function fixture(overrides={}){
 const s=settings(),stats={sent:0,played:0},data=new Map();
 const cache={get:async k=>data.get(k),put:async(k,v)=>{data.set(k,v);},close:async()=>{}};
 const sink={unlock:async()=>{},play:async()=>{stats.played++;},stop(){},close:async()=>{}};
 const e=new VoiceEngine({settings:()=>s,key:()=>'test-only-placeholder',cache,sink,fetcher:async()=>{stats.sent++;return response();},...overrides});
 return {s,e,stats,data,cache};
}
function snapshotter(messages){
 return function snapshot(id){
  const message=messages[id];
  if(!message||message.is_user||message.is_system)return null;
  const raw=String(message.mes||''),swipe=message.swipe_id;
  return {id,raw,message,valid:()=>messages[id]===message&&String(message.mes||'')===raw&&message.swipe_id===swipe};
 };
}
function latch(){
 const q=[];
 return {
  wait(){return new Promise(r=>q.push(r));},
  async flush(n=1){for(let i=0;i<n;i++){if(!q.length)throw Error('no pending wait');q.shift()();await Promise.resolve();}},
  get pending(){return q.length;},
 };
}
function hostFor({messages,engine,wanted=()=>true,policyFn,clock,note}={}){
 const notes=[];
 const host=createPrepareHost({
  wanted,snapshot:snapshotter(messages),parseLines,
  policy:policyFn||(line=>policy(settings(),line).allowed),
  run:(lines,opts)=>engine.run(lines,opts),
  wait:clock?()=>clock.wait():()=>Promise.resolve(),
  delay:0,checks:clock?6:1,retries:clock?6:3,
  note:text=>{notes.push(text);note?.(text);},
 });
 return {host,notes};
}
async function until(fn){for(let i=0;i<1000;i++){if(fn())return;await new Promise(r=>setImmediate(r));}throw Error('mock did not reach expected state');}

test('回复稳定后才开始提前生成',async()=>{
 const f=fixture();
 const messages={1:{is_user:false,mes:'',swipe_id:0}};
 const clock=latch();
 const {host,notes}=hostFor({messages,engine:f.e,clock});
 const job=host.consider(1);
 await until(()=>clock.pending);
 assert.equal(f.stats.sent,0,'must not start TTS on an empty, unsettled reply');
 messages[1].mes=tagged;
 await clock.flush(1);
 assert.equal(f.stats.sent,0,'body just appeared; wait for a quiet interval');
 await clock.flush(1);
 const result=await job;
 assert.equal(result.started,true);
 assert.equal(result.result.count,1);
 assert.equal(f.stats.sent,1);
 assert.equal(f.stats.played,0);
 assert(notes.includes('提前生成中（不会播放）'));
});

test('MESSAGE_UPDATED 不中断未改动正文的提前生成',async()=>{
 let finish;
 const f=fixture({fetcher:()=>new Promise(r=>{finish=r;})});
 const messages={1:{is_user:false,mes:tagged,swipe_id:0}};
 const {host}=hostFor({messages,engine:f.e});
 const job=host.consider(1);
 await until(()=>finish);
 assert.equal(host.touched(1),'keep');
 assert.equal(host.job()?.snap.valid(),true);
 finish(response());
 const result=await job;
 assert.equal(result.started,true);
 assert.equal(result.aborted,undefined);
 assert.equal(f.data.size,1);
});

test('提前生成后播放复用同一缓存指纹，不再发 TTS',async()=>{
 const f=fixture();
 const messages={1:{is_user:false,mes:tagged,swipe_id:0}};
 const {host}=hostFor({messages,engine:f.e});
 const prepared=await host.consider(1);
 assert.equal(prepared.result.count,1);
 const snap=snapshotter(messages)(1);
 await f.e.run(parseLines(snap.raw),{play:true,valid:snap.valid});
 assert.equal(f.stats.sent,1);
 assert.equal(f.stats.played,1);
});

test('空的或不完整回复不发付费请求',async()=>{
 const f=fixture();
 const messages={1:{is_user:false,mes:'还在写，没有配音标签',swipe_id:0}};
 const {host}=hostFor({messages,engine:f.e});
 const result=await host.consider(1);
 assert.equal(result.started,false);
 assert.equal(result.reason,'empty');
 assert.equal(f.stats.sent,0);
});

test('全部被屏蔽的句子不会为提前生成发请求',async()=>{
 const f=fixture();f.s.roles[0].blocked=true;
 const messages={1:{is_user:false,mes:tagged,swipe_id:0}};
 const {host}=hostFor({messages,engine:f.e,policyFn:line=>policy(f.s,line).allowed});
 const result=await host.consider(1);
 assert.equal(result.started,false);
 assert.equal(result.reason,'blocked');
 assert.equal(f.stats.sent,0);
});

test('正文被真正改写后才中止提前生成',async()=>{
 let finish;
 const f=fixture({fetcher:()=>new Promise(r=>{finish=r;})});
 const messages={1:{is_user:false,mes:tagged,swipe_id:0}};
 const {host}=hostFor({messages,engine:f.e});
 const job=host.consider(1);
 await until(()=>finish);
 messages[1].mes=tagged+'<tts>阿青|happy|下一句</tts>';
 assert.equal(host.touched(1),'abort');
 finish(response());
 const result=await job;
 assert.equal(result.aborted,true);
});
