import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultChatTheme,chatThemes,resolveChatTheme,mergeChatAppearance} from './chat-appearance.mjs';
test('new accounts and invalid saved values use actual white',()=>{
 assert.equal(defaultChatTheme,'Quartz');
 assert.equal(chatThemes[defaultChatTheme],'#ffffff');
 for(const theme of [undefined,null,'','system','__proto__','constructor',{}])assert.equal(resolveChatTheme(theme),'Quartz');
 assert.equal(mergeChatAppearance({theme:'Onyx',clock24:false},{}).theme,'Quartz');
});
test('explicit existing themes and unrelated preferences are retained',()=>{
 for(const theme of ['Quartz','Onyx','Indigo','Ruby'])assert.equal(mergeChatAppearance({}, {theme}).theme,theme);
 assert.deepEqual(mergeChatAppearance({clock24:false,callQuality:'auto'},{theme:'Onyx',clock24:true,callQuality:'720p'}),{clock24:true,callQuality:'720p',theme:'Onyx'});
});
