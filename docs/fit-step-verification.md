# FIT-verifiering av träningssteg

Körplanen gäller den korrigerade proben i PR #18. Testfönstret för en tillfällig Worker-driftsättning kräver separat godkännande. Använd aldrig ett testresultat från den tidigare proben som belägg för stegkoppling. Den räknade Lap-fält 19, medeleffekt, i stället för fält 71, träningsstegsindex.

## Förberedelser

1. Kontrollera PR-commit, godkänd testsvit och aktuell produktions-Worker. Ta och provåterläs en ny privat D1-kopia. Kontrollera att samma intervallpass och långpass finns som unika Garmin-ID:n i bundna D1.
2. Generera lokal Wrangler-konfiguration med `node worker/prepare-cloud.mjs` utan `--deploy`. Bevara befintliga Secrets, D1, halvtimmes-Cron och `AI_ANALYSIS_ENABLED=false`. Sätt `GARMIN_DETAIL_PROBE_ENABLED=false` och `FIT_PROBE_ENABLED=true` i den Git-ignorerade konfigurationen. Kör dry-run och driftsätt direkt med Wrangler.
3. Läs anslutningskoden från befintlig lokal Nyckelhanterare till processmiljön `VINTERPULS_ACCESS_TOKEN` utan att skriva ut den. Håll de två verifierade Garmin-ID:na i lokal miljö som `FIT_INTERVAL_ID` och `FIT_LONG_RUN_ID`. Lägg inga värden i repot.

## Testfönster

- Kör `node scripts/verify-fit-window.mjs smoke`. Ett ogiltigt ID måste ge HTTP 400. Bekräfta att den aktiverade Worker-versionen får 100 % av trafiken innan passprovet.
- Kör `node scripts/verify-fit-window.mjs passes`. Klienten upprepar 400-kontrollen och väntar fyra sekunder mellan passen. Den visar bara HTTP-status och aggregerad datatäckning. Vid åtkomstfel, 429 eller oväntad rapport avslutas mätningen.
- Återställ uttryckligen `FIT_PROBE_ENABLED=false` och driftsätt med Wrangler även om provet misslyckas. Kör `node scripts/verify-fit-window.mjs closed` med giltig anslutningskod. Kräv HTTP 404 och 100 % trafik på den avstängda versionen. Kontrollera ordinarie endpoints, Secrets, D1, Cron och att AI är avstängd. Jämför aktivitetsfält och RPE mot förkontrollen.

## Bedömning

- För intervallpasset ska varv med unikt stegindex kunna redovisas separat som arbete, vila, uppvärmning eller nedjogg. Jämför antalet klassificerade varv och ordningen i Garmin Connect med det faktiska träningsupplägget. Klienten rapporterar endast antal. Enbart antal räcker inte för att verifiera gränser eller ordning.
- För långpasset ska ett varv utan verifierbar koppling till träningssteg ligga i `unknown`. Kontrollera att samma behandling gäller saknade, dubbla eller motstridiga steg.
- Redovisa tillgänglig puls och fart per varv, samt hur många varv som har både distans och timertid. Kontrollera eventuella avkodade värden och intervallgränser separat innan de får ligga till grund för Passanalys.
- Vid otillräcklig täckning behåll Passanalys på passummeringar och beskriv vad som saknas. Ingen FIT-fil, aktivitetsidentitet eller rå tidsserie sparas eller publiceras. PR #18 ligger kvar som utkast.
