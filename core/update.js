export const DISPLAY_NAME='iPhonia Voice Lite';
export const TOAST_RELOAD='更新成功，准备刷新页面以生效...';
export const TOAST_UP_TO_DATE='已是最新版本，无需更新';
export const RELOAD_DELAY_MS=3000;

export function folderFromScriptUrl(scriptUrl){
 try{
  const path=new URL(String(scriptUrl||''),'https://local.invalid').pathname;
  const match=path.match(/\/scripts\/extensions\/third-party\/([^/]+)\//);
  return match?decodeURIComponent(match[1]):'';
 }catch{return '';}
}

export function resolveUpdateTarget({scriptUrl,document}={}){
 const folder=folderFromScriptUrl(scriptUrl);
 if(!folder)throw Error('无法确定本扩展的安装目录，请从扩展管理页更新');
 const preferred='/'+folder;
 const aliases=new Set([preferred,folder,'third-party/'+folder,'third-party'+preferred]);
 let global=false,extensionName=preferred;
 const blocks=document?.querySelectorAll?.('.extension_block[data-name]')||[];
 for(const block of blocks){
  const name=String(block.dataset.name||'');
  if(!name)continue;
  if(aliases.has(name)||name.endsWith('/'+folder)){
   extensionName=name;
   global=!!block.querySelector('.fa-server');
   break;
  }
 }
 return {folder,extensionName,global};
}

export function updateRequestHeaders(ctx){
 const headers=typeof ctx?.getRequestHeaders==='function'?ctx.getRequestHeaders():typeof globalThis.getRequestHeaders==='function'?globalThis.getRequestHeaders():{};
 return {'Content-Type':'application/json',...headers||{}};
}

export function classifyUpdateResult({ok,data,text,statusText}={}){
 if(!ok){
  const message=String(text||statusText||'').trim()||'更新失败';
  return {kind:'error',message};
 }
 if(data?.isUpToDate)return {kind:'upToDate'};
 return {kind:'updated'};
}

export function announceReload({toastr,location,delay=globalThis.setTimeout,delayMs=RELOAD_DELAY_MS}={}){
 toastr?.success?.(TOAST_RELOAD,DISPLAY_NAME);
 delay(()=>location.reload(),delayMs);
}

export function applyUpdateResult(result,deps={}){
 const {toastr}=deps;
 if(result?.kind==='upToDate'){
  toastr?.success?.(TOAST_UP_TO_DATE,DISPLAY_NAME);
  return result;
 }
 if(result?.kind==='updated'){
  announceReload(deps);
  return result;
 }
 toastr?.error?.(result?.message||'更新失败',DISPLAY_NAME+' 更新失败');
 return result;
}

export async function requestExtensionUpdate({fetch,headers,extensionName,global=false}={}){
 if(typeof fetch!=='function')throw Error('当前环境无法请求更新接口');
 if(!extensionName)throw Error('无法确定本扩展的安装目录，请从扩展管理页更新');
 const response=await fetch('/api/extensions/update',{method:'POST',headers,body:JSON.stringify({extensionName,global})});
 const raw=await response.text();
 let data=null,text='';
 if(raw){
  try{data=JSON.parse(raw);}catch{text=raw;}
 }
 if(!response.ok&&!text)text=raw||response.statusText;
 return classifyUpdateResult({ok:response.ok,data,text:text||raw,statusText:response.statusText});
}
