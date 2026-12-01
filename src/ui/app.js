import {NODE_DEFINITIONS, getDefinition, ENGINE_VERSION} from '../engine/registry.js';
import {createEmptyPatch, normalizePatch, validatePatch, makeNode, serializePatch, applyMacro} from '../engine/patch.js';
import {FACTORY_PATCHES, getFactoryPatch} from '../factory/index.js';
import {AudioHost} from '../audio/host.js';
import {GraphEditor, DOMAIN_COLORS} from './graph.js';
import {el, icon, button} from './dom.js';
import {History, clone, clamp, connectionCompatibility, removeNodes, duplicateNodes, paramToUnit, unitToParam, formatValue, humanize, safeFilename} from './model.js';

const STORAGE_KEY='patchbay.workspace.v1';
const root=document.querySelector('#app');
const history=new History(80);
const refs={};
let serial=0,saveTimer=null,toastTimer=null,editing=false;
let patch,graph,host;
const state={selection:new Set(),cable:null,playing:false,busy:false,libraryMode:'patches',query:'',category:'All',sampleRate:48000,frame:0,load:null,meter:null,rendering:false,tempoEdited:false};
const nextId=prefix=>`${prefix}-${Date.now().toString(36)}-${(++serial).toString(36)}`.slice(0,64);

function initialize(){
  let restored=false,restoreError='';
  try{const saved=localStorage.getItem(STORAGE_KEY);if(saved){patch=normalizePatch(saved);restored=true;}}catch(error){restoreError=error.message;}
  if(!patch)patch=normalizePatch(getFactoryPatch('glasshouse')||FACTORY_PATCHES[0]||createEmptyPatch());
  host=new AudioHost({onState:audioState,onMeter:audioMeter,onError:message=>showError(message)});
  buildShell();
  graph=new GraphEditor(refs.workspace,{
    onSelect(selection,cable){state.selection=selection;state.cable=cable;renderInspector();updateSelectionStatus();},
    onMoveStart(){beginEdit('Move modules');},onMoveEnd(){endEdit();},
    onEditStart:beginEdit,onEditEnd:endEdit,onParam:setParam,
    onConnect:connect,
    onAddRequest:showModulePalette,
    onZoom(zoom){refs.zoom.textContent=`${Math.round(zoom*100)}%`;},
    onView(view){patch.view=view;persist();},
    onConnectionHint(message){refs.workspaceHint.textContent=message||'Drag a cable · Shift-select modules · A to add';refs.workspaceHint.classList.toggle('active',Boolean(message));},
    onFocusInspector(){refs.inspector.querySelector('input,select,textarea')?.focus();},
  });
  renderAll({restoreView:restored});
  if(!restored)requestAnimationFrame(()=>graph.fit());
  bindGlobal();
  if(restoreError)toast('The previous local session could not be restored. A factory patch is open.','warning');
  else if(restored)setStatus('Workspace restored · ready to play');
  else setStatus('Welcome. Press Play, then explore the performance controls.');
  requestAnimationFrame(drawMonitor);
  document.title=`${patch.metadata.name} — PATCHBAY`;
  // A read-only snapshot surface for browser qualification and user exploration.
  Object.defineProperty(window,'PATCHBAY',{value:Object.freeze({version:ENGINE_VERSION,getPatch:()=>clone(patch),validate:()=>validatePatch(patch),getState:()=>({playing:state.playing,sampleRate:state.sampleRate,frame:state.frame,busy:state.busy,contextState:host.context?.state??null,contextTime:host.context?.currentTime??null,pendingCommands:host.pending?.size??0})}),configurable:false});
}

