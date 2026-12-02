import{hydroActuatorStudy}from'./core/hydro-actuator-study';
self.onmessage=event=>{const{id,input}=event.data??{};try{self.postMessage({id,result:hydroActuatorStudy(input)});}catch(e){self.postMessage({id,error:(e as Error).message});}};
