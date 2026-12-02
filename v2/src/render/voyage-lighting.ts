import * as T from 'three';
import {solarPosition} from './solar-position';

export type LightingMode='studio'|'voyage';

// Full-screen sky drawn behind geometry from each camera's own world direction.
// Only voyage lighting allocates this triangle. The original studio PMREM stays
// available for material roughness and is reused across time, position and modes.
function makeSky() {
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const uniforms={
    uSun:{value:new T.Vector3()},uZenith:{value:new T.Color()},uHorizon:{value:new T.Color()},
    uWarmth:{value:0},uDisk:{value:1},
  };
  const material=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vec2 rayXY=(position.xy+vec2(projectionMatrix[2][0],projectionMatrix[2][1]))/
          vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        vec3 ray=vec3(projectionMatrix[3][3]==0.0 ? rayXY : vec2(0.0),-1.0);
        vRay=ray*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      uniform vec3 uSun,uZenith,uHorizon;
      uniform float uWarmth,uDisk;
      varying vec3 vRay;
      void main(){
        vec3 ray=normalize(vRay);
        float above=max(ray.y,0.);
        vec3 sky=mix(uHorizon,uZenith,pow(above,.45));
        float aligned=max(dot(ray,uSun),0.);
        sky+=vec3(.80,.23,.055)*uWarmth*pow(aligned,6.)*exp(-above*3.);
        float separation=length(ray-uSun);
        float edge=clamp(fwidth(separation),.0002,.004);
        float disk=1.-smoothstep(.00465-edge,.00465+edge,separation);
        sky+=(vec3(3.,2.35,1.48)*disk+vec3(.25,.15,.055)*pow(aligned,90.))*uDisk;
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='voyage-clear-sky';mesh.frustumCulled=false;mesh.renderOrder=-10000;
  mesh.matrixAutoUpdate=false;
  return {mesh,uniforms,dispose(){geometry.dispose();material.dispose();}};
}

const dayTop=new T.Color('#678dae'),dayHorizon=new T.Color('#cbd6d8');
const nightTop=new T.Color('#091329'),nightHorizon=new T.Color('#26364a');
const duskTop=new T.Color('#536389'),duskHorizon=new T.Color('#b8a898');
const noonSun=new T.Color('#fff1db'),lowSun=new T.Color('#ffb276');

export function createVoyageLighting(scene:T.Scene,sun:T.DirectionalLight,fill:T.HemisphereLight,studioBackground:()=>T.Texture|null) {
  const fog=scene.fog as T.FogExp2;
  const studioSun=sun.position.clone(),studioColor=sun.color.clone(),studioFog=fog.color.clone();
  let sky:ReturnType<typeof makeSky>|null=null;
  let mode:LightingMode='studio',lastUtc:number|null=null,lastLat=0,lastLon=0;
  let solar:ReturnType<typeof solarPosition>|null=null,level=1;
  function update(utcMs:number,lat:number,lon:number){
    if(mode!=='voyage'||!Number.isFinite(utcMs))return;
    if(utcMs===lastUtc&&lat===lastLat&&lon===lastLon)return;
    if(!sky){sky=makeSky();scene.add(sky.mesh);}
    lastUtc=utcMs;lastLat=lat;lastLon=lon;solar=solarPosition(utcMs,lat,lon);
    const elevation=solar.elevationDeg;
    const daylight=T.MathUtils.smoothstep(elevation,-1,19);
    const twilight=T.MathUtils.smoothstep(elevation,-12,1);
    const direct=T.MathUtils.smoothstep(elevation,-.6,13);
    const u=sky.uniforms;
    u.uSun.value.fromArray(solar.direction);
    u.uZenith.value.copy(nightTop).lerp(duskTop,twilight).lerp(dayTop,daylight);
    u.uHorizon.value.copy(nightHorizon).lerp(duskHorizon,twilight).lerp(dayHorizon,daylight);
    u.uWarmth.value=twilight*(1-daylight);
    u.uDisk.value=T.MathUtils.smoothstep(elevation,-.8,.35);
    sky.mesh.visible=true;scene.background=null;
    sun.position.copy(u.uSun.value).multiplyScalar(850);
    sun.color.copy(lowSun).lerp(noonSun,daylight);
    sun.intensity=3*direct;
    fill.intensity=.085+.34*twilight+.675*daylight;
    scene.environmentIntensity=.027+.23*twilight+.743*daylight;
    // Approximate diffuse/rough reflections use the studio atlas. The direct
    // highlight and shadow are driven by the moving sun, independently of it.
    const atlasPhi=(235/1024-.5)*2*Math.PI; // centre of the authored soft light in sky-source.ts
    scene.environmentRotation.y=atlasPhi-Math.atan2(solar.direction[2],solar.direction[0]);
    level=.028+.23*twilight+.742*direct;
    fog.color.copy(u.uHorizon.value);
  }
  function setMode(value:LightingMode){
    if(mode===value)return;
    mode=value;lastUtc=null;solar=null;
    if(value==='studio'){
      if(sky)sky.mesh.visible=false;
      scene.background=studioBackground();
      sun.position.copy(studioSun);sun.color.copy(studioColor);sun.intensity=3;
      fill.intensity=1.1;scene.environmentIntensity=1;scene.environmentRotation.y=0;fog.color.copy(studioFog);level=1;
    }
  }
  return {
    setMode,update,
    get level(){return level;},
    get active(){return mode==='voyage';},
    get showRunningLights(){return mode==='voyage'&&solar!==null&&solar.elevationDeg<0;},
    reading(){return mode==='voyage'&&solar&&lastUtc!==null?{utc:new Date(lastUtc).toISOString(),azimuthDeg:solar.azimuthDeg,elevationDeg:solar.elevationDeg}:null;},
    contextLost(){if(sky){sky.mesh.geometry.dispose();sky.mesh.material.dispose();}},
    contextRestored(){scene.background=mode==='voyage'&&sky?null:studioBackground();lastUtc=null;},
    inspect(){return {mode,utc:lastUtc===null?null:new Date(lastUtc).toISOString(),lat:solar?lastLat:null,lon:solar?lastLon:null,
      azimuthDeg:solar?.azimuthDeg??null,elevationDeg:solar?.elevationDeg??null,
      direction:sun.position.clone().normalize().toArray(),relativeLight:level,directIntensity:sun.intensity};},
    dispose(){if(sky){scene.remove(sky.mesh);sky.dispose();sky=null;}},
  };
}
