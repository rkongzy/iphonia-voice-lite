// Only this extension's own key slot is read. Never reads ST/Fish/other-extension credentials.
export class KeySession{
 constructor(scope,storage,kind='key'){this.storage=storage;this.slot='iphoniaVoiceLite.'+kind+'.'+scope;this.value='';this.saved=false;try{const v=storage?.getItem(this.slot);if(v){this.value=v;this.saved=true;}}catch{}}
 set(input,persist=false){let value=String(input??'').trim().replace(/^Bearer\s+/i,'');if(value.length>4096||/[\s\x00-\x1f\x7f]/.test(value))throw Error('API Key 格式无效，请重新复制');
  // Do not retain an old persisted credential when the user selects session-only.
  try{if(persist&&value)this.storage.setItem(this.slot,value);else this.storage?.removeItem(this.slot);}catch{throw Error('本机密钥存储不可用；请取消“保存到本机”后重试');}
  this.value=value;this.saved=persist&&!!value;
 }
 clear(){this.set('',false);}
 get(){return this.value;}
 close(){this.value='';}
}
