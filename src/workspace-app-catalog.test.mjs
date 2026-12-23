import test from 'node:test';
import assert from 'node:assert/strict';
import {launchTarget,filterApps,pinnedApps,groupAppSections} from './workspace-app-catalog.mjs';
const chat={key:'chat',name:'Chat',category:'Communication',kind:'native',tab:'chats',enabled:true,added:true,pinned:true};
const link={key:'external:1',name:'Company documents',publisher:'Example organization',category:'Organization links',kind:'external',url:'https://docs.example.test/',enabled:true,added:false,pinned:false};
test('native launch accepts only shipped tab routes',()=>{
 assert.deepEqual(launchTarget(chat),{tab:'chats'});
 for(const app of [{...chat,tab:'admin'},{...chat,key:'__proto__'},{...chat,enabled:false}])assert.equal(launchTarget(app),null);
});
test('external links reject insecure or credential-bearing URLs',()=>{
 assert.deepEqual(launchTarget(link),{url:'https://docs.example.test/'});
 for(const url of ['javascript:alert(1)','http://example.test','https://user:pass@example.test','data:text/html,hello','//example.test'])assert.equal(launchTarget({...link,url}),null);
});
test('catalog search and personal selection only show available real apps',()=>{
 const apps=[chat,link,{...link,key:'external:2',enabled:false,added:true,pinned:true}];
 assert.deepEqual(filterApps(apps,{query:'example'}),[link]);
 assert.deepEqual(filterApps(apps,{added:true}),[chat]);
 assert.deepEqual(pinnedApps(apps),[chat]);
 assert.deepEqual(filterApps(apps,{category:'Organization links'}),[link]);
});

test('group app search keeps attached and available links distinct and excludes unsafe or native apps',()=>{
 const attached={...link,key:'external:2',name:'Team documents',added:true};
 const apps=[chat,link,attached,{...link,key:'external:3',url:'http://example.test'},{...link,key:'external:4',enabled:false}];
 assert.deepEqual(groupAppSections(apps),{attached:[attached],available:[link]});
 assert.deepEqual(groupAppSections(apps,' team '),{attached:[attached],available:[]});
 assert.deepEqual(groupAppSections(apps,'no match'),{attached:[],available:[]});
});

test('workspace catalog matches search terms across name, publisher and category',()=>{
 const apps=[chat,link];
 assert.deepEqual(filterApps(apps,{query:' company   organization '}),[link]);
 assert.deepEqual(filterApps(apps,{query:'company communication'}),[]);
 assert.deepEqual(filterApps(apps,{query:'chat',category:'Communication'}),[chat]);
});