function buildShell(){
  refs.play=button('Play',togglePlay,{icon:'play',className:'play-button',id:'play-button',title:'Play / restart the seeded composition (Space)'});
  refs.stop=button('Stop',()=>host.stop(),{icon:'stop',className:'icon-only stop-button',id:'stop-button',title:'Stop and reset transport'});
  refs.bpm=el('input',{type:'number',id:'bpm-input',min:20,max:300,step:1,value:patch.transport.bpm,'aria-label':'Tempo in beats per minute'});
  refs.bpm.addEventListener('change',()=>{beginEdit('Change tempo');patch.transport.bpm=clamp(Number(refs.bpm.value)||110,20,300);refs.bpm.value=patch.transport.bpm;host.setBpm(patch.transport.bpm);state.tempoEdited=true;clearPlayheads();endEdit();});
  refs.position=el('span',{class:'transport-position',title:'Estimated bar · beat at the current tempo. Live tempo changes may shift this display; event timing stays in the engine.'},'001 : 01');
  refs.audioStatus=el('span',{class:'audio-indicator',title:'Audio is stopped'},el('i'),el('span',{},'READY'));
  refs.undo=button('Undo',undo,{icon:'undo',className:'icon-only',title:'Undo (Ctrl / ⌘ Z)'});
  refs.redo=button('Redo',redo,{icon:'redo',className:'icon-only',title:'Redo (Ctrl / ⌘ Shift Z)'});
  refs.fileInput=el('input',{type:'file',accept:'.json,.patchbay,application/json',hidden:true,id:'patch-file-input','aria-label':'Import a PATCHBAY JSON patch'});
  refs.fileInput.addEventListener('change',importFile);
  refs.volume=el('input',{type:'range',min:0,max:100,step:1,value:70,'aria-label':'Monitor volume',title:'Monitor volume — WAV export uses patch output gain'});
  refs.volume.addEventListener('input',()=>host.setMaster(Number(refs.volume.value)/100));
  const brand=el('div',{class:'brand'},el('span',{class:'brand-mark','aria-hidden':'true'},el('i'),el('i'),el('i')),el('div',{},el('span',{class:'brand-name'},'PATCHBAY'),el('span',{class:'brand-subtitle'},'MODULAR MUSIC / LIVING SYSTEMS')));
  const transport=el('div',{class:'transport'},refs.play,refs.stop,el('span',{class:'divider'}),el('label',{class:'tempo'},refs.bpm,el('span',{},'BPM')),refs.position,refs.audioStatus);
  const actions=el('div',{class:'top-actions'},refs.undo,refs.redo,el('span',{class:'divider'}),button('New',showNewDialog,{icon:'plus',className:'quiet-button',title:'Create a new patch'}),button('Open',()=>refs.fileInput.click(),{icon:'folder',className:'quiet-button',title:'Open a patch JSON file (Ctrl / ⌘ O)'}),button('Save',savePatch,{icon:'save',className:'quiet-button',id:'save-button',title:'Export patch JSON (Ctrl / ⌘ S)'}),button('Render WAV',showRenderDialog,{icon:'download',className:'render-button',id:'render-button'}),button('Help',showHelp,{icon:'help',className:'icon-only',title:'Quick start and keyboard shortcuts (?)'}));
  const topbar=el('header',{class:'topbar'},brand,transport,actions);

  refs.libraryTab=button('Patches',()=>switchLibrary('patches'),{className:'side-tab active'});
  refs.modulesTab=button('Modules',()=>switchLibrary('modules'),{className:'side-tab'});
  refs.search=el('input',{type:'search',placeholder:'Find a sound…','aria-label':'Search patch library',spellcheck:'false'});
  refs.search.addEventListener('input',()=>{state.query=refs.search.value;renderLibrary();});
  refs.categories=el('div',{class:'library-categories'});
  refs.libraryList=el('div',{class:'library-list',id:'library-list'});
  refs.libraryCount=el('span',{class:'library-count'});
  const sidebar=el('aside',{class:'sidebar',id:'library', 'aria-label':'Patch and module library'},el('div',{class:'side-tabs'},refs.libraryTab,refs.modulesTab),el('label',{class:'search-field'},icon('search',16),refs.search),refs.categories,el('div',{class:'library-heading'},el('span',{},'EXPLORE THE COLLECTION'),refs.libraryCount),refs.libraryList,el('div',{class:'sidebar-footer'},el('div',{class:'small-mark'},icon('cable',17),el('span',{},'One patch. A whole instrument.')),el('p',{},'Synthesis, composition and motion, connected.'),button('Make your first patch',()=>showHelp('first'),{className:'text-button',icon:'arrow'})));

  refs.patchName=el('h1',{id:'patch-title'});
  refs.patchDescription=el('p',{class:'patch-description'});
  refs.patchCategory=el('span',{class:'category-tag'});
  refs.graphSummary=el('span',{class:'graph-summary'});
  refs.validation=button('Graph healthy',showValidation,{icon:'check',className:'validation-button'});
  const patchHeader=el('div',{class:'patch-header'},el('div',{class:'patch-heading'},el('div',{class:'patch-title-line'},refs.patchName,refs.patchCategory),refs.patchDescription),el('div',{class:'patch-meta'},refs.graphSummary,refs.validation));
  refs.workspace=el('section',{class:'workspace',id:'graph-workspace',tabIndex:0,'aria-label':'Modular graph workspace. Drag module headers to move; connect outputs to inputs. Press A to add a module.'});
  refs.workspaceHint=el('div',{class:'workspace-hint'},'Drag a cable · Shift-select modules · A to add');
  refs.zoom=el('span',{class:'zoom-value'},'100%');
  const graphTools=el('div',{class:'graph-tools'},button('Zoom out',()=>graph.zoom(1/1.2),{icon:'minus',className:'icon-only'}),refs.zoom,button('Zoom in',()=>graph.zoom(1.2),{icon:'plus',className:'icon-only'}),el('span',{class:'divider'}),button('Fit graph',()=>graph.fit(),{icon:'fit',className:'icon-only',title:'Fit the entire graph (F)'}));
  const add=button('Add module',()=>showModulePalette(),{icon:'plus',className:'workspace-button add-module',id:'add-module-button'});add.append(el('kbd',{},'A'));
  refs.emptyHint=el('div',{class:'empty-workspace',hidden:true},el('div',{class:'empty-orbit'},icon('cable',36)),el('h2',{},'Start with a sound.'),el('p',{},'Add a clock, a sequence and a voice. Connect the voice to your output.'),button('Build a starting voice',buildStarter,{icon:'sparkle',className:'primary-button'}),button('Explore modules',()=>showModulePalette(),{className:'text-button'}));
  refs.workspace.append(refs.workspaceHint,graphTools,add,refs.emptyHint);

  refs.macroList=el('div',{class:'macro-list',id:'macro-controls'});
  refs.scope=el('canvas',{class:'scope',width:280,height:70,'aria-label':'Live output waveform'});
  refs.levelLeft=el('i');refs.levelRight=el('i');refs.levelText=el('span',{class:'level-text'},'−∞ dB');
  refs.loadText=el('span',{class:'load-value'},'DSP —');
  const monitor=el('div',{class:'monitor'},el('div',{class:'monitor-title'},el('span',{},'OUTPUT'),refs.levelText),refs.scope,el('div',{class:'stereo-meter'},el('div',{class:'meter-lane'},refs.levelLeft),el('div',{class:'meter-lane'},refs.levelRight)),el('div',{class:'monitor-bottom'},icon('volume',13),refs.volume,refs.loadText));
  const performance=el('section',{class:'performance-dock','aria-label':'Performance macro controls'},el('div',{class:'performance-label'},el('span',{},'PERFORM'),button('Manage performance controls',showMacroDialog,{icon:'sliders',className:'icon-only',title:'Rename, inspect or remove performance macros'})),refs.macroList,monitor);
  const center=el('main',{class:'center'},patchHeader,refs.workspace,performance);

  refs.inspector=el('div',{class:'inspector-content',id:'inspector-content'});
  refs.inspectorTitle=el('span',{},'PATCH INSPECTOR');
  const inspector=el('aside',{class:'inspector','aria-label':'Inspector'},el('div',{class:'inspector-top'},refs.inspectorTitle,button('Clear selection',()=>graph.select(new Set()),{icon:'x',className:'icon-only',title:'Inspect patch settings'})),refs.inspector);
  refs.status=el('span',{class:'status-message',role:'status'});
  refs.saveState=el('span',{class:'save-state'},'Autosave on');
  refs.selectionState=el('span',{class:'selection-state'},'No selection');
  refs.sampleRate=el('span',{},'AUDIOWORKLET / 48 kHz');
  const statusbar=el('footer',{class:'statusbar'},el('span',{class:'status-dot'}),refs.status,el('div',{class:'status-details'},refs.selectionState,refs.saveState,refs.sampleRate,el('span',{class:'version'},`GENESIS ${ENGINE_VERSION}`)));
  refs.toast=el('div',{class:'toast',role:'status',hidden:true});
  root.replaceChildren(topbar,el('div',{class:'main-layout'},sidebar,center,inspector),statusbar,refs.fileInput,refs.toast);
}

function renderAll(options={}){
  graph?.setPatch(patch,state.selection,state.cable,options);
  renderHeader();renderLibrary();renderInspector();renderMacros();updateHistory();
  refs.emptyHint.hidden=patch.nodes.length>1||patch.nodes.some(node=>node.type!=='output');
  persist();
}
function renderHeader(){
  refs.patchName.textContent=patch.metadata.name;refs.patchDescription.textContent=patch.metadata.description||'Your instrument, your rules.';
  refs.patchCategory.textContent=patch.metadata.category||'User';refs.graphSummary.textContent=`${patch.nodes.length} modules · ${patch.connections.length} cables`;
  refs.bpm.value=patch.transport.bpm;
  const validation=validatePatch(patch);
  refs.validation.replaceChildren(icon(validation.ok?'check':'alert',14),el('span',{},validation.ok?'Graph healthy':'Needs attention'));
  refs.validation.classList.toggle('invalid',!validation.ok);refs.validation.title=[...validation.errors,...validation.warnings].join('\n')||'All module types, ports and connections are valid.';
  document.title=`${patch.metadata.name} — PATCHBAY`;
}
function updateHistory(){refs.undo.disabled=!history.canUndo;refs.redo.disabled=!history.canRedo;}
function beginEdit(label='Edit patch'){if(!editing){history.record(patch,label);editing=true;updateHistory();}}
function endEdit(){editing=false;persist();renderHeader();updateHistory();}
function mutate(label,operation,{reload=true,render=true}={}){
  beginEdit(label);operation();editing=false;
  if(render)renderAll();else{persist();renderHeader();updateHistory();}
  if(reload)reloadAudio();
}
function persist(){
  clearTimeout(saveTimer);refs.saveState.textContent='Saving locally…';
  saveTimer=setTimeout(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(patch));refs.saveState.textContent='Saved locally';}catch{refs.saveState.textContent='Export to save';refs.saveState.title='Browser storage is unavailable or full. Use Save to export your patch.';}},350);
}
async function reloadAudio(){try{await host.loadPatch(patch);}catch(error){showError(error.message);}}
function setStatus(message){refs.status.textContent=message;}
function toast(message,type='info'){clearTimeout(toastTimer);refs.toast.replaceChildren(icon(type==='error'||type==='warning'?'alert':'check',17),el('span',{},message));refs.toast.className=`toast ${type}`;refs.toast.hidden=false;toastTimer=setTimeout(()=>refs.toast.hidden=true,6500);}
function showError(message){toast(String(message),'error');setStatus(String(message).split('\n')[0]);}
function updateSelectionStatus(){refs.selectionState.textContent=state.cable?'Cable selected':state.selection.size?`${state.selection.size} module${state.selection.size>1?'s':''} selected`:'No selection';}

