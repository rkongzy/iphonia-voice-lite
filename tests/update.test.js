import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {
 DISPLAY_NAME,TOAST_RELOAD,TOAST_UP_TO_DATE,RELOAD_DELAY_MS,
 folderFromScriptUrl,resolveUpdateTarget,classifyUpdateResult,
 announceReload,applyUpdateResult,requestExtensionUpdate,updateRequestHeaders
} from '../core/update.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=async name=>readFile(path.join(root,name),'utf8');

test('folder and API name are detected from the installed script URL',()=>{
 assert.equal(folderFromScriptUrl('https://host/scripts/extensions/third-party/iphonia-voice-lite/index.js'),'iphonia-voice-lite');
 assert.equal(folderFromScriptUrl('/scripts/extensions/third-party/custom-folder/index.js?v=1'),'custom-folder');
 assert.equal(folderFromScriptUrl('https://host/scripts/extensions/third-party/my%20ext/index.js'),'my ext');
 assert.equal(folderFromScriptUrl('https://host/other/index.js'),'');
 assert.equal(folderFromScriptUrl('not a url ://'),'');
 const target=resolveUpdateTarget({scriptUrl:'https://app/scripts/extensions/third-party/iphonia-voice-lite/index.js'});
 assert.deepEqual(target,{folder:'iphonia-voice-lite',extensionName:'/iphonia-voice-lite',global:false});
});

test('resolveUpdateTarget prefers the host list data-name and global icon',()=>{
 const document={querySelectorAll(){return [
  {dataset:{name:'/other-ext'},querySelector:()=>null},
  {dataset:{name:'/iphonia-voice-lite'},querySelector:sel=>sel==='.fa-server'?{}:null},
 ];}};
 const target=resolveUpdateTarget({scriptUrl:'https://app/scripts/extensions/third-party/iphonia-voice-lite/index.js',document});
 assert.equal(target.extensionName,'/iphonia-voice-lite');
 assert.equal(target.global,true);
});

test('classifyUpdateResult distinguishes up-to-date, updated, and errors',()=>{
 assert.deepEqual(classifyUpdateResult({ok:true,data:{isUpToDate:true}}),{kind:'upToDate'});
 assert.deepEqual(classifyUpdateResult({ok:true,data:{isUpToDate:false,shortCommitHash:'abc1234'}}),{kind:'updated'});
 assert.deepEqual(classifyUpdateResult({ok:true,data:{}}),{kind:'updated'});
 assert.deepEqual(classifyUpdateResult({ok:false,text:'busy',statusText:'Conflict'}),{kind:'error',message:'busy'});
 assert.deepEqual(classifyUpdateResult({ok:false,statusText:'Server Error'}),{kind:'error',message:'Server Error'});
});

test('successful file-changing update toasts and reloads after 3s; up-to-date and errors do not',()=>{
 const toasts=[];let reloads=0,delayMs=null,queued=null;
 const deps={toastr:{success:(m,t)=>toasts.push(['success',m,t]),error:(m,t)=>toasts.push(['error',m,t])},location:{reload(){reloads++;}},delay:(fn,ms)=>{delayMs=ms;queued=fn;}};
 applyUpdateResult({kind:'upToDate'},deps);
 assert.deepEqual(toasts,[['success',TOAST_UP_TO_DATE,DISPLAY_NAME]]);
 assert.equal(reloads,0);assert.equal(queued,null);
 toasts.length=0;
 applyUpdateResult({kind:'error',message:'权限不足'},deps);
 assert.deepEqual(toasts,[['error','权限不足',DISPLAY_NAME+' 更新失败']]);
 assert.equal(reloads,0);assert.equal(queued,null);
 toasts.length=0;
 applyUpdateResult({kind:'updated'},deps);
 assert.deepEqual(toasts,[['success',TOAST_RELOAD,DISPLAY_NAME]]);
 assert.equal(delayMs,RELOAD_DELAY_MS);assert.equal(RELOAD_DELAY_MS,3000);assert.equal(reloads,0);
 queued();assert.equal(reloads,1);
 toasts.length=0;reloads=0;queued=null;delayMs=null;
 announceReload(deps);
 assert.deepEqual(toasts,[['success',TOAST_RELOAD,DISPLAY_NAME]]);
 queued();assert.equal(reloads,1);
});

