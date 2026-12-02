import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {buildBerlinEngineRoom} from '../src/berlin-engine-room';
import {InteriorResources} from '../src/interior-resources';

test('Berlin work lights point from the four existing diffusers toward the inspection floor', () => {
 for (const berlin of [true, false]) {
  const pool = new InteriorResources();
  const room = new T.Group();
  const fixtures: T.Mesh<T.BoxGeometry, T.MeshStandardMaterial>[] = [];
  buildBerlinEngineRoom((x, y, z, w, h, d, color, solid = true) => {
   const mesh = new T.Mesh(pool.box(w, h, d), pool.material(color));
   mesh.position.set(x, y, z);
   room.add(mesh);
   if (color === '#fff2cb') {
    assert.equal(solid, false);
    fixtures.push(mesh);
   }
   return mesh;
  }, 6, berlin);
  pool.consolidate(room);
  room.updateMatrixWorld(true);
  assert.equal(fixtures.length, 4);
  for (const fixture of fixtures) {
   const lights = fixture.children.filter(child => child instanceof T.SpotLight);
   assert.equal(lights.length, berlin ? 1 : 0);
   assert.equal(fixture.material.emissive.getHex() !== 0, berlin);
   for (const light of lights) {
    const origin = light.getWorldPosition(new T.Vector3());
    const target = light.target.getWorldPosition(new T.Vector3());
    assert.ok(origin.y < -.12);
    assert.deepEqual(target.sub(origin).normalize().toArray(), [0, -1, 0]);
    const walkway = new T.Vector3(fixture.position.x, -3.6, fixture.position.z);
    assert.ok(origin.distanceTo(walkway) < light.distance);
    assert.ok(light.angle < Math.PI / 2);
    assert.equal(light.castShadow, false);
   }
  }
  pool.dispose(room);
 }
});