function switchLibrary(mode){state.libraryMode=mode;state.category='All';state.query='';refs.search.value='';refs.search.placeholder=mode==='patches'?'Find a sound…':'Find a module…';refs.search.setAttribute('aria-label',mode==='patches'?'Search patch library':'Search modules');renderLibrary();}
function renderLibrary(){
  const isPatches=state.libraryMode==='patches';refs.libraryTab.classList.toggle('active',isPatches);refs.modulesTab.classList.toggle('active',!isPatches);
  const source=isPatches?FACTORY_PATCHES:NODE_DEFINITIONS;
  const categories=['All',...new Set(source.map(item=>isPatches?item.metadata.category:item.category).filter(Boolean))];
  const select=el('select',{'aria-label':isPatches?'Filter patch category':'Filter module category'},...categories.map(category=>el('option',{value:category,selected:state.category===category},category==='All'?'All collections':category)));
  select.addEventListener('change',()=>{state.category=select.value;renderLibrary();});
  refs.categories.replaceChildren(select,el('span',{class:'library-mode-note'},isPatches?'FACTORY / 01':'MODULES'));
  const query=state.query.toLowerCase().trim();
  const items=source.filter(item=>{const info=isPatches?item.metadata:item;return(state.category==='All'||info.category===state.category)&&`${info.name} ${info.description} ${info.category} ${(info.tags||[]).join(' ')}`.toLowerCase().includes(query);});
  refs.libraryCount.textContent=`${items.length}`;
  const cards=items.map((item,index)=>{
    const info=isPatches?item.metadata:item;
    const card=el('button',{type:'button',class:`library-card ${isPatches&&info.id===patch.metadata.id?'active':''}`,dataset:{[isPatches?'patchId':'moduleType']:isPatches?info.id:item.type},'aria-label':isPatches?`Load ${info.name}`:`Add ${info.name}`,title:info.description||info.name},el('div',{class:'library-card-top'},el('span',{class:'library-number'},String(index+1).padStart(2,'0')),el('span',{class:'library-card-category'},info.category||'Module'),icon(isPatches?'arrow':'plus',13)),el('strong',{},info.name),el('p',{},info.description||''));
    card.addEventListener('click',()=>isPatches?loadFactory(info.id):addModule(item.type));return card;
  });
  refs.libraryList.replaceChildren(...(cards.length?cards:[el('div',{class:'library-empty'},icon('search',24),el('strong',{},'No matches'),el('p',{},'Try a different sound, module or collection.'))]));
}

function loadFactory(id){try{const candidate=getFactoryPatch(id);if(!candidate)throw new Error('Factory patch unavailable.');loadPatch(candidate,{label:'Load factory patch',fit:true});toast(`${candidate.metadata.name} is ready. ${state.playing?'Playback restarted with its seed.':'Press Play to explore.'}`);}catch(error){showError(error.message);}}
function loadPatch(document,{label='Load patch',fit=false}={}){
  const candidate=normalizePatch(document);history.record(patch,label);patch=candidate;editing=false;state.selection=new Set();state.cable=null;graph.cancelConnection();renderAll({restoreView:!fit});reloadAudio();if(fit)requestAnimationFrame(()=>graph.fit());
}
async function togglePlay(){
  if(state.busy)return;
  if(state.playing){host.stop();return;}
  state.busy=true;refs.play.disabled=true;
  try{const validation=validatePatch(patch);if(!validation.ok)throw new Error(validation.errors.join('\n'));await host.play(patch);}catch(error){showError(error.message);}finally{state.busy=false;refs.play.disabled=false;}
}
function audioState(value){
  state.playing=Boolean(value.playing);state.sampleRate=value.sampleRate||48000;state.frame=value.frame||0;state.tempoEdited=false;
  if(!refs.play)return;
  refs.play.classList.toggle('playing',state.playing);refs.play.replaceChildren(icon(state.playing?'stop':'play'),el('span',{},state.playing?'Playing':'Play'));refs.play.setAttribute('aria-label',state.playing?'Stop playback':'Play');
  refs.audioStatus.classList.toggle('live',state.playing);refs.audioStatus.lastChild.textContent=state.playing?'LIVE':'READY';refs.audioStatus.title=state.playing?'Audio engine is running':'Audio is stopped';
  refs.sampleRate.textContent=`AUDIOWORKLET / ${(state.sampleRate/1000).toFixed(1).replace(/\.0$/,'')} kHz`;
  document.body.classList.toggle('is-playing',state.playing);
  setStatus(state.playing?'Playing from seed '+patch.seed+' · performance controls are live':'Transport stopped · next Play restarts the seed');
  if(!state.playing){refs.position.textContent='001 : 01';clearPlayheads();}
}
function audioMeter(meter){state.meter=meter;state.frame=meter.frame||0;state.load=meter.load;}

function setParam(nodeId,name,value){
  const node=patch.nodes.find(item=>item.id===nodeId);if(!node)return;
  const descriptor=getDefinition(node.type)?.params[name];if(!descriptor)return;
  if(typeof descriptor.default==='number'){if(!Number.isFinite(Number(value)))return;value=clamp(Number(value),descriptor.min??-Infinity,descriptor.max??Infinity);if(descriptor.integer)value=Math.round(value);}
  node.params[name]=value;host.setParam(nodeId,name,value);graph.updateParam(nodeId,name,value);syncInspectorParam(nodeId,name,value);persist();
}

function connect(from,to){
  const compatibility=connectionCompatibility(patch,from,to,getDefinition);if(!compatibility.ok){showError(compatibility.reason);return;}
  let gain=1;
  if(to.port.startsWith('$')){const target=patch.nodes.find(node=>node.id===to.node),descriptor=getDefinition(target.type).params[to.port.slice(1)];gain=descriptor.scale==='log'?Math.max(0.01,(target.params[to.port.slice(1)]||descriptor.default)*0.5):Math.max(0.01,((descriptor.max??1)-(descriptor.min??0))*0.1);gain=Math.min(20000,Number(gain.toPrecision(4)));}
  const candidate=clone(patch),connection={id:nextId('cable'),from,to,gain};candidate.connections.push(connection);
  const validation=validatePatch(candidate);if(!validation.ok){showError(validation.errors.join('\n'));return;}
  mutate('Connect modules',()=>{patch=candidate;state.cable=connection.id;state.selection=new Set();});
  toast(to.port.startsWith('$')?`Modulation connected. Set depth in the inspector.`:'Cable connected.');
}
function addModule(type,position){
  if(patch.nodes.length>=256){showError('This patch has reached the 256-module limit.');return;}
  const center=position||graph.center(),id=nextId(type);
  mutate(`Add ${getDefinition(type).name}`,()=>{patch.nodes.push(makeNode(type,id,Math.round(center.x-92),Math.round(center.y-80)));state.selection=new Set([id]);state.cable=null;});
  setStatus(`${getDefinition(type).name} added · connect a port or edit its parameters`);
}
function deleteSelection(){
  if(state.cable){mutate('Remove cable',()=>{patch.connections=patch.connections.filter(c=>c.id!==state.cable);state.cable=null;});return;}
  if(!state.selection.size)return;
  mutate('Remove modules',()=>{patch=removeNodes(patch,state.selection);state.selection=new Set();});
}
function duplicateSelection(){if(!state.selection.size)return;const result=duplicateNodes(patch,state.selection,nextId);const validation=validatePatch(result.patch);if(!validation.ok){showError(validation.errors.join('\n'));return;}mutate('Duplicate modules',()=>{patch=result.patch;state.selection=new Set(result.ids);state.cable=null;});}
function undo(){editing=false;const previous=history.undo(patch);if(!previous)return;patch=previous;state.selection=new Set();state.cable=null;renderAll({restoreView:true});reloadAudio();toast('Edit undone.');}
function redo(){editing=false;const next=history.redo(patch);if(!next)return;patch=next;state.selection=new Set();state.cable=null;renderAll({restoreView:true});reloadAudio();toast('Edit restored.');}

