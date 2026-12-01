/** Optional product acceptance. Install Playwright separately; no runtime dependency. */
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const args=process.argv.slice(2),option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const browserName=option('--browser','chromium'),url=option('--url','http://127.0.0.1:4173/');
const output=option('--out',`renders/browser-${browserName}.json`),directory=dirname(resolve(output));
const playwright=await import(process.env.PATCHBAY_PLAYWRIGHT_MODULE?pathToFileURL(process.env.PATCHBAY_PLAYWRIGHT_MODULE).href:'playwright');
const report={generated:new Date().toISOString(),browser:browserName,url,checks:[],pageErrors:[],consoleErrors:[],screenshots:[]};
await mkdir(directory,{recursive:true});
let browser,page;
async function check(name,run){const started=Date.now();try{const details=await run();report.checks.push({name,pass:true,elapsedMs:Date.now()-started,details:details??null});console.log(`PASS ${name}`);}catch(error){report.checks.push({name,pass:false,error:error.message});throw error;}}
async function snapshot(name){const path=resolve(directory,`${browserName}-${name}.png`);await page.screenshot({path,fullPage:true});report.screenshots.push(path.split('/').pop());}
async function add(type){await page.locator('#add-module-button').click();await page.locator('dialog [data-module-type="'+type+'"]').click();return page.evaluate(()=>window.PATCHBAY.getPatch().nodes.at(-1).id);}
async function port(node,port,direction){return page.locator(`.node-card .port[data-node="${node}"][data-port="${port}"][data-direction="${direction}"]`);}
async function connect(from,fromPort,to,toPort){await(await port(from,fromPort,'out')).click();await(await port(to,toPort,'in')).click();}
async function moveNode(id,dx,dy){const box=await page.locator(`.node-card[data-id="${id}"] .node-header`).boundingBox();assert.ok(box);await page.mouse.move(box.x+30,box.y+15);await page.mouse.down();await page.mouse.move(box.x+30+dx,box.y+15+dy,{steps:10});await page.mouse.up();}
async function clickCable(id){
  const point=await page.locator(`.cable-hit[data-cable-id="${id}"]`).evaluate(path=>{
    const length=path.getTotalLength(),matrix=path.getScreenCTM();if(!matrix)return null;
    for(const fraction of [.5,.4,.6,.3,.7,.2,.8,.1,.9,.05,.95]){
      const local=path.getPointAtLength(length*fraction),x=matrix.a*local.x+matrix.c*local.y+matrix.e,y=matrix.b*local.x+matrix.d*local.y+matrix.f;
      if(document.elementFromPoint(x,y)===path)return{x,y};
    }
    return null;
  });
  assert.ok(point,`Cable ${id} has no visible clickable stroke`);await page.mouse.click(point.x,point.y);
}
try {
  if(!['chromium','firefox'].includes(browserName))throw new Error('Choose chromium or firefox.');
  browser=await playwright[browserName].launch({headless:true,...(process.env.PATCHBAY_BROWSER_EXECUTABLE?{executablePath:process.env.PATCHBAY_BROWSER_EXECUTABLE}:{}),...(browserName==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:{firefoxUserPrefs:{'media.autoplay.default':0}})});
  report.browserVersion=browser.version();
  const context=await browser.newContext({viewport:{width:1920,height:1080},acceptDownloads:true});
  page=await context.newPage();page.on('pageerror',error=>report.pageErrors.push(error.message));page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text());});
  await page.goto(url,{waitUntil:'networkidle'});await page.waitForFunction(()=>Boolean(window.PATCHBAY));
  await check('Welcome graph and 20-patch library',async()=>{assert.equal(await page.locator('#patch-title').innerText(),'Glasshouse');assert.equal(await page.locator('[data-patch-id]').count(),20);assert.equal(await page.locator('.node-card').count(),8);assert.equal(await page.evaluate(()=>window.PATCHBAY.validate().ok),true);await snapshot('welcome-1920');});
  await check('Desktop layout at 1440 pixels',async()=>{await page.setViewportSize({width:1440,height:1000});await page.getByRole('button',{name:'Fit graph',exact:true}).click();const geometry=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,workspace:document.querySelector('#graph-workspace').getBoundingClientRect().width}));assert.equal(geometry.overflow,false);assert.ok(geometry.workspace>500);await snapshot('welcome-1440');return geometry;});
  await check('AudioWorklet transport starts and reports rendered frames',async()=>{await page.locator('#play-button').click();await page.waitForFunction(()=>window.PATCHBAY.getState().playing&&window.PATCHBAY.getState().frame>2048,{},{timeout:15000});await snapshot('playing');return page.evaluate(()=>window.PATCHBAY.getState());});
  await check('Live macro edit and undo',async()=>{const initial=await page.evaluate(()=>window.PATCHBAY.getPatch().macros[0].value);const macro=page.getByLabel('Bloom performance macro');await macro.focus();await macro.press('End');await macro.press('Tab');assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().macros[0].value),1);await page.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().macros[0].value),initial);await page.locator('#stop-button').click();await page.waitForFunction(()=>!window.PATCHBAY.getState().playing);});
  await check('Focused buttons and sockets keep native Space behavior',async()=>{
    const help=page.getByRole('button',{name:'Help',exact:true});await help.focus();await help.press('Space');await page.locator('dialog[open]').waitFor();assert.equal(await page.evaluate(()=>window.PATCHBAY.getState().playing),false);await page.getByRole('button',{name:'Close dialog',exact:true}).click();
    const output=await port('clock','out','out');await output.focus();await output.press('Space');assert.equal(await page.locator('#graph-workspace').evaluate(element=>element.classList.contains('connecting')),true);assert.equal(await page.evaluate(()=>window.PATCHBAY.getState().playing),false);await output.press('Escape');assert.equal(await page.locator('#graph-workspace').evaluate(element=>element.classList.contains('connecting')),false);
  });
  await check('Every factory loads as a healthy editable graph',async()=>{const ids=await page.locator('[data-patch-id]').evaluateAll(elements=>elements.map(e=>e.dataset.patchId));for(const id of ids){await page.locator(`[data-patch-id="${id}"]`).click();assert.equal(await page.evaluate(()=>window.PATCHBAY.validate().ok),true,id);if(id==='clockwork-orchard')await snapshot('clockwork-orchard');}return {loaded:ids.length};});
  await check('Create a patch, add nodes and connect typed audio/control cables',async()=>{await page.getByRole('button',{name:'New',exact:true}).click();await page.getByRole('button',{name:/Blank canvas/}).click();const osc=await add('oscillator');await moveNode(osc,-210,-95);const lfo=await add('lfo');await moveNode(lfo,-210,200);await page.getByRole('button',{name:'Fit graph',exact:true}).click();
    await connect(osc,'out','output','in');await connect(lfo,'out',osc,'$frequency');const p=await page.evaluate(()=>window.PATCHBAY.getPatch());assert.equal(p.nodes.length,3);assert.equal(p.connections.length,2);assert.equal(await page.evaluate(()=>window.PATCHBAY.validate().ok),true);await snapshot('custom-patch');return {modules:p.nodes.length,cables:p.connections.length};});
  await check('Typed cable disconnect, undo and redo',async()=>{const route=await page.evaluate(()=>window.PATCHBAY.getPatch().connections[0].id);await clickCable(route);await page.getByRole('button',{name:'Disconnect',exact:true}).click();assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().connections.length),1);await page.getByRole('button',{name:'Undo',exact:true}).click();assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().connections.length),2);await page.getByRole('button',{name:'Redo',exact:true}).click();assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().connections.length),1);await page.getByRole('button',{name:'Undo',exact:true}).click();});
  let savedFile;
  await check('Save JSON and import round trip',async()=>{const before=await page.evaluate(()=>window.PATCHBAY.getPatch());const wait=page.waitForEvent('download');await page.locator('#save-button').click();const download=await wait;savedFile=resolve(directory,'roundtrip.patch.json');await download.saveAs(savedFile);const saved=JSON.parse(await readFile(savedFile,'utf8'));assert.deepEqual(saved.nodes,before.nodes);assert.deepEqual(saved.connections,before.connections);await page.locator('[data-patch-id="rust-circuit"]').click();await page.locator('#patch-file-input').setInputFiles(savedFile);await page.waitForFunction(()=>window.PATCHBAY.getPatch().metadata.id==='untitled');assert.deepEqual(await page.evaluate(()=>window.PATCHBAY.getPatch().nodes),before.nodes);});
  await check('Malformed import is explained and preserves the instrument',async()=>{const before=await page.evaluate(()=>window.PATCHBAY.getPatch().metadata.id);await page.locator('#patch-file-input').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{not-json')});await page.waitForFunction(()=>document.querySelector('.toast')?.textContent.includes('Could not open patch'));assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().metadata.id),before);});
  await check('Sequencer grid edits musical structure',async()=>{await page.locator('[data-patch-id="rust-circuit"]').click();await page.locator('.node-card[data-id="sequence"] .node-header').click();const input=page.locator('.step-grid input').first();await input.fill('5');await input.press('Tab');assert.equal(await page.evaluate(()=>window.PATCHBAY.getPatch().nodes.find(n=>n.id==='sequence').params.pattern[0]),5);await snapshot('sequencer');});
  await check('Browser worker renders a downloadable stereo WAV',async()=>{await page.locator('#render-button').click();await page.getByLabel('Render duration in seconds').fill('1');const wait=page.waitForEvent('download',{timeout:30000});await page.locator('#run-render-button').click();const download=await wait;const path=resolve(directory,'ui-render.wav');await download.saveAs(path);const bytes=await readFile(path);assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.readUInt32LE(24),48000);assert.equal(bytes.readUInt16LE(22),2);assert.equal(bytes.length,192044);await snapshot('render');await page.getByRole('button',{name:'Close dialog',exact:true}).click();return {bytes:bytes.length,filename:download.suggestedFilename()};});
  await check('Autosave restores graph, seed and edited sequence',async()=>{await page.waitForTimeout(500);const before=await page.evaluate(()=>window.PATCHBAY.getPatch());await page.reload({waitUntil:'networkidle'});await page.waitForFunction(()=>Boolean(window.PATCHBAY));const after=await page.evaluate(()=>window.PATCHBAY.getPatch());assert.deepEqual(after.nodes,before.nodes);assert.equal(after.seed,before.seed);assert.equal(after.transport.bpm,before.transport.bpm);});
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);report.pass=true;
}catch(error){
  report.pass=false;report.error=error.message;console.error(error);
  if(page){
    report.failureState=await page.evaluate(()=>({instrument:window.PATCHBAY?.getState?.()??null,title:document.querySelector('#patch-title')?.textContent??null,status:document.querySelector('.status-message')?.textContent??null,toast:document.querySelector('.toast')?.textContent??null,playButton:document.querySelector('#play-button')?.textContent??null,secureContext:window.isSecureContext,readyState:document.readyState})).catch(error=>({unavailable:error.message}));
    await snapshot('failure').catch(()=>{});
  }
  process.exitCode=1;
}
finally{await browser?.close();await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(`${report.pass?'PASS':'FAIL'} browser product acceptance → ${output}`);}
