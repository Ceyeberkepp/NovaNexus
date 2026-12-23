import test from 'node:test';
import assert from 'node:assert/strict';
import {runAudioLab} from './nime-audio-lab.mjs';
function fixture({gap=false,supported=true}={}){
 let inputs=0,outputs=0,encClosed=0,decClosed=0;
 class AudioData{
  constructor(options){Object.assign(this,options);assert.equal(options.data.length,options.numberOfFrames*options.numberOfChannels);}
  close(){inputs++;}
 }
 class AudioEncoder{
  static async isConfigSupported(){return {supported};}
  constructor({output}){this.output=output;this.encodeQueueSize=0;}
  configure(config){this.config=config;}
  encode(frame){this.output({timestamp:frame.timestamp,byteLength:80},frame.timestamp===0?{decoderConfig:{codec:'opus',sampleRate:48000,numberOfChannels:this.config.numberOfChannels}}:undefined);}
  async flush(){}
  close(){encClosed++;}
 }
 class AudioDecoder{
  static async isConfigSupported(){return {supported:true};}
  constructor({output}){this.output=output;this.decodeQueueSize=0;}
  configure(config){this.config=config;}
  decode(chunk){if(gap&&chunk.timestamp===20000)return;this.output({timestamp:chunk.timestamp,sampleRate:48000,numberOfChannels:this.config.numberOfChannels,numberOfFrames:960,close(){outputs++;}});}
  async flush(){}
  close(){decClosed++;}
 }
 return {env:{AudioData,AudioEncoder,AudioDecoder,performance,setTimeout,clearTimeout},counts:()=>({inputs,outputs,encClosed,decClosed})};
}
test('synthetic stereo round trip reports sample count and releases resources',async()=>{
 const {env,counts}=fixture();
 const r=await runAudioLab({channels:2,bitrate:64000,env});
 assert.equal(r.status,'complete');assert.equal(r.decodedSamples,48000);assert.equal(r.sampleDelta,0);assert.equal(r.discontinuities,0);
 assert.deepEqual(counts(),{inputs:50,outputs:50,encClosed:1,decClosed:1});
});
test('timestamp gap is detected',async()=>{
 const {env}=fixture({gap:true});const r=await runAudioLab({env});
 assert.equal(r.status,'incomplete');assert.equal(r.discontinuities,1);assert.equal(r.sampleDelta,-960);
});
test('unsupported, absent and cancelled paths do not encode',async()=>{
 const {env,counts}=fixture({supported:false});
 assert.equal((await runAudioLab({env})).status,'unsupported');
 assert.equal((await runAudioLab({env:{}})).status,'unavailable');
 const c=new AbortController();c.abort();
 assert.equal((await runAudioLab({env,signal:c.signal})).status,'cancelled');
 assert.equal(counts().inputs,0);
});
