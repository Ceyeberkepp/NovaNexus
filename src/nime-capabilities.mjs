// Capability hints, not proof of actual hardware acceleration or RTP negotiation.
export async function probeVideoEncoding(mediaCapabilities,codec,width,height,fps,bitrate){
 if(typeof mediaCapabilities?.encodingInfo!=='function')return {supported:null,smooth:null,powerEfficient:null};
 try{
  const result=await mediaCapabilities.encodingInfo({type:'webrtc',video:{contentType:'video/'+codec,width,height,framerate:fps,bitrate}});
  const read=k=>typeof result?.[k]==='boolean'?result[k]:null;
  return {supported:read('supported'),smooth:read('smooth'),powerEfficient:read('powerEfficient')};
 }catch{return {supported:null,smooth:null,powerEfficient:null};}
}
export function availableRtpVideoCodecs(sender){
 try{
  const codecs=sender?.getCapabilities?.('video')?.codecs;
  if(!Array.isArray(codecs))return null;
  return [...new Set(codecs.map(c=>String(c.mimeType||'').toLowerCase()).filter(c=>['video/h264','video/vp8','video/vp9','video/av1','video/h265'].includes(c)).map(c=>c.slice(6)))];
 }catch{return null;}
}
export async function probeNimeCapabilities({sender,mediaCapabilities,width=1280,height=720,fps=30,bitrate=2500000}={}){
 const codecs=availableRtpVideoCodecs(sender);
 if(!codecs)return null;
 return Promise.all(codecs.map(async codec=>({codec,...await probeVideoEncoding(mediaCapabilities,codec,width,height,fps,bitrate)})));
}
