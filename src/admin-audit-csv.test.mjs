import test from 'node:test';
import assert from 'node:assert/strict';
import {auditCSVCell,auditCSV,filterAuditLogs} from './admin-audit-csv.mjs';
test('formula markers and leading whitespace/control characters remain plain text',()=>{
 for(const v of ['=SUM(1,2)','+1','-1','@test','  =x','\t=1','\rtest'])assert.equal(auditCSVCell(v),'"\''+v+'"');
 assert.equal(auditCSVCell('a "name"'),'"a ""name"""');
});
test('CSV preserves quoting, records and CRLF separators',()=>{
 assert.equal(auditCSV([{created_at:'today',event:'login',actor:'A,B',target:null}]),'"Time","Event","Actor","Target"\r\n"today","login","A,B",""');
});
test('audit filtering includes only matching real rows',()=>{
 const a={event:'auth.login',actor:'Gus',target:'Workspace'},b={event:'groups.create',actor:'Alex'};
 assert.deepEqual(filterAuditLogs([a,b],{query:' gus ',category:'auth'}),[a]);
 assert.deepEqual(filterAuditLogs([a,b],{query:'groups',category:'auth'}),[]);
});
