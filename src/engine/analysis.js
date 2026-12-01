const db=value=>value>0?20*Math.log10(value):-180;
function fft(re,im) {
  const n=re.length;
  for(let i=1,j=0;i<n;i++) {
    let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;
    if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}
  }
  for(let len=2;len<=n;len<<=1) {
    const angle=-2*Math.PI/len,wr0=Math.cos(angle),wi0=Math.sin(angle);
    for(let start=0;start<n;start+=len) {
      let wr=1,wi=0;
      for(let j=0;j<len/2;j++) {
        const a=start+j,b=a+len/2,tr=wr*re[b]-wi*im[b],ti=wr*im[b]+wi*re[b];
        re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;
        const next=wr*wr0-wi*wi0;wi=wr*wi0+wi*wr0;wr=next;
      }
    }
  }
}
/** Technical signal evidence, never a substitute for listening or aesthetic evaluation. */
export function analyzeAudio(left,right,sampleRate) {
  if(left.length!==right.length||!left.length)throw new Error('Analysis needs equal nonempty channels.');
  const n=left.length;
  let peak=0,sumL=0,sumR=0,sqL=0,sqR=0,cross=0,clipped=0,silent=0,nonFinite=0,crossings=0,maxStep=0,transients=0,previousEnergy=0,energy=0;
  for(let i=0;i<n;i++) {
    let l=left[i],r=right[i];
    if(!Number.isFinite(l)||!Number.isFinite(r)){nonFinite++;l=0;r=0;}
    peak=Math.max(peak,Math.abs(l),Math.abs(r));sumL+=l;sumR+=r;sqL+=l*l;sqR+=r*r;cross+=l*r;
    if(Math.abs(l)>=0.97999||Math.abs(r)>=0.97999)clipped++;
    if(Math.max(Math.abs(l),Math.abs(r))<1e-5)silent++;
    if(i&&((l>=0)!==(left[i-1]>=0)))crossings++;
    if(i)maxStep=Math.max(maxStep,Math.abs(l-left[i-1]),Math.abs(r-right[i-1]));
    energy+=(l*l+r*r)*0.5;
    if(i%512===511){const e=Math.sqrt(energy/512);if(e>0.01&&e>previousEnergy*1.8)transients++;previousEnergy=e;energy=0;}
  }
  const rms=Math.sqrt((sqL+sqR)/(2*n)),dcL=sumL/n,dcR=sumR/n;
  const denom=Math.sqrt(Math.max(0,sqL-sumL*sumL/n)*Math.max(0,sqR-sumR*sumR/n));
  const fftSize=2048,re=new Float64Array(fftSize),im=new Float64Array(fftSize),spectrum=new Float64Array(fftSize/2);
  const windows=Math.min(12,Math.max(1,Math.floor(n/fftSize)));
  for(let w=0;w<windows;w++) {
    const start=windows===1?0:Math.floor(w*(n-fftSize)/(windows-1));im.fill(0);
    for(let i=0;i<fftSize;i++)re[i]=((left[start+i]??0)+(right[start+i]??0))*0.5*(0.5-0.5*Math.cos(2*Math.PI*i/(fftSize-1)));
    fft(re,im);for(let k=1;k<spectrum.length;k++)spectrum[k]+=(re[k]**2+im[k]**2)/windows;
  }
  const bands=[{name:'sub',low:20,high:60},{name:'bass',low:60,high:250},{name:'lowMid',low:250,high:500},{name:'mid',low:500,high:2000},{name:'presence',low:2000,high:6000},{name:'air',low:6000,high:sampleRate/2}];
  let total=0,weighted=0;for(let k=1;k<spectrum.length;k++){total+=spectrum[k];weighted+=spectrum[k]*k*sampleRate/fftSize;}
  const centroid=total>0?weighted/total:0;
  let variance=0;for(let k=1;k<spectrum.length;k++)variance+=spectrum[k]*(k*sampleRate/fftSize-centroid)**2;
  const bandEnergy={};for(const band of bands){let power=0;for(let k=Math.ceil(band.low*fftSize/sampleRate);k<Math.min(spectrum.length,Math.ceil(band.high*fftSize/sampleRate));k++)power+=spectrum[k];bandEnergy[band.name]=total>0?power/total:0;}
  return {frames:n,sampleRate,duration:n/sampleRate,peak,peakDb:db(peak),rms,rmsDb:db(rms),crestFactor:rms?peak/rms:0,
    dc:{left:dcL,right:dcR},zeroCrossingsPerSecond:crossings/(n/sampleRate),silenceRatio:silent/n,clippingRatio:clipped/n,nonFinite,
    maxSampleStep:maxStep,transientsPerSecond:transients/(n/sampleRate),stereoCorrelation:denom?(cross-sumL*sumR/n)/denom:0,
    spectralCentroid:centroid,spectralSpread:total?Math.sqrt(variance/total):0,bandEnergy,
    method:{spectralWindows:windows,fftSize,window:'Hann',spectralWeight:'power',silenceThreshold:1e-5,clipThreshold:0.97999}};
}
