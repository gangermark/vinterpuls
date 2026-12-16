# Garmin RPE – verifiering och säker aktivering

**Status: kod i separat PR. Driftsätt inte innan Garmin-detaljfältet har verifierats.**

## Data och begränsningar
- Vinterpuls läser användarens Garmin-registrerade RPE via `GET /activity-service/activity/{id}`.
- Förväntad källa är `summaryDTO.directWorkoutRpe` (Garmins skala 10–100). Värdet omvandlas till RPE 1–10. Saknat/ogiltigt värde sparas som `NULL`, aldrig som noll.
- Inga detaljer om GPS, position, råa FIT-data eller andra Garmin-fält lagras eller returneras. Aktivitetens Garmin-ID används som enda identifierare för uppslag.
- Befintliga träningspass, användarens IndexedDB-logg och manuella RPE-anteckningar påverkas inte.
- Enbart läsning från Garmin: inga PUT/POST-anrop görs mot Garmin.
- Befintlig automatiserad synkning kontrollerar som mest fyra detaljposter per 30-minuterskörning; samma post kontrolleras högst en gång per 24 timmar.
- `/rpe/backfill` kan kontrollera max 10 poster per anrop. Avbryt vid 429 eller återkommande fel.
- AI-analysen förblir avstängd.

## 1. Förbered produktionen (endast efter användarens godkännande)
1. Bekräfta att `main` och den nuvarande Workern fungerar. Rotera inga Secrets.
2. Gör en **ny** säkerhetskopia av D1 och provåterläs den. Kontrollera antal och IDs före migration.
3. Med din befintliga lokala `worker/wrangler.local.jsonc` och rätt Cloudflare-konto: kontrollera om kolumnerna `rpe` och `rpe_checked_at` redan finns:
   `PRAGMA table_info(activities);`
4. Om de saknas: kör migrationen **exakt en gång** på remote D1, från `worker/`:
   `npx wrangler d1 execute vinterpuls-training --remote --config wrangler.local.jsonc --file=./migrations/002_add_rpe.sql`
5. Bekräfta att 94 äldre aktiviteter (eller det senast uppmätta högre antalet) och alla ursprungliga fält fortfarande finns. Övriga tabeller lämnas oförändrade.

Migrationen innehåller två `ALTER TABLE` och är inte automatiskt idempotent. Kör den aldrig om kolumnerna redan finns.

## 2. Driftsätt Worker och verifiera RPE-fältet
1. Kör `pnpm test`, `pnpm build` och `npx wrangler deploy --dry-run --config wrangler.local.jsonc` från `worker/` (enbart Wrangler-anropet görs där).
2. Kontrollera att D1-bindningen, `APP_ACCESS_TOKEN`, `GARMIN_API_KEY`, `ALLOWED_ORIGIN`, `AI_ANALYSIS_ENABLED=false`, loggning och `*/30 * * * *` bevaras.
3. Driftsätt Workern med samma säkra konfiguration.
4. Välj ett **befintligt Garmin-ID från activities** som användaren har gett RPE på i klockan, och testa autentiserat `GET /rpe/probe?activityId=...`. Svaret innehåller bara `available` och `perceivedExertion`. **Logga inte råsvaret från Garmin eller nycklar**.
5. Kontrollera att svaret stämmer med Garmin Connect. Om `available=false` för ett känt RPE-pass: stoppa här, felsök fältnamnet utan att genomföra historisk RPE-backfill.
6. Verifiera även `/status`, `/activities`, `/history`, `/analytics` och en cron-körning. Vid fel: rulla tillbaka Worker-versionen, behåll extra D1-kolumner.

## 3. Historiskt RPE – efter lyckad probe
Skicka autentiserat `POST /rpe/backfill?startDate=2026-01-01&endDate=2026-12-16&limit=10` med användarens befintliga `APP_ACCESS_TOKEN` lokalt från Nyckelhanterare. Upprepa endast med rimlig paus tills `checked=0`; avbryt vid `failed>0` eller 429. Inga Secrets i shell-historik, skärmdumpar eller GitHub.

Kontrollera resultatet i D1:
```sql
SELECT COUNT(*) AS activities, COUNT(rpe) AS with_rpe,
       MIN(rpe) AS min_rpe, MAX(rpe) AS max_rpe
FROM activities;
```
```sql
SELECT activity_date, title, rpe
FROM activities
WHERE rpe IS NOT NULL ORDER BY activity_date DESC LIMIT 10;
```
Bekräfta att RPE-värden verkligen motsvarar Garmins 1–10-skala, samt att dubbletter fortsatt är noll.

## 4. Publicera frontend sist
När Worker, D1 och fysisk telefon är verifierade: sammanfoga RPE-PR med `main` efter användarens godkännande. Analysvyn visar snitt-RPE, antal löppass med uppmätt RPE och individuella RPE-värden från den senaste 28-dagarsperioden. Saknat RPE redovisas tydligt.

**Observera:** Efter ett godkänt kodtest har vi ännu inte visat att verklig Garmin-data för detta konto innehåller `summaryDTO.directWorkoutRpe`. Proben i steg 2 är därför ett obligatoriskt releasevillkor.
