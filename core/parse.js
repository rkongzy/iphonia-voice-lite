import {parseDialogue,FREE_FORMAT,DEFAULT_FORMAT,LEGACY_FORMATS,decodeText} from '../upstream/protocol.js';
// Keep upstream parser's repairs, bounded input and code-span exclusions. Escaped tags are supported.
export function parseLines(raw){
 if(typeof raw!=='string'||raw.length>500000)return [];
 let text=raw.replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`/g,m=>' '.repeat(m.length));
 text=decodeText(text).replace(/<pre\b[^>]*>[\s\S]*?<\/pre\s*>|<code\b[^>]*>[\s\S]*?<\/code\s*>/gi,m=>' '.repeat(m.length));
 const spans=[];
 for(const fmt of [DEFAULT_FORMAT,...LEGACY_FORMATS,FREE_FORMAT])for(const line of parseDialogue(text,fmt)){
  if(!spans.some(x=>line.start<x.end&&line.end>x.start))spans.push({...line,language:''});
 }
 for(const m of text.matchAll(/<Talk-Emo>\s*([^|<>]{1,100})\|([^|<>]{1,40})\|([\s\S]{1,6000}?)<\/Talk-Emo>/gi)){
  if(spans.some(x=>m.index<x.end&&m.index+m[0].length>x.start))continue;
  let speech=m[3].trim().replace(/^(["“「])([\s\S]*)["”」]$/,'$2');
  const em=/^\[([^\]]{1,100})\]\s*/.exec(speech);
  spans.push({role:m[1].trim(),language:m[2].trim(),emotion:em?.[1]||'',text:speech,translation:speech,start:m.index,end:m.index+m[0].length,kind:'talk-emo'});
 }
 return spans.sort((a,b)=>a.start-b.start).slice(0,500).filter(l=>l.role?.trim()&&l.text?.trim()).map(l=>({...l,text:l.text.trim()}));
}
