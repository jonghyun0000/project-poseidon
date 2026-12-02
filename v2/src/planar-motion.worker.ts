import{planarStudy}from'./core/planar-motion';import type{PlanarInput}from'./core/planar-motion';
self.onmessage=(event:MessageEvent<{id:number;input:PlanarInput}>)=>{const{id,input}=event.data;try{self.postMessage({id,result:planarStudy(input)});}catch(error){self.postMessage({id,error:(error as Error).message});}};
