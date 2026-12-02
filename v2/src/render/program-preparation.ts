/** Wait only for shader availability. Keep native status/error checks and GPU
 * ownership with the renderer; this function owns just one cancellable timer. */
export function waitForPrograms(gl:WebGLRenderingContext|WebGL2RenderingContext,programs:readonly WebGLProgram[],signal:AbortSignal,timeoutMs=15000){
 if(!Number.isFinite(timeoutMs)||timeoutMs<=0)throw new Error('Invalid shader preparation deadline');
 return new Promise<{parallel:boolean;programs:number;elapsedMs:number}>((resolve,reject)=>{
  const started=performance.now(),pending=new Set(programs);let timer:ReturnType<typeof setTimeout>|undefined,settled=false;
  const finish=(failed:boolean,value:unknown)=>{if(settled)return;settled=true;if(timer!==undefined)clearTimeout(timer);signal.removeEventListener('abort',aborted);if(failed)reject(value);else resolve(value as {parallel:boolean;programs:number;elapsedMs:number});};
  const aborted=()=>finish(true,new DOMException('Shader preparation cancelled','AbortError'));
  const valid=()=>{if(settled)return false;if(signal.aborted){aborted();return false;}if(gl.isContextLost()){finish(true,new DOMException('Graphics context lost','AbortError'));return false;}return true;};
  signal.addEventListener('abort',aborted,{once:true});
  try{
   if(!valid())return;
   const extension=gl.getExtension('KHR_parallel_shader_compile');
   if(!extension){finish(false,{parallel:false,programs:pending.size,elapsedMs:performance.now()-started});return;}
   function poll(){
    try{
     if(!valid())return;
     if(performance.now()-started>=timeoutMs)throw new Error('Shader preparation timed out');
     for(const program of pending){
      if(!valid())return;
      const complete=gl.getProgramParameter(program,extension!.COMPLETION_STATUS_KHR);
      if(!valid())return;
      if(complete){
       const linked=gl.getProgramParameter(program,gl.LINK_STATUS);if(!valid())return;
       if(linked!==true){const info=gl.getProgramInfoLog(program);if(!valid())return;throw new Error('Shader link failed: '+(info||'No program diagnostic'));}
       pending.delete(program);
      }
     }
     if(!pending.size){finish(false,{parallel:true,programs:new Set(programs).size,elapsedMs:performance.now()-started});return;}
     timer=setTimeout(poll,4);
    }catch(error){finish(true,error);}
   }
   poll();
  }catch(error){finish(true,error);}
 });
}
