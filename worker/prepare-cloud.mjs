/**
 * Vinterpuls Cloudflare helper.
 * Reads the D1 database ID using the user's own Wrangler OAuth login.
 * Does not read, print, or store GARMIN_API_KEY or APP_ACCESS_TOKEN.
 *
 * From the repository root:
 *   node worker/prepare-cloud.mjs           # config and dry-run only
 *   node worker/prepare-cloud.mjs --deploy  # config, dry-run, then deploy
 */
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const workdir=dirname(fileURLToPath(import.meta.url));
const configPath=join(workdir,'wrangler.local.jsonc');
const basePath=join(workdir,'wrangler.jsonc');
const databaseName='vinterpuls-training';
const bindingName='DB';

export function parseD1List(text){
 const raw=String(text).trim();
 let databases;
 try{databases=JSON.parse(raw)}
 catch{
  // Some Wrangler versions prepend their own progress text.
  const first=raw.indexOf('[{');
  const last=raw.lastIndexOf('}]');
  if(first<0||last<=first)throw Error('Kunde inte tolka Wrangler D1-listan. Prova npx wrangler d1 list --json.');
  databases=JSON.parse(raw.slice(first,last+2));
 }
 if(!Array.isArray(databases))throw Error('Wrangler returnerade inte en lista med D1-databaser.');
 return databases;
}
export function generateConfig(base,databases){
 if(base?.name!=='vinterpuls-garmin'||base.main!=='index.mjs')throw Error('Fel Worker i konfigurationsfilen. Avbryter för att skydda befintlig tjänst.');
 const matches=databases.filter(d=>d.name===databaseName);
 if(matches.length!==1)throw Error('Hittade inte exakt en D1-databas med namnet '+databaseName+'. Kontrollera Cloudflare-konto och databasen.');
 const id=matches[0].uuid??matches[0].id;
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('D1-databasen saknar ett giltigt UUID. Avbryter.');
 if(base.d1_databases?.length||base.kv_namespaces?.length||base.r2_buckets?.length||base.services?.length)throw Error('Oväntade befintliga bindningar. Granska innan automatisk driftsättning.');
 return {
  ...base,keep_vars:true,
  vars:{...base.vars,AI_ANALYSIS_ENABLED:'false'},
  d1_databases:[{binding:bindingName,database_name:databaseName,database_id:id}],
  triggers:{crons:['17 */3 * * *']},
 };
}
function wrangler(args){
 return execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','wrangler',...args],{cwd:workdir,encoding:'utf8',stdio:['inherit','pipe','inherit'],maxBuffer:5*1024*1024});
}
export function run(){
 const args=process.argv.slice(2);
 if(args.some(a=>a!=='--deploy'))throw Error('Använd utan argument för dry-run, eller --deploy för publicering.');
 const deploy=args.includes('--deploy');
 console.log('Söker efter din befintliga D1-databas i Cloudflare...');
 const list=parseD1List(wrangler(['d1','list','--json']));
 const base=JSON.parse(readFileSync(basePath,'utf8'));
 const config=generateConfig(base,list);
 writeFileSync(configPath,JSON.stringify(config,null,2)+'\n',{mode:0o600});
 console.log('Konfigurationen skapad lokalt: worker/wrangler.local.jsonc (Git-ignorerad).');
 console.log('Worker: '+config.name+' | D1: '+databaseName+' | bindning: '+bindingName);
 console.log('AI_ANALYSIS_ENABLED=false. Befintliga Cloudflare Secrets ändras inte.');
 console.log('Schemalagd Garmin-synk: var tredje timme vid minut 17 (UTC).');
 console.log('Kör Wranglers dry-run utan att publicera...');
 process.stdout.write(wrangler(['deploy','--config','wrangler.local.jsonc','--dry-run']));
 if(!deploy){
  console.log('\nDry-run färdig. Granska resultatet; publicera sedan med: node worker/prepare-cloud.mjs --deploy');
  return;
 }
 console.log('\nDry-run godkänd. Publicerar uppdaterad Worker på ditt befintliga Cloudflare-konto...');
 process.stdout.write(wrangler(['deploy','--config','wrangler.local.jsonc']));
 console.log('\nDeployment-kommando färdigt. Verifiera nu /status och att ditt Garmin-konto kan synkroniseras.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{run()}
 catch(e){console.error('\nAVBRUTET: '+e.message);process.exitCode=1}
}
