# Vinterpuls FIT research lab – Codex-first workflow

## Syfte

Sluta kopiera långa Terminal-kommandon för varje Garmin-test. Låt lokal Codex
sköta kontroller, byggning, säkerhetskopiering och testning i en **separat**
Cloudflare Worker. Ordinarie Vinterpuls ska aldrig få forskningsversioner
eller versionsstyrd testtrafik.

Ingen Cloudflare-driftsättning, databasskrivning eller överföring av secrets
sker bara för att dessa filer läggs till i GitHub.

## Gränser och arkitektur

| Funktion | Ordinarie Worker | Separat forsknings-Worker |
|---|---|---|
| Namn | `vinterpuls-garmin` | `vinterpuls-fit-research` |
| FIT SDK | Ordinarie Worker använder inte SDK-rutten | Ja, isolerad SDK |
| Endpoints | Befintliga app-API:er | GET `/status`, GET `/research/fit-segments`, POST `/research/fit-metrics-verify` |
| Schemaläggning | Befintligt Garmin-Cron | **Inget Cron**, ingen exported `scheduled` |
| Skrivande API:er | Existerande sync/backfill | **Helt blockerade i route-vakten** |
| D1 | Befintlig databas | **Samma D1**, bara SELECT i research-kod |
| Secrets | Befintliga, får inte kopieras ut | Två nya separata Secret-bindningar krävs |

**Viktigt:** D1-bindningen tilldelas inte en tekniskt begränsad läsroll.
Säkerheten mot databasändringar bygger på separat kod, testsuite och
route-whitelist. Skapa separat sanitiserad D1-kopia vid högre skyddskrav.

## Första körningen i lokal Codex (inte manuell Terminal)

Öppna din lokala Codex-miljö för projektet `vinterpuls-fit-test`.
Be agenten att läsa `AGENTS.md` och denna instruktion och arbeta från
branchen `chore/isolated-fit-research-lab`.

Codex ska utan upprepade manuella terminalsteg:

1. Verifiera aktuell branch och synka från GitHub på ett sätt som inte
   skriver över osparade lokala ändringar.
2. Säkerställa att Cloudflare-Wrangler redan är inloggad (befintlig OAuth).
3. Kontrollera produktion, att separat Worker-namn används och D1-UUID.
4. Köra `node scripts/fit-research-lab.mjs check`: **ta en ny privat D1-export
   automatiskt utanför GitHub, verifiera SQLite-integritet och historiktäckning**,
   installera isolerad SDK, köra automatiska säkerhetstester och Wrangler dry-run.
5. Visa resultat och be om ett **uttryckligt** ja innan den separata
   Worker-tjänsten skapas första gången.
6. Om godkänt: `node scripts/fit-research-lab.mjs deploy --approve-research-deploy`.
   Kommandot vägrar använda produktionsnamnet och bygger innan driftsättning.
7. Kontrollera att `vinterpuls-garmin` fortfarande har 100 % av den
   ordinarie trafiken.

**Aldrig** `worker/prepare-cloud.mjs --deploy` och **aldrig** tidigare
`versions deploy` till `vinterpuls-garmin` för research.

## En gång: separata hemligheter

Efter att den nya Workern har skapats behöver du själv ange två värden på
Cloudflares webbplats under **Workers & Pages → vinterpuls-fit-research →
Settings → Variables and Secrets → Add → Secret**:

- `GARMIN_API_KEY`: befintlig giltig Garmin API-nyckel från dess säkra källa.
- `APP_ACCESS_TOKEN`: en separat lång slumpmässig forskningskod (minst
  16 tecken). Dela den inte med ChatGPT, GitHub eller Codex chatt.

Använd Cloudflare-webbgränssnittet för att lägga in värdena.
Cloudflare visar inte det befintliga produktionshemlighetsvärdet, så Codex
kan inte och ska inte försöka exportera det. Om den ursprungliga
GARMIN_API_KEY inte längre kan hämtas från sin säkra källa måste
nyckelhanteringen lösas separat – inget kringgående tillåts.

När nycklarna finns kontrollerar Codex `/status` och att
`configured=true`, och verifierar att förbjudna rutter ger HTTP 404.

## Återkommande test (Codex sköter arbetet)

Referensvärden från Garmin Connect finns enbart lokalt i
`~/vinterpuls-backups/garmin-connect-4x4.json`. Vid testet använder
Codex lokal D1-backup för att hitta rätt aktivitet och kör den
separata testklienten `scripts/research-verify-fit-metrics.py --lab`.
Inget versions-ID, ingen trafiksplittning och ingen rollback krävs.

För att undvika att skriva kod vid varje körning kan en forskningskod
läggas i **macOS Nyckelhanterare/Keychain Access** som generiskt
lösenord med tjänstnamnet `vinterpuls-research-client`. Klienten har
flaggan `--keychain` och hämtar då värdet lokalt, aldrig via GitHub.
Första inmatningen av hemligheten sker på användarens dator.

Avslutningsrapporten ska bara innehålla anonymiserade skillnader:
intervall 1–4, tempoavvikelse (sek/km), pulsavvikelse (bpm),
tidsavvikelse (sek), toleransbedömning. Bekräfta även att produktionen
är oförändrad och D1:s antal aktiviteter/RPE inte minskat.

**Teknisk tolerans:** ±3 sek/km, ±1 bpm, ±1,5 sekunder mot
Garmin Connect *medeltempo* (inte GAP). Det är kontrollgränser,
inte träningsmål.

## Automatisering med GitHub Actions – senare

Push och PR kör automatiska syntetiska tester samt Wrangler dry-run,
utan Cloudflare-token, Garmin Secrets eller produktionstriggers.
En `workflow_dispatch`-knapp för drift kan införas först efter att
separat test-Worker och credential-gränser granskats. Börja med lokala
Codex och Wrangler OAuth. **Inga breda Cloudflare API-tokens ska läggas
i GitHub bara för att slippa Terminal.**

## Stoppvillkor

Avbryt om produktion ser förändrad ut, databasen saknas, andra namn/
bindningar/Cron hittas, SDK-testet misslyckas, forsknings-Workern saknar
separata Secrets eller en FIT-jämförelse inte har uttryckligt verifierade
träningssteg. Ingen automatisk prod-deploy, DB-restore eller merge.
