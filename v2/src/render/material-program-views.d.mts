import type * as Three from 'three';
export type MaterialOwnerKey=string|number;
export interface MaterialProgramViewStats {
 retainedOwnerCount:number;retainedKeys:MaterialOwnerKey[];maxOwners:3;poolRecords:number;pooledReservedBytes:number;boundSourceIds:(number|null)[];sharedGetterFields:number;registryReservedBytes:number;entryReserveBytes:number;recordReserveBytes:number;poolShares:number;sourceSwitches:number;ownerReuses:number;ownerBuilds:number;ownerEvictions:number;
 owners:{key:MaterialOwnerKey;active:boolean;viewCount:number;materialEntries:number;privateReservedBytes:number;rootReservedBytes:number}[];
 originalDraws:number;viewDraws:number;sourceProgramReuses:number;seeds:number;created:number;released:number;
 budgetFallbacks:number;unsupported:number;programKeyMismatches:number;sourceDisposals:number;
 enabled:boolean;disposed:boolean;layoutEntries:number;contextEntries:number;
 ownerCount:number;viewCount:number;materialEntries:number;privateCpuReservedBytes:number;
 baseInactiveBytes:number;combinedEstimatedBytes:number;maxInactiveBytes:number;
 maxReservedBytes:number;maxViews:number;additionalOwnedGeometryBuffers:0;
 additionalOwnedTextures:0;cleanupFailed:boolean;cleanupError:string|null;
}
export interface MaterialProgramViews {
 setRoot(root:Three.Object3D|null,budget?:{inactiveBytes?:number;maxInactiveBytes?:number;key?:MaterialOwnerKey;retainedKeys?:MaterialOwnerKey[]}):void;
 setBudget(inactiveBytes:number,maxInactiveBytes?:number):void;
 setEnabled(enabled:boolean):void;
 stats():MaterialProgramViewStats;
 dispose():void;
}
export function installMaterialViews(three:typeof Three,renderer:Three.WebGLRenderer,options?:{
 maxViews?:number;maxReservedBytes?:number;viewReserveBytes?:number;
}):MaterialProgramViews;
