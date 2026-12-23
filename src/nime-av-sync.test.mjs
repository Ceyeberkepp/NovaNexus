import test from 'node:test';
import assert from 'node:assert/strict';
import {createAvSync} from './nime-av-sync.mjs';
test('holds early video, presents aligned video, drops late video',()=>{
 const s=createAvSync();
 s.updateAudio({mediaMs:1000,nowMs:0});
 assert.equal(s.decideVideo({mediaMs:1100,nowMs:0}).reason,'video-ahead');
 assert.equal(s.decideVideo({mediaMs:1040,nowMs:40}).action,'present');
 assert.equal(s.commitVideo(1040),true);
 assert.equal(s.decideVideo({mediaMs:1040,nowMs:50}).reason,'non-increasing-video');
 assert.equal(s.decideVideo({mediaMs:1050,nowMs:150}).reason,'video-behind');
 assert.equal(s.report().presented,1);
});
test('stale and paused clocks hold video rather than guessing',()=>{
 const s=createAvSync();
 assert.equal(s.decideVideo({mediaMs:0,nowMs:0}).reason,'audio-clock-unavailable');
 s.updateAudio({mediaMs:0,nowMs:0});
 assert.equal(s.decideVideo({mediaMs:300,nowMs:300}).reason,'audio-clock-unavailable');
 s.updateAudio({mediaMs:300,nowMs:300,playing:false});
 assert.equal(s.decideVideo({mediaMs:300,nowMs:301}).action,'hold');
});
test('observed audio rate adjusts extrapolation and reset clears timeline',()=>{
 const s=createAvSync();
 s.updateAudio({mediaMs:1000,nowMs:0,rate:1.02});
 assert.equal(s.decideVideo({mediaMs:1102,nowMs:100}).skewMs,0);
 assert.equal(s.updateAudio({mediaMs:900,nowMs:101}),false);
 assert.equal(s.report().audioClockReady,false);
 s.reset();
 assert.equal(s.updateAudio({mediaMs:0,nowMs:0}),true);
 assert.throws(()=>s.decideVideo({mediaMs:0,nowMs:-1}),/clock/);
});
