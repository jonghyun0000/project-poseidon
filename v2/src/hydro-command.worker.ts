import{hydroCommandStudy,type HydroPlanInput}from'./core/hydro-command-plan';
self.onmessage=(event:MessageEvent<{id:number;input:HydroPlanInput}>)=>{const{id,input}=event.data;try{self.postMessage({id,result:hydroCommandStudy(input)});}catch(error){self.postMessage({id,error:(error as Error).message});}};