test('requestExtensionUpdate posts the detected id and maps API outcomes',async()=>{
 const calls=[];
 const fetch=async(url,init)=>{calls.push({url,...init});return {ok:true,statusText:'OK',async text(){return JSON.stringify({isUpToDate:true});}};}
 let result=await requestExtensionUpdate({fetch,headers:{'Content-Type':'application/json','X-CSRF-Token':'t'},extensionName:'/iphonia-voice-lite',global:false});
 assert.equal(result.kind,'upToDate');
 assert.equal(calls[0].url,'/api/extensions/update');
 assert.equal(calls[0].method,'POST');
 assert.equal(JSON.parse(calls[0].body).extensionName,'/iphonia-voice-lite');
 assert.equal(JSON.parse(calls[0].body).global,false);
 const fetchUpdated=async()=>({ok:true,statusText:'OK',async text(){return JSON.stringify({isUpToDate:false,shortCommitHash:'deadbee'});}});
 assert.equal((await requestExtensionUpdate({fetch:fetchUpdated,extensionName:'/custom-folder',global:true})).kind,'updated');
 const fetchFail=async()=>({ok:false,statusText:'Forbidden',async text(){return 'You don\'t have permission';}});
 result=await requestExtensionUpdate({fetch:fetchFail,extensionName:'/iphonia-voice-lite'});
 assert.equal(result.kind,'error');
 assert.match(result.message,/permission/i);
 await assert.rejects(()=>requestExtensionUpdate({fetch,extensionName:''}),/安装目录/);
});

test('updateRequestHeaders merge CSRF from the host context',()=>{
 const headers=updateRequestHeaders({getRequestHeaders:()=>({'X-CSRF-Token':'abc','Content-Type':'application/json'})});
 assert.equal(headers['X-CSRF-Token'],'abc');
 assert.equal(headers['Content-Type'],'application/json');
});

test('panel button, host update hook, and toast copy are wired in source',async()=>{
 const [index,manifest,css]=await Promise.all(['index.js','manifest.json','style.css'].map(read));
 const hooks=JSON.parse(manifest).hooks;
 assert.equal(hooks.update,'onExtensionUpdated');
 assert.equal(JSON.parse(manifest).auto_update,false);
 assert.match(index,/export function onExtensionUpdated\(/);
 assert.match(index,/announceReload\(/);
 assert.match(index,/case 'update':/);
 assert.match(index,/data-act="update">检查更新</);
 assert.match(index,/class="ivl-update"/);
 assert.match(index,/resolveUpdateTarget\(\{scriptUrl:import\.meta\.url/);
 assert.match(index,/requestExtensionUpdate\(/);
 assert.match(index,/applyUpdateResult\(/);
 assert.match(index,/TOAST_RELOAD/);
 assert.match(index,/TOAST_UP_TO_DATE/);
 assert.doesNotMatch(index,/现在刷新吗/);
 assert.doesNotMatch(index,/confirm\([^)]*刷新/);
 assert.match(css,/\.ivl-update\s*\{/);
 assert.doesNotMatch(css,/#iphonia-voice-lite-settings\s+\.inline-drawer-header[^{]*\{[^}]*ivl-update/);
 assert.equal(TOAST_RELOAD,'更新成功，准备刷新页面以生效...');
 assert.equal(TOAST_UP_TO_DATE,'已是最新版本，无需更新');
 assert.equal(DISPLAY_NAME,'iPhonia Voice Lite');
});
