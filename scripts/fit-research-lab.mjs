#!/usr/bin/env node
/**
 * Local Codex runner: one safe command to prepare/verify an isolated research
 * Worker, and one explicit approval-gated command to deploy that Worker.
 * Requires an existing local Wrangler OAuth login, never a GitHub secret.
 *
 * check:  validates D1 and prod, builds/tests lab, DOES NOT DEPLOY
 * deploy: same checks, then deploys ONLY vinterpuls-fit-research
 * status: read-only production and research deployment status
 */
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {LAB_NAME,PROD_NAME,DATABASE_NAME,LAB_CONFIG,makeLabConfig,writeLabConfig,readBaseConfig} from './fit-lab-config.mjs';
import {parseD1List} from '../worker/prepare-cloud.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
function command(bin,args,options={}){
  return execFileSync(bin,args,{
    cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],
    maxBuffer:8*1024*1024,timeout:options.timeout??120000
  }).trim();
}
function wrangler(args){
  return command(process.platform==='win32'?'npx.cmd':'npx',
    ['--yes','wrangler',...args],{timeout:120000});
}
function safePrint(message){process.stdout.write(message+'\n');}

function inspectProduction(){
  const output=wrangler(['deployments','status','--name',PROD_NAME]);
  // One non-split 100% version. No assumption about version IDs.
  const current=output.match(/Version\(s\):\s*\(100%\)\s*([a-f0-9-]{36})/i);
  if(!current||/\(0%\)/.test(output))
    throw Error('Produktionsstatus gick inte att verifiera entydigt; avbryter.');
  safePrint('Produktion: '+PROD_NAME+' (100 %, en version).');
  return current[1];
}

function locateD1(){
  const found=parseD1List(wrangler(['d1','list','--json']))
    .filter(db=>db.name===DATABASE_NAME);
  if(found.length!==1)throw Error('Exakt en D1-databas krävs.');
  return found[0].uuid??found[0].id;
}
function prepare(){
  const before=inspectProduction();
  const config=makeLabConfig(readBaseConfig(),locateD1());
  const file=writeLabConfig(config);
  if(config.name===PROD_NAME||config.triggers.crons.length!==0)
    throw Error('Forskningsarbetet får inte använda produktionsnamn eller Cron.');
  safePrint('Forskningskonfiguration skapad i Git-ignorerad lokal fil.');
  safePrint('Installation av isolerad Garmin FIT SDK...');
  command(process.platform==='win32'?'npm.cmd':'npm',[
    'install','--prefix','worker/research','--ignore-scripts',
    '--no-audit','--no-fund','--package-lock=false'
  ],{timeout:180000});
  safePrint('Kontrollerar testgränser...');
  command('node',['scripts/test-isolated-fit-lab.mjs'],{timeout:30000});
  safePrint('Bygger utan driftsättning...');
  const dry=wrangler(['deploy','--config',file,'--dry-run']);
  if(!dry.includes('dry-run'))throw Error('Wrangler bekräftade inte dry-run.');
  const after=inspectProduction();
  if(before!==after)throw Error('Produktionsversionen har ändrats under kontrollen. Avbryter.');
  safePrint('GODKÄNT: isolerad testmiljö byggd och produktionen oförändrad.');
  return file;
}
function status(){
  inspectProduction();
  try{
    const output=wrangler(['deployments','status','--name',LAB_NAME]);
    const version=output.match(/Version\(s\):\s*\(100%\)\s*([a-f0-9-]{36})/i);
    safePrint('Forsknings-Worker: '+LAB_NAME+(version?' (driftsatt)':' (ej entydigt verifierad)'));
  }catch{
    safePrint('Forsknings-Worker: ännu inte driftsatt eller otillgänglig.');
  }
}
function main(){
  const [action,...args]=process.argv.slice(2);
  if(action==='status'&&args.length===0){status();return;}
  if(action==='check'&&args.length===0){prepare();return;}
  if(action==='deploy'&&args.length===1&&args[0]==='--approve-research-deploy'){
    const file=prepare();
    safePrint('Driftsätter ENDAST '+LAB_NAME+'; rör inte '+PROD_NAME+'.');
    const result=wrangler(['deploy','--config',file,'--yes']);
    // Avoid accidental disclosure of verbose deployment details.
    if(!result.includes('https://')&&!result.includes(LAB_NAME))
      throw Error('Okänt deployment-resultat. Kontrollera status manuellt.');
    safePrint('Forsknings-Worker driftsatt. Kontrollera två Secrets i Cloudflare: GARMIN_API_KEY och APP_ACCESS_TOKEN.');
    status();
    return;
  }
  throw Error('Använd check, status eller deploy --approve-research-deploy; inga andra kommandon stöds.');
}
try{main()}catch(e){
  console.error('STOPP: '+String(e.message).split('\n')[0]);
  process.exitCode=1;
}
