import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
async function files(dir){const out=[];for(const e of await readdir(dir,{withFileTypes:true})){if(e.isDirectory())out.push(...await files(path.join(dir,e.name)));else out.push(path.join(dir,e.name));}return out;}
let count=0,imports=0;for(const f of await files(root)){if(!/\.(?:js|mjs)$/.test(f))continue;const result=spawnSync(process.execPath,['--check',f],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);count++;const text=await readFile(f,'utf8');for(const m of text.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)){await readFile(path.resolve(path.dirname(f),m[1]));imports++;}}
const manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'));for(const k of ['js','css'])await readFile(path.join(root,manifest[k]));const index=await readFile(path.join(root,manifest.js),'utf8');for(const name of Object.values(manifest.hooks))assert(index.includes('function '+name+'('),'missing hook '+name);
console.log(`PASS: ${count} JavaScript modules syntax; ${imports} relative imports; manifest assets and ${Object.keys(manifest.hooks).length} named hooks`);
