import {el, icon, svgElement} from './dom.js';
import {getDefinition} from '../engine/registry.js';
import {clamp, compatible, portDomain, paramToUnit, unitToParam, formatValue, humanize, fitView, zoomAround} from './model.js';

export const DOMAIN_COLORS = {audio:'#c4dc94', control:'#bca7e5', event:'#e6b67e', trigger:'#80c8bd'};

export class GraphEditor {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.patch = {nodes:[], connections:[]};
    this.selection = new Set();
    this.selectedCable = null;
    this.view = {x:60,y:60,zoom:0.8};
    this.nodeElements = new Map();
    this.world = el('div', {class:'graph-world'});
    this.svg = svgElement('svg', {class:'graph-cables', width:1, height:1, 'aria-hidden':'true'});
    this.cables = svgElement('g');
    this.draftPath = svgElement('path', {class:'cable-draft', fill:'none'});
    this.svg.append(this.cables, this.draftPath);
    this.nodeLayer = el('div', {class:'graph-nodes'});
    this.world.append(this.svg, this.nodeLayer);
    this.marquee = el('div', {class:'selection-box', hidden:true});
    this.container.append(this.world, this.marquee);
    this.container.addEventListener('pointerdown', event => this.backgroundDown(event));
    this.container.addEventListener('wheel', event => this.wheel(event), {passive:false});
    this.container.addEventListener('contextmenu', event => {
      if (event.target.closest('input,select,textarea')) return;
      event.preventDefault(); this.callbacks.onAddRequest?.(this.toWorld(event.clientX, event.clientY));
    });
    this.container.addEventListener('dblclick', event => {
      if (!event.target.closest('.node-card,.graph-tools,.cable-hit')) this.callbacks.onAddRequest?.(this.toWorld(event.clientX, event.clientY));
    });
    document.addEventListener('pointermove', event => this.pointerMove(event));
    document.addEventListener('pointerup', event => this.pointerUp(event));
    document.addEventListener('pointercancel', () => {
      if(this.drag?.type==='nodes'&&this.drag.moved)this.callbacks.onMoveEnd?.();
      if(this.drag?.type==='pan')this.callbacks.onView?.({...this.view});
      this.drag=null;this.cancelConnection();this.marquee.hidden=true;this.container.classList.remove('panning');
    });
    new ResizeObserver(() => { this.drawCables(); }).observe(container);
    this.applyView();
  }

  setPatch(patch, selection = this.selection, selectedCable = null, {restoreView = false} = {}) {
    this.cancelConnection();
    this.patch = patch;
    this.selection = new Set(selection);
    this.selectedCable = selectedCable;
    if (restoreView && patch.view) this.view = {...patch.view};
    this.nodeElements.clear();
    this.nodeLayer.replaceChildren(...patch.nodes.map(node => this.createNode(node)));
    this.applyView();
    this.drawCables();
    requestAnimationFrame(() => this.drawCables());
  }

  createNode(node) {
    const definition = getDefinition(node.type);
    if (!definition) return el('div', {class:'node-card missing'}, `Unknown module: ${node.type}`);
    const domains = Object.values(definition.outputs || {});
    const domain = domains.includes('audio') ? 'audio' : domains.includes('event') ? 'event' : domains.includes('trigger') ? 'trigger' : 'control';
    const card = el('article', {class:`node-card ${this.selection.has(node.id) ? 'selected' : ''}`, dataset:{id:node.id, type:node.type, domain}, style:{left:`${node.x}px`,top:`${node.y}px`, '--node-color':DOMAIN_COLORS[domain]}, 'aria-label':`${definition.name} module`, tabIndex:0});
    card.addEventListener('pointerdown', event => {
      if (event.target.closest('input,button,select,textarea,.port')) return;
      if (event.button !== 0) return;
      event.stopPropagation();
      if (this.draft) { const draft={...this.draft}; this.select(new Set([node.id])); this.beginConnection(draft); return; }
      let next = new Set(this.selection);
      if (event.shiftKey) { if (next.has(node.id)) next.delete(node.id); else next.add(node.id); }
      else if (!next.has(node.id)) next = new Set([node.id]);
      this.select(next);
      if (!next.has(node.id)) return;
      this.drag = {type:'nodes', x:event.clientX, y:event.clientY, moved:false, positions:this.patch.nodes.filter(item => next.has(item.id)).map(item => ({id:item.id,x:item.x,y:item.y}))};
    });
    card.addEventListener('keydown', event => {
      if (event.target !== card) return;
      if (event.key === 'Enter') {this.select(new Set([node.id])); this.callbacks.onFocusInspector?.();}
    });
    const header = el('div', {class:'node-header'}, el('span', {class:'node-symbol'}, icon(node.type === 'output' ? 'volume' : domain === 'audio' ? 'wave' : domain === 'trigger' ? 'clock' : domain === 'event' ? 'grid' : 'sliders',16)), el('span', {class:'node-name'}, definition.name), el('span', {class:'node-activity', 'aria-hidden':'true'}));
    const subtitle = el('div', {class:'node-category'}, definition.category || humanize(domain));
    const ports = el('div', {class:'node-ports'});
    const inputs = el('div', {class:'ports inputs'});
    const outputs = el('div', {class:'ports outputs'});
    for (const [name,type] of Object.entries(definition.inputs || {})) inputs.append(this.createPort(node, name, type, 'in'));
    for (const [name,type] of Object.entries(definition.outputs || {})) outputs.append(this.createPort(node, name, type, 'out'));
    ports.append(inputs,outputs);
    card.append(header,subtitle,ports);
    const previewParams = Object.entries(definition.params || {}).filter(([,descriptor]) => typeof descriptor.default === 'number' || descriptor.type === 'enum').slice(0,2);
    if (previewParams.length) {
      const controls = el('div', {class:'node-controls'});
      for (const [name,descriptor] of previewParams) controls.append(this.createMiniParam(node,name,descriptor));
      card.append(controls);
    }
    const connectedModulations = this.patch.connections.filter(c => c.to.node === node.id && c.to.port.startsWith('$')).map(c => c.to.port.slice(1));
    const available = Object.entries(definition.params || {}).filter(([,descriptor]) => typeof descriptor.default === 'number' && descriptor.modulatable !== false).map(([name]) => name);
    const modNames = [...new Set([...available.slice(0,2), ...connectedModulations])];
    if (modNames.length) {
      const modulation = el('div', {class:'node-modulation'});
      for (const name of modNames) modulation.append(this.createPort(node,`$${name}`,'control','in',true));
      card.append(modulation);
    }
    this.nodeElements.set(node.id, card);
    return card;
  }

  createPort(node, name, domain, direction, compact = false) {
    const endpoint = el('button', {type:'button', class:`port ${direction} domain-${domain} ${compact ? 'compact' : ''}`, dataset:{node:node.id,port:name,direction,domain}, title:`${humanize(name)} · ${name.startsWith('$') ? 'parameter modulation' : domain} ${direction === 'out' ? 'output' : 'input'}`, 'aria-label':`${node.id} ${name} ${direction === 'out' ? 'output' : 'input'}`, style:{'--port-color':DOMAIN_COLORS[domain]}});
    const dot = el('span', {class:'port-dot', 'aria-hidden':'true'});
    const label = el('span', {class:'port-label'}, name.startsWith('$') ? humanize(name) : name);
    if (direction === 'out') endpoint.append(label,dot); else endpoint.append(dot,label);
    endpoint.addEventListener('pointerdown', event => {
      event.preventDefault(); event.stopPropagation();
      this.portDown({node:node.id,port:name,direction,domain},event);
    });
    endpoint.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.portDown({node:node.id,port:name,direction,domain},null);
    });
    return endpoint;
  }

  createMiniParam(node,name,descriptor) {
    const value = node.params?.[name] ?? descriptor.default;
    const row = el('div', {class:'mini-param', dataset:{param:name}});
    const caption = el('div', {class:'mini-param-caption'}, el('span',{},humanize(name)), el('span',{class:'mini-value'},formatValue(value,descriptor)));
    if (typeof descriptor.default === 'number') {
      const slider = el('input', {type:'range',min:0,max:1000,step:1,value:paramToUnit(value,descriptor)*1000,'aria-label':`${getDefinition(node.type).name} ${humanize(name)}`,title:humanize(name)});
      slider.addEventListener('pointerdown', event => {event.stopPropagation();this.callbacks.onEditStart?.(`Change ${name}`);});
      slider.addEventListener('keydown', event => {if (event.key.startsWith('Arrow') || ['Home','End','PageUp','PageDown'].includes(event.key)) this.callbacks.onEditStart?.(`Change ${name}`);});
      slider.addEventListener('input', () => {const next=unitToParam(Number(slider.value)/1000,descriptor); caption.lastChild.textContent=formatValue(next,descriptor);this.callbacks.onParam?.(node.id,name,next);});
      slider.addEventListener('change',()=>this.callbacks.onEditEnd?.());
      row.append(caption,slider);
    } else {
      const select = el('select', {'aria-label':`${getDefinition(node.type).name} ${humanize(name)}`}, ...descriptor.values.map(option=>el('option',{value:option,selected:option===value},humanize(String(option)))));
      select.addEventListener('change',()=>{this.callbacks.onEditStart?.(`Change ${name}`);this.callbacks.onParam?.(node.id,name,select.value);this.callbacks.onEditEnd?.();});
      row.append(el('label',{},humanize(name)),select);
    }
    return row;
  }

  updateParam(nodeId,name,value) {
    const card=this.nodeElements.get(nodeId); if(!card)return;
    const row=[...card.querySelectorAll('.mini-param')].find(item=>item.dataset.param===name); if(!row)return;
    const node=this.patch.nodes.find(item=>item.id===nodeId), descriptor=getDefinition(node.type).params[name];
    const display=row.querySelector('.mini-value');if(display)display.textContent=formatValue(value,descriptor);
    const input=row.querySelector('input'); if(input && document.activeElement!==input)input.value=paramToUnit(value,descriptor)*1000;
    const select=row.querySelector('select');if(select && document.activeElement!==select)select.value=value;
  }

  select(selection, cable = null) {
    this.selection = new Set(selection);this.selectedCable=cable;
    for(const [id,element] of this.nodeElements)element.classList.toggle('selected',this.selection.has(id));
    this.drawCables();this.callbacks.onSelect?.(new Set(selection),cable);
  }

  backgroundDown(event) {
    if(event.target.closest('.node-card,.graph-tools,.workspace-button,.cable-hit,input,button'))return;
    if(event.button!==0 && event.button!==1)return;
    event.preventDefault();
    if(this.draft){this.cancelConnection();return;}
    if(event.shiftKey && event.button===0){
      const rect=this.container.getBoundingClientRect();this.drag={type:'marquee',x:event.clientX,y:event.clientY,left:rect.left,top:rect.top,previous:new Set(this.selection)};this.marquee.hidden=false;
    }else{this.drag={type:'pan',x:event.clientX,y:event.clientY,view:{...this.view},moved:false};this.container.classList.add('panning');}
  }

  pointerMove(event) {
    if(this.draft){
      this.draft.cursor=this.toWorld(event.clientX,event.clientY);
      if(event.buttons && this.draft.start && Math.hypot(event.clientX-this.draft.start.x,event.clientY-this.draft.start.y)>5)this.draft.dragged=true;
      this.drawDraft();
    }
    if(!this.drag)return;
    const dx=event.clientX-this.drag.x,dy=event.clientY-this.drag.y;
    if(this.drag.type==='pan'){
      if(Math.hypot(dx,dy)>3)this.drag.moved=true;
      this.view={...this.view,x:this.drag.view.x+dx,y:this.drag.view.y+dy};this.applyView();
    }else if(this.drag.type==='nodes'){
      if(!this.drag.moved && Math.hypot(dx,dy)>3){this.callbacks.onMoveStart?.();this.drag.moved=true;}
      if(!this.drag.moved)return;
      for(const position of this.drag.positions){
        const node=this.patch.nodes.find(item=>item.id===position.id);if(!node)continue;
        node.x=position.x+dx/this.view.zoom;node.y=position.y+dy/this.view.zoom;
        const card=this.nodeElements.get(node.id);card.style.left=`${node.x}px`;card.style.top=`${node.y}px`;
      }
      this.drawCables();
    }else if(this.drag.type==='marquee'){
      const x=Math.min(this.drag.x,event.clientX),y=Math.min(this.drag.y,event.clientY),width=Math.abs(dx),height=Math.abs(dy);
      Object.assign(this.marquee.style,{left:`${x-this.drag.left}px`,top:`${y-this.drag.top}px`,width:`${width}px`,height:`${height}px`});
      const selected=new Set(this.drag.previous);
      for(const [id,card]of this.nodeElements){const rect=card.getBoundingClientRect();if(rect.left<x+width&&rect.right>x&&rect.top<y+height&&rect.bottom>y)selected.add(id);}
      this.select(selected);
    }
  }

  pointerUp(event) {
    if(this.draft){
      const port=document.elementFromPoint(event.clientX,event.clientY)?.closest?.('.port')||event.target.closest?.('.port');
      if(port && port.dataset.direction!==this.draft.direction){this.finishConnection(port.dataset);}
      else if(this.draft.dragged)this.cancelConnection();
    }
    if(!this.drag)return;
    if(this.drag.type==='nodes'&&this.drag.moved)this.callbacks.onMoveEnd?.();
    if(this.drag.type==='pan'){if(!this.drag.moved)this.select(new Set());this.callbacks.onView?.({...this.view});}
    this.marquee.hidden=true;this.drag=null;this.container.classList.remove('panning');
  }

  portDown(port,event) {
    if(this.draft && this.draft.direction!==port.direction){this.finishConnection(port);return;}
    this.beginConnection(port,event ? {x:event.clientX,y:event.clientY}:null);
  }

  beginConnection(port,start=null) {
    this.cancelConnection();
    const node=this.patch.nodes.find(item=>item.id===port.node);
    if(!node)return;
    const domain=port.domain||portDomain(getDefinition(node.type),port.port,port.direction);
    this.draft={...port,domain,start,dragged:false,cursor:this.portPosition(port.node,port.port,port.direction)};
    this.container.classList.add('connecting');
    for(const endpoint of document.querySelectorAll('.port')){
      if(endpoint.dataset.direction===port.direction)continue;
      const from=port.direction==='out'?domain:endpoint.dataset.domain;
      const to=port.direction==='out'?endpoint.dataset.domain:domain;
      const parameter=port.direction==='out'?endpoint.dataset.port.startsWith('$'):port.port.startsWith('$');
      endpoint.classList.toggle('compatible',compatible(from,to,parameter));
      endpoint.classList.toggle('incompatible',!compatible(from,to,parameter));
    }
    this.drawDraft();this.callbacks.onConnectionHint?.(port.direction==='out'?'Choose a highlighted input. Escape cancels.':'Choose a compatible output. Escape cancels.');
  }

  finishConnection(target) {
    if(!this.draft)return;
    const source=this.draft.direction==='out'?this.draft:target;
    const destination=this.draft.direction==='out'?target:this.draft;
    this.cancelConnection();
    this.callbacks.onConnect?.({node:source.node,port:source.port},{node:destination.node,port:destination.port});
  }

  cancelConnection() {
    this.draft=null;this.draftPath.setAttribute('d','');this.container.classList.remove('connecting');
    for(const endpoint of document.querySelectorAll('.port.compatible,.port.incompatible'))endpoint.classList.remove('compatible','incompatible');
    this.callbacks.onConnectionHint?.(null);
  }

  toWorld(clientX,clientY) {const rect=this.container.getBoundingClientRect();return{x:(clientX-rect.left-this.view.x)/this.view.zoom,y:(clientY-rect.top-this.view.y)/this.view.zoom};}
  center() {const rect=this.container.getBoundingClientRect();return this.toWorld(rect.left+rect.width/2,rect.top+rect.height/2);}
  portPosition(nodeId,name,direction) {
    const card=this.nodeElements.get(nodeId);if(!card)return{x:0,y:0};
    const port=[...card.querySelectorAll('.port')].find(item=>item.dataset.port===name&&item.dataset.direction===direction);
    const dot=port?.querySelector('.port-dot');
    if(dot){const rect=dot.getBoundingClientRect();return this.toWorld(rect.left+rect.width/2,rect.top+rect.height/2);}
    const node=this.patch.nodes.find(item=>item.id===nodeId);
    return{x:node.x+(direction==='out'?card.offsetWidth:0),y:node.y+card.offsetHeight-15};
  }
  path(from,to) {const bend=Math.max(45,Math.min(230,Math.abs(to.x-from.x)*0.48));return`M ${from.x} ${from.y} C ${from.x+bend} ${from.y}, ${to.x-bend} ${to.y}, ${to.x} ${to.y}`;}

  drawCables() {
    const elements=[];
    for(const cable of this.patch.connections){
      const source=this.patch.nodes.find(node=>node.id===cable.from.node);const definition=source&&getDefinition(source.type);if(!definition)continue;
      const from=this.portPosition(cable.from.node,cable.from.port,'out'),to=this.portPosition(cable.to.node,cable.to.port,'in');
      const domain=definition.outputs[cable.from.port],d=this.path(from,to);
      const focused=this.selection.has(cable.from.node)||this.selection.has(cable.to.node)||cable.id===this.selectedCable;
      const path=svgElement('path',{d,fill:'none',stroke:DOMAIN_COLORS[domain]||'#aaa',class:`cable ${focused?'focused':''} ${this.selection.size&&!focused?'dimmed':''} ${cable.to.port.startsWith('$')?'modulated':''}`, 'data-cable-id':cable.id});
      const hit=svgElement('path',{d,fill:'none',stroke:'transparent','stroke-width':14,class:'cable-hit','data-cable-id':cable.id});
      hit.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();this.select(new Set(),cable.id);});
      const title=svgElement('title');title.textContent=`${cable.from.node}.${cable.from.port} → ${cable.to.node}.${cable.to.port}`;hit.append(title);
      elements.push(path,hit);
    }
    this.cables.replaceChildren(...elements);this.drawDraft();
  }

  drawDraft() {
    if(!this.draft)return;
    const fixed=this.portPosition(this.draft.node,this.draft.port,this.draft.direction),cursor=this.draft.cursor||fixed;
    this.draftPath.setAttribute('d',this.draft.direction==='out'?this.path(fixed,cursor):this.path(cursor,fixed));this.draftPath.setAttribute('stroke',DOMAIN_COLORS[this.draft.domain]||'#ddd');
  }
  applyView() {
    this.world.style.transform=`translate(${this.view.x}px,${this.view.y}px) scale(${this.view.zoom})`;
    this.container.style.backgroundSize=`${24*this.view.zoom}px ${24*this.view.zoom}px`;
    this.container.style.backgroundPosition=`${this.view.x}px ${this.view.y}px`;
    this.callbacks.onZoom?.(this.view.zoom);
  }
  wheel(event) {
    if(event.target.closest('input,select,textarea'))return;
    event.preventDefault();
    const rect=this.container.getBoundingClientRect();
    if(event.ctrlKey||event.metaKey){this.view=zoomAround(this.view,this.view.zoom*Math.exp(-event.deltaY*0.007),{x:event.clientX-rect.left,y:event.clientY-rect.top});}
    else{this.view.x-=event.deltaX;this.view.y-=event.deltaY;}
    this.applyView();this.callbacks.onView?.({...this.view});
  }
  zoom(factor) {this.view=zoomAround(this.view,this.view.zoom*factor,{x:this.container.clientWidth/2,y:this.container.clientHeight/2});this.applyView();this.callbacks.onView?.({...this.view});}
  fit() {
    if(!this.patch.nodes.length){this.view={x:60,y:60,zoom:1};this.applyView();return;}
    let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
    for(const node of this.patch.nodes){const card=this.nodeElements.get(node.id);x=Math.min(x,node.x);y=Math.min(y,node.y);right=Math.max(right,node.x+(card?.offsetWidth||184));bottom=Math.max(bottom,node.y+(card?.offsetHeight||180));}
    this.view=fitView({x,y,width:right-x,height:bottom-y},this.container.clientWidth,this.container.clientHeight,55);this.applyView();this.drawCables();this.callbacks.onView?.({...this.view});
  }
}
