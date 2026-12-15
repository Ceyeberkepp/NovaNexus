import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('./index.css',import.meta.url),'utf8');
const app=readFileSync(new URL('./App.jsx',import.meta.url),'utf8');
const auth=app.slice(app.indexOf('const AuthScreen ='),app.indexOf('// --- MEETING DETAILS MODAL ---'));

test('Nexus authentication fits a compact desktop card and scrolls taller forms naturally',()=>{
 assert.match(css,/\.nexus-auth-screen\s*\{[^}]*min-block-size: 100dvh;[^}]*flex-direction: column;/s);
 assert.match(css,/\.nexus-auth-card\s*\{[^}]*margin-block: auto;[^}]*flex: 0 0 auto;/s);
 assert.match(css,/@media \(min-width: 768px\)[\s\S]+\.nexus-auth-sso/);
 assert.doesNotMatch(auth,/[\s"]h-screen[\s"]/);
 for (const part of ['Join Meeting','Member Login','SSOLoginEntry','mfaPending','LanguageSelect']) assert.ok(auth.includes(part));
});
