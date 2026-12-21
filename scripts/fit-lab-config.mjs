/**
 * Generate an isolated Cloudflare research Worker configuration.
 * Never reuses the production Worker name, scheduled sync or write routes.
 * This module performs no Cloudflare writes.
 */
import {readFileSync, mkdirSync, writeFileSync, chmodSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const LAB_NAME='vinterpuls-fit-research';
export const PROD_NAME='vinterpuls-garmin';
export const DATABASE_NAME='vinterpuls-training';
export const LAB_CONFIG=resolve(root,'worker/.wrangler/fit-research-lab.jsonc');

export function makeLabConfig(base,databaseId){
  if(base?.name!==PROD_NAME||base.main!=='index.mjs')
    throw Error('Avbryter: fel originalkonfiguration. Produktionen får inte påverkas.');
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId))
    throw Error('Avbryter: ogiltigt D1 UUID.');
  if(base.d1_databases?.length||base.kv_namespaces?.length||
     base.r2_buckets?.length||base.services?.length)
    throw Error('Avbryter: oväntade bindningar i originalkonfigurationen.');
  return {
    name:LAB_NAME,
    main:'../research/isolated-entry.mjs',
    compatibility_date:base.compatibility_date,
    workers_dev:true,
    preview_urls:false,
    keep_vars:true,
    vars:{
      ALLOWED_ORIGIN:'https://gangermark.github.io',
      AI_ANALYSIS_ENABLED:'false',
      FIT_PROBE_ENABLED:'false',
      GARMIN_DETAIL_PROBE_ENABLED:'false',
      FIT_SEGMENT_PROBE_ENABLED:'true',
      FIT_METRIC_VALIDATION_ENABLED:'true'
    },
    d1_databases:[{
      binding:'DB',database_name:DATABASE_NAME,database_id:databaseId
    }],
    // Empty list explicitly removes any old crons from ONLY this lab Worker.
    triggers:{crons:[]},
    observability:{enabled:false}
  };
}

export function writeLabConfig(config){
  if(config?.name!==LAB_NAME||config?.main!=='../research/isolated-entry.mjs'||
     config?.triggers?.crons?.length!==0||config?.vars?.AI_ANALYSIS_ENABLED!=='false')
    throw Error('Avbryter: osäker forskningskonfiguration.');
  mkdirSync(dirname(LAB_CONFIG),{recursive:true});
  writeFileSync(LAB_CONFIG,JSON.stringify(config,null,2)+'\n',{mode:0o600});
  chmodSync(LAB_CONFIG,0o600);
  return LAB_CONFIG;
}

export function readBaseConfig(){
  return JSON.parse(readFileSync(resolve(root,'worker/wrangler.jsonc'),'utf8'));
}
