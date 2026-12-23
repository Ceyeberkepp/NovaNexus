import test from 'node:test';
import assert from 'node:assert/strict';
import {createUnreadRefreshLoop,unreadStateForAccount} from './unread-refresh-loop.mjs';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const timers=()=>{let count=0;const pending=new Map();return {pending,schedule(fn){const key=++count;pending.set(key,fn);return key;},cancel(key){pending.delete(key);}};};
test('an explicit read refresh during polling triggers one immediate follow-up',async()=>{
 const first=deferred(),second=deferred(),clock=timers();let calls=0;
 const loop=createUnreadRefreshLoop(()=>++calls===1?first.promise:second.promise,clock);
 const started=loop.refresh();
 await loop.refresh();await loop.refresh();
 assert.equal(calls,1);
 first.resolve();await started;
 assert.equal(calls,2);assert.equal(clock.pending.size,0);
 second.resolve();await second.promise;await Promise.resolve();
 assert.equal(clock.pending.size,1);
 loop.dispose();assert.equal(clock.pending.size,0);
});
test('disposing during an active request suppresses queued requests and timers',async()=>{
 const first=deferred(),clock=timers();let calls=0;
 const loop=createUnreadRefreshLoop(()=>{calls++;return first.promise},clock);
 const started=loop.refresh();await loop.refresh();loop.dispose();
 first.resolve();await started;
 assert.equal(calls,1);assert.equal(clock.pending.size,0);
 await loop.refresh();assert.equal(calls,1);
});
test('manual refresh replaces the periodic timer and retries after failure',async()=>{
 const clock=timers();let calls=0;
 const loop=createUnreadRefreshLoop(async()=>{calls++;throw Error('offline')},clock);
 await loop.refresh();assert.equal(clock.pending.size,1);
 await loop.refresh();assert.equal(calls,2);assert.equal(clock.pending.size,1);
 loop.dispose();assert.equal(clock.pending.size,0);
});
test('unread counts cannot appear under a different signed-in account',()=>{
 const state={userId:1,total:4,byPeer:{2:4}};
 assert.deepEqual(unreadStateForAccount(state,1),{total:4,byPeer:{2:4}});
 assert.deepEqual(unreadStateForAccount(state,2),{total:0,byPeer:{}});
 assert.deepEqual(unreadStateForAccount(state,null),{total:0,byPeer:{}});
});
