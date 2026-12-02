import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..'),source=resolve(root,'public/data/mmg-assumptions.json'),target=resolve(root,'src/core/mmg-assumptions-data.json');
const bytes=await readFile(source),data=JSON.parse(bytes);
assert.equal(data.schemaVersion,'poseidon-mmg-assumptions/1');
assert.equal(data.resistance.l7RecomputedR0,null);assert.equal(data.resistance.crossScale.automaticModelReplacement,false);
assert.equal(data.capabilities.realVesselValidated,false);assert.equal(data.propellerPositions.length,3);
for(const source of data.sources){assert.equal(new URL(source.url).protocol,'https:');assert.match(source.sha256,/^[a-f0-9]{64}$/);}
for(const p of data.propellerPositions)assert.equal(p.confirmed2015L7,false);
let current;try{current=await readFile(target);}catch(e){if(e.code!=='ENOENT')throw e;}
if(!current?.equals(bytes)){await writeFile(target,bytes);console.log('Generated importable MMG evidence from reviewed public metadata.');}
