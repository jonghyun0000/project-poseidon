import{hydroStudy}from'./core/four-quadrant-hydro';import type{HydroInput}from'./core/four-quadrant-hydro';
self.onmessage=(event:MessageEvent<{id:number;input:HydroInput}>)=>{const{id,input}=event.data;try{self.postMessage({id,result:hydroStudy(input)});}catch(error){self.postMessage({id,error:(error as Error).message});}};
