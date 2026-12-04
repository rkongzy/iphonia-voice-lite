import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLines} from '../core/parse.js';
import {isInner,displayText,markFromLines,waveMarks,unmark,renderFromLines,applyWavesToHtml,ensureWavesHtml,formatDisplay,installFormatterHooks,resolveWaveClick,unwaveFramed} from '../core/typography.js';

const marker='ivl-test';
const rawDefault='旁白。“你好”<tts>阿青|happy|こんにちは</tts>结尾。';
const rawLegacy='“你好”<tts role="阿青" emotion="happy">hello</tts>';
const rawFree='她说完后。<tts>阿青|开心|你好呀。</tts>';
const rawTalk='前文<Talk-Emo>阿青|zh|"[happy] 这是迁移示例。"</Talk-Emo>后文';
const rawInner='她想着*别怕*<tts>阿青|心声·低语|别怕</tts>。';
const rawMixed='<tts>阿青|calm|一</tts><Talk-Emo>小白|zh|"二"</Talk-Emo>';

function hasWave(html){return /class="ivl-play"/.test(html)&&/data-ivl-action="line"/.test(html)&&html.includes('data-ivl-bar');}
function waveCount(html){return [...html.matchAll(/data-ivl-action="line"/g)].length;}
function bars(html){const m=html.match(/data-ivl-wave[\s\S]*?<\/span>/);return m?m[0].split('data-ivl-bar').length-1:0;}

test('DEFAULT format hides tags and keeps 译文 plus a 5-bar wave',()=>{
 const lines=parseLines(rawDefault);
 const html=renderFromLines(rawDefault,lines,marker);
 assert.equal(lines.length,1);
 assert.match(html,/旁白。/);
 assert.match(html,/结尾。/);
 assert.match(html,/“你好”/);
 assert.equal(hasWave(html),true);
 assert.equal(bars(html),5);
 assert.equal(waveCount(html),1);
 assert.doesNotMatch(html,/<tts/i);
 assert.doesNotMatch(html,/こんにちは/);
 assert.match(html,/data-ivl-line="0"/);
 assert.match(html,/data-ivl-token="ivl-test"/);
 assert.doesNotMatch(html,/sttts-/);
});

test('LEGACY attribute tags are hidden the same way',()=>{
 const html=renderFromLines(rawLegacy,parseLines(rawLegacy),marker);
 assert.match(html,/“你好”/);
 assert.equal(hasWave(html),true);
 assert.doesNotMatch(html,/<tts/i);
 assert.doesNotMatch(html,/hello/);
});

test('a tag without a quoted 译文 keeps surrounding prose and shows 译文 plus a wave',()=>{
 const lines=parseLines(rawFree);
 const html=renderFromLines(rawFree,lines,marker);
 assert.match(html,/她说完后。/);
 assert.match(html,/“你好呀。”/);
 assert.equal(hasWave(html),true);
 assert.doesNotMatch(html,/<tts/i);
 assert.equal([...html.matchAll(/你好呀/g)].length,1);
});

test('Talk-Emo becomes 译文 plus a wave and hides the raw tag',()=>{
 const lines=parseLines(rawTalk);
 assert.equal(lines[0].kind,'talk-emo');
 const html=renderFromLines(rawTalk,lines,marker);
 assert.match(html,/前文/);
 assert.match(html,/后文/);
 assert.match(html,/“这是迁移示例。”/);
 assert.equal(hasWave(html),true);
 assert.doesNotMatch(html,/Talk-Emo/i);
 assert.doesNotMatch(html,/\[happy\]/);
});

test('心声 is unquoted and marked inner',()=>{
 const lines=parseLines(rawInner);
 assert.equal(isInner(lines[0]),true);
 assert.equal(displayText(lines[0],true),'别怕');
 assert.doesNotMatch(displayText(lines[0],true),/[“”]/);
 const html=renderFromLines(rawInner,lines,marker);
 assert.match(html,/data-ivl-inner/);
 assert.match(html,/<span class="ivl-translation"[^>]*>别怕<\/span>/);
 assert.doesNotMatch(html,/“别怕”/);
});

