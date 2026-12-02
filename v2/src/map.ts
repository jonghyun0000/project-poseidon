import type {Candidate} from './route-candidates';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Map as GLMap, GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Waypoint } from './core/types';
import type { HarborPack } from './harbor';
import type { HarborReferences } from './harbor-reference';
import { measureReferenceComparisons } from './harbor-reference';
import type {HarborRegistration} from './harbor-registration';
maplibregl.setWorkerUrl(workerUrl);
const line=(points:Waypoint[])=>({type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates:points.map(p=>[p.lon,p.lat])}});
export class VoyageMap {
  map:GLMap;
  private ready=false;private candidates:Candidate[]=[];private selectedCandidate='';
  private harbor:HarborPack|null=null;
  private officialReferences:HarborReferences|null=null;
  private registration:HarborRegistration|null=null;
  private registrationFocusPending=false;
  private route:Waypoint[];
  private lat=0; private lon=0; private heading=0;
  constructor(element:HTMLElement, route:Waypoint[], onError:(message:string)=>void, onReady:()=>void=()=>{}) {
    this.route=route;
    this.map=new maplibregl.Map({container:element,attributionControl:false,
      center:[118,19],zoom:3,style:{version:8,sources:{},layers:[{id:'sea',type:'background',paint:{'background-color':'#0b2133'}}]}});
    this.map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
    this.map.addControl(new maplibregl.AttributionControl({compact:true,customAttribution:'Natural Earth 5.1.1 · 표시 전용 | Eurostat SeaRoute · EUPL-1.2 | OSM · ODbL'}));
    this.map.on('error',()=>onError('지도 자료 일부를 불러오지 못했습니다.'));
    this.map.on('load', async()=>{
      try {
        const response=await fetch('./data/coast.geojson');
        if(!response.ok) throw new Error('coast');
        this.map.addSource('coast',{type:'geojson',data:await response.json()});
        this.map.addLayer({id:'land',type:'fill',source:'coast',paint:{'fill-color':'#233c49','fill-outline-color':'#40555b'}});
      }catch {onError('해안선 자료 없음 · 경로와 좌표만 표시합니다.');}
      this.map.addSource('route',{type:'geojson',data:line(this.route)});
      this.map.addLayer({id:'route-shadow',type:'line',source:'route',paint:{'line-color':'#64e2d1','line-width':8,'line-opacity':.09}});
      this.map.addLayer({id:'route-line',type:'line',source:'route',paint:{'line-color':'#67ddcf','line-width':2,'line-dasharray':[4,2]}});
      this.map.addSource('ends',{type:'geojson',data:{type:'FeatureCollection',features:[this.route[0],this.route.at(-1)!].map(p=>({type:'Feature',properties:{},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}))}});
      this.map.addLayer({id:'ends-dot',type:'circle',source:'ends',paint:{'circle-radius':5,'circle-color':'#f4ce86','circle-stroke-width':4,'circle-stroke-color':'#142f3f'}});
      this.map.addSource('vessel',{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'Point',coordinates:[0,0]}}});
      this.map.addLayer({id:'vessel-dot',type:'circle',source:'vessel',paint:{'circle-radius':7,'circle-color':'#bdfdf0','circle-stroke-width':3,'circle-stroke-color':'#167b79'}});
      this.ready=true;this.showCandidates(this.candidates,this.selectedCandidate);this.setPosition(this.lat,this.lon,this.heading);this.fit();if(this.harbor)this.showHarbor(this.harbor);if(this.officialReferences)this.showOfficialReferences(this.officialReferences);if(this.registration)this.showRegistration(this.registration);if(this.registrationFocusPending)this.focusRegistration();onReady();
    });
  }
  setPosition(lat:number,lon:number,heading:number) {
    this.lat=lat;this.lon=lon;this.heading=heading;
    if(this.ready)(this.map.getSource('vessel') as GeoJSONSource).setData({type:'Feature',properties:{heading},geometry:{type:'Point',coordinates:[lon,lat]}});
  }
  setRoute(route:Waypoint[]) {this.route=route;if(this.ready){(this.map.getSource('route') as GeoJSONSource).setData(line(route));(this.map.getSource('ends') as GeoJSONSource).setData({type:'FeatureCollection',features:[route[0],route.at(-1)!].map(p=>({type:'Feature',properties:{},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}))});this.fit();}}
  showCandidates(candidates:Candidate[],selected:string){
    this.candidates=candidates;this.selectedCandidate=selected;if(!this.ready)return;
    const data={type:'FeatureCollection' as const,features:candidates.filter(c=>c.id!==selected).map(c=>({...line(c.route.waypoints),properties:{id:c.id,label:c.label}}))};
    if(this.map.getSource('other-candidates'))(this.map.getSource('other-candidates') as GeoJSONSource).setData(data);
    else{this.map.addSource('other-candidates',{type:'geojson',data});this.map.addLayer({id:'other-candidate-lines',type:'line',source:'other-candidates',paint:{'line-color':'#f1b868','line-width':2,'line-dasharray':[2,3]}},'route-line');}
  }
  fitCandidates(){if(!this.ready)return;const points=this.candidates.flatMap(c=>c.route.waypoints);if(!points.length)return this.fit();const bounds=new maplibregl.LngLatBounds();points.forEach(p=>bounds.extend([p.lon,p.lat]));this.map.fitBounds(bounds,{padding:55,duration:800});}
  fit() {if(!this.route.length)return;const bounds=new maplibregl.LngLatBounds();this.route.forEach(p=>bounds.extend([p.lon,p.lat]));this.map.fitBounds(bounds,{padding:55,duration:800});}
  focus(lat:number,lon:number,zoom=11){this.map.flyTo({center:[lon,lat],zoom,duration:900});}
  showHarbor(pack:HarborPack) {
    this.harbor=pack;if(!this.ready)return;
    for(const layer of ['facility-lines','facility-height','facilities','harbor-coverage'])if(this.map.getLayer(layer))this.map.removeLayer(layer);
    if(this.map.getSource('harbor-coverage'))this.map.removeSource('harbor-coverage');
    if(this.map.getLayer('facilities'))this.map.removeLayer('facilities');
    if(this.map.getSource('facilities'))this.map.removeSource('facilities');
    this.map.addSource('facilities',{type:'geojson',data:{type:'FeatureCollection',features:pack.features.map(f=>({type:'Feature',id:f.id,properties:{...f.properties,heightStatus:f.vertical.status},geometry:f.geometry}))} as any});
    this.map.addLayer({id:'facilities',type:'fill',source:'facilities',filter:['==',['geometry-type'],'Polygon'],paint:{'fill-color':'#ba9f6a','fill-opacity':.72,'fill-outline-color':'#e2c58f'}});
    this.map.addLayer({id:'facility-lines',type:'line',source:'facilities',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#c9ddca','line-width':2}});
    this.map.addLayer({id:'facility-height',type:'fill',source:'facilities',filter:['==',['get','heightStatus'],'source-declared-osm'],paint:{'fill-color':'#69bdb5','fill-opacity':.78}});
    const [w,s,e,n]=pack.coverage.bbox;
    this.map.addSource('harbor-coverage',{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[w,s],[e,s],[e,n],[w,n],[w,s]]}}});
    this.map.addLayer({id:'harbor-coverage',type:'line',source:'harbor-coverage',paint:{'line-color':'#edc17c','line-width':2,'line-dasharray':[3,3]}});
    const bounds=new maplibregl.LngLatBounds([w,s],[e,n]);
    const extent=pack.geometryExtent;if(extent){bounds.extend([extent[0],extent[1]]);bounds.extend([extent[2],extent[3]]);}
    this.map.fitBounds(bounds,{padding:80,duration:700});
  }
  resize(){this.map.resize();}
  focusRegistration(){
    if(!this.ready){this.registrationFocusPending=true;return;}
    this.registrationFocusPending=false;if(!this.harbor||!this.registration||this.harbor.packId!==this.registration.geometryPackId)return;
    const [w,s,e,n]=this.harbor.geometryExtent||this.harbor.coverage.bbox,bounds=new maplibregl.LngLatBounds([w,s],[e,n]);
    this.registration.controls.forEach(p=>bounds.extend([p.lon,p.lat]));this.map.fitBounds(bounds,{padding:90,duration:700});
  }
  private registrationPoints(){
    const r=this.registration;if(!r||r.geometryPackId!==this.harbor?.packId)return [];
    return r.controls.filter(p=>p.role!=='terminal-reference'||!this.officialReferences?.points.some(q=>q.lat===p.lat&&q.lon===p.lon));
  }
  showRegistration(r:HarborRegistration|null){
    this.registration=r;if(!this.ready)return;
    if(this.map.getLayer('registration-controls'))this.map.removeLayer('registration-controls');
    if(this.map.getSource('registration-controls'))this.map.removeSource('registration-controls');
    if(!r||r.geometryPackId!==this.harbor?.packId)return;
    const controls=this.registrationPoints();
    this.map.addSource('registration-controls',{type:'geojson',data:{type:'FeatureCollection',features:controls.map(p=>({type:'Feature',properties:{label:p.label,role:p.role},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}))} as any});
    this.map.addLayer({id:'registration-controls',type:'circle',source:'registration-controls',paint:{'circle-radius':6,'circle-color':['case',['==',['get','role'],'terminal-reference'],'#f1b868','#b8a2eb'],'circle-stroke-color':'#f0e9ff','circle-stroke-width':2}});
  }
  showOfficialReferences(ref:HarborReferences|null){
    this.officialReferences=ref;if(!this.ready)return;
    for(const layer of ['official-points','official-edges'])if(this.map.getLayer(layer))this.map.removeLayer(layer);
    if(this.map.getSource('official-references'))this.map.removeSource('official-references');
    if(!ref||!this.harbor||ref.geometryPackId!==this.harbor.packId)return;
    const points=ref.points.map(p=>({type:'Feature',properties:{role:p.role,label:p.label},geometry:{type:'Point',coordinates:[p.lon,p.lat]}}));
    const edges=measureReferenceComparisons(ref,this.harbor).filter(c=>c.scopeComparable).map(c=>({type:'Feature',properties:{role:'reference-dimension',label:c.label},geometry:{type:'LineString',coordinates:c.sourceEdge}}));
    this.map.addSource('official-references',{type:'geojson',data:{type:'FeatureCollection',features:[...points,...edges]} as any});
    this.map.addLayer({id:'official-points',type:'circle',source:'official-references',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':8,'circle-color':'#f1b868','circle-stroke-color':'#fff1d5','circle-stroke-width':2}});
    this.map.addLayer({id:'official-edges',type:'line',source:'official-references',filter:['==',['geometry-type'],'LineString'],paint:{'line-color':'#f1b868','line-width':4}});
  }
  inspect(){return {routePoints:this.route.map(p=>({...p})),candidateCount:this.candidates.length,selectedCandidate:this.selectedCandidate,otherCandidateLayer:!!this.map.getLayer('other-candidate-lines'),ready:this.ready,harborPackId:this.harbor?.packId||null,harborFeatureCount:this.harbor?.features.length||0,sourceLineCount:this.harbor?.features.filter(f=>f.geometry.type==='LineString').length||0,facilityLineLayer:!!this.map.getLayer('facility-lines'),coverageLayer:!!this.map.getLayer('harbor-coverage'),officialPoints:this.officialReferences?.points.length||0,officialComparisons:this.officialReferences?.comparisons.filter(c=>c.scopeComparable).length||0,officialReferenceLayer:!!this.map.getLayer('official-points'),registrationControls:this.registration?.controls.filter(p=>p.role!=='terminal-reference').length||0,registrationControlLayer:!!this.map.getLayer('registration-controls'),registrationFallbackPoints:this.registrationPoints().filter(p=>p.role==='terminal-reference').length};}
}
