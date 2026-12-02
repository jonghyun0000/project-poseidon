import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');
const bytes=await readFile(resolve(root,'public/data/mmg-experimental-audit.json')),d=JSON.parse(bytes);
assert.equal(d.schemaVersion,'poseidon-mmg-experimental-audit/1');
assert.match(d.source.sha256,/^[a-f0-9]{64}$/);assert.equal(new URL(d.source.url).protocol,'https:');
assert.equal(d.capabilities.physicalValidationAccepted,false);assert.equal(d.capabilities.automaticCoefficientReplacement,false);
assert.equal(d.conditions.exactResistanceCurve,null);assert.equal(d.conditions.measuredPropellerPositionOverL,null);
assert.equal(d.directionMapping.confirmedCoordinateRegistration,false);
assert.deepEqual(d.zigzags.map(x=>x.initialRudderDeg),[10,-10,20,-20]);
for(const r of d.zigzags){assert.equal(r.meanOsaDeg.length,2);assert.equal(r.u95Deg.length,2);for(const x of [...r.meanOsaDeg,...r.u95Deg])assert.ok(Number.isFinite(x)&&x>=0);assert.equal(r.sourceYawCheckDeg,r.initialRudderDeg);assert.equal(r.sourceRudderDeg,-r.initialRudderDeg);}
const target=resolve(root,'src/core/mmg-experimental-data.json');
let current;try{current=await readFile(target);}catch(e){if(e.code!=='ENOENT')throw e;}
if(!current?.equals(bytes))await writeFile(target,bytes);
