/**
 * Temporary research-only Cloudflare entrypoint. NEVER use as production default.
 * The ordinary worker/index.mjs remains unchanged as the default Wrangler main.
 * SDK is resolved only from the isolated worker/research package installation.
 */
import {Decoder,Stream} from '@garmin/fitsdk';
import {createWorker} from '../index.mjs';
export default createWorker(fetch,{Decoder,Stream});
