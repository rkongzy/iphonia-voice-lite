import {policy} from './settings.js';
import {fishEmotion} from '../upstream/fish-emotion.js';
export class VoiceError extends Error {constructor(code,message,unknown=false){super(message);this.code=code;this.unknown=unknown;}}
export function checkedEndpoint(value,allowLoopback=false){let u;try{u=new URL(String(value));}catch{throw new VoiceError('URL','请填写完整接口网址');}
 if(u.username||u.password||u.hash||u.search)throw new VoiceError('URL','接口网址不能带账号、密码、查询参数或片段');
 const loop=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
 if(u.protocol!=='https:'&&!(allowLoopback&&loop&&u.protocol==='http:'))throw new VoiceError('HTTP','仅允许 HTTPS（可单独允许本机 loopback HTTP）');
 return u.href;
}
// Based on upstream parameters.requestPreview and providers.buildRequest; no references/default voice fallback.
export function buildRequest(settings,line){const p=policy(settings,line);if(!p.allowed)throw new VoiceError('POLICY',p.reason);
 const endpoint=checkedEndpoint(settings.endpoint,settings.allowLoopback);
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
