import assert from 'node:assert/strict';
import test from 'node:test';
import {solarPosition} from '../src/render/solar-position';

test('published NREL SPA reference, Golden, Colorado, 2003-10-17 12:30:30 MST',()=>{
  const sun=solarPosition(Date.parse('2003-10-17T19:30:30Z'),39.742476,-105.1786);
  assert.ok(Math.abs(sun.azimuthDeg-194.34024)<.1);
  assert.ok(Math.abs(sun.elevationDeg-(90-50.11162))<.1);
});

test('Busan winter light follows geographic east and west and crosses the horizon',()=>{
  const at=(utc:string)=>solarPosition(Date.parse(utc),35.1,129.1);
  const dawn=at('2026-12-01T22:45Z'),noon=at('2026-12-02T03:10Z'),dusk=at('2026-12-02T07:45Z'),night=at('2026-12-02T15:10Z');
  assert.ok(dawn.direction[0]<0 && dusk.direction[0]>0);
  assert.ok(noon.elevationDeg>30 && noon.elevationDeg<35 && night.elevationDeg< -60);
  for(const sun of [dawn,noon,dusk,night])assert.ok(Math.abs(Math.hypot(...sun.direction)-1)<1e-12);
});

test('both poles, leap day and equivalent longitudes have finite world directions',()=>{
  const time=Date.parse('2024-02-29T12:00Z');
  for(const latitude of [90,0,-90]){
    const west=solarPosition(time,latitude,-180),east=solarPosition(time,latitude,180);
    assert.ok(Number.isFinite(west.elevationDeg+west.azimuthDeg));
    assert.ok(west.direction.every((v,i)=>Math.abs(v-east.direction[i])<1e-12));
  }
  assert.throws(()=>solarPosition(NaN,0,0),RangeError);
});
