# Passanalys 1.1 – forskningsmodul för riktig FIT-avkodning

## Utgångsläge 17 december 2026

PR #18 verifierade att Garmin returnerar FIT (HTTP 200) för ett intervallpass
(12 Lap, 3 362 Record, 5 WorkoutStep) och ett långpass (15 Lap, 5 861 Record,
0 WorkoutStep). Fälttäckning är inte detsamma som korrekt avkodade värden.
Den korrigerade proben läser Lap.wkt_step_index från fält 71, avg_power
från 19 och varvfart via avg_speed (13) eller enhanced_avg_speed (110).
Det finns ännu inga validerade verkliga mappningar från Lap till WorkoutStep.

## Vad forskningsmodulen gör

- worker/passanalys-fit-sdk.mjs accepterar Garmin-ZIP i minnet via
  analyseGarminFitZipWithSdk(zipBytes, sdk). Den återanvänder befintlig
  ZIP-extraktion i PR #18 och kräver en explicit injicerad officiell
  @garmin/fitsdk vid körning. Det finns ingen automatisk driftkoppling.
- analyseFitBytesWithSdk(bytes, sdk) kräver giltig FIT-signatur, CRC,
  storleksgräns 16 MiB och dekoder utan fel.
- worker/passanalys-fit-core.mjs grupperar varv enligt explicit
  Lap.wktStepIndex till WorkoutStep.messageIndex till intensity om det går
  att verifiera. Ingen matchning görs genom att anta att arrayposition
  motsvarar messageIndex. Saknas kopplingen kan explicit Lap.intensity
  för vila/uppvärmning/nedjogg eller intensity='interval' användas; vanlig
  intensity='active' räcker inte för att bevisa ett arbetsintervall.
  Motstridiga FIT-fält ger oklassificerat varv.
- Varven redovisar distans, aktiv timertid (totalTimerTime), tempo,
  medelpuls, kadens och effekt där dessa finns. Tempo baseras i första
  hand på totalTimerTime / totalDistance, annars enhancedAvgSpeed eller
  avgSpeed. Sammanfattningen visar antal arbeten, vilor och oklassificerade
  varv samt beskrivande variationsmått för arbetstempo.
- Resultatet innehåller endast varvnummer, aggregerade mätvärden, källstatus
  och begränsningar; inga råa record-serier, aktivitetens ID eller namn,
  positioner, koordinater, tidsstämplar eller tokens.

## Körning och verifiering

- Syntetiska tester, utan nätverk eller SDK-installation:
  node scripts/test-passanalys-fit-core.mjs
- GitHub Actions `.github/workflows/verify-fit-sdk-research.yml` installerar
  officiella @garmin/fitsdk **21.223.0** i en tillfällig, separat katalog
  (ingen projektdependency eller låsfil ändras). Den kör den riktiga
  SDK-encodern och decodern på syntetiska FIT- och ZIP-filer med CRC-kontroll.
  Värden för uppvärmning, arbete, vila och nedjogg verifieras.
- Framgångsrik isolerad körning 2026-12-17:
  https://github.com/gangermark/vinterpuls/actions/runs/50098441352
- Hela ordinarie test- och build-sviten på samma commit godkänd:
  https://github.com/gangermark/vinterpuls/actions/runs/50098454217
- Framtida integration kan använda en direkt server-side ZIP-nedladdning
  från Garmin utan att exportera eller spara en fil manuellt.
- Utvärdera endast anonymiserat mot ett bekräftat intervallpass och ett
  långpass: antal varv med giltigt stegindex, identifierade uppvärmnings-,
  arbets-, vilo- och nedjoggsvarv, tillgängliga medelvärden och fel.
- Om steglänkning saknas: rapportera oklassificerad och behåll manuellt
  verifierad mappning som framtida separat steg. Gissa inte från fart,
  puls eller passets planerade struktur.
- Verifiera att varje FIT Lap svarar mot rätt fysisk intervall, inklusive
  autolaps, lap-trigger, pauser och träningsblock med upprepningar.
  Validera FIT-värden mot Garmin Connect före coachesammanfattning.

## Medvetna begränsningar

1. Officiell SDK är inte tillagd i appens bundna dependencies eller
   pnpm-lock.yaml i denna draft, för att hålla produktion, PWA och Worker
   orörda. I ett senare integrationssteg installeras och låses SDK-version
   i separat forsknings-/Worker-build med uppdaterad lockfil och CI-test.
2. Riktig officiell SDK, FIT-kodning/-avkodning, CRC och ZIP är nu testade
   mot **syntetiska** filer i isolerad GitHub Actions-miljö. Verkliga FIT-pass
   och faktisk wktStepIndex-koppling från Garmin är fortfarande **inte**
   verifierade i denna gren.
3. Långpass utan WorkoutStep får varvdata, men ingen påhittad arbets-/
   vilostruktur.
4. Tempovariation är beskrivande och inte automatisk kvalitetsbedömning.
   Ingen pulsdrift, träningsrespons, skadebedömning eller AI-analys härleds.
5. Ingen ändring av Cloudflare Worker-route, D1, Secrets, Cron,
   FIT_PROBE_ENABLED, AI, UI eller träningsprogram. PR #18 och denna
   gren ska vara drafts; ingen merge eller deploy utan separat beslut.

## Förberedelse för verklig Garmin-verifiering (inte utförd)

Se [passanalys-1-1-real-garmin-runbook.md](passanalys-1-1-real-garmin-runbook.md).
Där specificeras en framtida auktoriserad, tillfälligt aktiverad och
skrivskyddad serverside-analys med befintliga Cloudflare Secrets och D1,
utan manuell TCX/FIT-export. Inget sådant test eller Worker-deploy har gjorts.
