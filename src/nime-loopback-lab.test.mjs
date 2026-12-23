import test from 'node:test';
import assert from 'node:assert/strict';
import {runLoopbackLab} from './nime-loopback-lab.mjs';
function fixture({drop=false,decoderSupported=true}={}){
 let inputClosed=0,outputClosed=0,encoderClosed=0,decoderClosed=0;
 class VideoFrame{constructor(_,opts){this.timestamp=opts.timestamp;}close(){inputClosed++;}}
 class VideoEncoder{
  static async isConfigSupported(){return {supported:true};}
  constructor({output}){this.output=output;this.encodeQueueSize=0;}
  configure(){}
  encode(frame,opts){this.output({timestamp:frame.timestamp,type:opts.keyFrame?'key':'delta',byteLength:100},opts.keyFrame?{decoderConfig:{codec:'avc1.42001f'}}:undefined);}
  async flush(){}
  close(){encoderClosed++;}
 }
 class VideoDecoder{
  static async isConfigSupported(){return {supported:decoderSupported};}
  constructor({output}){this.output=output;this.decodeQueueSize=0;this.flushed=false;}
  configure(){}
  decode(chunk){assert.equal(this.flushed,false);if(drop&&chunk.timestamp===0)return;this.output({timestamp:chunk.timestamp,displayWidth:640,displayHeight:360,close(){outputClosed++;}});}
  async flush(){this.flushed=true;}
  close(){decoderClosed++;}
 }
 return {env:{VideoFrame,VideoEncoder,VideoDecoder,document:{createElement:()=>({getContext:()=>({fillRect(){}})})},performance,setTimeout,clearTimeout},counts:()=>({inputClosed,outputClosed,encoderClosed,decoderClosed})};
}
test('round trip preserves all synthetic frame timestamps and dimensions',async()=>{
 const {env,counts}=fixture();
 const result=await runLoopbackLab({env});
 assert.equal(result.status,'complete');assert.equal(result.decodedFrames,30);assert.equal(result.frameIntegrity,true);
 assert.deepEqual(counts(),{inputClosed:30,outputClosed:30,encoderClosed:1,decoderClosed:1});
});
test('dropped frames are not reported as complete',async()=>{
 const {env}=fixture({drop:true});
 const result=await runLoopbackLab({env});assert.equal(result.status,'incomplete');assert.equal(result.decodedFrames,29);
});
test('unsupported decoder and absent APIs return safe fallback',async()=>{
 const {env,counts}=fixture({decoderSupported:false});
 assert.equal((await runLoopbackLab({env})).stage,'decoder');
 assert.equal(counts().encoderClosed,1);assert.equal(counts().decoderClosed,0);
 assert.equal((await runLoopbackLab({env:{}})).status,'unavailable');
});
