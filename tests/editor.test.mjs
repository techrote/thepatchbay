import test from 'node:test';
import assert from 'node:assert/strict';
import {History, clone, compatible, portDomain, connectionCompatibility, removeNodes, duplicateNodes, paramToUnit, unitToParam, formatValue, safeFilename, zoomAround, fitView, MIN_ZOOM, MAX_ZOOM} from '../src/ui/model.js';
import {getDefinition} from '../src/engine/registry.js';
import {createEmptyPatch, makeNode, validatePatch} from '../src/engine/patch.js';

function fixture(){
  const patch=createEmptyPatch();
  patch.nodes=[makeNode('clock','clock',0,0),makeNode('sequencer','seq',240,0),makeNode('voice','voice',480,0),makeNode('filter','filter',720,0),makeNode('output','out',960,0),makeNode('lfo','lfo',480,260)];
  patch.connections=[
    {id:'c1',from:{node:'clock',port:'out'},to:{node:'seq',port:'clock'},gain:1},
    {id:'c2',from:{node:'seq',port:'out'},to:{node:'voice',port:'notes'},gain:1},
    {id:'c3',from:{node:'voice',port:'out'},to:{node:'filter',port:'in'},gain:1},
    {id:'c4',from:{node:'filter',port:'out'},to:{node:'out',port:'in'},gain:1},
    {id:'c5',from:{node:'lfo',port:'out'},to:{node:'filter',port:'$cutoff'},gain:500},
  ];
  patch.macros=[{id:'tone',name:'Tone',value:.4,targets:[{node:'filter',param:'cutoff',min:200,max:8000,curve:'log'},{node:'voice',param:'level',min:.1,max:.5}]},{id:'motion',name:'Motion',value:.2,targets:[{node:'lfo',param:'rate',min:.01,max:2,curve:'log'}]}];
  assert.equal(validatePatch(patch).ok,true);
  return patch;
}

