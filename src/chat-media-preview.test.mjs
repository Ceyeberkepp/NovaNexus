import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
test('chat media sizing has compact desktop and phone bounds without cropping',()=>{
 const css=read('./chat-media-preview.css');
 assert.match(css,/\.nexus-chat-media-preview\s*\{[^}]*width:\s*auto;[^}]*height:\s*auto;[^}]*max-width:\s*min\(100%, 200px\);[^}]*max-height:\s*150px;[^}]*object-fit:\s*contain;/s);
 assert.match(css,/@media\s*\(max-width:\s*639px\)\s*\{\s*\.nexus-chat-media-preview\s*\{[^}]*max-width:\s*min\(100%, 160px\);[^}]*max-height:\s*120px;/s);
});
test('direct attachments, group attachments and GIPHY messages share the preview style',()=>{
 for(const path of ['./App.jsx','./WorkspaceGroupHub.jsx','./GiphyChat.jsx'])assert.match(read(path),/<img\b[^\n]*?className="nexus-chat-media-preview(?: mt-2)?"/s,path);
 assert.match(read('./GiphyChat.jsx'),/import '\.\/chat-media-preview\.css'/);
 assert.match(read('./GiphyChat.jsx'),/href=\{state.item.url\} target="_blank" rel="noopener noreferrer"/);
 assert.match(read('./App.jsx'),/download=\{msg.attachment.name\}/);
 assert.match(read('./WorkspaceGroupHub.jsx'),/download className=/);
});
