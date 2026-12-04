import './upstream/compat.js';
import {AudioCache} from './upstream/cache.js';
import {BrowserAudio} from './upstream/browser-audio.js';
import {escapeHTML as esc} from './upstream/protocol.js';
import {NAMESPACE,normalize,policy,validateRoles,roleFor,defaultPlanModel} from './core/settings.js';
import {createRolesPanel,rolesEntryHtml} from './core/roles-panel.js';
import {auditionGate,normalizeRole} from './core/roles.js';
import {parseLines} from './core/parse.js';
import {buildRequest,checkedEndpoint,checkedRelay,checkedPlanUrl,fingerprint} from './core/request.js';
import {sha256Hex} from './upstream/hash.js';
import {ensureWavesHtml,installFormatterHooks,resolveWaveClick,renderFromLines,isInner} from './core/typography.js';
import {decorateState,playedKey,createWaveMotion} from './core/waves.js';
import {VoiceEngine} from './core/engine.js';
import {createPrepareHost} from './core/prepare.js';
import {createPlanHost} from './core/plan-host.js';
import {beforeMessages,planRules} from './core/voice-plan.js';
import {createPlanGenerate,listConnectionProfiles} from './core/plan-llm.js';
import {KeySession} from './core/keys.js';
import {DISPLAY_NAME,TOAST_RELOAD,TOAST_UP_TO_DATE,announceReload,applyUpdateResult,requestExtensionUpdate,resolveUpdateTarget,updateRequestHeaders} from './core/update.js';