test('editor history preserves independent snapshots through undo and redo',()=>{
  const history=new History(),patch=fixture();history.record(patch,'Cutoff');patch.nodes[3].params.cutoff=4000;
  const original=history.undo(patch);assert.equal(original.nodes[3].params.cutoff,1800);original.nodes[3].params.cutoff=1000;
  const restored=history.redo(original);assert.equal(restored.nodes[3].params.cutoff,4000);restored.nodes[3].params.cutoff=7500;
  const again=history.undo(restored);assert.equal(again.nodes[3].params.cutoff,1000);assert.equal(patch.nodes[3].params.cutoff,4000);
});
test('editor history bounds memory and invalidates redo after a different edit',()=>{
  const history=new History(2),patch=fixture();for(let i=0;i<3;i++){history.record(patch);patch.seed=i;}
  assert.equal(history.past.length,2);const previous=history.undo(patch);assert.equal(history.canRedo,true);history.record(previous,'Different edit');assert.equal(history.canRedo,false);history.clear();assert.equal(history.canUndo,false);
});
test('deleting modules removes every dangling cable and macro target without changing source',()=>{
  const patch=fixture(),removed=removeNodes(patch,['filter','lfo']);
  assert.equal(removed.nodes.length,4);assert.equal(removed.connections.length,2);
  assert.equal(removed.macros.length,1);assert.deepEqual(removed.macros[0].targets,[{node:'voice',param:'level',min:.1,max:.5}]);
  assert.equal(validatePatch(removed).ok,true);assert.equal(patch.nodes.length,6);assert.equal(patch.macros[0].targets.length,2);
});
test('duplicating a subgraph copies only internal routes and gives independent parameters',()=>{
  const patch=fixture();let count=0;const duplicated=duplicateNodes(patch,['seq','voice'],type=>`${type}-copy-${++count}`);
  assert.equal(duplicated.ids.length,2);assert.equal(duplicated.patch.nodes.length,8);assert.equal(duplicated.patch.connections.length,6);
  const copyCable=duplicated.patch.connections.at(-1);assert.equal(copyCable.from.node,duplicated.ids[0]);assert.equal(copyCable.to.node,duplicated.ids[1]);
  duplicated.patch.nodes.find(node=>node.id===duplicated.ids[0]).params.pattern[0]=99;
  assert.equal(patch.nodes.find(node=>node.id==='seq').params.pattern[0],0);
  assert.equal(validatePatch(duplicated.patch).ok,true);
});
test('typed cable previews match deliberate domain conversions',()=>{
  assert.equal(compatible('event','audio'),false);assert.equal(compatible('trigger','event'),false);
  assert.equal(compatible('control','audio'),true);assert.equal(compatible('audio','control'),false);
  assert.equal(compatible('audio','control',true),true);assert.equal(compatible('control','control',true),true);assert.equal(compatible('event','control',true),false);
});
test('parameter sockets reject structural and enumerated destinations',()=>{
  assert.equal(portDomain(getDefinition('voice'),'$level','in'),'control');
  assert.equal(portDomain(getDefinition('voice'),'$voices','in'),null);
  assert.equal(portDomain(getDefinition('voice'),'$wave','in'),null);
  assert.equal(portDomain(getDefinition('voice'),'$missing','in'),null);
});
test('connection checks identify missing modules, duplicates and incompatible events',()=>{
  const patch=fixture();
  assert.equal(connectionCompatibility(patch,{node:'none',port:'out'},{node:'out',port:'in'},getDefinition).ok,false);
  assert.match(connectionCompatibility(patch,{node:'clock',port:'out'},{node:'seq',port:'clock'},getDefinition).reason,/already connected/);
  assert.equal(connectionCompatibility(patch,{node:'seq',port:'out'},{node:'out',port:'in'},getDefinition).ok,false);
  assert.equal(connectionCompatibility(patch,{node:'lfo',port:'out'},{node:'voice',port:'$level'},getDefinition).ok,true);
});
test('logarithmic parameter mapping stays invertible across audible-frequency range',()=>{
  const descriptor={min:20,max:20000,scale:'log'};
  for(const value of [20,50,100,440,1000,10000,20000])assert.ok(Math.abs(unitToParam(paramToUnit(value,descriptor),descriptor)-value)<1e-5);
  assert.equal(unitToParam(-1,descriptor),20);assert.equal(unitToParam(2,descriptor),20000);
});
test('parameter conversion respects discrete steps, integer rounding and endpoints',()=>{
  const stepped={min:.125,max:16,step:.125};assert.equal(unitToParam(.5,stepped),8.125);
  const integer={min:1,max:16,integer:true};assert.equal(unitToParam(.5,integer),9);assert.equal(unitToParam(1,integer),16);
  assert.equal(paramToUnit(5,{min:5,max:5}),0);
});
test('zooming around a pointer leaves that world coordinate stationary',()=>{
  const view={x:110,y:-75,zoom:.7},point={x:520,y:280},world={x:(point.x-view.x)/view.zoom,y:(point.y-view.y)/view.zoom};
  const next=zoomAround(view,1.35,point);assert.ok(Math.abs((point.x-next.x)/next.zoom-world.x)<1e-9);assert.ok(Math.abs((point.y-next.y)/next.zoom-world.y)<1e-9);
  assert.equal(zoomAround(view,99,point).zoom,MAX_ZOOM);assert.equal(zoomAround(view,.001,point).zoom,MIN_ZOOM);
});
test('fit view contains a complete normal-size graph with an outer margin',()=>{
  const bounds={x:-200,y:50,width:1500,height:500},view=fitView(bounds,1000,650,55);
  assert.ok(view.x+bounds.x*view.zoom>=54.999);assert.ok(view.x+(bounds.x+bounds.width)*view.zoom<=945.001);
  assert.ok(view.y+bounds.y*view.zoom>=54.999);assert.ok(view.y+(bounds.y+bounds.height)*view.zoom<=595.001);
});
test('display formatting preserves zero and makes time/frequency units useful',()=>{
  assert.equal(formatValue(0),'0');assert.equal(formatValue(0.025,{unit:'s'}),'25 ms');assert.equal(formatValue(1250,{unit:'Hz'}),'1.25k Hz');assert.equal(formatValue(NaN),'—');assert.equal(formatValue('triangle'),'triangle');
});
test('patch download names cannot introduce paths or markup',()=>{
  assert.equal(safeFilename('../<Glass> / & "house"','json'),'Glass-house.json');
  assert.equal(safeFilename('','wav'),'untitled.wav');assert.ok(safeFilename('x'.repeat(200),'json').length<=85);
});
test('editor clone keeps typed musical arrays independent',()=>{
  const patch=fixture(),copy=clone(patch);copy.nodes[1].params.pattern[0]=null;copy.connections[0].from.port='other';
  assert.equal(patch.nodes[1].params.pattern[0],0);assert.equal(patch.connections[0].from.port,'out');
});
