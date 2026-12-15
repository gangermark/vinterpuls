# Garmin-molnhistorik för Vinterpuls – installation och aktivering

**Status:** Implementerat i separat feature-gren, INTE automatiskt driftsatt. Nuvarande Garmin-panel och IndexedDB fortsätter fungera utan ändring. Allt i den här guiden förutsätter personligt Garmin Connect-konto och Garmins officiella Personal API.

## Snabbaste vägen: automatisk uppsättning med befintlig Wrangler-inloggning

Om D1-databasen `vinterpuls-training` och dess tre tabeller redan finns, och `GARMIN_API_KEY` samt `APP_ACCESS_TOKEN` är lagrade som Cloudflare Secrets, behövs ingen manuell hantering av UUID.

Kör från Vinterpuls-repots rot i VS Code/Codex på din Mac:

```bash
git switch feature/garmin-cloud-history-analysis
git pull --ff-only
node worker/prepare-cloud.mjs
```

Skriptet hämtar D1-UUID med `wrangler d1 list --json`, skapar en **Git-ignorerad** lokal konfiguration, låter `AI_ANALYSIS_ENABLED=false`, skyddar befintliga vanliga variabler med `keep_vars=true` och kör `wrangler deploy --dry-run` utan publicering. Inga hemliga värden skrivs ut eller kopieras in i kod.

När dry-run-resultatet har granskats kan Workern publiceras med:

```bash
node worker/prepare-cloud.mjs --deploy
```

Den andra kommandoraden kör en ny dry-run först och avbryter vid fel. Den publicerar sedan **samma befintliga Worker** och registrerar cron-schemat var tredje timme. GitHub Pages-frontenden uppdateras inte av detta; den nya analysvyn ligger fortfarande kvar i en separat PR tills den uttryckligen publiceras.

**Säkerhetskontroll:** Om Workern har andra bindningar än dem som syns i `worker/wrangler.jsonc` måste konfigurationen granskas före deployment. Skriptet avbryter om okända bindningar deklareras i baskonfigurationen, men kan inte upptäcka alla eventuella bindningar som bara lagts till via Cloudflare Dashboard. Bevara sådana bindningar i den slutliga Wrangler-konfigurationen innan driftsättning.

## Vad implementationen gör

- Cloudflare Worker hämtar Garmin-aktiviteter med Garmins officiella personliga API.
- En **Cloudflare D1**-databas lagrar löpning/spinning som kompakt sammanfattning, utan GPS-positioner, råa FIT-filer, sömn, HRV eller namn på användaren.
- Schemalagd körning var tredje timme (UTC) med överlappande sju dagar, och Garmin-ID som unik nyckel. Dubbletter kan inte skapas vid upprepade körningar.
- Skyddade HTTP-endpoints med samma **APP_ACCESS_TOKEN** som den gamla Garmin-anslutningen: `GET /history`, `GET /analytics` och `POST /sync`.
- Nuvarande `GET /activities` med senaste 30 dagarnas pass och manuell matchning i appen finns kvar.
- Den nya analysen visar **beskrivande** volym, passantal, snittfart och snittpuls, senaste fyra veckorna jämfört med föregående fyra. Den kan inte beräkna pulsdrift eller löpekonomi utan mer detaljerad data och jämförbara pass.
- Valfri AI-text via OpenAI Responses API, endast efter uttrycklig konfiguration och bara på aggregerade siffror. `store:false` används; kontrollera ändå OpenAI API:s aktuella villkor och behandling av API-data innan du aktiverar.
- Inget av detta importerar automatiskt pass till mobilens IndexedDB. Molnarkivet är separat; inga gamla lokala poster skrivs över.

## 1. Förbered Garmin