let app=null,initializing=null,registration=null,processor=null,observer=null,queued=false,disposed=false,hooked=false;
const listeners=[],mounts=new Map(),markRoles=new Map(),played=new Set();
const marker='ivl-'+Math.random().toString(36).slice(2,10);
let lineMedia=null,motion=null;
const managed=()=>!!globalThis.__TAURITAVERN__?.api?.chatSurface?.isManagedOwnershipRequired?.();
const context=()=>globalThis.SillyTavern?.getContext?.();
function safeStorage(){try{return globalThis.localStorage;}catch{return null;}}
function note(text){if(app?.status)app.status.textContent=String(text);}
function warn(text){if(app)app.warning=String(text);note(text);}
function errorText(error){return error?.name==='AbortError'?'已停止':error?.message||'操作失败，请查看设置';}
function snapshot(id){const ctx=context(),message=ctx?.chat?.[id];if(!message||message.is_user||message.is_system)return null;const chat=ctx.chat,raw=String(message.mes||''),swipe=message.swipe_id;return {id,raw,message,valid:()=>!disposed&&context()?.chat===chat&&chat[id]===message&&String(message.mes||'')===raw&&message.swipe_id===swipe};}
function latestAssistantId(){const chat=context()?.chat||[];for(let i=chat.length-1;i>=0;i--)if(chat[i]&&!chat[i].is_user&&!chat[i].is_system)return i;return -1;}
function eventId(id){const n=Number(id);return Number.isInteger(n)?n:latestAssistantId();}
const INLINE_PROMPT='保留正常正文，不改变文风。每段真正说出口的对白后附：<tts>实际角色名|简短情绪|同一句完整朗读文字</tts>。每位角色独立标签。旁白和心理描写不要标记。不要输出格式示例或代码块。';
function plainForPlan(raw){
 const text=String(raw||''),lines=parseLines(text);if(!lines.length)return text;
 let out='',at=0;for(const l of lines){out+=text.slice(at,l.start)+(l.tagOnly?'':`“${l.translation||l.text}”`);at=l.end;}return out+text.slice(at);
}
async function writePlanned({id,from,text,snap}){
 const ctx=context(),message=ctx?.chat?.[id];
 if(!snap.valid()||!message||String(message.mes||'')!==from)throw new DOMException('已停止','AbortError');
 const prior=message.mes,swipe=message.swipe_id;
 message.mes=text;if(Array.isArray(message.swipes))message.swipes[swipe??0]=text;
 try{if(typeof ctx.saveChat==='function')await ctx.saveChat();else ctx.saveChatDebounced?.();}
 catch(error){const now=ctx.chat?.[id];if(now?.mes===text){now.mes=prior;if(Array.isArray(now.swipes)&&now.swipes[swipe??0]===text)now.swipes[swipe??0]=prior;}throw Error('配音结果已保留，但正文没保存成功：'+(error.message||error));}
 if(typeof ctx.updateMessageBlock==='function')ctx.updateMessageBlock(id,message);
 processor?.refresh?.();queueScan();
}
function attachPlan(){
 app.planGenerate=createPlanGenerate({settings:()=>app.settings,key:()=>app.planKeys?.get()||'',context,fetch:(...a)=>globalThis.fetch(...a)});
 app.plan=createPlanHost({
  wanted:()=>!!app&&!disposed&&app.settings.enabled&&app.settings.voiceMode==='separate',
  snapshot,parseLines,rules:()=>planRules(app.settings,INLINE_PROMPT),
  before:id=>beforeMessages(context()?.chat,id,{plain:plainForPlan}),
  generate:(messages,opts)=>app.planGenerate(messages,opts),
  write:writePlanned,note,afterWrite:()=>{processor?.refresh?.();queueScan();},
 });
}
async function afterSettledReply(id){
 if(!app||disposed)return;
 if(app.settings.voiceMode==='separate'){const planned=await app.plan.consider(id);if(planned?.aborted||!app||disposed)return;}
 await app.prepare?.consider(id);
}
async function planLatest(){
 const id=latestAssistantId();if(id<0){note('没有可配音的助手消息');return;}
 const snap=snapshot(id);if(snap&&parseLines(snap.raw).length){note('这条回复已经有配音标签');return;}
 const result=await app.plan.ensure(id);
 if(result?.written)await app.prepare?.consider(id);
}
function attachPrepare(){
 app.prepare=createPrepareHost({
  wanted:()=>!!app&&!disposed&&app.settings.enabled&&app.settings.autoGenerate&&app.settings.cache,
  snapshot,parseLines,policy:line=>policy(app.settings,line).allowed,
  run:(lines,opts)=>app.engine.run(lines,opts),note,
  decorate:snap=>{const el=document.querySelector(`.mes[mesid="${snap.id}"]`);if(el)decorateWaves(el,snap);},
  onLine:(snap,i,phase,line)=>{if((phase==='generating'||phase==='ready')&&!(app.playing?.id===snap.id&&app.playing.index===i))setWaveState(document,snap.id,i,phase,line.role);},
 });
}
function afterChatEvent(name,id){
 if(name==='CHAT_CHANGED'){app.plan?.reset();app.prepare?.reset();app.engine.stop({all:true});app.playing=null;played.clear();markRoles.clear();}
 else if(name==='MESSAGE_SWIPED'||name==='MESSAGE_DELETED'){app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});app.playing=null;}
 else if(name==='MESSAGE_EDITED'||name==='MESSAGE_UPDATED'){const n=eventId(id);if(app.plan?.touched(n)==='abort')afterSettledReply(n);else if(app.prepare?.touched(n)==='abort')app.prepare.consider(n);if(app.activeSnap&&!app.activeSnap.valid()){app.engine.stop();app.playing=null;}}
 motion?.animateLines();queueScan();
}
function renderSettings(){
 const s=app.draft||app.settings,root=app.root;
 const keyDraft=root.querySelector('[data-key]')?.value||'';
 const planKeyDraft=root.querySelector('[data-plan-key]')?.value||'';
 const prevStatus=root.querySelector('.ivl-status')?.textContent||'等待播放';
 const switchRow=(attrs,title,hint='')=>`<label class="ivl-setting-row"><span class="ivl-row-text"><span class="ivl-row-title">${title}</span>${hint?`<span class="ivl-hint">${hint}</span>`:''}</span><span class="ivl-switch"><input type="checkbox" ${attrs}><span class="ivl-switch-track" aria-hidden="true"></span></span></label>`;
 const field=(label,control)=>`<div class="ivl-field"><span>${label}</span>${control}</div>`;
 const planBlock=(()=>{
  if(s.voiceMode!=='separate')return '';
  const plan=s.planModel||defaultPlanModel(),listed=listConnectionProfiles(context());
  const sources=[['tavern','酒馆当前模型'],['custom','自定义接口']];
  if(listed.available||plan.source==='profile')sources.push(['profile',listed.available?'酒馆连接配置':'酒馆连接配置（当前不可用）']);
  const hints={tavern:'使用宿主当前连接的文字模型（generateRaw），不切换写正文的模型。保存此项时需要宿主提供 generateRaw。',custom:'浏览器直连 OpenAI 兼容 Chat Completions 接口。应用为 HTTPS 时接口也必须是 HTTPS，且必须允许 CORS。请不要填写酒馆 /proxy/。密钥单独存放，不会写入设置。正文仍用酒馆主模型。',profile:listed.available?'用酒馆已保存的连接配置在后台规划，不切换写正文的模型。若配置已被删除，请重新选择。':'当前宿主没有连接配置接口，请改用「酒馆当前模型」或「自定义接口」。'};
  let extra='';
  if(plan.source==='custom'){
   extra+=field('规划接口地址',`<input type="url" data-plan="url" value="${esc(plan.url)}" placeholder="例如 https://api.openai.com/v1" spellcheck="false">`);
   extra+=field('规划模型名',`<input data-plan="model" value="${esc(plan.model)}" spellcheck="false">`);
   extra+=field('温度（0–2）',`<input type="number" min="0" max="2" step="0.05" data-plan="temperature" value="${plan.temperature}">`);
   extra+=field('最长回复',`<input type="number" min="64" max="128000" step="1" data-plan="maxTokens" value="${plan.maxTokens}">`);
   extra+=field(`规划 API Key（${app.planKeys?.get()?'已设置，不回显':'未设置'}）`,`<input type="password" data-plan-key autocomplete="new-password" placeholder="留空保留当前密钥">`);
   extra+=switchRow(`data-plan-persist ${app.planKeys?.saved?'checked':''}`,'保存规划密钥到本机','明文保存在本机独立槽位，不会写入设置。');
   extra+=`<div class="ivl-actions"><button type="button" class="menu_button" data-act="clear-plan-key">清除规划密钥</button></div>`;
  }else if(plan.source==='profile'){
   if(!listed.available)extra+=`<p class="ivl-hint">${hints.profile}</p>`;
   else{
    const known=listed.profiles.some(p=>p.id===plan.profile);
    extra+=field('连接配置',`<select data-plan="profile">${plan.profile&&!known?`<option value="${esc(plan.profile)}" selected>已失效，请重新选择</option>`:''}${listed.profiles.map(p=>`<option value="${esc(p.id)}" ${plan.profile===p.id?'selected':''}>${esc(p.name||p.id)}</option>`).join('')||'<option value="">（没有可用配置）</option>'}</select>`);
    extra+=field('温度（0–2）',`<input type="number" min="0" max="2" step="0.05" data-plan="temperature" value="${plan.temperature}">`);
    extra+=field('最长回复',`<input type="number" min="64" max="128000" step="1" data-plan="maxTokens" value="${plan.maxTokens}">`);
   }
  }
  return `${field('规划模型',`<select data-plan="source">${sources.map(([k,l])=>`<option value="${k}" ${plan.source===k?'selected':''}>${l}</option>`).join('')}</select>`)}<p class="ivl-hint">${hints[plan.source]||hints.tavern}</p>${extra}`;
 })();
 root.innerHTML=`<div class="ivl-body">
 <div class="ivl-entry-controls"><button type="button" class="menu_button" data-act="play-latest">整条播放</button><button type="button" class="menu_button" data-act="stop">停止</button></div>
 <output class="ivl-status" role="status" aria-live="polite">${esc(prevStatus)}</output>
 <p class="ivl-version">版本 0.1.15</p>
 <div class="ivl-update"><button type="button" class="menu_button" data-act="update">检查更新</button></div>
 <p class="ivl-callout">私人提取测试版。仅支持 Fish API，不支持订阅积分、OAuth 或 MCP。只有填写了中转地址时才会走中转，不会在背后改用其他地址。新生成会消耗语音额度。</p>
 <div class="ivl-group">${switchRow(`data-field="enabled" ${s.enabled?'checked':''}`,'启用正文配音')}</div>
 <div class="ivl-group-title">连接</div>
 <div class="ivl-group ivl-pad"><p class="ivl-hint">不探测付费接口，不猜测模型可用性。Fish 原生端点跨域不通时明确报错，不会偷偷改用其他地址。自定义端点和中转会收到密钥和台词，只填你信任的地址。</p>
 ${field('完整 TTS 端点',`<input type="url" data-field="endpoint" value="${esc(s.endpoint)}" spellcheck="false">`)}
 ${field('中转地址',`<input type="url" data-field="relay" value="${esc(s.relay??'')}" placeholder="留空则直连上方端点，例如 https://fish.example.com" spellcheck="false">`)}
 <p class="ivl-hint">用于代理、反代或公益站。留空则使用上方端点；填写后插件会按所选端点协议补上官方路径，粘贴完整 URL 也可以，多余路径会被去掉。中转必须允许 CORS；应用为 HTTPS 时中转也必须是 HTTPS。中转会收到 API 密钥和台词，只填你信任的地址。Android TauriTavern 没有酒馆 /proxy/ 转发，请不要填写 /proxy/https://…。</p>
 ${field('端点协议',`<select data-field="protocol">${[['fish-compat','Fish 兼容（默认）'],['fish-native','Fish 原生 /v1/tts'],['openai','标准 OpenAI 兼容']].map(([k,t])=>`<option value="${k}" ${s.protocol===k?'selected':''}>${t}</option>`).join('')}</select>`)}
 ${field('模型',`<input data-field="model" value="${esc(s.model)}">`)}
 ${field(`API Key（${app.keys.get()?'已设置，不回显':'未设置'}）`,`<input type="password" data-key autocomplete="new-password" placeholder="留空保留当前密钥">`)}
 ${switchRow(`data-persist ${app.keys.saved?'checked':''}`,'保存到本机','明文保存在本机，同源脚本可读取，不会写入扩展设置。')}
 <div class="ivl-actions"><button type="button" class="menu_button" data-act="clear-key">清除密钥</button></div>
 </div>
 <div class="ivl-group-title">播放与生成</div>
 <div class="ivl-group ivl-pad">
 ${field('语速（0.5–2）',`<input type="number" min="0.5" max="2" step="0.05" data-field="speed" value="${s.speed}">`)}
 ${field('音频格式',`<select data-field="format">${['mp3','wav'].map(f=>`<option ${s.format===f?'selected':''}>${f}</option>`).join('')}</select>`)}
 ${switchRow(`data-field="cache" ${s.cache?'checked':''}`,'保存本机语音缓存','写入失败时仍会播放。')}
 ${field('配音方式',`<select data-field="voiceMode">${[['inline','正文里顺手写'],['separate','回复后单独配音']].map(([k,l])=>`<option value="${k}" ${s.voiceMode===k?'selected':''}>${l}</option>`).join('')}</select>`)}
 <p class="ivl-hint">${s.voiceMode==='separate'?'正文模型只管写故事，不注入配音规则。回复写完后，插件按下方「规划模型」再请求一次，把台词写成 &lt;tts&gt; 标签并写回该条消息（当前滑页）。默认用酒馆当前模型；也可改用自定义接口或宿主支持时的连接配置。不会自动播放。失败时可用下面的按钮重试。':'正文模型在回复里直接写配音标签。可打开「向主回复注入台词规则」，或沿用角色卡已有协议。'}</p>
 ${s.voiceMode==='separate'?`<div class="ivl-actions"><button type="button" class="menu_button" data-act="plan-latest">给最新回复配音</button></div>${planBlock}`:''}
 ${switchRow(`data-field="prompt" ${s.prompt?'checked':''}`,'向主回复注入台词规则',s.voiceMode==='separate'?'「回复后单独配音」开启时不会向主回复注入规则，这条只在「正文里顺手写」时生效。':'默认关闭。会向主回复注入 &lt;tts&gt; 规则。')}
 ${switchRow(`data-field="autoGenerate" ${s.autoGenerate?'checked':''}`,'新回复提前生成','默认关闭。打开并保存后，新回复内容稳定（「回复后单独配音」还要等配音标签写回）再后台生成并缓存，不会自动播放；即使之后没点播放也可能计费。需要开启本机语音缓存。')}
 ${switchRow(`data-field="prefetch" ${s.prefetch?'checked':''}`,'整条播放时预取下一句','默认关闭；失败不重发。')}
 ${switchRow(`data-field="allowLoopback" ${s.allowLoopback?'checked':''}`,'允许本机 HTTP 调试','仅允许 localhost 与 127.0.0.1。这里的「安卓」指手机自己，不是电脑上的模拟器。')}
 </div>
 <div class="ivl-group-title">角色</div>
 <div class="ivl-group ivl-pad"><p class="ivl-hint">明确屏蔽优先于缓存、音色、别名和所有生成入口。本版不支持参考音频、默认音色，也不会自动选音色回退。角色多时请打开角色面板：紧凑列表、搜索、点进编辑。</p>
 ${rolesEntryHtml(s.roles)}
 </div>
 <div class="ivl-actions"><button type="button" class="menu_button" data-act="save">保存设置</button><button type="button" class="menu_button" data-act="stop">停止生成/播放</button><button type="button" class="menu_button" data-act="clear-cache" title="清空本扩展缓存">清空缓存</button><button type="button" class="menu_button" data-act="acknowledge" title="可能再次扣费">解除失败保护</button></div>
 <p class="ivl-note">「回复后单独配音」会把 &lt;tts&gt; 标签写进该条消息的存盘正文和当前滑页，只替换匹配到的台词，不会改其他字。无标记的旧消息不会朗读。请勿同时启用其他扩展的同一套配音规则。</p>
 </div>`;
 root.querySelector('[data-key]').value=keyDraft;const planKeyEl=root.querySelector('[data-plan-key]');if(planKeyEl)planKeyEl.value=planKeyDraft;app.status=root.querySelector('.ivl-status');
}

