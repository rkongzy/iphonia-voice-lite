import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=async name=>readFile(path.join(root,name),'utf8');

test('version is 0.1.2 across package, manifest, and settings title', async()=>{
 const [pkg,manifest,index,readme]=await Promise.all(['package.json','manifest.json','index.js','README.md'].map(read));
 assert.match(pkg,/"version": "0.1.2"/);
 assert.match(manifest,/"version": "0.1.2"/);
 assert.match(index,/iPhonia Voice Lite · 0\.1\.2/);
 assert.match(readme,/iPhonia Voice Lite 0\.1\.2/);
 assert.match(manifest,/"display_name": "iPhonia Voice Lite"/);
});

test('settings chrome uses soft cards, fields, and check hierarchy', async()=>{
 const [index,css]=await Promise.all(['index.js','style.css'].map(read));
 assert.match(index,/class="ivl-card"/);
 assert.match(index,/class="ivl-card-title">连接</);
 assert.match(index,/class="ivl-card-title">播放与生成</);
 assert.match(index,/class="ivl-card-title">角色</);
 assert.match(index,/class="ivl-field"/);
 assert.match(index,/class="ivl-field-label"/);
 assert.match(index,/class="ivl-switch-row"/);
 assert.match(index,/class="ivl-check-title"/);
 assert.match(index,/class="ivl-primary"[^>]*data-act="save"|data-act="save"[^>]*class="ivl-primary"/);
 assert.match(index,/data-act="discover"[^>]*title="从当前聊天收集角色，不选音色"/);
 assert.doesNotMatch(index,/<fieldset/);
 assert.doesNotMatch(index,/<legend/);
 assert.match(css,/--SmartThemeBodyColor/);
 assert.match(css,/--SmartThemeBlurTintColor/);
 assert.match(css,/\.ivl-card\s*\{/);
 assert.match(css,/\.ivl-switch-row\s*\{/);
 assert.match(css,/overflow-wrap:\s*break-word/);
 assert.doesNotMatch(css,/overflow-wrap:\s*anywhere/);
 assert.doesNotMatch(css,/\.rbt-/);
 assert.doesNotMatch(css,/--rbd-/);
 assert.doesNotMatch(css,/--rbt-/);
});

test('short labels and checkbox hints remain', async()=>{
 const index=await read('index.js');
 assert.match(index,/收集当前角色/);
 assert.match(index,/停止生成\/播放/);
 assert.match(index,/解除失败保护/);
 assert.match(index,/保存本机语音缓存/);
 assert.match(index,/写入失败时仍会播放/);
 assert.match(index,/未听完也可能计费/);
});
