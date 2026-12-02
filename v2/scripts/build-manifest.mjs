import './build-geostrophic-pack.mjs';
import './build-low-speed-hull.mjs';
import './build-mmg-assumptions.mjs';
import './build-mmg-experimental-audit.mjs';
import { readdir,readFile,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { createHash } from 'node:crypto';
const root=resolve(import.meta.dirname,'..');
const walk=async(dir)=>{const files=[];for(const item of await readdir(dir,{withFileTypes:true})){if(item.name.startsWith('.')||item.name==='preview.html')continue;const p=join(dir,item.name);if(item.isDirectory())files.push(...await walk(p));else if(item.isFile())files.push(p);}return files;};
const paths=[...await walk(join(root,'src')),...['package.json','package-lock.json','tsconfig.json','vite.config.ts','index.html'].map(p=>join(root,p))].sort();
const files=[];for(const p of paths){const bytes=await readFile(p);files.push({path:p.slice(root.length+1),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
const sourceTreeSha256=createHash('sha256').update(JSON.stringify(files)).digest('hex');
const ledger=JSON.parse(await readFile(join(root,'public/data/audit.json'),'utf8'));
const assets=ledger.files.map(({file,sha256})=>({file,sha256}));
// Append new V2 reference assets without rewriting the read-only legacy ledger.
for(const file of (await walk(join(root,'public/data'))).sort()){
  const relative=file.slice(join(root,'public/data').length+1);
  if(relative==='build.json'||relative==='audit.json'||assets.some(a=>a.file===relative))continue;
  assets.push({file:relative,sha256:createHash('sha256').update(await readFile(file)).digest('hex')});
}
const result={schemaVersion:'poseidon-build/1',sourceTreeSha256,engineVersion:'nomoto-demo/1',
  files,assets,
  generatedAt:new Date().toISOString(),note:'Source-tree and asset-byte manifest; not an executable signature or provider attestation.'};
await writeFile(join(root,'public/data/build.json'),JSON.stringify(result,null,2)+'\n');
console.log('Source manifest: '+sourceTreeSha256);
