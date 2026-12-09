// Runs the working app against a temporary database, queue and file root on separate ports.
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {mkdir,rm,open} from 'node:fs/promises';
import {config as dotenv} from 'dotenv';
dotenv({quiet:true});
const tag=randomBytes(4).toString('hex'),database=`forge_browser_${tag}_test`,folder=resolve('.local/browser-'+tag);
await mkdir(folder,{recursive:true,mode:0o700});
const db=new URL(process.env.DATABASE_URL);db.pathname='/'+database;
const redis=new URL(process.env.REDIS_URL);redis.pathname='/2';
const env={...process.env,DATABASE_URL:db.toString(),TEST_DATABASE_URL:db.toString(),REDIS_URL:redis.toString(),TEST_REDIS_URL:redis.toString(),WORKSPACE_STORAGE_ROOT:folder,APP_URL:'http://localhost:4400',TEST_APP_URL:'http://localhost:4400',API_PORT:'4401',API_URL:'http://127.0.0.1:4401',WORKFLOW_QUEUE:'forge-browser-'+tag};
const docker=(...args)=>{const r=spawnSync('docker',['compose','exec','-T','postgres',...args],{stdio:'inherit'});if(r.status)throw new Error('Temporary browser database operation failed.');};
const children=[],logs=[];let status=1,created=false;
function run(program,args,options={}){const r=spawnSync(program,args,{env,stdio:'inherit',...options});if(r.status)throw new Error('Check failed: '+args[0]);}
async function start(name,args,options={}){const log=await open(resolve('.local',`rework-${name}.log`),'w',0o600);logs.push(log);const child=spawn(process.execPath,args,{env,stdio:['ignore',log.fd,log.fd],...options});children.push(child);}
async function wait(url){const deadline=Date.now()+60_000;while(Date.now()<deadline){try{if((await fetch(url)).ok)return;}catch{}await new Promise(r=>setTimeout(r,250));}throw new Error('Test service did not become ready: '+url);}
try {
 docker('sh','-c',`createdb -U "$POSTGRES_USER" ${database}`);created=true;
 run(process.execPath,['apps/backend/node_modules/prisma/build/index.js','migrate','deploy','--schema','apps/backend/prisma/schema.prisma']);
 await start('api',['apps/backend/dist/main.js']);await wait('http://127.0.0.1:4401/api/v1/system/bootstrap');
 await start('worker',['apps/backend/dist/worker.js']);
 await start('web',['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','4400'],{cwd:resolve('apps/web')});await wait('http://127.0.0.1:4400/login');
 const test=spawnSync(process.execPath,['node_modules/@playwright/test/cli.js','test'],{env,stdio:'inherit'});status=test.status??1;
}finally{
 for(const child of children)child.kill('SIGTERM');
 await Promise.all(children.map(child=>new Promise(r=>{if(child.exitCode!==null||child.signalCode!==null)r();else child.once('exit',r);})));
 for(const log of logs)await log.close();
 if(created)docker('sh','-c',`dropdb --force -U "$POSTGRES_USER" ${database}`);
 await rm(folder,{recursive:true,force:true});
}
process.exitCode=status;