test('two-stage mark then waveMarks matches renderFromLines for DEFAULT',()=>{
 const lines=parseLines(rawDefault);
 const inner=lines.map(isInner);
 const marked=markFromLines(rawDefault,lines,inner);
 assert.doesNotMatch(marked,/<tts/i);
 assert.doesNotMatch(marked,/data-ivl-action/);
 assert.match(marked,/“你好”/);
 const waved=waveMarks(marked,marker,lines.map(l=>l.role),inner);
 assert.equal(waved,renderFromLines(rawDefault,lines,marker,inner));
});

test('marks cut apart by a card regex are dropped without a wave',()=>{
 const lines=parseLines(rawDefault);
 const marked=markFromLines(rawDefault,lines);
 const broken=marked.replace('“你好”','<div>“你好”');
 const out=waveMarks(broken,marker,['阿青'],[false]);
 assert.doesNotMatch(out,/data-ivl-action/);
 assert.match(out,/“你好”/);
});

test('display transforms never mutate stored mes',()=>{
 const message={mes:rawDefault+rawTalk};
 const raw=message.mes;
 const lines=parseLines(raw);
 renderFromLines(raw,lines,marker);
 markFromLines(raw,lines);
 waveMarks(markFromLines(raw,lines),marker,lines.map(l=>l.role));
 ensureWavesHtml('<p>'+raw.replaceAll('<','&lt;').replaceAll('>','&gt;')+'</p>',raw,marker);
 formatDisplay(raw,marker);
 formatDisplay(raw,marker,{marks:true,markRoles:new Map(),id:3});
 applyWavesToHtml('前'+raw+'后',lines,marker);
 assert.equal(message.mes,raw);
});

test('applyWavesToHtml hides escaped tags and does not reprint DEFAULT 译文',()=>{
 const escaped='旁白。“你好”&lt;tts&gt;阿青|happy|こんにちは&lt;/tts&gt;结尾。';
 const html=applyWavesToHtml(escaped,parseLines(rawDefault),marker);
 assert.equal(hasWave(html),true);
 assert.doesNotMatch(html,/&lt;tts/i);
 assert.doesNotMatch(html,/こんにちは/);
 assert.equal([...html.matchAll(/“你好”/g)].length,1);
});

test('applyWavesToHtml reprints Talk-Emo 译文 when the tag was the visible line',()=>{
 const escaped='前文&lt;Talk-Emo&gt;阿青|zh|"[happy] 这是迁移示例。"&lt;/Talk-Emo&gt;后文';
 const html=applyWavesToHtml(escaped,parseLines(rawTalk),marker);
 assert.match(html,/“这是迁移示例。”/);
 assert.equal(hasWave(html),true);
 assert.doesNotMatch(html,/Talk-Emo/i);
});

test('mixed protocols keep order and one wave each',()=>{
 const html=renderFromLines(rawMixed,parseLines(rawMixed),marker);
 assert.equal(waveCount(html),2);
 assert.match(html,/data-ivl-line="0"/);
 assert.match(html,/data-ivl-line="1"/);
 const first=html.indexOf('data-ivl-line="0"'),second=html.indexOf('data-ivl-line="1"');
 assert(first>=0&&second>first);
});

test('code blocks are not turned into waves',()=>{
 const raw2='```html\n<tts>阿青|calm|x</tts>\n```';
 assert.equal(parseLines(raw2).length,0);
 const html=ensureWavesHtml(raw2,raw2,marker);
 assert.equal(html,raw2);
});

test('ensureWavesHtml is idempotent and leaves already-waved HTML alone',()=>{
 const once=ensureWavesHtml('“你好”<tts>阿青|happy|こんにちは</tts>',rawDefault,marker);
 const twice=ensureWavesHtml(once,rawDefault,marker);
 assert.equal(once,twice);
});

test('unwaveFramed restores translations inside a framed block',()=>{
 const inner=renderFromLines(rawDefault,parseLines(rawDefault),marker);
 const boxed='```html\n'+inner+'\n```';
 const out=unwaveFramed(boxed);
 assert.doesNotMatch(out,/ivl-play/);
 assert.match(out,/“你好”/);
});

