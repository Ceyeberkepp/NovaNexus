import test from 'node:test';
import assert from 'node:assert/strict';
import {createNoiseSuppressor} from './nime-noise-suppression.mjs';
const tone=(block,f=1500)=>Float32Array.from({length:960},(_,i)=>.2*Math.sin(2*Math.PI*f*(block*960+i)/48000));
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
test('zero-strength streaming preserves samples after fixed delay',()=>{
 const p=createNoiseSuppressor({strength:0});
 const input=[],output=[];
 for(let i=0;i<12;i++){const x=tone(i,1234);input.push(...x);output.push(...p.process(x));}
 for(let i=512;i<output.length;i++)assert.ok(Math.abs(output[i]-input[i-256])<1e-5);
 assert.equal(p.report().algorithmicDelaySamples,256);
});
test('explicit noise calibration attenuates stationary noise',()=>{
 const p=createNoiseSuppressor({strength:1});
 for(let i=0;i<12;i++)p.process(tone(i),{noiseOnly:true});
 let out;
 for(let i=12;i<20;i++)out=p.process(tone(i));
 assert.ok(rms(out)<rms(tone(20))*.6);
 assert.equal(p.report().calibrated,true);
});
test('stereo channels stay independent and nonfinite samples are sanitized',()=>{
 const p=createNoiseSuppressor({channels:2});
 let out;
 for(let i=0;i<4;i++){const x=new Float32Array(1920);x.set(tone(i));x[1]=NaN;out=p.process(x);}
 assert.ok(out.every(Number.isFinite));
 assert.ok(out.slice(960).every(v=>v===0));
 assert.ok(rms(out.slice(0,960))>.05);
 assert.throws(()=>p.process(new Float32Array(1)));
});