1. Kontrollera att din befintliga Personliga Garmin API-nyckel fungerar och notera sista giltighetsdag i [Garmin Connect](https://connect.garmin.com/).
2. Spara nyckeln enbart i Cloudflare Worker-secrets som `GARMIN_API_KEY`; den ska **inte** ligga i GitHub, frontend, CI eller exportfiler.
3. Behåll befintlig `APP_ACCESS_TOKEN` som skyddar appens förfrågningar. Minst 16 slumpmässiga tecken, helst 32 eller fler. Om koden ändras måste du uppdatera anslutningsinställningen på iPhone.
4. Garmin-nyckeln kan ha giltighet 30, 90, 180 eller 365 dagar. Åtkomsttoken är giltig högst 24 timmar; Worker begär själv nya vid behov, men utgången API-nyckel måste bytas manuellt.

## 2. Skapa D1-databas (i din Cloudflare-miljö)

Ställ dig i `worker/` och logga in med Wrangler (Cloudflare-konto som redan har din Worker):

```bash
npx wrangler login
npx wrangler d1 create vinterpuls-training
```

Spara **database_id** som returneras. Kopiera innehållet i `wrangler.cloud.example.jsonc` till `wrangler.jsonc` och ersätt `ERSATT_MED_D1_DATABASE_ID` med det riktiga värdet. Granska `name`, `ALLOWED_ORIGIN` och Worker-miljön först så att du inte råkar skapa en ny oavsiktlig Worker.

Lägg tabellerna i D1:

```bash
npx wrangler d1 execute vinterpuls-training --remote --file=./schema.sql --config wrangler.jsonc
```

Kontrollera sedan att `GARMIN_API_KEY` och `APP_ACCESS_TOKEN` finns i **Worker Secrets**; lägg aldrig in deras värden i konfigurationsfilen. `OPENAI_API_KEY` behövs inte för grundfunktionen.

## 3. Driftsätt Worker och slå på schema

```bash
npx wrangler deploy --config wrangler.jsonc
```

Exempelkonfigurationen innehåller `"triggers": {"crons":["17 */3 * * *"]}`, vilket ger ett schemalagt jobb var tredje timme vid minut 17 (UTC). Ett lagrat Garmin-pass återhämtas vid nästa körning **efter** att det synkroniserats till Garmin Connect; det är inte realtid.

Testa säkert:
- `GET /status` svarar med `historyEnabled: true`, utan persondata.
- Logga in i Vinterpuls och öppna Statistik → **Garmin – molnhistorik och utveckling** → **Visa Garmin-analys**.
- Logga inte API-nycklar, bearer-token, FIT-innehåll eller hela personliga Garmin-svar.
- Om D1 saknas fungerar den gamla Garmin-importen som tidigare, och analysvyn ger ett konfigurationsmeddelande.

## 4. Historisk import, exempel

Det går att hämta äldre Garmin-pass i **upp till 30-dagarsintervall** med det autentiserade `POST /sync`. Verktyget `worker/backfill.mjs` delar automatiskt upp perioden i sådana intervall och stoppar vid fel.

På din egen dator, **utan** att lägga hemligheter i repot:

```bash
export VINTERPULS_WORKER_URL='https://DIN-WORKER.workers.dev'
# Lägg in din befintliga hemliga anslutningskod i miljövariabeln
export VINTERPULS_ACCESS_TOKEN='DIN-PRIVATA-KOD'
node worker/backfill.mjs 2025-01-01 2026-12-15
unset VINTERPULS_ACCESS_TOKEN
```

Sätt helst miljövariabeln interaktivt utan terminalhistorik, eller använd ett lokalt hemlighetshanteringsverktyg. Första importen kan kräva flera körningar och måste respektera Garmins svar/rate limits. Varje aktivitet sparas under sitt Garmin-ID och kan därför läsas igen utan att dupliceras.

## 5. AI-analys – frivillig och avstängd som standard

**Aktivera först efter att du godkänt att aggregerade Garmin-siffror skickas till OpenAI API och accepterat separat API-debitering.** ChatGPT Plus ingår inte automatiskt i OpenAI API-prissättningen.

1. Skapa en separat OpenAI API-nyckel i ditt eget API-projekt.
2. Lägg nyckeln som Cloudflare Secret `OPENAI_API_KEY`.
3. Sätt `OPENAI_MODEL` till ett tillgängligt textmodell-id som du själv väljer och `AI_ANALYSIS_ENABLED=true` i Worker-miljön.
4. Vid framtida schemalagd synkronisering skapas en kort textanalys **om nya aktiviteter hittats**. Den sparas i D1 och visas i statistikvyn efter att du klickat på Visa Garmin-analys.

Data som skickas till OpenAI är fyra-/åttaveckorssummeringar (antal, kilometer, tid, medelpuls etc.), inte Garmin-nycklar, FIT-filer, GPS, namn, sömn eller HRV. Analysen är tolkning, inte ett automatiskt träningsbeslut.

## 6. Begränsningar och nästa etapper

1. **Detaljanalys:** Pulsdrift, stegfrekevens, löpeffekt och exakt intervallutfall kräver aktivitetsdetaljer/tidsserier, normalt nedladdad Garmin FIT-data. Garmin har stöd för aktivitetsnedladdning via Personal API, men detta bör införas separat, helst med skyddad R2-lagring och parsning utan att visa GPS. Ingen avancerad prestationseffekt får påstås på grundval av enbart total distans/medelpuls.
2. **Planmatchning och RPE:** Planen och dina flyttade träningspass finns i PWA:n/IndexedDB. Innan en molnrapport kan säga att ett visst kvalitetspass följde planen måste vi bygga säker, idempotent synk av **planerat pass-ID, datum, upplägg och manuellt RPE** eller fortsätta matcha lokalt. Byt inte pass-ID:n.
3. **Automatisk mobilregistrering:** Nuvarande Garmin-panel kräver granskning och sparande. Molnarkivet ändrar inte den regeln. Automatisk lagring *i D1* är genomförd, automatisk uppdatering av lokala loggar kräver en separat konfliktpolicy och opt-in.
4. **ChatGPT/MCP:** En separat läsbehörig MCP-tjänst för D1 kan byggas senare, med användarautentisering, minsta möjliga behörigheter och kontroll av vilka data som exponeras. Ett ChatGPT-projekt får inte automatiskt åtkomst genom att vi skapar D1.
5. **Säkerhetskopiering och retention:** D1 är ytterligare en datalagring; definiera datalagringstid, export och radering innan du lägger in hela träningshistoriken. Skydda `APP_ACCESS_TOKEN` som ett lösenord; `ALLOWED_ORIGIN`/CORS ersätter inte autentisering.

## Kontroller före release

- `pnpm test` (även cloud-sync-mockar), `pnpm build` och tidigare UI-tester.
- D1-tabellerna skapade i **rätt** Cloudflare-konto.
- `GET /activities` fungerar oförändrat i den befintliga iPhone-appen.
- `GET /history` och `GET /analytics` ger 401 utan korrekt bearer-kod och levererar aldrig GPS/FIT.
- Upprepade cron-körningar skapar inga dubbletter.
- Ingen OpenAI-förfrågan sker när `AI_ANALYSIS_ENABLED=false`.
- Historisk export från IndexedDB görs innan någon framtida sammanfogning av moln- och lokala loggar.
