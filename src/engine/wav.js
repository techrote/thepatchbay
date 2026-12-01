/** Portable deterministic stereo PCM16 WAV. No dither: byte reproducibility is intentional. */
export function encodeWav(left,right,sampleRate) {
  if(left.length!==right.length)throw new Error('WAV channels have different lengths.');
  const bytes=new ArrayBuffer(44+left.length*4),view=new DataView(bytes);
  const text=(offset,s)=>{for(let i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i));};
  text(0,'RIFF');view.setUint32(4,36+left.length*4,true);text(8,'WAVE');text(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*4,true);view.setUint16(32,4,true);view.setUint16(34,16,true);
  text(36,'data');view.setUint32(40,left.length*4,true);
  for(let i=0;i<left.length;i++) {
    const l=Math.min(1,Math.max(-1,left[i]||0)),r=Math.min(1,Math.max(-1,right[i]||0));
    view.setInt16(44+i*4,Math.round(l*(l<0?32768:32767)),true);
    view.setInt16(46+i*4,Math.round(r*(r<0?32768:32767)),true);
  }
  return bytes;
}

/** Reads uncompressed 16-bit integer or 32-bit float mono/stereo WAV for analysis. */
export function decodeWav(data) {
  const bytes=data instanceof ArrayBuffer?data:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
  const view=new DataView(bytes),text=(offset,length)=>String.fromCharCode(...new Uint8Array(bytes,offset,length));
  if(view.byteLength<44 || text(0,4)!=='RIFF'||text(8,4)!=='WAVE')throw new Error('Not a RIFF/WAVE file.');
  let format,channels,sampleRate,bits,position=12,start=-1,size=0;
  while(position+8<=view.byteLength) {
    const tag=text(position,4),length=view.getUint32(position+4,true);position+=8;
    if(position+length>view.byteLength)throw new Error('Truncated WAV chunk.');
    if(tag==='fmt ') {
      if(length<16)throw new Error('Invalid WAV format chunk.');
      format=view.getUint16(position,true);channels=view.getUint16(position+2,true);sampleRate=view.getUint32(position+4,true);bits=view.getUint16(position+14,true);
    } else if(tag==='data') {start=position;size=length;}
    position+=length+(length%2);
  }
  if(start<0||![1,2].includes(channels)||!((format===1&&bits===16)||(format===3&&bits===32))||sampleRate<8000||sampleRate>192000)throw new Error('Supported WAV formats: mono/stereo PCM16 or IEEE float32.');
  const stride=channels*bits/8;
  if(size%stride)throw new Error('WAV data is not aligned to complete frames.');
  const frames=size/stride,left=new Float32Array(frames),right=new Float32Array(frames);
  const read=offset=>format===1?view.getInt16(offset,true)/32768:view.getFloat32(offset,true);
  for(let i=0;i<frames;i++){left[i]=read(start+i*stride);right[i]=channels===2?read(start+i*stride+bits/8):left[i];}
  return {left,right,sampleRate};
}
