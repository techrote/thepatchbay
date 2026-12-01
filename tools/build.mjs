import { cp, mkdir, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { FACTORY_PATCHES } from '../src/factory/index.js';
import { validatePatch } from '../src/engine/patch.js';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
async function files(dir){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const path=resolve(dir,e.name);if(e.isDirectory())result.push(...await files(path));else result.push(path);}return result;}
for(const patch of FACTORY_PATCHES){const result=validatePatch(patch);if(!result.ok)throw new Error(`${patch.metadata.name}: ${result.errors.join('; ')}`);}
for(const path of await files(resolve(root,'src'))){if(!path.endsWith('.js'))continue;const result=spawnSync(process.execPath,['--check',path],{encoding:'utf8'});if(result.status!==0)throw new Error(result.stderr);}
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const name of ['index.html','style.css','src'])await cp(resolve(root,name),resolve(dist,name),{recursive:true});
const manifest={format:'patchbay-build',version:1,files:[]};
for(const path of (await files(dist)).sort()){const data=await readFile(path);manifest.files.push({path:path.slice(dist.length+1).replaceAll('\\','/'),bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
await writeFile(resolve(dist,'build-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(`Built ${manifest.files.length} static files; validated ${FACTORY_PATCHES.length} factory patches.\nPreview: node tools/serve.mjs --dir dist`);
