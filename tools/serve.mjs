import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const args=process.argv.slice(2),value=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback;
const root=resolve(fileURLToPath(new URL('../',import.meta.url)),value('--dir','.'));
const port=Number(value('--port',process.env.PORT||'4173')),host=value('--host','127.0.0.1');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.wav':'audio/wav','.md':'text/plain; charset=utf-8'};
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port.');
const server=createServer(async(req,res)=>{
  try {
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const relative=pathname==='/'?'index.html':pathname.slice(1),path=resolve(root,relative);
    const allowed=['index.html','style.css','manifest.webmanifest','favicon.svg'].includes(relative)||['src/','assets/'].some(prefix=>relative.startsWith(prefix));
    if(!allowed||!path.startsWith(root+sep)||relative.split('/').some(part=>part.startsWith('.'))){res.writeHead(404);res.end('Not found');return;}
    const info=await stat(path);if(!info.isFile())throw new Error('Not a file');
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Content-Length':info.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'"});
    res.end(req.method==='HEAD'?undefined:await readFile(path));
  }catch{res.writeHead(404);res.end('Not found');}
});
server.on('error',error=>{console.error(`PATCHBAY server: ${error.message}`);process.exitCode=1;});
server.listen(port,host,()=>console.log(`PATCHBAY → http://${host}:${port}\nServing ${root}\nCtrl+C to stop.`));
