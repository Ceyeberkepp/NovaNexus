import test from 'node:test';import assert from 'node:assert/strict';import {translate} from './i18n.mjs';
test('preferences labels and notification feedback localize',()=>{assert.equal(translate('es','Chat Background'),'Fondo del chat');assert.equal(translate('fr','Test notification sent.'),'Notification de test envoyée.');assert.equal(translate('pt','Preferred video quality'),'Qualidade de vídeo preferida');assert.equal(translate('de','Close settings'),'Einstellungen schließen');});

test('remaining locales cover workspace preference controls',()=>{for(const l of ['it','ja','zh','zh-Hant','ko','ar','hi'])for(const k of ['Chat Background','Preferred video quality','Close settings','Test notification sent.'])assert.notEqual(translate(l,k),k,l+': '+k);});
