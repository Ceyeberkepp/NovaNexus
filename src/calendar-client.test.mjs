import test from 'node:test';
import assert from 'node:assert/strict';
import { updateCalendarEvent, deleteCalendarEvent } from './auth-client.ts';

test('calendar update sends event ID, JSON and same-origin credentials', async () => {
  const original = globalThis.fetch;
  const event = {title:'Weekly review',date:'2026-12-12',time:'09:30',duration:45};
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, '/api/calendar?id=42');
      assert.equal(options.method, 'PUT');
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.headers.get('Content-Type'), 'application/json');
      assert.deepEqual(JSON.parse(options.body), event);
      return new Response(JSON.stringify({event:{id:42,...event}}),{status:200});
    };
    assert.equal((await updateCalendarEvent(42,event)).event.duration,45);
  } finally { globalThis.fetch=original; }
});

test('calendar deletion sends authenticated JSON and surfaces inaccessible events', async () => {
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,'/api/calendar?id=99');
      assert.equal(options.method,'DELETE');
      assert.equal(options.credentials,'same-origin');
      assert.equal(options.headers.get('Content-Type'),'application/json');
      return new Response(JSON.stringify({error:'Event not found'}),{status:404});
    };
    await assert.rejects(deleteCalendarEvent(99),/Event not found/);
    globalThis.fetch=async()=>new Response(JSON.stringify({ok:true}),{status:200});
    assert.deepEqual(await deleteCalendarEvent(99),{ok:true});
  } finally {globalThis.fetch=original;}
});
