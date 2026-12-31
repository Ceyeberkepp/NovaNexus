import test from 'node:test';
import assert from 'node:assert/strict';
import {previewSlides,movePreviewSlide} from './presentation-preview.mjs';
const deck=(rows)=>({kind:'table',rows:[['Slide','Text'],...rows]});
test('ordered slide text retains empty slides and whitespace',()=>{
 assert.deepEqual(previewSlides(deck([['1','Title\nBody'],['2','']])),['Title\nBody','']);
});
test('malformed or oversized previews fail safely',()=>{
 for (const value of [null,deck([]),deck([['2','Wrong']]),deck([['1',{}]]),deck([['1','é'.repeat(65537)]]),deck(Array.from({length:21},(_,i)=>[String(i+1),'x']))]) assert.equal(previewSlides(value),null);
});
test('slide navigation stays inside the local available deck',()=>{
 assert.equal(movePreviewSlide(0,-1,3),0);
 assert.equal(movePreviewSlide(0,1,3),1);
 assert.equal(movePreviewSlide(2,1,3),2);
 assert.equal(movePreviewSlide(0,1,0),0);
});
