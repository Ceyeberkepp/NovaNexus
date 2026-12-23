import test from 'node:test';
import assert from 'node:assert/strict';
import {translate,catalogKeys} from './i18n.mjs';
test('common controls are translated in the seven extended locales',()=>{for(const locale of ["it","ja","zh","zh-Hant","ko","ar","hi"])for(const key of catalogKeys.slice(31,57))assert.notEqual(translate(locale,key),key,`${locale}: ${key}`);});