function savePatch(){try{download(new Blob([serializePatch(patch)],{type:'application/json'}),safeFilename(patch.metadata.name,'patchbay.json'));toast('Patch exported. Its graph, seed and performance settings are included.');}catch(error){showError(error.message);}}
function download(blob,filename){const url=URL.createObjectURL(blob),link=el('a',{href:url,download:filename});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function importFile(){
  const file=refs.fileInput.files?.[0];refs.fileInput.value='';if(!file)return;
  try{if(file.size>2_000_000)throw new Error('Patch files must be smaller than 2 MB.');const document=normalizePatch(await file.text());loadPatch(document,{label:'Import patch',fit:false});toast(`Opened ${document.metadata.name}.`);}catch(error){showError(`Could not open patch: ${error.message}`);}
}

function renderInspector(){
  lastPlayhead=-1;
  refs.inspector.replaceChildren();
  if(state.cable){renderCableInspector();return;}
  if(state.selection.size>1){
    refs.inspectorTitle.textContent='MULTIPLE MODULES';
    refs.inspector.append(el('div',{class:'inspector-intro'},el('span',{class:'eyebrow'},'SELECTION'),el('h2',{},`${state.selection.size} modules`),el('p',{},'Drag any selected header to move the group. Duplicate preserves the cables inside this selection.')),el('div',{class:'inspector-actions'},button('Duplicate',duplicateSelection,{icon:'copy',className:'quiet-button'}),button('Delete',deleteSelection,{icon:'trash',className:'quiet-button danger'})),el('div',{class:'selected-module-list'},...patch.nodes.filter(node=>state.selection.has(node.id)).map(node=>button(getDefinition(node.type).name,()=>graph.select(new Set([node.id])),{icon:'chevron',className:'selection-link'}))));return;
  }
  const node=patch.nodes.find(item=>state.selection.has(item.id));
  if(!node){renderPatchInspector();return;}
  const definition=getDefinition(node.type);
  refs.inspectorTitle.textContent='MODULE INSPECTOR';
  const intro=el('div',{class:'inspector-intro'},el('span',{class:'eyebrow'},definition.category),el('h2',{},definition.name),el('p',{},definition.description),el('code',{class:'module-id'},node.id));
  refs.inspector.append(intro,el('div',{class:'inspector-actions'},button('Duplicate',duplicateSelection,{icon:'copy',className:'quiet-button'}),button('Delete',deleteSelection,{icon:'trash',className:'quiet-button danger'})));
  if(node.type==='sequencer')refs.inspector.append(createStepEditor(node));
  if(node.type==='euclidean')refs.inspector.append(el('div',{class:'rhythm-preview',dataset:{node:node.id}}));
  const parameters=el('section',{class:'parameter-section'},el('div',{class:'section-label'},'PARAMETERS',el('span',{},'◦ modulation  ◇ pin')));
  for(const [name,descriptor]of Object.entries(definition.params)){if(node.type==='sequencer'&&name==='pattern')continue;parameters.append(createParameter(node,name,descriptor));}
  refs.inspector.append(parameters);
  const routes=patch.connections.filter(c=>c.from.node===node.id||c.to.node===node.id);
  refs.inspector.append(el('section',{class:'route-section'},el('div',{class:'section-label'},'CONNECTIONS',el('span',{},String(routes.length))),...routes.map(c=>button(`${c.from.node===node.id?'→':'←'} ${c.from.node===node.id?c.to.node+'.'+c.to.port:c.from.node+'.'+c.from.port}`,()=>graph.select(new Set(),c.id),{className:'route-link',title:'Inspect or disconnect this cable'})),routes.length?null:el('p',{class:'muted-note'},'Connect its ports in the graph. Outputs are on the right; inputs are on the left.')));
  updateRhythmPreview();
}

function renderPatchInspector(){
  refs.inspectorTitle.textContent='PATCH INSPECTOR';
  const name=el('input',{type:'text',value:patch.metadata.name,maxlength:160,'aria-label':'Patch name',class:'patch-name-input'});
  name.addEventListener('change',()=>mutate('Rename patch',()=>{patch.metadata.name=name.value.trim()||'Untitled patch';patch.metadata.category='User';},{reload:false}));
  const description=el('textarea',{rows:3,maxlength:8000,'aria-label':'Patch description'},patch.metadata.description||'');
  description.addEventListener('change',()=>mutate('Edit description',()=>patch.metadata.description=description.value,{reload:false,render:false}));
  const seed=el('input',{type:'number',min:0,max:4294967295,step:1,value:patch.seed,'aria-label':'Composition seed'});
  seed.addEventListener('change',()=>mutate('Change seed',()=>patch.seed=clamp(Math.round(Number(seed.value)||0),0,4294967295)));
  const beats=el('select',{'aria-label':'Beats per bar'},...Array.from({length:16},(_,i)=>el('option',{value:i+1,selected:patch.transport.beatsPerBar===i+1},`${i+1} beats`)));
  beats.addEventListener('change',()=>mutate('Change meter',()=>patch.transport.beatsPerBar=Number(beats.value)));
  refs.inspector.append(el('div',{class:'inspector-intro'},el('span',{class:'eyebrow'},'THE PATCH IS THE INSTRUMENT'),el('h2',{},'A living signal graph'),el('p',{},'Select a module to shape its sound, or a cable to change its depth.')),el('section',{class:'patch-settings'},el('label',{class:'field-label'},'PATCH NAME',name),el('label',{class:'field-label'},'DESCRIPTION',description),el('label',{class:'field-label'},'REPRODUCIBLE SEED',el('div',{class:'input-action'},seed,button('New random seed',()=>{const words=new Uint32Array(1);crypto.getRandomValues(words);mutate('Reseed composition',()=>patch.seed=words[0]);toast('New seed. The composition starts from its beginning.');},{icon:'shuffle',className:'icon-only',title:'Choose a new seed and restart composition'}))),el('label',{class:'field-label'},'METER',beats)),el('div',{class:'seed-note'},icon('sparkle',17),el('p',{},'Same patch + same seed + same render settings. A musical idea you can return to.')));
  const counts={audio:0,control:0,event:0,trigger:0};for(const c of patch.connections){const source=patch.nodes.find(n=>n.id===c.from.node),domain=getDefinition(source?.type)?.outputs[c.from.port];if(domain in counts)counts[domain]++;}
  const legend=el('section',{class:'signal-legend'},el('div',{class:'section-label'},'FOUR KINDS OF SIGNAL'));
  for(const [domain,label]of Object.entries({audio:'Audio',control:'Control / modulation',event:'Notes / musical events',trigger:'Clocks / triggers'}))legend.append(el('div',{},el('span',{class:'legend-dot',style:{background:DOMAIN_COLORS[domain]}}),el('span',{},label),el('b',{},String(counts[domain]))));
  refs.inspector.append(legend);
  const validation=validatePatch(patch);
  if(validation.warnings.length)refs.inspector.append(el('div',{class:'inspector-warning'},icon('alert',16),el('p',{},validation.warnings.join(' '))));
  refs.inspector.append(el('div',{class:'inspector-guide'},el('span',{class:'eyebrow'},'GO DEEPER'),el('p',{},'Control signals can move any numeric parameter. Click the purple socket beside a parameter, then choose a source.'),button('Quick start & shortcuts',showHelp,{icon:'arrow',className:'text-button'})));
}

function createParameter(node,name,descriptor){
  const value=node.params[name]??descriptor.default;
  const row=el('div',{class:'parameter-row',dataset:{node:node.id,param:name}});
  const numeric=typeof descriptor.default==='number';
  const title=el('div',{class:'parameter-label'},el('label',{},humanize(name)));
  if(numeric&&descriptor.modulatable!==false){
    const socket=el('button',{type:'button',class:'port in external-port domain-control',dataset:{node:node.id,port:`$${name}`,direction:'in',domain:'control'},style:{'--port-color':DOMAIN_COLORS.control},title:`Connect modulation to ${humanize(name)}`,'aria-label':`Connect modulation to ${humanize(name)}`},el('span',{class:'port-dot','aria-hidden':'true'}));
    socket.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();graph.portDown({node:node.id,port:`$${name}`,direction:'in',domain:'control'},event);});
    socket.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();graph.portDown({node:node.id,port:`$${name}`,direction:'in',domain:'control'},null);}});
    title.prepend(socket);
  }
  if(numeric)title.append(button(`Pin ${humanize(name)} to performance controls`,()=>pinParameter(node.id,name),{icon:'sparkle',className:'icon-only pin-param',title:'Pin this parameter to the performance controls'}));
  row.append(title);
  if(numeric){
    const slider=el('input',{type:'range',min:0,max:1000,step:1,value:paramToUnit(value,descriptor)*1000,class:'parameter-slider','aria-label':`${humanize(name)} slider`});
    const number=el('input',{type:'number',min:descriptor.min,max:descriptor.max,step:descriptor.integer?1:descriptor.step||'any',value:Number(Number(value).toPrecision(8)),class:'parameter-value','aria-label':humanize(name)});
    const unit=el('span',{class:'parameter-unit'},descriptor.unit||'');
    slider.addEventListener('pointerdown',()=>beginEdit(`Change ${name}`));
    slider.addEventListener('keydown',event=>{if(event.key.startsWith('Arrow')||['Home','End','PageUp','PageDown'].includes(event.key))beginEdit(`Change ${name}`);});
    slider.addEventListener('input',()=>setParam(node.id,name,unitToParam(Number(slider.value)/1000,descriptor)));
    slider.addEventListener('change',endEdit);
    number.addEventListener('change',()=>{beginEdit(`Change ${name}`);if(number.value.trim()&&Number.isFinite(Number(number.value)))setParam(node.id,name,Number(number.value));else syncInspectorParam(node.id,name,patch.nodes.find(item=>item.id===node.id).params[name]);endEdit();});
    row.append(el('div',{class:'parameter-value-row'},slider,number,unit));
  }else if(descriptor.type==='enum'){
    const select=el('select',{'aria-label':humanize(name)},...descriptor.values.map(option=>el('option',{value:option,selected:option===value},humanize(String(option)))));
    select.addEventListener('change',()=>{beginEdit(`Change ${name}`);setParam(node.id,name,select.value);endEdit();});row.append(select);
  }else if(Array.isArray(descriptor.default)){
    const input=el('textarea',{rows:2,class:'array-input','aria-label':humanize(name)},JSON.stringify(value));
    input.addEventListener('change',()=>{try{const array=JSON.parse(input.value);if(!Array.isArray(array)||array.length>256||array.some(item=>!(item===null&&descriptor.allowNull)&&(typeof item!=='number'||!Number.isFinite(item))))throw new Error('Use a JSON array of numbers'+(descriptor.allowNull?' or null rests.':'.'));beginEdit(`Edit ${name}`);setParam(node.id,name,array);endEdit();}catch(error){showError(error.message);input.classList.add('invalid');}});row.append(input);
  }else{
    const input=el('input',{type:'text',value,maxlength:4096,'aria-label':humanize(name)});
    input.addEventListener('change',()=>{beginEdit(`Change ${name}`);setParam(node.id,name,input.value);endEdit();});row.append(input);
  }
  return row;
}

