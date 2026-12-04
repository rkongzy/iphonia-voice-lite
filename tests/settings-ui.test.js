import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=async name=>readFile(path.join(root,name),'utf8');

test('version is 0.1.14 in package, manifest, body label, and README', async()=>{
 const [pkg,manifest,index,readme]=await Promise.all(['package.json','manifest.json','index.js','README.md'].map(read));
 assert.match(pkg,/"version": "0.1.14"/);
 assert.match(manifest,/"version": "0.1.14"/);
 assert.match(index,/class="ivl-version">版本 0\.1\.14</);
 assert.match(readme,/iPhonia Voice Lite 0\.1\.14/);
 assert.match(manifest,/"display_name": "iPhonia Voice Lite"/);
 assert.doesNotMatch(index,/iPhonia Voice Lite ·/);
});

test('settings list row uses the host inline-drawer', async()=>{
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
 assert.match(css,/#iphonia-voice-lite-settings\s+\.inline-drawer-header/);
 assert.doesNotMatch(css,/\.rbt-/);
 assert.doesNotMatch(css,/--rbd-/);
 assert.doesNotMatch(css,/--rbt-/);
 assert.doesNotMatch(css,/#sttts-panel/);
 assert.doesNotMatch(index,/打开小手机/);
});

test('settings chrome follows ST-iPhonie entry and setting-row patterns', async()=>{
 const [index,css]=await Promise.all(['index.js','style.css'].map(read));
 assert.match(index,/class="ivl-entry-controls"/);
 assert.match(index,/class="menu_button"[^>]*data-act="play-latest"|data-act="play-latest"[^>]*class="menu_button"/);
 assert.match(index,/data-act="play-latest">整条播放</);
 assert.match(index,/class="ivl-group-title">连接</);
 assert.match(index,/class="ivl-group-title">播放与生成</);
 assert.match(index,/class="ivl-group-title">角色</);
 assert.match(index,/class="ivl-group/);
 assert.match(index,/class="ivl-field"/);
 assert.match(index,/<label class="ivl-setting-row">/);
 assert.match(index,/class="ivl-switch"/);
 assert.match(index,/class="ivl-switch-track"/);
 assert.match(index,/<span class="ivl-switch"><input type="checkbox"/);
 assert.match(index,/class="ivl-row-title"/);
 assert.match(index,/data-field="enabled"/);
 assert.match(index,/data-persist/);
 assert.match(index,/open-roles/);
 assert.match(index,/rolesEntryHtml\(s\.roles\)/);
 assert.match(index,/data-field="cache"/);
 assert.match(index,/class="menu_button"[^>]*data-act="save"|data-act="save"[^>]*class="menu_button"/);
 assert.doesNotMatch(index,/<fieldset/);
 assert.doesNotMatch(index,/<legend/);
 assert.doesNotMatch(index,/ivl-primary/);
 assert.doesNotMatch(index,/ivl-switch-row/);
 assert.doesNotMatch(index,/ivl-card-title/);
 assert.match(css,/\.ivl-setting-row\s*\{/);
 assert.match(css,/align-items:\s*flex-start/);
 assert.match(css,/touch-action:\s*manipulation/);
 assert.match(css,/min-height:\s*44px/);
 assert.match(css,/\.ivl-switch-track\s*\{/);
 assert.doesNotMatch(css,/\.ivl-switch::after/);
 assert.match(css,/\.ivl-entry-controls\s*\{/);
 assert.match(css,/\.ivl-group\s*\{/);
 assert.match(css,/overflow-wrap:\s*break-word/);
 assert.doesNotMatch(css,/overflow-wrap:\s*anywhere/);
 assert.match(css,/--SmartThemeBodyColor/);
});

test('short labels and checkbox hints remain', async()=>{
 const [index,panel]=await Promise.all(['index.js','core/roles-panel.js'].map(read));
 assert.match(panel,/收集当前角色/);
 assert.match(panel,/禁止此角色生成与播放语音/);
 assert.match(panel,/搜索名字、别名、音色/);
 assert.match(index,/打开角色面板/);
 assert.match(index,/停止生成\/播放/);
 assert.match(index,/解除失败保护/);
 assert.match(index,/保存本机语音缓存/);
 assert.match(index,/写入失败时仍会播放/);
 assert.match(index,/即使之后没点播放也可能计费/);
 assert.match(index,/新回复内容稳定/);
 assert.match(index,/再后台生成并缓存/);
 assert.match(index,/配音方式/);
 assert.match(index,/正文里顺手写/);
 assert.match(index,/回复后单独配音/);
 assert.match(index,/data-field="voiceMode"/);
 assert.match(index,/data-act="plan-latest"/);
 assert.match(index,/给最新回复配音/);
 assert.doesNotMatch(index,/手动给楼层配音/);
 assert.doesNotMatch(index,/本版尚未实现/);
});

test('connection group has 中转地址 field and no hidden proxy', async()=>{
 const [index,readme]=await Promise.all(['index.js','README.md'].map(read));
 assert.match(index,/field\('中转地址'/);
 assert.match(index,/data-field="relay"/);
 assert.match(index,/placeholder="留空则直连上方端点，例如 https:\/\/fish.example.com"/);
 assert.match(index,/用于代理、反代或公益站/);
 assert.match(index,/\/proxy\/https:\/\//);
 assert.match(index,/只有填写了中转地址时才会走中转/);
 assert.doesNotMatch(index,/测试中转/);
 assert.doesNotMatch(index,/中转接口格式/);
 assert.doesNotMatch(index,/不使用代理/);
 assert.doesNotMatch(index,/不会偷偷改用代理/);
 assert.match(readme,/中转地址/);
 assert.doesNotMatch(readme,/不使用代理/);
 assert.doesNotMatch(readme,/不会偷偷改用代理/);
});

test('settings role section opens a sheet instead of stacked forms', async()=>{
 const [index,panel,css]=await Promise.all(['index.js','core/roles-panel.js','style.css'].map(read));
 assert.doesNotMatch(index,/class="ivl-role"/);
 assert.doesNotMatch(index,/data-r="blocked"/);
 assert.doesNotMatch(index,/移除此配置/);
 assert.match(panel,/data-action="edit-role"/);
 assert.match(panel,/class="ivl-roles-sheet"/);
 assert.match(panel,/data-action="discover"/);
 assert.match(panel,/data-action="add-role"/);
 assert.match(panel,/音色收藏夹/);
 assert.match(css,/\.ivl-roles-sheet/);
 assert.match(css,/\.ivl-list-row/);
 assert.match(css,/\.ivl-sheet-btn/);
 assert.match(css,/\.ivl-roles-sheet svg/);
});
