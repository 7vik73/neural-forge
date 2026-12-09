// Owns an isolated database only. Never applies development migrations to the live installation.
import {config as dotenv} from 'dotenv';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
dotenv({quiet:true});
const name=`forge_rework_${randomBytes(4).toString('hex')}_test`;
const url=new URL(process.env.DATABASE_URL);url.pathname='/'+name;
const redis=new URL(process.env.REDIS_URL);redis.pathname='/1';
const env={...process.env,DATABASE_URL:url.toString(),TEST_DATABASE_URL:url.toString(),REDIS_URL:redis.toString(),TEST_REDIS_URL:redis.toString()};
const docker=(command)=>{const r=spawnSync('docker',['compose','exec','-T','postgres','sh','-c',command],{stdio:'inherit'});if(r.status)throw new Error('Test database operation failed.');};
let status=1;
try{
 docker(`createdb -U "$POSTGRES_USER" ${name}`);
 const migrate=spawnSync(process.execPath,['apps/backend/node_modules/prisma/build/index.js','migrate','deploy','--schema','apps/backend/prisma/schema.prisma'],{env,stdio:'inherit'});if(migrate.status)throw new Error('Test migrations failed.');
 const test=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run','--config','vitest.integration.config.ts'],{env,stdio:'inherit'});status=test.status||0;
}finally{docker(`dropdb --force -U "$POSTGRES_USER" ${name}`);}
process.exitCode=status;