function syncInspectorParam(nodeId,name,value){
  const row=[...refs.inspector.querySelectorAll('.parameter-row')].find(item=>item.dataset.node===nodeId&&item.dataset.param===name);
  if(row){const descriptor=getDefinition(patch.nodes.find(node=>node.id===nodeId).type).params[name];const slider=row.querySelector('.parameter-slider'),number=row.querySelector('.parameter-value');if(slider&&document.activeElement!==slider)slider.value=paramToUnit(value,descriptor)*1000;if(number&&document.activeElement!==number)number.value=Number(Number(value).toPrecision(8));const select=row.querySelector('select');if(select&&document.activeElement!==select)select.value=value;}
  if(['steps','pulses','rotation'].includes(name))updateRhythmPreview();
}

function createStepEditor(node){
  const pattern=node.params.pattern||[];
  const grid=el('div',{class:'step-grid',dataset:{node:node.id},'aria-label':'Sequence scale degrees; blank cells are rests'});
  pattern.forEach((degree,index)=>{
    const input=el('input',{type:'number',step:1,min:-48,max:48,value:degree===null?'':degree,placeholder:'·','aria-label':`Step ${index+1} scale degree`,title:'Scale degree. Leave blank for a rest.'});
    const cell=el('label',{class:`step-cell ${degree===null?'rest':''}`,dataset:{step:index}},el('span',{},String(index+1).padStart(2,'0')),input);
    input.addEventListener('change',()=>{const current=patch.nodes.find(item=>item.id===node.id),next=[...current.params.pattern];next[index]=input.value.trim()===''?null:clamp(Number(input.value)||0,-48,48);beginEdit('Edit sequence step');setParam(node.id,'pattern',next);cell.classList.toggle('rest',next[index]===null);endEdit();});grid.append(cell);
  });
  const resize=delta=>{const current=patch.nodes.find(item=>item.id===node.id),next=[...current.params.pattern];if(delta>0&&next.length<64)next.push(0);else if(delta<0&&next.length>1)next.pop();else return;beginEdit('Resize sequence');setParam(node.id,'pattern',next);endEdit();renderInspector();};
  return el('section',{class:'sequence-editor'},el('div',{class:'section-label'},'MOTIF',el('span',{},`${pattern.length} STEPS`)),grid,el('div',{class:'sequence-tools'},el('span',{},'Scale degrees · blank = rest'),button('Remove step',()=>resize(-1),{icon:'minus',className:'icon-only'}),button('Add step',()=>resize(1),{icon:'plus',className:'icon-only'})));
}
function updateRhythmPreview(){
  const preview=refs.inspector.querySelector('.rhythm-preview');if(!preview)return;const node=patch.nodes.find(item=>item.id===preview.dataset.node);if(!node)return;
  const steps=Math.round(node.params.steps),pulses=Math.min(steps,Math.round(node.params.pulses)),rotation=Math.round(node.params.rotation);
  preview.replaceChildren(el('div',{class:'section-label'},'EUCLIDEAN CYCLE',el('span',{},`${pulses} / ${steps}`)),el('div',{class:'rhythm-dots'},...Array.from({length:steps},(_,i)=>el('span',{class:(((i-rotation)*pulses%steps)+steps)%steps<pulses?'hit':'',title:`Step ${i+1}`}))));
}

function renderCableInspector(){
  const cable=patch.connections.find(item=>item.id===state.cable);if(!cable){state.cable=null;renderPatchInspector();return;}
  const source=patch.nodes.find(node=>node.id===cable.from.node),target=patch.nodes.find(node=>node.id===cable.to.node),sourceDef=getDefinition(source.type),targetDef=getDefinition(target.type),domain=sourceDef.outputs[cable.from.port],modulation=cable.to.port.startsWith('$');
  refs.inspectorTitle.textContent='CABLE INSPECTOR';
  refs.inspector.append(el('div',{class:'inspector-intro'},el('span',{class:'eyebrow',style:{color:DOMAIN_COLORS[domain]}},modulation?'PARAMETER MODULATION':`${domain.toUpperCase()} CONNECTION`),el('h2',{},modulation?'A little movement.':'Signal path'),el('p',{},modulation?'The source is multiplied by cable depth and added to the parameter’s base value. The destination clamps to its allowed range.':'Signals flow from the source port into the destination. Multiple audio inputs sum.')),
    el('div',{class:'cable-route'},el('div',{},el('strong',{},sourceDef.name),el('code',{},cable.from.port)),icon('arrow',18),el('div',{},el('strong',{},targetDef.name),el('code',{},humanize(cable.to.port)))));
  if(domain==='audio'||domain==='control'){
    const descriptor=modulation?targetDef.params[cable.to.port.slice(1)]:null;
    const range=modulation?Math.min(20000,Math.max(1,(descriptor.max??1)-(descriptor.min??0))):4;
    const gain=el('input',{type:'number',min:-20000,max:20000,step:'any',value:cable.gain??1,'aria-label':modulation?'Modulation depth':'Cable gain'});
    const slider=el('input',{type:'range',min:-range,max:range,step:range/1000,value:clamp(cable.gain??1,-range,range),'aria-label':modulation?'Modulation depth slider':'Cable gain slider'});
    const change=value=>{if(!Number.isFinite(value))return;mutate('Change cable depth',()=>{patch.connections.find(c=>c.id===cable.id).gain=clamp(value,-20000,20000);});};
    gain.addEventListener('change',()=>change(Number(gain.value)));slider.addEventListener('input',()=>gain.value=Number(slider.value).toPrecision(5));slider.addEventListener('change',()=>change(Number(slider.value)));
    refs.inspector.append(el('section',{class:'cable-depth'},el('label',{class:'field-label'},modulation?'DEPTH / PARAMETER UNITS':'CABLE GAIN',gain),slider,el('div',{class:'cable-depth-actions'},button('Invert polarity',()=>change(-(cable.gain??1)),{className:'quiet-button',icon:'shuffle'}),button('Unity',()=>change(1),{className:'quiet-button'}))));
    if(modulation){const base=target.params[cable.to.port.slice(1)]??descriptor.default;refs.inspector.append(el('div',{class:'formula-note'},el('code',{},`base + source × ${formatValue(cable.gain??1)}`),el('p',{},`Base: ${formatValue(base,descriptor)}. Range: ${formatValue(descriptor.min,descriptor)} to ${formatValue(descriptor.max,descriptor)}.`)));}
  }else refs.inspector.append(el('p',{class:'muted-note pad'},'Musical events and trigger cables preserve their note, velocity and timing data. They do not have audio gain.'));
  refs.inspector.append(el('div',{class:'inspector-actions'},button('Disconnect',deleteSelection,{icon:'trash',className:'quiet-button danger'})),el('p',{class:'muted-note pad'},'Cable and graph edits rebuild the instrument and restart its seeded timeline. Parameter and performance edits stay live.'));
}