test('typography helpers do not emit an under-message actions row',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {fileURLToPath}=await import('node:url');
 const path=await import('node:path');
 const root=fileURLToPath(new URL('..',import.meta.url));
 const [typ,index,css]=await Promise.all(['core/typography.js','index.js','style.css'].map(name=>readFile(path.join(root,name),'utf8')));
 assert.doesNotMatch(typ,/actionsRowHtml|ivl-actions-row/);
 assert.doesNotMatch(index,/actionsRowHtml|mountActions|ivl-actions-row/);
 assert.doesNotMatch(css,/\.ivl-actions-row/);
 const html=renderFromLines(rawDefault,parseLines(rawDefault),marker);
 assert.doesNotMatch(html,/整条播放|只生成并缓存/);
 assert.equal(hasWave(html),true);
});

test('installFormatterHooks registers BEFORE_REGEX and AFTER_MARKDOWN and hides tags',()=>{
 const calls=[];
 const ctx={messageFormatter:{
  stage:{BEFORE_REGEX:'before',AFTER_MARKDOWN:'after',AFTER_REGEX:'framed'},
  addHook(fn,opt){calls.push({fn,stage:opt.stage,order:opt.order});}
 }};
 const markRoles=new Map();
 const installed=installFormatterHooks(ctx,{getEnabled:()=>true,marker,markRoles});
 assert.equal(installed.hooked,true);
 assert.equal(installed.late,true);
 assert.deepEqual(calls.map(c=>c.stage),['before','after','framed']);
 assert.equal(calls.every(c=>c.order===100),true);
 const meta={isUser:false,isSystem:false,isReasoning:false,messageId:7};
 const marked=calls[0].fn(rawDefault,meta);
 assert.doesNotMatch(marked,/<tts/i);
 assert.doesNotMatch(marked,/data-ivl-action/);
 assert.equal(markRoles.get(7).roles[0],'阿青');
 const waved=calls[1].fn(marked,meta);
 assert.equal(hasWave(waved),true);
 assert.match(waved,/“你好”/);
 const stored={mes:rawDefault};
 assert.equal(stored.mes,rawDefault);
 const skipped=calls[0].fn(rawDefault,{...meta,isUser:true});
 assert.equal(skipped,rawDefault);
});

test('hooks are not installed without addHook',()=>{
 assert.equal(installFormatterHooks({}, {marker}).hooked,false);
 assert.equal(installFormatterHooks({messageFormatter:{}},{marker}).hooked,false);
});

test('resolveWaveClick reads a line wave and ignores foreign tokens',()=>{
 const attach=(spec,parent=null)=>{
  const el={dataset:spec.dataset||{},className:spec.className||'',attrs:spec.attrs||{},parent,getAttribute:name=>el.attrs?.[name],closest(sel){
   let n=el;
   while(n){
    if(sel==='[data-ivl-action="line"]'&&n.dataset?.ivlAction==='line')return n;
    if(sel==='[data-ivl-token]'&&n.dataset?.ivlToken)return n;
    if(sel==='.mes[mesid]'&&n.attrs?.mesid!=null&&/\bmes\b/.test(n.className))return n;
    n=n.parent;
   }
   return null;
  }};
  return el;
 };
 const mes=attach({className:'mes',attrs:{mesid:'3'}});
 const button=attach({dataset:{ivlAction:'line'}},attach({className:'ivl-utterance',dataset:{ivlLine:1,ivlToken:marker}},mes));
 assert.deepEqual(resolveWaveClick(button,marker),{action:'line',id:3,index:1});
 const foreign=attach({dataset:{ivlAction:'line'}},attach({className:'ivl-utterance',dataset:{ivlLine:0,ivlToken:'other'}},mes));
 assert.equal(resolveWaveClick(foreign,marker),null);
 assert.equal(resolveWaveClick(attach({dataset:{ivlAction:'all'}}),marker),null);
 assert.equal(resolveWaveClick(attach({dataset:{}}),marker),null);
});

test('ChatSurface prepare path rewrites display HTML only',async()=>{
 const message={mes:rawDefault,is_user:false};
 const renderBase=async()=>'<p>'+message.mes.replaceAll('<','&lt;').replaceAll('>','&gt;')+'</p>';
 const html=await renderBase();
 const out=ensureWavesHtml(html,String(message.mes||''),marker);
 assert.equal(message.mes,rawDefault);
 assert.equal(hasWave(out),true);
 assert.doesNotMatch(out,/&lt;tts/i);
 assert.match(out,/“你好”/);
});
