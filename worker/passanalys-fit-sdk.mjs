/**
 * Isolated FIT research adapter. Requires official @garmin/fitsdk at execution.
 * Not referenced by the active Cloudflare Worker. Do not log decoded messages.
 */
import { analyseDecodedFit } from './passanalys-fit-core.mjs';

const MAX_FIT = 16 * 1024 * 1024;

/** sdk may be injected by a test runner; production callers load SDK explicitly. */
export function analyseFitBytesWithSdk(bytes, sdk) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 14 || bytes.byteLength > MAX_FIT)
    throw new RangeError('FIT-filen överskrider tillåten storlek eller saknas');
  if (!sdk?.Stream || !sdk?.Decoder) throw new TypeError('Officiell FIT SDK krävs');
  // Passing a copied, exact-sized array avoids decoding any underlying buffer data.
  const exact = Uint8Array.from(bytes);
  const stream = sdk.Stream.fromByteArray(exact);
  const decoder = new sdk.Decoder(stream);
  if (!decoder.isFIT() || !decoder.checkIntegrity()) throw new Error('FIT-integriteten kunde inte verifieras');
  const {messages, errors} = decoder.read({
    applyScaleAndOffset:true, convertDateTimesToDates:true,
    convertTypesToStrings:true, legacyArrayMode:false,
    includeUnknownData:false, decodeMemoGlobs:false,
  });
  if (errors?.length || !messages) throw new Error('FIT-avkodningen misslyckades');
  return analyseDecodedFit(messages);
}

/** Accepts an in-memory Garmin ZIP; never persists a FIT file. */
export async function analyseGarminFitZipWithSdk(zipBytes, sdk) {
  const { extractFitFromZip } = await import('./fit-coverage.mjs');
  const fit = await extractFitFromZip(zipBytes);
  return analyseFitBytesWithSdk(fit, sdk);
}
