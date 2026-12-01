import { GraphEngine } from '../engine/runtime.js';

class PatchbayProcessor extends AudioWorkletProcessor {
  constructor() {
    super();this.engine=null;this.previous=null;this.playing=false;this.fade=0;this.stopping=0;this.blocks=0;this.lastError=null;
    this.size=128;this.oldLeft=new Float32Array(this.size);this.oldRight=new Float32Array(this.size);
    this.port.onmessage=({data})=>{
      try {
        if(data.type==='load') {
          const next=new GraphEngine(data.patch,{sampleRate,blockSize:this.size});
          this.previous=this.playing?this.engine:null;this.engine=next;this.lastError=null;
          this.fade=Math.round(sampleRate*0.015);this.fadeLength=this.fade;
          this.playing=Boolean(data.playing);this.stopping=0;
          this.port.postMessage({type:'ready',requestId:data.requestId,sampleRate,playing:this.playing});
        } else if(data.type==='stop') {this.stopping=Math.round(sampleRate*0.012);this.stopLength=this.stopping;this.previous=null;}
        else if(data.type==='param') this.engine?.setParam(data.nodeId,data.name,data.value);
        else if(data.type==='bpm') this.engine?.setBpm(data.value);
      } catch(error){this.port.postMessage({type:'error',message:error.message,requestId:data.requestId});}
    };
  }
  process(inputs,outputs) {
    const output=outputs[0];if(!output?.length)return true;
    const left=output[0],right=output[1]??output[0];
    if(!this.engine||!this.playing){left.fill(0);right.fill(0);return true;}
    try {
      if(left.length!==this.size){this.size=left.length;this.engine=new GraphEngine(this.engine.patch,{sampleRate,blockSize:this.size});this.previous=null;this.oldLeft=new Float32Array(this.size);this.oldRight=new Float32Array(this.size);}
      const start=typeof performance!=='undefined'?performance.now():0;
      this.engine.process(left,right);
      if(this.previous&&this.fade>0)this.previous.process(this.oldLeft,this.oldRight);
      for(let i=0;i<left.length;i++) {
        if(this.fade>0){const a=1-this.fade/this.fadeLength;left[i]=left[i]*a+(this.previous?this.oldLeft[i]*(1-a):0);right[i]=right[i]*a+(this.previous?this.oldRight[i]*(1-a):0);this.fade--;}
        if(this.stopping>0){const a=this.stopping/this.stopLength;left[i]*=a;right[i]*=a;this.stopping--;if(!this.stopping){this.playing=false;left.fill(0,i+1);right.fill(0,i+1);break;}}
      }
      if(!this.fade)this.previous=null;
      const load=start?(performance.now()-start)/(left.length/sampleRate*1000):null;
      if(++this.blocks>=Math.max(1,Math.floor(sampleRate/(left.length*20)))) {
        this.blocks=0;let sum=0,lpeak=0,rpeak=0;
        for(let i=0;i<left.length;i++){lpeak=Math.max(lpeak,Math.abs(left[i]));rpeak=Math.max(rpeak,Math.abs(right[i]));sum+=(left[i]**2+right[i]**2)*0.5;}
        this.port.postMessage({type:'meter',peak:Math.max(lpeak,rpeak),rms:Math.sqrt(sum/left.length),left:lpeak,right:rpeak,waveform:Array.from(left),load,frame:this.engine.frame,events:this.engine.stats.events,stats:this.engine.stats});
      }
      if(this.engine.stats.lastError && this.lastError!==this.engine.stats.lastError){this.lastError=this.engine.stats.lastError;this.port.postMessage({type:'error',message:this.lastError});}
    }catch(error){left.fill(0);right.fill(0);this.playing=false;this.port.postMessage({type:'error',message:error.message});}
    return true;
  }
}
registerProcessor('patchbay-engine',PatchbayProcessor);
