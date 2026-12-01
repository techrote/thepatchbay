import { renderPatch } from '../engine/render.js';
self.onmessage=({data})=>{
  try {
    const rendered=renderPatch(data.patch,data.options),buffer=rendered.wav();
    self.postMessage({id:data.id,buffer,analysis:rendered.analysis,stats:rendered.stats},[buffer]);
  }catch(error){self.postMessage({id:data.id,error:error.message});}
};
