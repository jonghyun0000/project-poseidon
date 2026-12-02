import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createNavigationLights, navigationSectorIntensity} from '../src/render/navigation-lights';

test('navigation sectors show both sidelights dead ahead and only the stern light astern', () => {
  for (const kind of ['port', 'starboard', 'masthead-forward', 'masthead-aft'] as const) {
    assert.equal(navigationSectorIntensity(kind, 0), 1);
    assert.equal(navigationSectorIntensity(kind, 180), 0);
  }
  for (const bearing of [-180, 180, 540]) assert.equal(navigationSectorIntensity('stern', bearing), 1);
  assert.equal(navigationSectorIntensity('stern', 0), 0);
  assert.equal(navigationSectorIntensity('port', -90), 1);
  assert.equal(navigationSectorIntensity('starboard', -90), 0);
  assert.equal(navigationSectorIntensity('starboard', 90), 1);
  assert.equal(navigationSectorIntensity('port', 1.5), .5);
  assert.equal(navigationSectorIntensity('port', 2), 0);
  for (const angle of [107.5, 110, 112.5, 115, 117.5]) {
    const ahead = navigationSectorIntensity('masthead-forward', angle);
    assert.equal(ahead, navigationSectorIntensity('starboard', angle));
    assert.equal(ahead + navigationSectorIntensity('stern', angle), 1);
  }
  assert.equal(navigationSectorIntensity('masthead-forward', 112.5), .5);
});

test('mirrored and rotated display frame preserves vessel sides, mast ordering and the 50m threshold', () => {
  const scene = new T.Scene(), mirror = new T.Group(), root = new T.Group();
  mirror.scale.x = -1;
  mirror.rotation.y = -.7;
  root.position.y = -1.8;
  scene.add(mirror);
  mirror.add(root);
  const mast = new T.Mesh(new T.CylinderGeometry(.2, .2, 8), new T.MeshBasicMaterial());
  mast.name = 'signal-mast';
  mast.position.set(0, 12, -14);
  root.add(mast);
  const forward = mast.clone();
  forward.name = 'foremast';
  forward.position.set(0, 7, 19);
  root.add(forward);
  const model = {root, freeboard: 3, bridgeHeight: 10, bridgeZ: -14};
  const ship = {id: 'test', name: 'test', lengthM: 50, beamM: 12, style: 'research'};
  const camera = new T.PerspectiveCamera();
  const lights = createNavigationLights();
  scene.add(lights.group);
  lights.update(ship, model, camera, false);
  assert.equal(lights.group.children.length, 0);
  root.updateWorldMatrix(true, true);
  for (const [side, kind] of [[-1, 'port'], [1, 'starboard']] as const) {
    camera.position.copy(new T.Vector3(side * 100, 3, 0).applyMatrix4(root.matrixWorld));
    lights.update(ship, model, camera, true);
    const state = lights.inspect();
    assert.ok(Math.abs(state.bearingDeg! - side * 90) < 1e-6);
    assert.deepEqual(state.visible, [kind, 'masthead-forward', 'masthead-aft']);
    assert.equal(state.lights.length, 5);
    const aft = state.lights.find(lamp => lamp.kind === 'masthead-aft')!;
    const fore = state.lights.find(lamp => lamp.kind === 'masthead-forward')!;
    assert.equal(fore.mount, 'model:foremast');
    assert.equal(aft.mount, 'model:signal-mast');
    assert.ok(aft.position[2] < fore.position[2] && aft.position[1] > fore.position[1]);
    assert.equal(Math.sign(state.lights.find(lamp => lamp.kind === kind)!.position[0]), side);
  }
  lights.update({...ship, lengthM: 49.99}, {...model}, camera, true);
  assert.equal(lights.inspect().lights.length, 4);
  assert.deepEqual(lights.inspect().visible, ['starboard', 'masthead-forward']);
  lights.update(ship, model, camera, false);
  assert.deepEqual(lights.inspect(), {enabled: false, bearingDeg: null, visible: [], lights: []});
  const points = lights.group.children[0] as T.Points<T.BufferGeometry, T.ShaderMaterial>;
  let released = 0;
  for (const resource of [points.geometry, points.material]) resource.addEventListener('dispose', () => released++);
  lights.dispose();
  lights.dispose();
  assert.equal(released, 2);
  assert.deepEqual(root.children, [mast, forward]);
  mast.geometry.dispose();
  mast.material.dispose();
});

test('Berlin retains its model foremast and bridge mast anchors after detail instancing', () => {
  const ship = {id: 'berlin', name: 'Berlin Express', lengthM: 399, beamM: 61, style: 'container'};
  const model = {root: new T.Group(), bridgeZ: 399 * .156, freeboard: 16.9, bridgeHeight: 56.8};
  const lights = createNavigationLights();
  const camera = new T.PerspectiveCamera();
  camera.position.set(0, 65, 550);
  lights.update(ship, model, camera, true);
  const aft = lights.inspect().lights.find(lamp => lamp.kind === 'masthead-aft')!;
  const fore = lights.inspect().lights.find(lamp => lamp.kind === 'masthead-forward')!;
  assert.equal(fore.mount, 'model:foremast');
  assert.equal(aft.mount, 'model:signal-mast');
  assert.ok(Math.abs(fore.position[2] - 174.762) < 1e-6);
  assert.ok(Math.abs(fore.position[1] - 46.12) < 1e-6);
  assert.ok(Math.abs(aft.position[2] - 61.244) < 1e-6);
  assert.ok(Math.abs(aft.position[1] - 63.22) < 1e-6);
  lights.dispose();
});
