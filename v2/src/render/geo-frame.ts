import type { RenderFrame } from './types';

/** Geographic-to-drawn conversions for the 3D scene.
 *
 * Geographic east is drawn on -x, north on +z, up on +y. With east on +x the
 * axes form a left-handed set, which a right-handed renderer shows mirrored:
 * starboard on the left of the screen and the harbour flipped against the
 * chart. Code that already works in "sin(heading) on x, cos(heading) on z"
 * keeps working when it is handed the drawn heading. The vessel models name
 * +x starboard, so the scene draws them mirrored in x (and flips their textures
 * back along u so lettering reads normally); the model files are unchanged. */
export const drawnHeadingDeg=(headingDeg:number)=>-headingDeg;
/** A compass direction (heading or "from" bearing) as drawn. */
export const drawnBearingDeg=(bearingDeg:number)=>-bearingDeg;
export const drawnFrame=(value:RenderFrame):RenderFrame=>({...value,headingDeg:drawnHeadingDeg(value.headingDeg),fromDeg:drawnBearingDeg(value.fromDeg)});
/** East/north metres to drawn x/z. */
export const drawnEastNorth=(eastM:number,northM:number)=>({x:-eastM,z:northM});
/** Compass bearing of a drawn horizontal direction (inverse of the above). */
export const bearingOfDrawnDeg=(x:number,z:number)=>((Math.atan2(-x,z)*180/Math.PI)%360+360)%360;
