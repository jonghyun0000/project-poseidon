import {resolveMmgScenario} from './core/mmg-reference';
import {runMmgConditionStudy} from './core/mmg-condition-study';
self.onmessage=event=>{try{const id=resolveMmgScenario(event.data?.scenarioId).id;self.postMessage({study:runMmgConditionStudy(.02,id)});}catch(error){self.postMessage({error:(error as Error).message});}};
