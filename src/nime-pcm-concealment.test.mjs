import test from 'node:test';
import assert from 'node:assert/strict';
import {createPcmConcealment} from './nime-pcm-concealment.mjs';
const block=v=>new Float32Array(960).fill(v);
test('conceals short loss and fades extended loss to silence',()=>{
 const p=createPcmConcealment();
 p.process('packet',block(.8));
 const first=p.process('missing'),second=p.process('missing'),third=p.process('missing'),fourth=p.process('missing');
 assert.ok(first[500]>second[500]&&second[500]>third[500]);
 assert.equal(third[959],0);
 assert.ok(fourth.every(v=>v===0));
 assert.equal(p.report().concealed,4);
});
test('recovery crossfades instead of introducing an abrupt edge',()=>{
 const p=createPcmConcealment();
 p.process('packet',block(.8));const missing=p.process('missing');
 const recovery=p.process('packet',block(-.8));
 assert.ok(Math.abs(recovery[0]-missing[959])<.01);
 assert.ok(Math.abs(recovery[239]+.8)<.001);
 assert.equal(p.report().consecutiveLossSlots,0);
});
test('no previous audio returns silence and stereo channels remain isolated',()=>{
 const p=createPcmConcealment({channels:2});
 assert.ok(p.process('missing').every(v=>v===0));
 const stereo=new Float32Array(1920);stereo.fill(.5,0,960);stereo.fill(-.5,960);
 p.process('packet',stereo);
 const out=p.process('hold');
 assert.ok(out[500]>0&&out[1460]<0);
 assert.equal(p.report().holds,1);
 p.reset();assert.equal(p.report().received,0);
 assert.ok(p.process('missing').every(v=>v===0));
});
test('invalid samples are sanitized and invalid geometry rejected',()=>{
 const p=createPcmConcealment();const input=block(2);input[1]=NaN;
 const out=p.process('packet',input);assert.equal(out[0],1);assert.equal(out[1],0);
 assert.throws(()=>p.process('packet',new Float32Array(1)));
});
