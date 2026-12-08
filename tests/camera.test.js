import test from 'node:test';
import assert from 'node:assert/strict';
import { targetCenter, createCamera } from '../src/map/camera.js';
test('camera places target inside free space between panels',()=>{
 assert.deepEqual(targetCenter([1000,1000],[1200,800],{left:340,right:440,top:100,bottom:60}),[1050,980]);
});
test('new selection and cancellation stop pending animation; reduced motion is immediate',()=>{
 let queued=new Map(),seq=0,cancelled=0;const positions=[];
 const camera=createCamera({map:{getZoom:()=>4,container:{getSize:()=>[100,100]},getGlobalPixelCenter:()=>[0,0],setGlobalPixelCenter:p=>positions.push(p)},projection:{toGlobalPixels:p=>p},getInsets:()=>({left:0,right:0,top:0,bottom:0}),reducedMotion:()=>false,requestFrame:fn=>{queued.set(++seq,fn);return seq},cancelFrame:id=>{queued.delete(id);cancelled++}});
 camera.focus([10,20]);camera.focus([30,40]);assert.equal(cancelled,1);assert.equal(queued.size,1);camera.cancel();assert.equal(queued.size,0);
 const instant=createCamera({map:{getZoom:()=>4,container:{getSize:()=>[100,100]},getGlobalPixelCenter:()=>[0,0],setGlobalPixelCenter:p=>positions.push(p)},projection:{toGlobalPixels:p=>p},getInsets:()=>({left:0,right:0,top:0,bottom:0}),reducedMotion:()=>true});instant.focus([30,40]);assert.deepEqual(positions.at(-1),[30,40]);
});

test('distant flight zooms out and restores the original zoom at completion',()=>{
 let next, zoom=10;const frames=[];
 const camera=createCamera({map:{getZoom:()=>zoom,container:{getSize:()=>[100,100]},getGlobalPixelCenter:()=>[0,0],setGlobalPixelCenter:(p,z)=>{zoom=z;frames.push([p,z])}},projection:{toGlobalPixels:p=>p},getInsets:()=>({left:0,right:0,top:0,bottom:0}),reducedMotion:()=>false,requestFrame:fn=>{next=fn;return 1},cancelFrame:()=>{next=null}});
 camera.focus([10000,5000]);next(0);next(425);assert.ok(zoom<10);next(850);assert.equal(zoom,10);assert.deepEqual(frames.at(-1)[0],[10000,5000]);
});

test('explicit zoom sends the final center and scale in one SDK transition',()=>{
 const calls=[];
 const camera=createCamera({map:{getZoom:()=>4,container:{getSize:()=>[1200,800]},setGlobalPixelCenter:(...args)=>calls.push(args)},projection:{toGlobalPixels:(_,zoom)=>[zoom*100,2000]},getInsets:()=>({left:344,right:30,top:100,bottom:60}),reducedMotion:()=>false});
 camera.focus([55.75,37.62],11);
 assert.deepEqual(calls,[[[943,1980],11,{duration:360,timingFunction:'ease-out'}]]);
});
