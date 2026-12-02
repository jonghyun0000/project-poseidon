import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root='public/data/sources/geostrophic-stage11/',sha=b=>createHash('sha256').update(b).digest('hex');
const receipt=JSON.parse(await readFile(root+'receipt.json','utf8'));
if(sha(await readFile('public/data/route.json'))!==receipt.routeSha256)throw new Error('Route bytes changed.');
const metadataText=await readFile(root+receipt.metadata.file,'utf8');
if(sha(metadataText)!==receipt.metadata.sha256)throw new Error('Metadata bytes changed.');
const points=[];
for(const point of receipt.points){const rawText=await readFile(root+point.file,'utf8');if(sha(rawText)!==point.sha256)throw new Error('Source bytes changed.');points.push({rawText});}
await writeFile('public/data/geostrophic-stage11.json',JSON.stringify({schemaVersion:'poseidon-geostrophic-pack/1',receipt,metadataText,points},null,2)+'\n');
console.log('Built geostrophic analysis pack from eight preserved responses.');
