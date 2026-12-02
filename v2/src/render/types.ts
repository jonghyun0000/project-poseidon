export interface RenderShip { id: string; name: string; style: string; lengthM: number; beamM: number; color?: string }
export interface RenderFrame {
  elapsedS: number; headingDeg: number; speedMps: number; rudderDeg: number;
  lat: number; lon: number; hsM: number; periodS: number; fromDeg: number;
}
export type CameraMode = 'follow' | 'orbit' | 'bridge' | 'overview';
export type Quality = 'standard' | 'high';
export interface ProgramPreparationStats {enabled:boolean;phase:'disabled'|'scheduled'|'compiling'|'draw-pending'|'ready'|'failed'|'lost'|'disposed';passes:number;cancelled:number;programs:number;parallel:boolean|null;lastDurationMs:number;firstDrawAtMs:number|null;error:string|null}
export interface RenderStats {
  fps: number; p95Ms: number; p99Ms: number; drawCalls: number; triangles: number;
  frames: number; geometries: number; textures: number; quality: Quality; sampleCount: number;
  canvasWidth: number; canvasHeight: number; pixelRatio: number; renderMs: number;
  programPreparation?: ProgramPreparationStats;
  contextLost: boolean; floatingOrigin: boolean; lod: string; initialLoadMs: number;
}
