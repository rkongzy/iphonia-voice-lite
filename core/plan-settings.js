import {checkedPlanUrl} from './request.js';
import {defaultPlanModel,normalizePlanModel} from './settings.js';

export const MISSING_GENERATE_RAW='此宿主未提供后台生成接口（generateRaw），无法使用酒馆当前模型规划。请改用「自定义接口」或「酒馆连接配置」。';

export function validatePlanSettings(plan,{allowLoopback=false,generateRaw,listed}={}){
 const p=normalizePlanModel(plan);
 if(p.source==='tavern'&&typeof generateRaw!=='function')throw Error(MISSING_GENERATE_RAW);
 if(p.source==='custom'){checkedPlanUrl(p.url,allowLoopback===true);if(!String(p.model||'').trim())throw Error('请填写规划模型名');}
 if(p.source==='profile'){
  const avail=listed||{available:false,profiles:[]};
  if(!avail.available)throw Error('当前宿主不支持连接配置，请改用「酒馆当前模型」或「自定义接口」');
  if(!p.profile)throw Error('请选择一个酒馆连接配置');
  if(!avail.profiles.some(x=>x.id===p.profile))throw Error('找不到所选的酒馆连接配置，可能已在酒馆里删除，请重新选择');
 }
}

export function applyPlanKeyDraft(session,typed,persist){
 if(!session)return;
 const value=String(typed??'').trim();
 session.set(value?typed:session.get(),!!persist);
}

export function planSettingsHtml({voiceMode,plan,listed,planKeySet=false,planKeySaved=false,esc,field,switchRow}){
 if(voiceMode!=='separate')return '';
 const model=plan&&typeof plan==='object'?plan:defaultPlanModel();
 const avail=listed||{available:false,profiles:[]};
 const sources=[['tavern','酒馆当前模型'],['custom','自定义接口']];
 if(avail.available||model.source==='profile')sources.push(['profile',avail.available?'酒馆连接配置':'酒馆连接配置（当前不可用）']);
 const hints={tavern:'使用宿主当前连接的文字模型（generateRaw），不切换写正文的模型。保存此项时需要宿主提供 generateRaw。',custom:'浏览器直连 OpenAI 兼容 Chat Completions 接口。应用为 HTTPS 时接口也必须是 HTTPS，且必须允许 CORS。请不要填写酒馆 /proxy/。密钥单独存放，不会写入设置。正文仍用酒馆主模型。',profile:avail.available?'用酒馆已保存的连接配置在后台规划，不切换写正文的模型。若配置已被删除，请重新选择。':'当前宿主没有连接配置接口，请改用「酒馆当前模型」或「自定义接口」。'};
 let extra='';
 if(model.source==='custom'){
  extra+=field('规划接口地址',`<input type="url" data-plan="url" value="${esc(model.url)}" placeholder="例如 https://api.openai.com/v1" spellcheck="false">`);
  extra+=field('规划模型名',`<input data-plan="model" value="${esc(model.model)}" spellcheck="false">`);
  extra+=field('温度（0–2）',`<input type="number" min="0" max="2" step="0.05" data-plan="temperature" value="${model.temperature}">`);
  extra+=field('最长回复',`<input type="number" min="64" max="128000" step="1" data-plan="maxTokens" value="${model.maxTokens}">`);
  extra+=field(`规划 API Key（${planKeySet?'已设置，不回显':'未设置'}）`,`<input type="password" data-plan-key autocomplete="new-password" placeholder="留空保留当前密钥">`);
  extra+=switchRow(`data-plan-persist ${planKeySaved?'checked':''}`,'保存规划密钥到本机','明文保存在本机独立槽位，不会写入设置。');
  extra+=`<div class="ivl-actions"><button type="button" class="menu_button" data-act="clear-plan-key">清除规划密钥</button></div>`;
 }else if(model.source==='profile'){
  if(!avail.available)extra+=`<p class="ivl-hint">${hints.profile}</p>`;
  else{
   const known=avail.profiles.some(p=>p.id===model.profile);
   extra+=field('连接配置',`<select data-plan="profile">${model.profile&&!known?`<option value="${esc(model.profile)}" selected>已失效，请重新选择</option>`:''}${avail.profiles.map(p=>`<option value="${esc(p.id)}" ${model.profile===p.id?'selected':''}>${esc(p.name||p.id)}</option>`).join('')||'<option value="">（没有可用配置）</option>'}</select>`);
   extra+=field('温度（0–2）',`<input type="number" min="0" max="2" step="0.05" data-plan="temperature" value="${model.temperature}">`);
   extra+=field('最长回复',`<input type="number" min="64" max="128000" step="1" data-plan="maxTokens" value="${model.maxTokens}">`);
  }
 }
 return `${field('规划模型',`<select data-plan="source">${sources.map(([k,l])=>`<option value="${k}" ${model.source===k?'selected':''}>${l}</option>`).join('')}</select>`)}<p class="ivl-hint">${hints[model.source]||hints.tavern}</p>${extra}`;
}
