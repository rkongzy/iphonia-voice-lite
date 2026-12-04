import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPlanKeyDraft,planSettingsHtml,validatePlanSettings} from '../core/plan-settings.js';
import {defaultPlanModel,normalize} from '../core/settings.js';
import {KeySession} from '../core/keys.js';
import {escapeHTML as esc} from '../upstream/protocol.js';

const field=(label,control)=>`<div class="ivl-field"><span>${label}</span>${control}</div>`;
const switchRow=(attrs,title,hint='')=>`<label class="ivl-setting-row">${title}${hint}${attrs}</label>`;

test('规划模型区块只在回复后单独配音时出现',()=>{
 const plan=defaultPlanModel();
 const listed={available:false,profiles:[]};
 assert.equal(planSettingsHtml({voiceMode:'inline',plan,listed,esc,field,switchRow}),'');
 const html=planSettingsHtml({voiceMode:'separate',plan,listed,esc,field,switchRow});
 assert.match(html,/规划模型/);
 assert.match(html,/酒馆当前模型/);
 assert.match(html,/data-plan="source"/);
 assert.doesNotMatch(html,/data-plan="url"/);
});

test('保存自定义规划时拒绝 /proxy/，模型名为空也会拒绝',()=>{
 assert.throws(()=>validatePlanSettings({source:'custom',url:'/proxy/https://api.example.com/v1',model:'x'},{allowLoopback:false}),/不要填写 \/proxy/);
 assert.throws(()=>validatePlanSettings({source:'custom',url:'https://api.example.com/v1',model:'  '},{}),/请填写规划模型名/);
 validatePlanSettings({source:'custom',url:'https://api.example.com/v1',model:'x'},{});
});

test('保存酒馆当前模型时需要 generateRaw，自定义和连接配置不需要',()=>{
 assert.throws(()=>validatePlanSettings({source:'tavern'},{}),/generateRaw/);
 validatePlanSettings({source:'tavern'},{generateRaw:async()=>''});
 validatePlanSettings({source:'custom',url:'https://api.example.com/v1',model:'x'},{});
 validatePlanSettings({source:'profile',profile:'p1'},{listed:{available:true,profiles:[{id:'p1',name:'A'}]}});
});

test('空的规划密钥输入会保留当前密钥，清除规划密钥仍然有效',()=>{
 const map=new Map();
 const store={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const session=new KeySession('unit',store,'planKey');
 session.set('keep-me',true);
 applyPlanKeyDraft(session,'',true);
 assert.equal(session.get(),'keep-me');
 assert.equal(map.get('iphoniaVoiceLite.planKey.unit'),'keep-me');
 applyPlanKeyDraft(session,'new-secret',true);
 assert.equal(session.get(),'new-secret');
 session.clear();
 assert.equal(session.get(),'');
 assert.equal(map.has('iphoniaVoiceLite.planKey.unit'),false);
});

test('设置规范化仍不写入 planKey，默认源仍是酒馆当前模型',()=>{
 const s=normalize({planKey:'sk-secret',planApiKey:'sk-secret',planModel:{source:'custom',url:'https://api.example.com/v1',model:'x'}});
 assert.equal(s.planKey,undefined);
 assert.equal(s.planApiKey,undefined);
 assert.equal(normalize({}).planModel.source,'tavern');
});
