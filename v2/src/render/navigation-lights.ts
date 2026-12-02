import * as T from 'three';
import type {RenderShip} from './types';
import type {VesselModel} from './vessel';

type Kind = 'port' | 'starboard' | 'stern' | 'masthead-forward' | 'masthead-aft';
type Model = Pick<VesselModel, 'root' | 'bridgeHeight' | 'bridgeZ' | 'freeboard'>;
type Lamp = {kind: Kind; position: T.Vector3; mount: string};
const colors: Record<Kind, string> = {
  port: '#ff3027', starboard: '#28fa68', stern: '#fff5e0',
  'masthead-forward': '#fff5e0', 'masthead-aft': '#fff5e0',
};
const clamp = T.MathUtils.clamp;

/** Ship-centred horizontal aspect, positive to starboard. COLREG 21/23 and
 * Annex I 9(a). Screen intensities and the selected 2° cutoff are illustrative. */
export function navigationSectorIntensity(kind: Kind, bearingDeg: number): number {
  const angle = T.MathUtils.euclideanModulo(bearingDeg + 180, 360) - 180;
  // At 112.5° the outgoing and incoming sectors meet at half intensity.
  const forward = clamp((117.5 - Math.abs(angle)) / 10, 0, 1);
  if (kind === 'stern') return 1 - forward;
  if (kind === 'port' || kind === 'starboard') {
    const sideAngle = kind === 'port' ? -angle : angle;
    return forward * clamp(sideAngle + 2, 0, 1);
  }
  return forward;
}

/** Read just the named mast subtree in model coordinates, including the ASD's
 * grouped mast. An inherited scene reflection or hull motion must not change the mount. */
function mastTop(model: Model, name: string) {
  const mast = model.root.getObjectByName(name);
  if (!mast) return null;
  mast.updateWorldMatrix(true, true);
  const toModel = new T.Matrix4().copy(model.root.matrixWorld).invert();
  const transform = new T.Matrix4(), bounds = new T.Box3();
  mast.traverse(object => {
    if (!(object instanceof T.Mesh)) return;
    const attribute = object.geometry.getAttribute('position');
    if (!attribute) return;
    const local = object.geometry.boundingBox?.clone() ??
      new T.Box3().setFromBufferAttribute(attribute as T.BufferAttribute);
    bounds.union(local.applyMatrix4(transform.multiplyMatrices(toModel, object.matrixWorld)));
  });
  if (bounds.isEmpty()) return null;
  const top = bounds.getCenter(new T.Vector3());
  return top.set(0, bounds.max.y + .22, top.z);
}

function layout(ship: RenderShip, model: Model): Lamp[] {
  const {lengthM: length, beamM: beam} = ship;
  const {freeboard, bridgeZ, bridgeHeight} = model;
  // Berlin's repeated steelwork becomes anonymous instances in vessel.ts.
  // Recover the tops of its authored 29 m foremast and 6.7 m bridge mast
  // from the same local deck and bridge coordinates after batching.
  const berlin = ship.id === 'berlin';
  const signal = mastTop(model, 'signal-mast') ??
    (berlin ? new T.Vector3(0, freeboard + 39.4 + 6.7 + .22, bridgeZ - 1) : null);
  const foremast = mastTop(model, 'foremast') ??
    (berlin ? new T.Vector3(0, freeboard + 29 + .22, length * .438) : null);
  const bridgeMast = signal ?? new T.Vector3(0, bridgeHeight + 3, bridgeZ);
  const hasAft = length >= 50;
  const spacing = Math.min(length * .5, 100);
  // A missing second mounting is a schematic point; it is never added to the
  // ship asset. Mount provenance is available in the inspector for every lamp.
  const bridgeIsForward = !hasAft || (!foremast && bridgeMast.z >= 0);
  const forward = bridgeIsForward ? bridgeMast : foremast ?? new T.Vector3(
    0, Math.min(bridgeMast.y - 4.5, freeboard + Math.min(12, Math.max(6, beam))),
    Math.max(length * .26, bridgeMast.z + spacing),
  );
  const aft = bridgeIsForward ? new T.Vector3(0, forward.y + 4.5, forward.z - spacing) : bridgeMast;
  const bridgeMount = signal ? 'model:signal-mast' : 'schematic:bridge-height';
  const sideZ = Math.min(bridgeZ, forward.z - .5);
  const lamps: Lamp[] = [
    {kind: 'port', position: new T.Vector3(-beam * .502, freeboard + 1.25, sideZ), mount: 'schematic:outboard-deck'},
    {kind: 'starboard', position: new T.Vector3(beam * .502, freeboard + 1.25, sideZ), mount: 'schematic:outboard-deck'},
    {kind: 'stern', position: new T.Vector3(0, freeboard + 1.25, -length * .502), mount: 'schematic:transom'},
    {kind: 'masthead-forward', position: forward, mount: bridgeIsForward ? bridgeMount : foremast ? 'model:foremast' : 'schematic:forward'},
  ];
  if (hasAft) lamps.push({kind: 'masthead-aft', position: aft, mount: bridgeIsForward ? 'schematic:aft' : bridgeMount});
  return lamps;
}