function renderMacros(){
  const macros=patch.macros||[];
  if(!macros.length){refs.macroList.replaceChildren(el('div',{class:'no-macros'},icon('sparkle',24),el('div',{},el('strong',{},'Make it performable'),el('p',{},'Pin a parameter from the inspector to create a macro.'))));return;}
  refs.macroList.replaceChildren(...macros.map(macro=>{
    const value=el('span',{class:'macro-value'},`${Math.round(macro.value*100)}`);
    const dial=el('span',{class:'macro-dial','aria-hidden':'true',style:{'--angle':`${-135+macro.value*270}deg`}},el('i'));
    const input=el('input',{type:'range',min:0,max:1000,step:1,value:macro.value*1000,'aria-label':`${macro.name} performance macro`,title:macro.targets.map(t=>`${t.node}.${t.param}`).join(', ')});
    input.addEventListener('pointerdown',()=>beginEdit(`Perform ${macro.name}`));
    input.addEventListener('keydown',event=>{if(event.key.startsWith('Arrow')||['Home','End','PageUp','PageDown'].includes(event.key))beginEdit(`Perform ${macro.name}`);});
    input.addEventListener('input',()=>{
      const next=Number(input.value)/1000;patch=applyMacro(patch,macro.id,next);graph.patch=patch;value.textContent=String(Math.round(next*100));dial.style.setProperty('--angle',`${-135+next*270}deg`);
      const current=patch.macros.find(m=>m.id===macro.id);for(const target of current.targets){const node=patch.nodes.find(n=>n.id===target.node);host.setParam(node.id,target.param,node.params[target.param]);graph.updateParam(node.id,target.param,node.params[target.param]);syncInspectorParam(node.id,target.param,node.params[target.param]);}persist();
    });input.addEventListener('change',endEdit);
    return el('div',{class:'macro-control',dataset:{macro:macro.id}},el('div',{class:'macro-top'},el('label',{},macro.name),value),el('div',{class:'macro-bottom'},input,dial));
  }));
}

function pinParameter(nodeId,name){
  const node=patch.nodes.find(item=>item.id===nodeId),definition=getDefinition(node.type),descriptor=definition.params[name];
  if(patch.macros.some(macro=>macro.targets.some(target=>target.node===nodeId&&target.param===name))){toast('This parameter already has a performance macro.');return;}
  if(patch.macros.length>=32){showError('A patch can contain at most 32 performance macros.');return;}
  mutate('Create performance macro',()=>patch.macros.push({id:nextId('macro'),name:humanize(name),value:paramToUnit(node.params[name]??descriptor.default,descriptor),targets:[{node:nodeId,param:name,min:descriptor.min??0,max:descriptor.max??1,curve:descriptor.scale==='log'&&descriptor.min>0?'log':'linear'}]}),{reload:false});
  toast(`${humanize(name)} added to the performance controls.`);
}

function dialog(title,description,content,{className=''}={}){
  document.querySelectorAll('dialog').forEach(item=>item.close());
  const previous=document.activeElement;
  const element=el('dialog',{class:`app-dialog ${className}`,'aria-label':title});
  const close=()=>element.close();
  element.append(el('div',{class:'dialog-heading'},el('div',{},el('span',{class:'eyebrow'},'PATCHBAY'),el('h2',{},title),description?el('p',{},description):null),button('Close dialog',close,{icon:'x',className:'icon-only'})),el('div',{class:'dialog-body'},content));
  element.addEventListener('click',event=>{if(event.target===element){const bounds=element.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)close();}});
  element.addEventListener('close',()=>{element.remove();previous?.focus?.();});
  document.body.append(element);element.showModal();return{element,close};
}

function showModulePalette(position){
  graph.cancelConnection();
  const search=el('input',{type:'search',placeholder:'Oscillator, sequencer, delay…','aria-label':'Search modules to add',autofocus:true,spellcheck:'false'});
  const results=el('div',{class:'module-results'}),content=el('div',{},el('label',{class:'palette-search'},icon('search',21),search),results);
  const modal=dialog('Find your next connection.','Add a source, a musical process, a little movement, or a place for sound to go.',content,{className:'module-palette'});
  const render=()=>{
    const query=search.value.trim().toLowerCase(),definitions=NODE_DEFINITIONS.filter(definition=>`${definition.name} ${definition.category} ${definition.description} ${definition.type}`.toLowerCase().includes(query));
    const categories=[...new Set(definitions.map(definition=>definition.category))];
    results.replaceChildren(...categories.map(category=>el('section',{class:'module-group'},el('h3',{},category),...definitions.filter(definition=>definition.category===category).map(definition=>{
      const domains=Object.values(definition.outputs),domain=domains.includes('audio')?'audio':domains.includes('event')?'event':domains.includes('trigger')?'trigger':'control';
      return el('button',{type:'button',class:'module-result',dataset:{moduleType:definition.type},onClick:()=>{modal.close();addModule(definition.type,position);}},el('span',{class:'module-result-icon',style:{color:DOMAIN_COLORS[domain]}},icon(domain==='audio'?'wave':domain==='trigger'?'clock':domain==='event'?'grid':'sliders',20)),el('span',{},el('strong',{},definition.name),el('small',{},definition.description)),icon('plus',18));
    }))));
    if(!definitions.length)results.append(el('div',{class:'library-empty'},'No module matches that search.'));
  };
  search.addEventListener('input',render);search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();results.querySelector('button')?.click();}});render();requestAnimationFrame(()=>search.focus());
}