function roleState(){const s=app.draft||app.settings;return {roles:s.roles,roleGroups:s.roleGroups||[],voicePool:s.voicePool||[]};}
function commitRoles(patch){
 const base=app.draft||app.settings;
 const next=normalize({...base,...patch});
 validateRoles(next.roles);
 if(app.draft){app.draft={...app.draft,roles:next.roles,roleGroups:next.roleGroups,voicePool:next.voicePool};}
 const saved=normalize({...app.settings,roles:next.roles,roleGroups:next.roleGroups,voicePool:next.voicePool});
 validateRoles(saved.roles);
 app.settings={...app.settings,roles:saved.roles,roleGroups:saved.roleGroups,voicePool:saved.voicePool};
 const ctx=context();ctx.extensionSettings[NAMESPACE]=structuredClone(app.settings);ctx.saveSettingsDebounced();
 renderSettings();
}
function discoverRoles(target){
 const added=[];
 for(const msg of context().chat||[])if(!msg.is_user)for(const l of parseLines(String(msg.mes||'')))if(l.role&&!roleFor(target,l.role)){target.roles.push(normalizeRole({name:l.role,aliases:[],voice:'',blocked:false}));added.push(l.role);}
 return added;
}
async function auditionRole(role,phrase){
 const gate=auditionGate(role,phrase);
 if(!gate.allowed)throw Error(gate.reason);
 const line={role:role.name||'试听',emotion:'',text:gate.phrase};
 const snapshot=normalize({...app.settings,roles:[normalizeRole({...role,name:role.name||'试听'})]});
 const prev=app.settings;
 app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});
 try{
  app.settings=snapshot;
  await app.engine.run([line],{play:true});
 }finally{app.settings=prev;}
}
function attachRolesPanel(){
 if(app.rolesPanel)return app.rolesPanel;
 const doc=app.root.ownerDocument||document;
 app.rolesPanel=createRolesPanel({
  host:doc.body,doc,history:doc.defaultView?.history,
  getState:roleState,
  persist:patch=>commitRoles(patch),
  discover(){const added=discoverRoles(app.draft?app.draft:(app.draft=structuredClone(app.settings)));if(added.length)commitRoles({roles:app.draft.roles,roleGroups:app.draft.roleGroups,voicePool:app.draft.voicePool});return added;},
  confirm:(title,body)=>Promise.resolve(!!globalThis.confirm(body?title+'\n\n'+body:title)),
  prompt:(title,value)=>globalThis.prompt(title,value),
  notify:(msg,info)=>{note(msg);if(info?.error)warn(msg);},
  audition:auditionRole
 });
 return app.rolesPanel;
}
function collect(){const out={...(app.draft||app.settings)};for(const el of app.root.querySelectorAll('[data-field]'))out[el.dataset.field]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;
 const plan={...(out.planModel||{})};for(const el of app.root.querySelectorAll('[data-plan]'))plan[el.dataset.plan]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;out.planModel=plan;
 out.roles=(app.draft||app.settings).roles;out.roleGroups=(app.draft||app.settings).roleGroups;out.voicePool=(app.draft||app.settings).voicePool;return normalize(out);}