// A single depth-tested draw. The small halo is screen-sized for inspection;
// it does not represent certified range, photometry or illumination of the hull.
function makePoints() {
  const geometry = new T.BufferGeometry();
  for (const [name, size] of [['position', 3], ['color', 3], ['strength', 1]] as const) {
    geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(5 * size), size));
  }
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, vertexColors: true, toneMapped: false,
    uniforms: {pixelRatio: {value: 1}},
    vertexShader: `attribute float strength; uniform float pixelRatio;
      varying vec3 lampColor; varying float power;
      void main(){
        lampColor=color; power=strength;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
        gl_PointSize=9.0*pixelRatio;
      }`,
    fragmentShader: `varying vec3 lampColor; varying float power;
      void main(){
        float r=length(gl_PointCoord-.5)*2.0;
        if(r>=1.0 || power<=0.0) discard;
        float core=1.0-smoothstep(.20,.50,r);
        float glow=(1.0-smoothstep(.25,1.0,r))*.48;
        gl_FragColor=vec4(mix(lampColor,vec3(1.0),core*.12),power*max(core,glow));
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geometry, material);
  points.frustumCulled = false;
  points.onBeforeRender = renderer => { material.uniforms.pixelRatio.value = renderer.getPixelRatio(); };
  return points;
}

export function createNavigationLights() {
  const group = new T.Group();
  group.name = 'underway-navigation-lights';
  group.matrixAutoUpdate = false;
  group.visible = false;
  const localCamera = new T.Vector3(), inverse = new T.Matrix4();
  let points: ReturnType<typeof makePoints> | undefined;
  let activeModel: Model | null = null, camera: T.Camera | null = null;
  let lamps: Lamp[] = [], bearingDeg: number | null = null;
  function update(ship: RenderShip, model: Model, view: T.Camera, enabled: boolean) {
    group.visible = enabled;
    if (!enabled) { bearingDeg = null; return; }
    if (!points) { points = makePoints(); group.add(points); }
    if (activeModel !== model) {
      lamps = layout(ship, model);
      const positions = points.geometry.getAttribute('position'), colorsBuffer = points.geometry.getAttribute('color');
      const color = new T.Color();
      lamps.forEach(({kind, position}, i) => {
        positions.setXYZ(i, position.x, position.y, position.z);
        color.set(colors[kind]);
        colorsBuffer.setXYZ(i, color.r, color.g, color.b);
      });
      positions.needsUpdate = colorsBuffer.needsUpdate = true;
      points.geometry.setDrawRange(0, lamps.length);
      activeModel = model;
    }
    model.root.updateWorldMatrix(true, false);
    // The overlay lives directly under the scene, outside the vessel cache.
    group.matrix.copy(model.root.matrixWorld);
    group.matrixWorldNeedsUpdate = true;
    view.getWorldPosition(localCamera).applyMatrix4(inverse.copy(group.matrix).invert());
    bearingDeg = Math.hypot(localCamera.x, localCamera.z) > .001
      ? T.MathUtils.radToDeg(Math.atan2(localCamera.x, localCamera.z)) : null;
    const strength = points.geometry.getAttribute('strength');
    let changed = false;
    lamps.forEach(({kind}, i) => {
      const power = Math.fround(bearingDeg === null ? 0 : navigationSectorIntensity(kind, bearingDeg));
      if (strength.getX(i) !== power) { strength.setX(i, power); changed = true; }
    });
    if (changed) strength.needsUpdate = true;
    camera = view;
  }
  function inspect() {
    const strength = points?.geometry.getAttribute('strength');
    const lights = group.visible && camera && strength ? lamps.map(({kind, position, mount}, i) => {
      const world = position.clone().applyMatrix4(group.matrix);
      const intensity = strength.getX(i);
      return {kind, color: colors[kind], mount, position: position.toArray(), world: world.toArray(),
        ndc: world.project(camera!).toArray(), visible: intensity > 0, intensity};
    }) : [];
    return {enabled: group.visible, bearingDeg, visible: lights.filter(lamp => lamp.visible).map(lamp => lamp.kind), lights};
  }
  function dispose() {
    points?.geometry.dispose();
    points?.material.dispose();
    group.clear();
    group.removeFromParent();
    group.visible = false;
    points = undefined;
    activeModel = null;
    lamps = [];
    camera = null;
    bearingDeg = null;
  }
  return {group, update, inspect, dispose};
}
