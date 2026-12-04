import {policy} from './settings.js';
import {fishEmotion} from '../upstream/fish-emotion.js';
export class VoiceError extends Error {constructor(code,message,unknown=false){super(message);this.code=code;this.unknown=unknown;}}
const LOOPBACK=['localhost','127.0.0.1','[::1]'];
export const FISH_PATHS=/\/(compat\/v1\/audio\/speech|v1\/audio\/speech|audio\/speech|v1\/tts|v1\/models|model|wallet\/self\/api-credit)$/i;
export const RELAY_PATHS={'fish-compat':'/compat/v1/audio/speech','fish-native':'/v1/tts','openai':'/v1/audio/speech'};
function parseSafeHttpUrl(value,allowLoopback=false,kind='接口'){let u;try{u=new URL(String(value).trim());}catch{throw new VoiceError('URL','请填写完整'+kind+'网址');}
 if(u.username||u.password||u.hash||u.search)throw new VoiceError('URL',kind+'网址不能带账号、密码、查询参数或片段');
 const loop=LOOPBACK.includes(u.hostname);
 if(u.protocol!=='https:'&&!(allowLoopback&&loop&&u.protocol==='http:'))throw new VoiceError('HTTP','仅允许 HTTPS（可单独允许本机 loopback HTTP）');
 return u;
}
export function checkedEndpoint(value,allowLoopback=false){return parseSafeHttpUrl(value,allowLoopback,'接口').href;}
function isTavernProxy(value){const raw=String(value??'').trim();if(/^\/proxy\//i.test(raw)||/\/proxy\/https?:\/\//i.test(raw))return true;try{return /^\/proxy\//i.test(new URL(raw).pathname);}catch{return false;}}
export function checkedRelay(value,allowLoopback=false){const raw=String(value??'').trim();if(!raw)return '';
 if(isTavernProxy(raw))throw new VoiceError('RELAY','当前应用酒馆没有酒馆转发，请填写 https:// 开头的中转地址，不要填写 /proxy/…');
 const href=parseSafeHttpUrl(raw,allowLoopback,'中转').href.replace(/\/+$/,'');
 return href.replace(FISH_PATHS,'').replace(/\/+$/,'');
}
export function checkedPlanUrl(value,allowLoopback=false){const raw=String(value??'').trim();
 if(!raw)throw new VoiceError('URL','请填写规划接口地址，例如 https://api.openai.com/v1');
 if(isTavernProxy(raw))throw new VoiceError('RELAY','当前应用酒馆没有酒馆转发，请填写 https:// 开头的接口地址，不要填写 /proxy/…');
 return parseSafeHttpUrl(raw,allowLoopback,'规划接口').href.replace(/\/+$/,'').replace(/\/(chat\/completions|completions|models)$/i,'').replace(/\/+$/,'');
}
export function resolvedEndpoint(settings){const relay=checkedRelay(settings.relay,settings.allowLoopback);
 if(!relay)return checkedEndpoint(settings.endpoint,settings.allowLoopback);
 const path=RELAY_PATHS[settings.protocol];if(!path)throw new VoiceError('PROTOCOL','未知接口协议');
 return relay+path;
}
// Based on upstream parameters.requestPreview and providers.buildRequest; no references/default voice fallback.
export function buildRequest(settings,line){const p=policy(settings,line);if(!p.allowed)throw new VoiceError('POLICY',p.reason);
 const endpoint=resolvedEndpoint(settings);
 const model=String(settings.model??'').trim();if(!model||model.length>200||/[\r\n]/.test(model))throw new VoiceError('MODEL','请填写可用模型，不提供模型可用性保证');
 const speed=Number(settings.speed);if(!Number.isFinite(speed)||speed<0.5||speed>2)throw new VoiceError('SPEED','语速应在 0.5–2 之间');
 const format=settings.format;if(!['mp3','wav'].includes(format))throw new VoiceError('FORMAT','本版支持 MP3/WAV');
 let text=String(line.text??'').trim();if(!text||text.length>12000)throw new VoiceError('TEXT','台词为空或超过 12000 字符，请手动拆句');
 const emotion=String(line.emotion??'').trim().replace(/[\[\]<>\r\n]/g,'').slice(0,100);
 text=fishEmotion(model,emotion,text);
 let body,headers={};
 if(settings.protocol==='fish-compat')body={model:model.startsWith('fish-audio/')?model:'fish-audio/'+model,input:text,voice:p.role.voice,response_format:format,provider:{options:{'fish-audio':{prosody:{speed}}}}};
 else if(settings.protocol==='fish-native'){body={text,reference_id:p.role.voice,format,prosody:{speed}};headers={model};}
 else if(settings.protocol==='openai')body={model,input:text,voice:p.role.voice,response_format:format,speed};
 else throw new VoiceError('PROTOCOL','未知接口协议');
 return {endpoint,protocol:settings.protocol,model,voice:p.role.voice,text,emotion,speed,format,body,headers};
}
export const fingerprint=r=>JSON.stringify({endpoint:r.endpoint,protocol:r.protocol,model:r.model,voice:r.voice,text:r.text,emotion:r.emotion,speed:r.speed,format:r.format,body:r.body});
