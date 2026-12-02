import test from 'node:test';import assert from 'node:assert/strict';
import * as T from 'three';
import {bearingOfDrawnDeg,drawnEastNorth,drawnFrame,drawnHeadingDeg} from '../src/render/geo-frame';

const rad=(deg:number)=>deg*Math.PI/180;
/** Bow direction exactly as the scene builds it from a drawn heading. */
const bow=(headingDeg:number)=>{const h=rad(drawnHeadingDeg(headingDeg));return new T.Vector3(Math.sin(h),0,Math.cos(h));};

test('a camera looking along the bow has starboard on screen-right for every heading',()=>{
  for(const heading of [0,45,90,160.9,180,270,359]){
    const forward=bow(heading),camera=new T.PerspectiveCamera();camera.position.copy(forward).multiplyScalar(-100).setY(30);camera.lookAt(forward.clone().multiplyScalar(500));camera.updateMatrixWorld(true);
    const m=camera.matrixWorld.elements,view=bearingOfDrawnDeg(-m[8],-m[10]),right=bearingOfDrawnDeg(m[0],m[2]);
    assert.ok(Math.abs(((view-heading+540)%360)-180)<1e-6,'view bearing '+view+' for heading '+heading);
    assert.ok(Math.abs(((right-view+360)%360)-90)<1e-6,'screen-right is '+((right-view+360)%360)+' deg from the view at heading '+heading);
  }
});

test('a north-up plan view shows east on the right, and a starboard turn swings the bow clockwise on that view',()=>{
  const camera=new T.PerspectiveCamera();camera.position.set(0,1000,-.001);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  const screen=(eastM:number,northM:number)=>{const p=drawnEastNorth(eastM,northM);return new T.Vector3(p.x,0,p.z).project(camera);};
  assert.ok(screen(0,100).y>screen(0,0).y);assert.ok(screen(100,0).x>screen(0,0).x);
  const tip=(heading:number)=>bow(heading).multiplyScalar(100).project(camera);
  // Heading 000 -> 090: the bow moves from screen-top to screen-right.
  assert.ok(tip(0).y>.01&&Math.abs(tip(0).x)<1e-6);assert.ok(tip(90).x>.01&&Math.abs(tip(90).y)<1e-3);
});

test('the drawn frame turns compass directions and leaves every other field alone',()=>{
  const frame={elapsedS:12,headingDeg:160.9,speedMps:9,rudderDeg:35,lat:35.09,lon:129.04,hsM:1.5,periodS:10,fromDeg:270};
  assert.deepEqual(drawnFrame(frame),{...frame,headingDeg:-160.9,fromDeg:-270});
  // Waves from the west (270) travel east: as drawn, east is -x.
  const from=rad(-270),travel={x:-Math.sin(from),z:-Math.cos(from)};assert.ok(Math.abs(bearingOfDrawnDeg(travel.x,travel.z)-90)<1e-9);
  assert.deepEqual(drawnEastNorth(250,-40),{x:-250,z:-40});assert.ok(Math.abs(bearingOfDrawnDeg(-1,0)-90)<1e-9);assert.ok(Math.abs(bearingOfDrawnDeg(1,0)-270)<1e-9);
});
