import { cp, mkdir, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { FACTORY_PATCHES } from '../src/factory/index.js';
import { validatePatch, serializePatch } from '../src/engine/patch.js';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
async function files(dir){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const path=resolve(dir,e.name);if(e.isDirectory())result.push(...await files(path));else result.push(path);}return result;}
for(const patch of FACTORY_PATCHES){const result=validatePatch(patch);if(!result.ok)throw new Error(`${patch.metadata.name}: ${result.errors.join('; ')}`);}
for(const path of await files(resolve(root,'src'))){if(!path.endsWith('.js'))continue;const result=spawnSync(process.execPath,['--check',path],{encoding:'utf8'});if(result.status!==0)throw new Error(result.stderr);}
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const name of ['index.html','style.css','src'])await cp(resolve(root,name),resolve(dist,name),{recursive:true});
await mkdir(resolve(dist,'tools'),{recursive:true});
await cp(resolve(root,'tools/serve.mjs'),resolve(dist,'tools/serve.mjs'));
for(const name of ['start-patchbay.cmd','start-patchbay.sh'])await cp(resolve(root,name),resolve(dist,name));
await mkdir(resolve(dist,'patches'),{recursive:true});
for(const patch of FACTORY_PATCHES)await writeFile(resolve(dist,'patches',patch.metadata.id+'.patch.json'),serializePatch(patch));
await writeFile(resolve(dist,'START-HERE.md'),'# PATCHBAY evaluator\n\nInstall Node.js 22 or newer, then double-click start-patchbay.cmd on Windows or run `node tools/serve.mjs` in this folder. Open http://127.0.0.1:4173 and press Play. Begin with Glasshouse, Rust Circuit and Clockwork Orchard. Factory JSON files are in patches/.\n\nThis package is the static browser instrument. Full CLI tools, source, tests and documentation: https://github.com/techrote/thepatchbay\n\nCloud qualification does not establish subjective sound quality, owner interaction or audio-device latency.\n');
const revision=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}),status=spawnSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'});
const manifest={format:'patchbay-build',version:1,engine:'0.1.0',sourceRevision:revision.status===0?revision.stdout.trim():null,worktreeDirty:status.status===0?Boolean(status.stdout.trim()):null,files:[]};
for(const path of (await files(dist)).sort()){const data=await readFile(path);manifest.files.push({path:path.slice(dist.length+1).replaceAll('\\','/'),bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
await writeFile(resolve(dist,'build-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(`Built ${manifest.files.length} static files; validated ${FACTORY_PATCHES.length} factory patches.\nPreview: node tools/serve.mjs --dir dist`);