function showNewDialog(){
  const content=el('div',{class:'new-options'});
  const modal=dialog('A new instrument.','Your current patch stays available through Undo. Save a JSON copy whenever you want to keep a version.',content);
  content.append(el('button',{class:'new-option',onClick:()=>{modal.close();loadPatch(createEmptyPatch(),{label:'New blank patch',fit:true});}},icon('grid',30),el('h3',{},'Blank canvas'),el('p',{},'An output and all the possibilities. Build your graph from the ground up.'),el('span',{},'START EMPTY →')),el('button',{class:'new-option',onClick:()=>{modal.close();buildStarter();}},icon('wave',30),el('h3',{},'First voice'),el('p',{},'Clock → sequence → polyphonic voice → output. A small, complete instrument.'),el('span',{},'START CONNECTED →')));
}
function buildStarter(){
  const starter=createEmptyPatch();starter.metadata={id:'first-voice',name:'First voice',description:'Four modules. A clock, a motif, a sound, and somewhere to listen.',category:'User',tags:['starter']};
  starter.nodes=[makeNode('clock','clock',30,140),makeNode('sequencer','sequence',285,140),makeNode('voice','voice',540,140),makeNode('output','output',795,140)];
  starter.nodes[2].params.wave='triangle';starter.nodes[2].params.level=0.2;
  starter.connections=[{id:'clock-sequence',from:{node:'clock',port:'out'},to:{node:'sequence',port:'clock'},gain:1},{id:'sequence-voice',from:{node:'sequence',port:'out'},to:{node:'voice',port:'notes'},gain:1},{id:'voice-output',from:{node:'voice',port:'out'},to:{node:'output',port:'in'},gain:1}];
  loadPatch(starter,{label:'Build first voice',fit:true});graph.select(new Set(['sequence']));toast('Your first voice is connected. Press Play, then change the motif.');
}

function showRenderDialog(){
  if(state.rendering){toast('The previous WAV render is still running.');return;}
  let previewUrl=null,dialogClosed=false;
  const duration=el('input',{type:'number',min:1,max:120,step:1,value:15,'aria-label':'Render duration in seconds'});
  const sampleRate=el('select',{'aria-label':'Render sample rate'},el('option',{value:48000},'48,000 Hz'),el('option',{value:44100},'44,100 Hz'),el('option',{value:96000},'96,000 Hz'));
  const seed=el('input',{type:'number',min:0,max:4294967295,step:1,value:patch.seed,'aria-label':'Render seed'});
  const result=el('div',{class:'render-result',hidden:true,role:'status'});
  const run=button('Render audio',async()=>{
    const seconds=Number(duration.value),rate=Number(sampleRate.value),seedValue=Number(seed.value);
    if(!Number.isFinite(seconds)||seconds<1||seconds>120){showError('Choose a render duration from 1 to 120 seconds.');duration.focus();return;}
    if(!Number.isInteger(seedValue)||seedValue<0||seedValue>4294967295){showError('The seed must be an integer between 0 and 4294967295.');seed.focus();return;}
    const renderDocument=clone(patch),filename=safeFilename(`${renderDocument.metadata.name}-${seedValue}-${seconds}s`,'wav');
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}
    state.rendering=true;run.disabled=true;run.replaceChildren(el('span',{class:'spinner'}),el('span',{},'Rendering…'));result.hidden=false;result.replaceChildren(el('p',{},'Rendering from the beginning in a background worker. You can continue exploring the instrument.'));
    try{
      const rendered=await host.render(renderDocument,{duration:seconds,sampleRate:rate,seed:seedValue});
      download(rendered.blob,filename);
      if(dialogClosed){toast(`${renderDocument.metadata.name} rendered and downloaded.`);return;}
      const url=previewUrl=URL.createObjectURL(rendered.blob);
      const a=rendered.analysis;
      result.replaceChildren(el('div',{class:'render-success'},icon('check',20),el('strong',{},'Your render is ready.')),el('audio',{controls:true,src:url,'aria-label':'Preview rendered audio'}),el('div',{class:'render-metrics'},metric('Peak',`${Number(a.peakDb).toFixed(1)} dB`),metric('RMS',`${Number(a.rmsDb).toFixed(1)} dB`),metric('Finite samples',a.nonFinite===0?'100%':`${a.nonFinite} invalid`),metric('Stereo WAV',`${(rendered.blob.size/1024/1024).toFixed(2)} MB`)),button('Download WAV again',()=>download(rendered.blob,filename),{icon:'download',className:'quiet-button'}),el('p',{class:'muted-note'},'These measurements describe the signal. Musical and listening quality are yours to evaluate.'));
      toast('WAV rendered and downloaded.');
    }catch(error){result.replaceChildren(el('p',{class:'error-text'},error.message));showError(error.message);}finally{state.rendering=false;run.disabled=false;run.replaceChildren(icon('download'),el('span',{},'Render again'));}
  },{icon:'download',className:'primary-button',id:'run-render-button'});
  const content=el('div',{},el('div',{class:'render-fields'},el('label',{class:'field-label'},'DURATION / SECONDS',duration),el('label',{class:'field-label'},'SAMPLE RATE',sampleRate),el('label',{class:'field-label'},'SEED',seed)),el('div',{class:'render-presets'},el('span',{},'DURATION'),...[10,30,60,120].map(seconds=>button(`${seconds}s`,()=>duration.value=seconds,{className:'quiet-button'}))),el('p',{class:'render-note'},'Stereo PCM WAV, rendered from frame zero with the same DSP engine as live playback. Patch output gain is included; monitor volume is not. For longer renders, use the CLI.'),run,result);
  const modal=dialog('Capture this composition.',patch.metadata.name,content,{className:'render-dialog'});
  modal.element.addEventListener('close',()=>{dialogClosed=true;if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}},{once:true});
}
function metric(label,value){return el('div',{},el('span',{},label),el('strong',{},value));}

function showMacroDialog(){
  const content=el('div',{class:'macro-manager'});
  const modal=dialog('A small set of big gestures.','Performance controls map one gesture to one or more module parameters. Pin more parameters from the inspector.',content);
  const render=()=>{
    content.replaceChildren(...patch.macros.map(macro=>{
      const name=el('input',{type:'text',value:macro.name,maxlength:80,'aria-label':`Name of ${macro.name} macro`});
      name.addEventListener('change',()=>{mutate('Rename macro',()=>patch.macros.find(m=>m.id===macro.id).name=name.value.trim()||'Control',{reload:false});});
      return el('div',{class:'macro-manager-row'},el('div',{class:'macro-manager-top'},name,button(`Remove ${macro.name} macro`,()=>{mutate('Remove macro',()=>patch.macros=patch.macros.filter(m=>m.id!==macro.id),{reload:false});render();},{icon:'trash',className:'icon-only danger'})),...macro.targets.map(target=>el('p',{},el('code',{},`${target.node}.${target.param}`),el('span',{},`${formatValue(target.min)} → ${formatValue(target.max)}${target.curve==='log'?' · logarithmic':''}`))));
    }));
    if(!patch.macros.length)content.append(el('div',{class:'library-empty'},icon('sparkle',30),el('h3',{},'No performance controls yet.'),el('p',{},'Select any module and press the diamond beside a parameter to pin it here.')));
  };render();
}

function showValidation(){
  const validation=validatePatch(patch);
  dialog(validation.ok?'The graph is ready.':'The graph needs attention.','Validation checks the patch structure, parameters, typed ports and graph cycles.',el('div',{class:'validation-content'},el('div',{class:validation.ok?'validation-pass':'error-text'},icon(validation.ok?'check':'alert',22),el('strong',{},validation.ok?`${patch.nodes.length} modules and ${patch.connections.length} cables validated.`:'Fix the following problems:')),...validation.errors.map(message=>el('p',{class:'validation-item error-text'},message)),...validation.warnings.map(message=>el('p',{class:'validation-item'},icon('alert',16),message)),el('p',{class:'muted-note'},'Graph validity is a structural check. It does not guarantee a particular sound, loudness or musical result.')));
}

