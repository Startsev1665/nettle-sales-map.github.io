import test from 'node:test';
import assert from 'node:assert/strict';
import { createTheme } from '../src/theme/theme.js';
function mediaMock(matches) {
 const listeners = new Set();return { matches, addEventListener(_,fn){listeners.add(fn)},removeEventListener(_,fn){listeners.delete(fn)}, change(value){this.matches=value;for(const fn of listeners)fn()}, count:()=>listeners.size };
}
test('system preference follows OS; explicit theme ignores OS changes',()=>{
 const media=mediaMock(true);const saved=[];const theme=createTheme({media,storage:{getItem:()=>null,setItem:(...args)=>saved.push(args)}});
 assert.equal(theme.getTheme(),'dark');let calls=0;const off=theme.subscribe(()=>calls++);
 media.change(false);assert.equal(theme.getTheme(),'light');theme.setPreference('dark');media.change(false);assert.equal(theme.getTheme(),'dark');assert.equal(calls,2);
 theme.setPreference('dark');assert.equal(calls,2);theme.setPreference('invalid');assert.equal(theme.getPreference(),'dark');
 off();theme.setPreference('light');assert.equal(calls,2);assert.equal(saved.length,2);theme.destroy();assert.equal(media.count(),0);
});
test('stored theme restores and inaccessible storage is harmless',()=>{
 assert.equal(createTheme({storage:{getItem:()=> 'dark'}}).getTheme(),'dark');
 const theme=createTheme({storage:{getItem(){throw Error()},setItem(){throw Error()}}});theme.setPreference('dark');assert.equal(theme.getTheme(),'dark');theme.destroy();
});
