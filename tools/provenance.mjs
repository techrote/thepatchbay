import { readFileSync, readdirSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
/** Fingerprint executable DSP/composition/factory sources, independent of generated reports. */
export function engineFingerprint() {
  const paths=[];
  const scan=dir=>{for(const item of readdirSync(dir,{withFileTypes:true})){const p=resolve(dir,item.name);if(item.isDirectory())scan(p);else if(p.endsWith('.js'))paths.push(p);}};
  for(const dir of ['src/engine','src/composition','src/factory'])scan(resolve(root,dir));
  paths.push(resolve(root,'src/audio/dsp.js'));
  const files=paths.sort().map(path=>({path:relative(root,path).replaceAll('\\','/'),sha256:hash(readFileSync(path))}));
  return {sha256:hash(JSON.stringify(files)),files};
}