function showHelp(){
  const firstSteps=[['01','Wake the instrument','Choose Glasshouse from the library and press Play. Your browser starts audio after this gesture.'],['02','Make it move','Try Bloom, Space, Motion and Sustain below the graph. These gestures change actual module parameters.'],['03','Follow the signal','Click any module. Audio is green; notes are amber; control is lilac; clocks are teal. Click a cable to see its route.'],['04','Build a first voice','Choose New → First voice, or add Clock, Step sequencer, Poly Voice and Stereo Output yourself. Connect clock out → sequence clock → voice notes → output in.'],['05','Add modulation','Add an LFO. Click its out socket, then the purple socket beside a numeric parameter in the inspector. Set the cable’s depth.'],['06','Keep the composition','Save exports the complete patch as JSON. Open reloads it. Render WAV captures a seeded composition from the beginning.']];
  const shortcuts=[['Space','Play / stop'],['A','Add a module'],['F','Fit the graph'],['Shift + drag','Select modules'],['Drag background','Pan workspace'],['Ctrl / ⌘ + wheel','Zoom at pointer'],['Delete / Backspace','Remove selected modules or cable'],['Ctrl / ⌘ D','Duplicate selected modules'],['Ctrl / ⌘ Z','Undo'],['Ctrl / ⌘ Shift Z','Redo'],['Ctrl / ⌘ S','Export patch JSON'],['Ctrl / ⌘ O','Import patch JSON'],['Escape','Cancel a cable or clear selection']];
  const content=el('div',{class:'help-columns'},el('section',{},el('h3',{},'From a sound to a system'),...firstSteps.map(([number,title,text])=>el('div',{class:'help-step'},el('span',{},number),el('div',{},el('h4',{},title),el('p',{},text))))),el('section',{},el('h3',{},'A few useful gestures'),el('div',{class:'shortcut-list'},...shortcuts.map(([keys,action])=>el('div',{},el('kbd',{},keys),el('span',{},action)))),el('div',{class:'help-note'},el('h4',{},'Reproducible, with room to play.'),el('p',{},'Stop then Play restarts every random process from the patch seed. Changing a parameter is live. Reconnecting modules restarts the graph. Feedback requires a dedicated Memory module.'),el('p',{},'The workspace autosaves in this browser. Export JSON for a durable, portable copy.')),el('a',{href:'https://github.com/techrote/thepatchbay',target:'_blank',rel:'noopener noreferrer',class:'text-button'},'Documentation & source',icon('arrow',16))));
  dialog('The patch is the instrument.','A small guide to a large musical space.',content,{className:'help-dialog'});
}

function bindGlobal(){
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented)return;
    const form=event.target.closest('input,textarea,select,[contenteditable="true"]'),command=event.ctrlKey||event.metaKey;
    if(document.querySelector('dialog[open]'))return;
    if(command&&event.key.toLowerCase()==='s'){event.preventDefault();savePatch();return;}
    if(command&&event.key.toLowerCase()==='o'){event.preventDefault();refs.fileInput.click();return;}
    if(form)return;
    if(event.code==='Space'){if(event.target.closest('button,a,[role="button"]'))return;event.preventDefault();togglePlay();}
    else if(command&&event.key.toLowerCase()==='z'){event.preventDefault();event.shiftKey?redo():undo();}
    else if(command&&event.key.toLowerCase()==='y'){event.preventDefault();redo();}
    else if(command&&event.key.toLowerCase()==='d'){event.preventDefault();duplicateSelection();}
    else if(command&&event.key.toLowerCase()==='a'){event.preventDefault();graph.select(new Set(patch.nodes.map(node=>node.id)));}
    else if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();deleteSelection();}
    else if(event.key==='Escape'){graph.cancelConnection();graph.select(new Set());}
    else if(!command&&event.key.toLowerCase()==='a'){event.preventDefault();showModulePalette();}
    else if(!command&&event.key.toLowerCase()==='f'){event.preventDefault();graph.fit();}
    else if(event.key==='+'||event.key==='='){event.preventDefault();graph.zoom(1.2);}
    else if(event.key==='-'){event.preventDefault();graph.zoom(1/1.2);}
    else if(event.key==='?'){event.preventDefault();showHelp();}
  });
  window.addEventListener('beforeunload',()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(patch));}catch{}});
  refs.workspace.addEventListener('dragover',event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();refs.workspace.classList.add('drop-target');}});
  refs.workspace.addEventListener('dragleave',()=>refs.workspace.classList.remove('drop-target'));
  refs.workspace.addEventListener('drop',async event=>{event.preventDefault();refs.workspace.classList.remove('drop-target');const file=event.dataTransfer.files[0];if(!file)return;try{if(file.size>2_000_000)throw new Error('Patch file exceeds 2 MB.');loadPatch(await file.text(),{label:'Drop patch file'});toast('Patch opened.');}catch(error){showError(error.message);}});
}

let lastDraw=0,lastPlayhead=-1;
function drawMonitor(time){
  requestAnimationFrame(drawMonitor);if(time-lastDraw<33)return;lastDraw=time;
  const canvas=refs.scope;if(!canvas)return;const context=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height,meter=state.meter;
  context.clearRect(0,0,width,height);context.strokeStyle='#343c32';context.lineWidth=1;context.beginPath();context.moveTo(0,height/2+.5);context.lineTo(width,height/2+.5);context.stroke();
  const waveform=meter?.waveform;
  context.strokeStyle=state.playing?'#c4dc94':'#77836b';context.lineWidth=1.5;context.beginPath();
  if(waveform?.length>1){for(let i=0;i<waveform.length;i++){const x=i/(waveform.length-1)*width,y=height/2-clamp(waveform[i],-1,1)*height*.45;if(i)context.lineTo(x,y);else context.moveTo(x,y);}}
  else{context.moveTo(0,height/2);context.lineTo(width,height/2);}context.stroke();
  const peak=Number(meter?.peak)||0,left=Number(meter?.left)||peak,right=Number(meter?.right)||peak;
  refs.levelLeft.style.width=`${clamp((20*Math.log10(Math.max(1e-6,left))+60)/60,0,1)*100}%`;refs.levelRight.style.width=`${clamp((20*Math.log10(Math.max(1e-6,right))+60)/60,0,1)*100}%`;
  refs.levelText.textContent=peak>1e-5?`${(20*Math.log10(peak)).toFixed(1)} dB`:'−∞ dB';refs.levelText.classList.toggle('hot',peak>.94);
  refs.loadText.textContent=typeof state.load==='number'&&Number.isFinite(state.load)?`DSP ${(state.load*100).toFixed(0)}%`:'DSP —';refs.loadText.title=state.load===null?'DSP timing is unavailable in this browser AudioWorklet.':'Processing time as a fraction of the audio block budget.';
  if(state.playing){const beat=state.frame/state.sampleRate*patch.transport.bpm/60,bar=Math.floor(beat/patch.transport.beatsPerBar)+1,within=Math.floor(beat%patch.transport.beatsPerBar)+1;refs.position.textContent=`${String(bar).padStart(3,'0')} : ${String(within).padStart(2,'0')}`;updatePlayhead(beat);}
}
function clearPlayheads(){lastPlayhead=-1;for(const cell of refs.inspector.querySelectorAll('.step-cell.playhead'))cell.classList.remove('playhead');}
function updatePlayhead(beat){
  const grid=refs.inspector.querySelector('.step-grid');if(!grid)return;
  const sequence=patch.nodes.find(node=>node.id===grid.dataset.node),connection=patch.connections.find(c=>c.to.node===sequence?.id&&c.to.port==='clock'),clock=patch.nodes.find(node=>node.id===connection?.from.node);
  if(clock?.type!=='clock'||sequence.params.direction==='random'||clock.params.swing>0||state.tempoEdited){if(lastPlayhead!==-1)clearPlayheads();return;}
  const length=sequence.params.pattern.length,index=Math.floor(Math.max(0,beat-(clock.params.phase||0))*clock.params.division);
  let step=index%length;if(sequence.params.direction==='reverse')step=length-1-step;else if(sequence.params.direction==='pendulum'){const pos=index%Math.max(1,2*length-2);step=pos<length?pos:2*length-2-pos;}
  if(lastPlayhead===step)return;lastPlayhead=step;for(const cell of grid.children)cell.classList.toggle('playhead',Number(cell.dataset.step)===step);
}

try{initialize();}catch(error){console.error(error);root.replaceChildren(el('div',{class:'boot-screen'},el('span',{class:'boot-mark'},'P/B'),el('h1',{},'The workspace could not start.'),el('p',{},error.message),el('p',{},'Launch the application with npm start and open its localhost address.')));}
