import test from 'node:test';
import assert from 'node:assert/strict';
import { messages } from '../src/i18n/messages.js';
import { translate, resolveLocale, setLocale, getLocale, onLocaleChange } from '../src/i18n/index.js';
test('RU and EN dictionaries have identical keys and placeholders', () => {
 assert.deepEqual(Object.keys(messages.ru).sort(), Object.keys(messages.en).sort());
 for (const key of Object.keys(messages.ru)) assert.deepEqual(messages.ru[key].match(/\{\w+\}/g), messages.en[key].match(/\{\w+\}/g));
 assert.equal(translate('en','summary',{visible:1,total:2,unmapped:0,issues:3}), 'Records: 1 of 2. Without coordinates: 0. Data issues: 3.');
});
test('locale changes work without storage and subscriptions dispose', () => {
 assert.equal(resolveLocale('en-US'),'en'); assert.equal(resolveLocale('xx'),'ru');
 let calls=0; const off=onLocaleChange(()=>calls++);setLocale('en');setLocale('en');assert.equal(getLocale(),'en');off();setLocale('ru');assert.equal(calls,1);
});
