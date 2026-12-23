import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {encodeFeedback,decodeFeedback,createProtectedFeedbackLab} from './nime-protected-feedback-lab.mjs';

test('canonical bounded feedback rejects duplicates, disorder and malformed payloads',()=>{
 const data={kind:'ack',sequences:[0,5,0xffffffff]};
 assert.deepEqual(decodeFeedback(encodeFeedback(data)),data);
 for(const sequences of [[],[2,1],[1,1],[-1],Array.from({length:65},(_,i)=>i)])
  assert.throws(()=>encodeFeedback({kind:'ack',sequences}));
 assert.throws(()=>decodeFeedback(encodeFeedback(data).slice(0,-1)));
 assert.throws(()=>encodeFeedback({kind:'constructor',sequences:[1]}));
});
test('protected feedback accepts fresh control datagrams and rejects tampering and replay',async()=>{
 const options={rawKey:webcrypto.getRandomValues(new Uint8Array(32)),prefix:webcrypto.getRandomValues(new Uint8Array(8)),crypto:webcrypto};
 const tx=await createProtectedFeedbackLab({...options,role:'sender'}),rx=await createProtectedFeedbackLab({...options,role:'receiver'});
 assert.equal(tx.receive,undefined);assert.equal(rx.seal,undefined);
 const feedback={kind:'nack',sequences:[4,8]};
 const packet=await tx.seal(0,feedback);
 const tampered=packet.slice();tampered[tampered.length-1]^=1;
 assert.equal((await rx.receive(tampered)).status,'authentication-failed');
 assert.deepEqual(await rx.receive(packet),{status:'accepted',sequence:0,feedback});
 assert.equal((await rx.receive(packet)).status,'replay');
 await assert.rejects(tx.seal(0,feedback));
 rx.close();assert.equal((await rx.receive(await tx.seal(1,feedback))).status,'closed');
});
