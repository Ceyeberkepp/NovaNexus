import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleNeuralFrame,luminanceInput,reconstructLuminance} from './neural-video.mjs';
test('AI is never applied to HD frames',()=>{assert.equal(eligibleNeuralFrame(640,360),true);assert.equal(eligibleNeuralFrame(720,1280),false);assert.equal(eligibleNeuralFrame(360,640),true);assert.equal(eligibleNeuralFrame(0,0),false);});
test('luma round-trip preserves chroma and opacity',()=>{const rgba=new Uint8ClampedArray([100,150,200,255]);const y=luminanceInput(rgba,1,1);assert.deepEqual([...reconstructLuminance(rgba,y)],[100,150,200,255]);});
test('invalid tensor shapes are rejected',()=>{assert.throws(()=>reconstructLuminance(new Uint8ClampedArray(4),new Float32Array(3)));});
