/**
 * Isolated FIT research Worker.
 * This module is deliberately NOT the production Worker entrypoint.
 *
 * The production createWorker implementation includes sync, backfill, RPE
 * mutation and a scheduled handler. This wrapper exposes NONE of them.
 * Only status and the two authenticated, read-only FIT research routes
 * are available. The exported object has no scheduled() method.
 */
import {Decoder, Stream} from '@garmin/fitsdk';
import {createWorker} from '../index.mjs';

const research = createWorker(fetch, {Decoder, Stream});
const ROUTES = new Map([
  ['/status', 'GET'],
  ['/research/fit-segments', 'GET'],
  ['/research/fit-metrics-verify', 'POST'],
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedMethod = ROUTES.get(url.pathname);
    if (!allowedMethod || (request.method !== allowedMethod &&
        !(request.method === 'OPTIONS' && url.pathname !== '/status'))) {
      return new Response(JSON.stringify({error:'Not found'}), {
        status:404,
        headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
      });
    }
    // Authentication, Origin checks, D1 existence check and feature flags
    // are enforced by the existing research handler.
    return research.fetch(request, env);
  }
};
