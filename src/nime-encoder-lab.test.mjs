import test from 'node:test';
import assert from 'node:assert/strict';
import {runEncoderLab} from './nime-encoder-lab.mjs';
function fixture(supported=true){
 let frames=0,closed=0,encoderClosed=0;
 class VideoFrame{constructor(){frames++;}close(){closed++;}}
 class VideoEncoder{
  static async isConfigSupported(){return {supported};}
  constructor({output}){this.output=output;this.encodeQueueSize=0;}
  configure(config){assert.equal(config.width,640);assert.equal(config.height,360);}
  encode(){this.output({byteLength:100});}
  async flush(){}
  close(){encoderClosed++;}
 }
 return {env:{VideoFrame,VideoEncoder,document:{createElement:()=>({getContext:()=>({fillRect(){}})})},performance,setTimeout,clearTimeout},counts:()=>({frames,closed,encoderClosed})};
}
test('bounded isolated encode measures output and releases resources',async()=>{
 const {env,counts}=fixture();
 const result=await runEncoderLab({env,acceleration:'prefer-hardware'});
 assert.equal(result.status,'complete');assert.equal(result.encodedChunks,30);assert.equal(result.bytes,3000);
 assert.equal(result.accelerationRequested,'prefer-hardware');
 assert.deepEqual(counts(),{frames:30,closed:30,encoderClosed:1});
});
test('unsupported API and config never open capture or encoder',async()=>{
 assert.equal((await runEncoderLab({env:{}})).status,'unavailable');
 const {env,counts}=fixture(false);
 assert.equal((await runEncoderLab({env})).status,'unsupported');
 assert.deepEqual(counts(),{frames:0,closed:0,encoderClosed:0});
});
test('already cancelled run stops before encoding',async()=>{
 const {env,counts}=fixture();const c=new AbortController();c.abort();
 assert.equal((await runEncoderLab({env,signal:c.signal})).status,'cancelled');
 assert.equal(counts().frames,0);
});