function saveSettings(){const next=collect();if(next.prompt&&typeof context()?.setExtensionPrompt!=='function')throw Error('此宿主未提供提示注入接口，请关闭主回复提示注入');validateRoles(next.roles);checkedEndpoint(next.endpoint,next.allowLoopback);checkedRelay(next.relay,next.allowLoopback);if(!Number.isFinite(next.speed)||next.speed<0.5||next.speed>2)throw Error('语速应为 0.5–2');
 if(next.voiceMode==='separate'){
  const plan=next.planModel||defaultPlanModel();
  if(plan.source==='tavern'&&typeof context()?.generateRaw!=='function')throw Error('此宿主未提供后台生成接口（generateRaw），无法使用酒馆当前模型规划。请改用「自定义接口」或「酒馆连接配置」。');
  if(plan.source==='custom'){checkedPlanUrl(plan.url,next.allowLoopback);if(!String(plan.model||'').trim())throw Error('请填写规划模型名');}
  if(plan.source==='profile'){const listed=listConnectionProfiles(context());if(!listed.available)throw Error('当前宿主不支持连接配置，请改用「酒馆当前模型」或「自定义接口」');if(!plan.profile)throw Error('请选择一个酒馆连接配置');if(!listed.profiles.some(p=>p.id===plan.profile))throw Error('找不到所选的酒馆连接配置，可能已在酒馆里删除，请重新选择');}
 }
 app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});const typed=app.root.querySelector('[data-key]').value;app.keys.set(typed.trim()?typed:app.keys.get(),app.root.querySelector('[data-persist]').checked);
 const planTyped=app.root.querySelector('[data-plan-key]'),planPersist=app.root.querySelector('[data-plan-persist]');
 if(planTyped&&app.planKeys)app.planKeys.set(planTyped.value.trim()?planTyped.value:app.planKeys.get(),!!planPersist?.checked);
 app.settings=next;app.draft=null;app.root.querySelector('[data-key]').value='';if(planTyped)planTyped.value='';
