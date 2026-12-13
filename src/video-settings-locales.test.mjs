import test from 'node:test';import assert from 'node:assert/strict';import {translate} from './i18n.mjs';
test('video settings labels and route options localized',()=>{assert.equal(translate('es','Media network route'),'Ruta de red multimedia');assert.equal(translate('fr','Noise suppression'),'Réduction du bruit');for(const l of ['es','fr','pt','de'])assert.ok(translate(l,'{tab} Settings').includes('{tab}'));});

test('remaining locale catalogs preserve route and tab labels',()=>{for(const l of ['it','ja','zh','zh-Hant','ko','ar','hi']){assert.notEqual(translate(l,'Media network route'),'Media network route');assert.notEqual(translate(l,'TURN only — no direct fallback'),'TURN only — no direct fallback');assert.ok(translate(l,'{tab} Settings').includes('{tab}'));}});
