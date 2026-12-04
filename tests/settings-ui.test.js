import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=async name=>readFile(path.join(root,name),'utf8');

test('version is 0.1.3 in package, manifest, body label, and README', async()=>{
 const [pkg,manifest,index,readme]=await Promise.all(['package.json','manifest.json','index.js','README.md'].map(read));
 assert.match(pkg,/"version": "0.1.3"/);
 assert.match(manifest,/"version": "0.1.3"/);
 assert.match(index,/class="ivl-version">版本 0\.1\.3</);
 assert.match(readme,/iPhonia Voice Lite 0\.1\.3/);
 assert.match(manifest,/"display_name": "iPhonia Voice Lite"/);
 assert.doesNotMatch(index,/iPhonia Voice Lite ·/);
});

test('settings list row uses the host inline-drawer, not a custom summary', async()=>{
 const [index,css]=await Promise.all(['index.js','style.css'].map(read));
 assert.match(index,/getElementById\('extensions_settings2'\)\s*\?\?/);
 assert.match(index,/getElementById\('extensions_settings'\)/);
 assert.match(index,/class="inline-drawer"/);
 assert.match(index,/class="inline-drawer-toggle inline-drawer-header"/);
 assert.match(index,/<b>iPhonia Voice Lite<\/b>/);
 assert.match(index,/class="inline-drawer-icon fa-solid fa-circle-chevron-down down"/);
 assert.match(index,/class="inline-drawer-content ivl-settings"/);
 assert.match(index,/style="display:none"/);
 assert.match(index,/function ensureSettingsShell\(/);
 assert.match(index,/app\.shell\.remove\(\)/);
 assert.doesNotMatch(index,/<details/);
 assert.doesNotMatch(index,/<summary>/);
 assert.doesNotMatch(css,/\.ivl-settings\s*>\s*details/);
 assert.doesNotMatch(css,/summary::after/);
 assert.doesNotMatch(css,/\.inline-drawer-header/);
 assert.doesNotMatch(css,/\.inline-drawer-toggle/);
 assert.doesNotMatch(css,/\.rbt-/);
 assert.doesNotMatch(css,/--rbd-/);
 assert.doesNotMatch(css,/--rbt-/);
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