const ctx=context();ctx.extensionSettings[NAMESPACE]=structuredClone(next);ctx.saveSettingsDebounced();inject();processor?.refresh?.();scanMounted();renderSettings();app.rolesPanel?.refresh?.();note('已保存。没有发送任何 TTS 测试请求。');}
function inject(){const ctx=context();if(typeof ctx?.setExtensionPrompt!=='function')return;const s=app.settings;let prompt='';if(s.enabled&&s.prompt&&s.voiceMode!=='separate'){prompt=INLINE_PROMPT;const blocked=s.roles.filter(r=>r.blocked).map(r=>r.name);if(blocked.length)prompt+='这些角色不要写配音标签：'+blocked.join('、')+'。';}ctx.setExtensionPrompt('iphonia.voice-lite',prompt,1,0,false,0);}
async function action(kind,snap,index){
 if(!snap?.valid())return;
 if(kind==='play'&&app.settings.voiceMode==='separate'&&index===undefined&&!parseLines(snap.raw).length){
  note('正在给这条回复配音……');const planned=await app.plan.ensure(snap.id);snap=snapshot(snap.id);
  if(!snap?.valid()||!parseLines(snap.raw).length){note(planned?.reason==='empty'||planned?.reason==='none'?'这条回复还没有可配音的台词':'这条回复还没有配上音，请用「给最新回复配音」重试');return;}
 }
 app.engine.stop();app.target=snap.id;app.activeSnap=snap;app.playing=null;const lines=parseLines(snap.raw);let picked=index===undefined?lines:[lines[index]].filter(Boolean);
 if(!picked.some(l=>policy(app.settings,l).allowed)){note('没有可配音的句子：角色被屏蔽、未绑定音色或扩展已停用。');return;}
 app.warning='';note(kind==='generate'?'提前生成中（不会播放）':'生成/播放中…');
 try{
  const result=await app.engine.run(picked,{play:kind!=='generate',valid:snap.valid,prefetch:kind!=='generate'&&app.settings.prefetch,onLine:(i,phase,line)=>{
   const at=index===undefined?i:index;
   app.playing=phase==='played'||phase==='ready'?null:{id:snap.id,index:at,phase};
   if(phase==='played')played.add(playedKey(snap.id,at));
   setWaveState(document,snap.id,at,phase,line.role);
   motion?.animateLines();
  }});
  if(snap.valid())note(`完成 ${result.count} 句，跳过 ${result.skipped} 句${app.warning?'；'+app.warning:''}`);
 }catch(error){note(errorText(error));}
 finally{if(app?.playing?.id===snap.id)app.playing=null;if(snap.valid()){const el=document.querySelector(`.mes[mesid="${snap.id}"]`);if(el)decorateWaves(el,snap);}else motion?.animateLines();}
}
function waveLabel(state,role){const labels={unbound:'还没有配音',ungenerated:'未生成，点击生成并播放',ready:'可以播放',played:'已播放，点击再次朗读',generating:'正在生成',playing:'正在播放',waiting:'等待中'};return (role?role+'：':'')+(labels[state]||'');}
function setWaveState(root,id,index,state,role){
 for(const owner of (root||document).querySelectorAll(`[data-ivl-token="${marker}"][data-ivl-line="${index}"]`)){
  const mes=owner.closest('.mes[mesid]');if(mes&&Number(mes.getAttribute('mesid'))!==id)continue;
  const button=owner.querySelector('[data-ivl-action="line"]');if(!button)continue;
  button.setAttribute('data-ivl-state',state);
  const label=waveLabel(state,role);button.setAttribute('title',label);if(label)button.setAttribute('aria-label',label);
  button.setAttribute('aria-busy',String(state==='generating'));
 }
}
async function lineState(line){
 const p=policy(app.settings,line);if(!p.allowed)return 'unbound';
 try{const key=await sha256Hex(fingerprint(buildRequest(app.settings,line)));const cached=app.settings.cache?await app.cache.get(key).catch(()=>null):null;return cached?'ready':'ungenerated';}
 catch{return roleFor(app.settings,line.role)?.voice?'ungenerated':'unbound';}
}
async function decorateWaves(element,snap){
 if(!app||!snap?.valid())return;
 const lines=parseLines(snap.raw),ticket=element.ivlDecorate=(element.ivlDecorate||0)+1;
 for(const owner of element.querySelectorAll(`[data-ivl-token="${marker}"][data-ivl-line]`)){
  const index=Number(owner.dataset.ivlLine),line=lines[index];if(!line)continue;
  let state=await lineState(line);
  const live=app.playing?.id===snap.id&&app.playing.index===index?app.playing.phase:null;
  state=decorateState(state,{heard:played.has(playedKey(snap.id,index)),phase:live});
  if(element.ivlDecorate!==ticket||!snap.valid()||!owner.isConnected)return;
  setWaveState(element,snap.id,index,state,line.role);
 }
 motion?.animateLines();
}
function applyTypography(id,element,content){
 if(!app||!app.settings.enabled)return ()=>{};
 const snap=snapshot(Number(id));if(!snap)return ()=>{};
 const lines=parseLines(snap.raw);if(!lines.length)return ()=>{};
 const box=content||element.querySelector('.mes_text')||element;
 if(box&&!box.querySelector('textarea')&&!box.querySelector(`[data-ivl-token="${marker}"]`)){
  const ctx=context(),msg=snap.message;
  if(typeof ctx?.messageFormatting==='function'&&!hooked){
   box.innerHTML=ctx.messageFormatting(renderFromLines(snap.raw,lines,marker,lines.map(isInner)),msg.name,msg.is_system,msg.is_user,snap.id,msg.extra?.uses_system_ui?{MESSAGE_ALLOW_SYSTEM_UI:true}:{},false);
  }else box.innerHTML=ensureWavesHtml(box.innerHTML,snap.raw,marker);
 }
 decorateWaves(element,snap);
 return ()=>{if(app?.target===snap.id&&!snap.valid())app.engine.stop();};
}
function scanMounted(){if(!app)return;if(managed()){for(const [el,m] of mounts)if(m.chat===context()?.chat&&m.raw===String(m.chat[m.id]?.mes||'')&&!m.signal.aborted)applyTypography(m.id,el,el.querySelector('.mes_text'));return;}for(const el of document.querySelectorAll('#chat .mes[mesid]'))applyTypography(el.getAttribute('mesid'),el);}
function queueScan(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;if(app&&!disposed)scanMounted();});}
function onChatClick(event){
 if(!app?.settings.enabled)return;
 const hit=resolveWaveClick(event.target,marker);if(!hit)return;
 event.preventDefault();
 const snap=snapshot(hit.id);
 if(!snap){note('找不到这段声波所在的消息，请刷新后再试');return;}
 if(hit.action==='line')action('play',snap,hit.index);
}
export async function registerChatSurface(){
 const api=globalThis.__TAURITAVERN__?.api?.chatSurface;
 if(!api?.isManagedOwnershipRequired?.()||registration)return;
 if(api.protocolVersion!==1)throw Error('iPhonia Voice Lite 不认识此 ChatSurface 版本');
 if(typeof api.registerContentProcessor==='function'&&!processor){
  processor=api.registerContentProcessor({id:'iphonia-voice-lite/message-content',async prepare({message,mesid,signal},renderBase){
   const html=await renderBase();
   if(signal?.aborted||!app?.settings.enabled||message?.is_user||message?.is_system)return html;
   const raw=String(message?.mes||'');
   return ensureWavesHtml(html,raw,marker);
  }});
 }
 registration=api.registerParticipant({id:'iphonia-voice-lite/message-controls',protocolVersion:1,
  prepareContent({mesid,content}){
   if(!app?.settings.enabled||disposed||!content)return;
   const message=context()?.chat?.[mesid];if(!message||message.is_user||message.is_system)return;
   const raw=String(message.mes||'');if(!parseLines(raw).length)return;
   if(!content.querySelector(`[data-ivl-token="${marker}"]`))content.innerHTML=ensureWavesHtml(content.innerHTML,raw,marker);
  },
  didCommitContent({mesid,element,content,signal}){
   if(disposed)return;
   const m={id:mesid,signal,chat:context()?.chat,raw:String(context()?.chat?.[mesid]?.mes||'')};mounts.set(element,m);
   const off=applyTypography(mesid,element,content);
   return ()=>{if(mounts.get(element)===m)mounts.delete(element);off();};
  }
 })||true;
 await initialize();
}
function subscribe(ctx,name,fn){const event=ctx.eventTypes?.[name];if(event){ctx.eventSource.on(event,fn);listeners.push(()=>ctx.eventSource.removeListener(event,fn));}}
function settingsMount(){return document.getElementById('extensions_settings2')??document.getElementById('extensions_settings');}
function ensureSettingsShell(){
 let shell=document.getElementById('iphonia-voice-lite-settings');
 if(!shell){
  const mount=settingsMount();if(!mount)throw Error('未发现扩展设置容器；请等待宿主加载后刷新');
  shell=document.createElement('div');shell.id='iphonia-voice-lite-settings';
  shell.innerHTML='<div class="inline-drawer"><div class="inline-drawer-toggle inline-drawer-header"><b>iPhonia Voice Lite</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div><div class="inline-drawer-content ivl-settings" style="display:none"></div></div>';
  mount.append(shell);
 }
 const root=shell.querySelector('.inline-drawer-content.ivl-settings');
 if(!root)throw Error('设置面板结构损坏');
 return {shell,root};
}
export async function initialize(){if(app)return app;if(disposed)return null;if(initializing)return initializing;
 initializing=(async()=>{
 const ctx=context();if(!ctx?.extensionSettings||!ctx?.eventSource?.on||!ctx?.saveSettingsDebounced)throw Error('未发现兼容的 SillyTavern 宿主接口');
 const {shell,root}=ensureSettingsShell();
 const settings=normalize(ctx.extensionSettings[NAMESPACE]);ctx.extensionSettings[NAMESPACE]=structuredClone(settings);ctx.saveSettingsDebounced();
 const keys=new KeySession(settings.scope,safeStorage());const planKeys=new KeySession(settings.scope,safeStorage(),'planKey');const sink=new BrowserAudio();const cache=new AudioCache(settings.scope,warn,globalThis.indexedDB,{limit:async()=>100*1024*1024});
 app={settings,keys,planKeys,sink,cache,shell,root,target:null,status:null};const instance=app;app.engine=new VoiceEngine({settings:()=>instance.settings,key:()=>keys.get(),cache,sink,notice:warn,storage:safeStorage(),scope:settings.scope});attachPrepare();attachPlan();renderSettings();
 root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
  switch(b.dataset.act){
   case 'save':saveSettings();break;
   case 'play-latest':{const chat=context()?.chat||[];let id=-1;for(let i=chat.length-1;i>=0;i--)if(chat[i]&&!chat[i].is_user&&!chat[i].is_system){id=i;break;}const snap=snapshot(id);if(!snap){note('没有可播放的助手消息');break;}await action('play',snap);break;}
   case 'stop':app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});app.playing=null;motion?.animateLines();note('已停止；已发送请求不保证停止计费');break;
   case 'plan-latest':await planLatest();break;
   case 'open-roles':attachRolesPanel().open();break;
   case 'clear-plan-key':app.planKeys?.clear();if(app.root.querySelector('[data-plan-key]'))app.root.querySelector('[data-plan-key]').value='';renderSettings();note('规划密钥已清除');break;
   case 'clear-key':app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});keys.clear();app.root.querySelector('[data-key]').value='';renderSettings();note('本机及会话密钥已清除');break;
   case 'clear-cache':if(globalThis.confirm('只清空 iPhonia Voice Lite 的语音缓存？')){app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});await cache.clear();note('缓存已清空');}break;
   case 'acknowledge':if(globalThis.confirm('先去 Fish 检查生成记录。解除后再次点击可能重复扣费，仍要解除？')){app.engine.acknowledge();note('已手动解除失败保护；没有自动重试');}break;
   case 'update':{b.disabled=true;try{const target=resolveUpdateTarget({scriptUrl:import.meta.url,document});const result=await requestExtensionUpdate({fetch:globalThis.fetch.bind(globalThis),headers:updateRequestHeaders(context()),extensionName:target.extensionName,global:target.global});applyUpdateResult(result,{toastr:globalThis.toastr,location:globalThis.location});note(result.kind==='updated'?TOAST_RELOAD:result.kind==='upToDate'?TOAST_UP_TO_DATE:result.message||'更新失败');}finally{b.disabled=false;}break;}
  }
 }catch(error){if(b.dataset.act==='update')globalThis.toastr?.error?.(errorText(error),DISPLAY_NAME+' 更新失败');note(errorText(error));}});
 root.addEventListener('change',e=>{if(e.target?.matches?.('[data-field="voiceMode"],[data-plan="source"]')){app.draft=collect();renderSettings();}});
 for(const name of ['CHAT_CHANGED','MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED'])subscribe(ctx,name,id=>afterChatEvent(name,id));
 for(const name of ['CHARACTER_MESSAGE_RENDERED','GENERATION_ENDED'])subscribe(ctx,name,id=>{queueScan();afterSettledReply(name==='GENERATION_ENDED'?latestAssistantId():eventId(id));});
 subscribe(ctx,'GENERATION_AFTER_COMMANDS',inject);subscribe(ctx,'MESSAGE_RECEIVED',id=>{queueScan();afterSettledReply(eventId(id));});
 if(!hooked){const result=installFormatterHooks(ctx,{getEnabled:()=>!!app?.settings.enabled&&!disposed,marker,markRoles});hooked=result.hooked;}
 document.addEventListener('click',onChatClick,true);listeners.push(()=>document.removeEventListener('click',onChatClick,true));
 lineMedia=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')||null;
 motion=createWaveMotion({document:()=>document,requestAnimationFrame:fn=>globalThis.requestAnimationFrame(fn),cancelAnimationFrame:id=>globalThis.cancelAnimationFrame(id),levels:()=>app?.engine?.sink?.levels?.()||[],playing:()=>app?.playing?.phase==='playing',reducedMotion:()=>!!lineMedia?.matches,hidden:()=>!!document.hidden});
 const syncWaveMotion=()=>motion?.animateLines();
 if(lineMedia?.addEventListener)lineMedia.addEventListener('change',syncWaveMotion);else lineMedia?.addListener?.(syncWaveMotion);
 document.addEventListener('visibilitychange',syncWaveMotion);
 listeners.push(()=>{if(lineMedia?.removeEventListener)lineMedia.removeEventListener('change',syncWaveMotion);else lineMedia?.removeListener?.(syncWaveMotion);document.removeEventListener('visibilitychange',syncWaveMotion);motion?.stop();motion=null;lineMedia=null;});
 const api=globalThis.__TAURITAVERN__?.api?.chatSurface;if(!api?.isManagedOwnershipRequired?.()){
  const chat=document.querySelector('#chat');if(chat){observer=new MutationObserver(records=>{const ours=n=>n.nodeType===1&&(n.classList?.contains('ivl-utterance')||n.closest?.('.ivl-utterance, [data-ivl-line]'));const external=records.some(r=>!r.target.closest?.('.ivl-utterance, [data-ivl-line]')&&[...r.addedNodes,...r.removedNodes].some(n=>!ours(n)));if(external){if(app.target!==null&&!app.activeSnap?.valid())app.engine.stop();queueScan();}});observer.observe(chat,{childList:true,subtree:true});}
 }
 inject();scanMounted();return app;
 })().finally(()=>{initializing=null;});return initializing;
}
export function onExtensionUpdated(){announceReload({toastr:globalThis.toastr,location:globalThis.location});}
export function disable(){if(!app)return;app.plan?.cancel();app.prepare?.cancel();app.engine.stop({all:true});app.playing=null;motion?.animateLines();app.settings.enabled=false;context().extensionSettings[NAMESPACE]=structuredClone(app.settings);context().saveSettingsDebounced();inject();processor?.refresh?.();renderSettings();}
export function enable(){if(!app)return initialize();app.settings.enabled=true;context().extensionSettings[NAMESPACE]=structuredClone(app.settings);context().saveSettingsDebounced();inject();processor?.refresh?.();scanMounted();renderSettings();}
export async function dispose(){if(disposed)return;disposed=true;observer?.disconnect();observer=null;for(const off of listeners.splice(0))off();mounts.clear();played.clear();markRoles.clear();if(app){app.plan?.cancel();app.prepare?.cancel();app.settings.enabled=false;inject();app.rolesPanel?.dispose?.();app.shell.remove();app.keys.close();app.planKeys?.close();await app.engine.close();app=null;}}
function boot(){initialize().catch(error=>{console.warn('iPhonia Voice Lite：'+errorText(error));});}
if(typeof document!=='undefined'){
 globalThis.addEventListener('pagehide',()=>{app?.plan?.cancel();app?.prepare?.cancel();app?.engine.stop({all:true});if(app)app.playing=null;motion?.stop();app?.keys.close();app?.planKeys?.close();},{once:true});
 const ctx=context();if(ctx?.eventSource?.on&&ctx.eventTypes?.APP_READY){ctx.eventSource.on(ctx.eventTypes.APP_READY,boot);listeners.push(()=>ctx.eventSource.removeListener(ctx.eventTypes.APP_READY,boot));}
 if(document.readyState==='complete')boot();else globalThis.addEventListener('load',boot,{once:true});
}
