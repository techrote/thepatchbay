import { normalizePatch } from '../engine/patch.js';

export class AudioHost {
  constructor({onState=()=>{},onMeter=()=>{},onError=()=>{}}={}) {
    this.onState=onState;this.onMeter=onMeter;this.onError=onError;
    this.context=null;this.node=null;this.master=null;this.volume=0.7;this.playing=false;this.patch=null;this.request=0;this.pending=new Map();this.worker=null;this.renders=new Map();
  }
  async initialize() {
    if(this.node)return;
    const AudioContext=globalThis.AudioContext??globalThis.webkitAudioContext;
    if(!AudioContext)throw new Error('This browser does not support Web Audio. Use a current Firefox, Chrome, Edge or Safari.');
    if(!globalThis.isSecureContext)throw new Error('Live audio requires localhost or HTTPS. Launch with npm start.');
    if(this.context)await this.context.close();
    this.context=new AudioContext({latencyHint:'interactive'});
    if(!this.context.audioWorklet){await this.context.close();this.context=null;throw new Error('AudioWorklet is unavailable. Open PATCHBAY at localhost or over HTTPS.');}
    await this.context.audioWorklet.addModule(new URL('./processor.js',import.meta.url));
    this.node=new AudioWorkletNode(this.context,'patchbay-engine',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
    this.master=this.context.createGain();this.master.gain.value=this.volume;
    this.node.connect(this.master).connect(this.context.destination);
    this.node.port.onmessage=({data})=>{
      if(data.type==='ready'){const pending=this.pending.get(data.requestId);if(pending){clearTimeout(pending.timer);pending.resolve(data);this.pending.delete(data.requestId);}}
      else if(data.type==='meter')this.onMeter(data);
      else if(data.type==='error') {
        const pending=this.pending.get(data.requestId);if(pending){clearTimeout(pending.timer);pending.reject(new Error(data.message));this.pending.delete(data.requestId);}
        this.onError(data.message);
      }
    };
    this.node.onprocessorerror=()=>{this.playing=false;this.onError('The audio processor stopped. Stop and restart playback to rebuild the engine.');this.onState({playing:false,sampleRate:this.context.sampleRate,frame:0,bpm:this.patch?.transport.bpm});this.node.disconnect();this.node=null;};
  }
  async sendPatch(patch,playing) {
    const requestId=++this.request;
    const ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(requestId);reject(new Error('Audio engine did not respond within 10 seconds.'));},10000);this.pending.set(requestId,{resolve,reject,timer});});
    this.node.port.postMessage({type:'load',patch,playing,requestId});await ready;
  }
  async play(document) {
    const patch=normalizePatch(document);await this.initialize();await this.context.resume();
    await this.sendPatch(patch,true);this.patch=patch;this.playing=true;
    this.onState({playing:true,sampleRate:this.context.sampleRate,frame:0,bpm:patch.transport.bpm});
  }
  stop() {
    this.node?.port.postMessage({type:'stop'});this.playing=false;
    this.onState({playing:false,sampleRate:this.context?.sampleRate??48000,frame:0,bpm:this.patch?.transport.bpm??110});
    this.onMeter({peak:0,rms:0,left:0,right:0,waveform:[],load:null,frame:0,events:0});
  }
  async loadPatch(document) {
    this.patch=normalizePatch(document);
    if(this.node)await this.sendPatch(this.patch,this.playing);
    this.onState({playing:this.playing,sampleRate:this.context?.sampleRate??48000,frame:0,bpm:this.patch.transport.bpm});
  }
  setParam(nodeId,name,value) {this.node?.port.postMessage({type:'param',nodeId,name,value});const node=this.patch?.nodes.find(n=>n.id===nodeId);if(node)node.params[name]=value;}
  setBpm(value) {this.node?.port.postMessage({type:'bpm',value});if(this.patch)this.patch.transport.bpm=value;}
  setMaster(value) {this.volume=Math.min(1,Math.max(0,Number(value)||0));if(this.master)this.master.gain.setTargetAtTime(this.volume,this.context.currentTime,0.012);}
  async render(document,options={}) {
    const patch=normalizePatch(document);
    if((options.duration??10)>120)throw new Error('Browser renders are limited to 120 seconds. Use the CLI for longer renders.');
    if(!this.worker) {
      this.worker=new Worker(new URL('./render-worker.js',import.meta.url),{type:'module'});
      this.worker.onmessage=({data})=>{const pending=this.renders.get(data.id);if(!pending)return;this.renders.delete(data.id);if(data.error)pending.reject(new Error(data.error));else pending.resolve({blob:new Blob([data.buffer],{type:'audio/wav'}),analysis:data.analysis,stats:data.stats});};
      this.worker.onerror=event=>{for(const pending of this.renders.values())pending.reject(new Error(event.message||'Offline render worker failed.'));this.renders.clear();this.worker.terminate();this.worker=null;};
    }
    if(this.renders.size)throw new Error('A render is already in progress.');
    const id=++this.request;
    return new Promise((resolve,reject)=>{this.renders.set(id,{resolve,reject});this.worker.postMessage({id,patch,options});});
  }
  async dispose() {
    this.stop();this.worker?.terminate();this.worker=null;
    for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Audio host disposed.'));}this.pending.clear();
    for(const p of this.renders.values())p.reject(new Error('Audio host disposed.'));this.renders.clear();
    this.node?.disconnect();this.node=null;this.master?.disconnect();this.master=null;
    if(this.context)await this.context.close();this.context=null;
  }
}
