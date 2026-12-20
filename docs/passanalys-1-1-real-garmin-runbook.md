# Passanalys 1.1 – säker plan för verkliga Garmin-pass
Datum: 2026-12-17. **Planeringsunderlag, ej utförd driftsättning eller Garmin-körning.**

## Status och verifierad grund

- PR #18: två verkliga Garmin-originalfiler kunde hämtas till Workers minne
  med read-only GET: intervallpass 12 Lap/3 362 Record/5 WorkoutStep,
  långpass 15 Lap/5 861 Record/0 WorkoutStep.
- Originalproben hade en felaktig fälttolkning: Lap 19 är `avg_power`,
  medan 71 är `wkt_step_index`. Den korrigerade proben i PR #18
  har **inte** verifierats på samma verkliga filer igen.
- PR #19: `@garmin/fitsdk@21.223.0` installerad isolerat i GitHub Actions
  och riktig SDK Encoder/Decoder, ZIP-inläsning, CRC och klassificering
  verifierade med enbart syntetiska FIT. Inga verkliga Garmin-värden
  har ännu analyserats med denna SDK.
- Ordinarie testsuite och build: godkända. Källkod, CI och status i
  https://github.com/gangermark/vinterpuls/pull/19 .

## Varför en ny verifiering behövs

Det är ännu inte visat om FIT-filerna innehåller verkliga `wktStepIndex`
som kan kopplas till `WorkoutStep.messageIndex`. Om dessa fält saknas
kan den korrekta tolkningen av arbets-/vilointervall **inte garanteras**.
Vanliga varv med intensity=`active` får inte räknas som intervallarbete.
Långpasset kan analyseras för varvdata, men ska inte påhittas som
strukturerad intervallträning.

## Föreslagen server-side-integrering – kräver nytt godkännande

1. Fortsätt enbart i en separat forskningsbranch. Versionera SDK
   `21.223.0` i en isolerad Worker-build (med låst dependency),
   inte i ordinarie PWA-bundle. Kontrollera Workers-kompatibilitet,
   minnesanvändning och `wrangler deploy --dry-run` innan någon driftsättning.
2. Skapa **enbart i forskningskod** en read-only GET
   `/research/fit-segments?activityId=...` med en *ny* explicit
   default-off flagga `FIT_SEGMENT_PROBE_ENABLED`. Lägg inte till
   någon aktiv route i nuvarande Worker förrän separat godkännande.
3. Återanvänd nuvarande Bearer-autentisering, konstanttidsjämförelse
   och Origin-skydd från `worker/index.mjs`, samt D1 SELECT som
   kontrollerar att Garmin-ID finns i arkivet. Acceptera enbart
   `^[1-9]\\d{0,24}$` och exakt **ett** ID per begäran.
4. Använd endast existerande GARMIN_API_KEY som Cloudflare Secret,
   Garmin Personal API och befintlig in-memory GET:
   `/download-service/files/activity/{activityId}`. Kopiera aldrig
   Secrets eller FIT till lokal dator, GitHub eller loggar.
   Begränsa ZIP till 8 MiB och uppackad FIT till 16 MiB, verifiera
   integritet via officiell SDK och avbryt vid fel.
5. Anropa `analyseGarminFitZipWithSdk` och därefter
   `researchCoverageOnly`. Forskningssvaret får **enbart**
   innehålla anonymiserade antal och kanaltäckning:
   antal varv, datapunkter, träningssteg, faktiskt steglänkade varv,
   uppvärmning/arbete/vila/nedjogg/oklassificerade samt boolesk
   indikator för oklassificerat. Inga namngivna aktiviteter,
   ID, tidsstämplar, exakta tempo-/pulsserier, GPS, FIT-byte,
   personliga mätvärden eller tokens i svaret eller loggarna.
6. Inga D1 INSERT/UPDATE/DELETE, ingen ändring av RPE, historik,
   Cron, träningsprogram, AI-funktion eller PWA.

## Säker testordning vid eventuellt framtida uttryckligt godkännande

1. Dokumentera tillståndet före test: Worker-version, driftflaggor,
   Secrets (endast förekomst – aldrig värden), D1-radantal och
   RPE-täckning, Cron och att AI är av. Ta verifierad D1-backup
   innan **någon** tillfällig deployment.
2. Testa syntetiskt utan riktiga uppgifter: disabled -> HTTP 404,
   saknad/fel Bearer -> 401, fel Origin -> 403, ogiltig ID-sträng -> 400,
   okänt men giltigt ID i D1 -> 404, D1-read-only och anonym output.
3. Om godkänt: deploya endast tillfälligt från granskad forskningsbranch,
   aktivera flaggan explicit, kontrollera negativt smoke-test först.
   Kör ett bekräftat intervallpass och ett bekräftat långpass med
   Garmin-ID som verifieras i D1 genom read-only SELECT. Inget ID
   ska publiceras i issue/PR eller någon testrapport.
4. Rapportera **endast anonymiserade antal** och verifiera om
   arbets-/vilovarv faktiskt har korrekt `wktStepIndex`.
   Om index saknas: rapportera oklassificerat; spekulera inte utifrån fart.
   Separat manuell jämförelse med Garmin Connect behövs innan slutsatser.
5. Återställ flaggan till `false` **explicit** (inte bara ta bort
   variabeln p.g.a. Wrangler `keep_vars`), deploya tillbaka och
   kontrollera HTTP 404 även med giltig Bearer.
6. Bekräfta att /status, /activities, /history, /analytics, /rpe/probe
   fungerar, D1-radantal och RPE är oförändrade, Cron och Secrets
   finns kvar, AI är av och trafiken nått slutversionen.
   Vid fel: avbryt och återställ före fortsatt analys.

## Leveransvillkor före integration i Vinterpuls

- Verkliga FIT-varv/dekodade skalade värden jämförda med Garmin Connect.
- Korrekt, uttrycklig klassificeringskälla per varv; okända kvarstår okända.
- Separat hantering av autolaps, upprepade träningssteg,
  avbrott/pauser och fartförändringar inom Lap.
- D1-migrationer och lagringspolicy får inte introduceras utan eget beslut.
- Framtida PWA får först då visa data och användarspecifik återkoppling.
  Ingen automatisk AI-coach eller pulsdriftsdiagnos ingår i denna fas.

**Nuvarande beslut:** Ingen merge, ingen Worker-deployment,
ingen manuell export av FIT/TCX och inga ändringar i träning eller träningsdata.


## Läget efter godkännande 18 december 2026

Användaren har uttryckligen godkänt en **tillfällig testdriftsättning** för
verifiering med ett intervallpass och ett långpass. Godkännandet innebär
inte att en driftsättning faktiskt har skett. GitHub-anslutningen i denna
session saknar Cloudflare-inloggning/Wrangler och åtkomst för säker
D1-backup, driftkontroll eller återställning. Därför **gjordes ingen
driftsättning eller Garmin-livehämtning här**. Implementering och tester
sker fortsatt enbart i PR #19.

Följande är nu faktiskt implementerat i forskningsgrenen:
- `worker/index.mjs`: skyddad GET `/research/fit-segments` med befintlig
  Bearer/Origin-kontroll, D1 SELECT och separat default-off flagga.
  Vanliga produktions-entrypointen `index.mjs` injicerar **ingen** SDK och
  exponerar därför inte den nya rutten ens om flaggan sätts.
- `worker/research/entry.mjs`: alternativ research-entrypoint som
  injicerar den pinnade officiella SDK:n, enbart vid **tillfällig** deploy.
- `worker/research/package.json`: `@garmin/fitsdk@21.223.0`.
- `worker/passanalys-fit-research.mjs`: rapporterar enbart antal och
  kanaltäckning; inga individvärden/varvserier/GPS.
- `scripts/test-passanalys-fit-route.mjs`: skyddstester för autentisering,
  flagga, validering, D1-read-only och anonymitet.
- `worker/wrangler.research-ci.jsonc` och forsknings-CI: bygg/test i
  `--dry-run` utan Cloudflare-token, utan deployment.

För nästa lokala Codex-körning i redan autentiserad miljö:
1. Checkout `research/passanalys-1-1-fit-sdk-segments` och verifiera
   att PR #19:s senaste commit har grön CI.
2. Gör och verifiera D1-backup med befintlig Wrangler-inloggning.
   Inventera Worker-version/rollbackplan, databasens aktivitet/RPE,
   befintliga vars, Secrets (endast namn/förekomst), Cron och AI-off.
   Stoppa om denna säkerhetsgrind inte kan verifieras.
3. Installera SDK separat: `npm install --prefix worker/research
   --ignore-scripts --no-audit --no-fund --package-lock=false`.
4. Generera vanlig lokal Wrangler-config med `node worker/prepare-cloud.mjs`
   **utan --deploy**. Kontrollera D1-ID. Behåll kopia av den giltiga
   ursprungliga konfigurationen i en säker git-ignorerad lokal fil.
5. Ändra endast den **tillfälliga kopian** av Wrangler-konfigurationen:
   `main: "research/entry.mjs"`, `FIT_SEGMENT_PROBE_ENABLED: "true"`,
   `AI_ANALYSIS_ENABLED:"false"`; bevara original namn/Secret-bindningar,
   databas, origin, och Cron. Gör Wrangler dry-run. Utför deploy bara om
   alla säkerhetsgrindar passerar.
6. Med giltig befintlig Bearer: kontrollera ogiltigt activityId ger 400,
   giltigt men okänt ID ger 404, därefter två bekräftade D1-ID (ett
   intervallpass, ett långpass). Testa **endast** read-only GET. Publicera
   inga ID eller Bearer i PR/dokumentation/terminal-loggar.
7. Läs enbart anonymiserat: downloadHttpStatus, antal laps/records/steps,
   antal steglänkade varv, antal warmup/work/recovery/cooldown/unknown och
   datakanaltäckning. Om antalet stegkopplingar är noll klassificeras
   inte intervaller automatiskt. Jämför manuellt med Garmin Connect
   utan att publicera personliga tids-/positionsdata.
8. I `finally`/vid alla fel: återställ den tidigare driftversionen,
   original `main:"index.mjs"` och
   `FIT_SEGMENT_PROBE_ENABLED:"false"` **explicit**.
   `keep_vars:true` innebär att borttagning av variabeln inte räcker.
   Verifiera 404 med giltig Bearer, samtliga ordinarie endpoints,
   D1/RPE, Cron, Secrets (närvaro) och fortsatt AI-off.
   Vid fel: avbryt och säkra återställning före fler tester.

Tillfälligt godkännande får **aldrig** tolkas som godkännande att mergea
PR #19 eller att permanent lägga till en research-rutt i produktion.


## Verklig FIT-verifiering 18 december 2026 (anonymiserat)

En användarstyrd, tillfällig Cloudflare-driftsättning verifierades med den
ursprungliga Worker-versionen på 100 % av ordinarie trafik och forskningsversionen
på 0 %. Anropen styrdes uttryckligen via versions-header. Ingen FIT-fil sparades,
inga aktivitets-ID, personvärden eller tokens publicerades, och ingen merge skedde.

- Strukturerat intervallpass: Garmin HTTP 200, FIT SDK HTTP 200,
  **12 Lap / 3 362 Record / 5 WorkoutStep / 12 stegkopplade Lap**.
  Forskningsprojektionen gav 3 uppvärmning, 4 arbete, 4 vila, 1 nedjogg,
  0 okända. Puls/fart/kadens/distans i alla 3 362 Record; effekt 3 360.
  Detta är verifierad teknisk stegkoppling, inte ännu manuellt
  kvalitetskontrollerad varvklassificering mot Garmin Connect.
- Ostrukturerat långpass: Garmin HTTP 200, FIT SDK HTTP 200,
  **15 Lap / 5 861 Record / 0 WorkoutStep / 0 stegkopplade Lap**.
  Gamla forskningsversionen klassade felaktigt samtliga 15 Lap som arbete.
  Detta strider mot kravet att inte påhitta arbetsintervaller utan evidens.
  Puls/fart/kadens/distans i samtliga 5 861 Record; effekt 5 860.
- Efter testet bekräftades att ursprunglig version ensam hanterade 100 %
  av trafiken igen. Ingen uppdatering av main eller Vinterpuls PWA.

### Korrigering i forskningsgrenen

Lap-intensitet `active` eller `interval` ensam får inte längre bevisa
ett arbetsintervall. `arbete` kräver identifierat WorkoutStep med explicit
`wktStepIndex` och `messageIndex`. Lap-only `rest`, `warmup` och
`cooldown` kan fortsatt användas som explicit phase-bevis; okända kvarstår
okända. Syntetiska regressionstester täcker 15 auto-laps markerade
`interval` utan träningssteg samt officiell FIT SDK med samma fält.

### Omtest med korrigerad forskningsversion 20 december 2026

**Korrigeringen verifierad mot samma två verkliga Garmin-pass.**
Den nya forskningsversionen `9522383c-909d-46b7-9705-e5a649d1bd91`
laddades upp utan aktivering och testades med versionsstyrd 100/0-driftsättning;
ordinarie Worker hade 100 % av den vanliga trafiken.

- Säkerhetskontroll för syntaktiskt giltigt men okänt ID: HTTP 404.
- Intervallpasset: HTTP 200, FIT-hämtning HTTP 200, 12 Lap,
  3 362 Record, 5 WorkoutStep, **12/12 stegkopplingar**; 3 uppvärmning,
  4 arbete, 4 vila, 1 nedjogg, 0 okända. Oförändrad klassificering.
- Långpasset: HTTP 200, FIT-hämtning HTTP 200, 15 Lap,
  5 861 Record, 0 WorkoutStep, **0 stegkopplingar**; 0 uppvärmning,
  **0 arbete**, 0 vila, 0 nedjogg, **15 okända**.
  Den tidigare falska klassificeringen av 15 intervallarbetsvarv är åtgärdad.
- Kanaltäckningen är oförändrad: alla Record i båda passen har puls, fart,
  kadens och distans, medan effekt saknas i 2 respektive 1 mätpunkter.
- Efter omtestet visade Wrangler en lyckad återställning och status med
  **enbart ordinarie version `a50a2fa1-9f1f-4f34-97ac-54aa4ee199b6`
  på 100 % trafik**. D1-antal efter omtestet är ännu inte återkontrollerat;
  senast före omtestet: 97 aktiviteter, 81 med RPE.

**Kvarstår före integration:** jämför varv och träningsfaser mot Garmin Connect,
utvärdera auto-laps/avbrott/upprepade träningssteg, verifiera representativa
segmentvärden (tempo/puls) med korrekt timerbas och bekräfta oförändrad D1,
Cron, Secrets-närvaro och avstängda analys-/probe-flaggor i ordinarie Worker.
Ingen merge, permanent forskningsrutt eller AI-aktivering är godkänd.


### Manuell kontroll mot Garmin Connect: strukturerat intervallpass

Användaren jämförde efter FIT-omtestet Garmins intervall-/varvvy med
forskningssvarets aggregerade klassificering. Garmin Connect visade:

- Uppvärmning: Lap 1–3 (3 varv).
- Arbete: Lap 4, 6, 8, 10 (4 gånger 4 minuter).
- Återhämtning: Lap 5, 7, 9, 11 (4 gånger 3 minuter).
- Nedjogg: Lap 12 (1 varv).

Detta **matchar exakt** antal och faser i FIT SDK-probens resultat
3/4/4/1 och 12/12 varv med stegkoppling. Jämförelsen bekräftar
segmentindelningen för just detta pass. Exakta individuella Garmin-värden,
aktivitetens identifierare och skärmbilden lagras inte i repo eller PR.

**Ännu inte verifierat:** de faktiska tempo-/puls-/effektsiffror som
FIT-algoritmen beräknar per varv, skillnader mellan Garmin Connect GAP och
vanligt medeltempo, pauser, autolaps i andra pass och representativitet
utöver de två testade aktiviteterna.


### Numerisk kontroll utan råvärden i svar (forskningskod)

En separat, **default-off** endpoint för kontrollerad numerisk verifiering
är utvecklad i samma forskningsbranch: `POST /research/fit-metrics-verify`.
Den är **inte driftsatt** och finns inte i ordinarie Worker. Förutsätter:

- Alternativ forsknings-entrypoint med officiell Garmin FIT SDK, samt
  separat variabel `FIT_METRIC_VALIDATION_ENABLED="true"`.
- Befintlig konstanttidsjämförelse av Bearer, rätt Origin, D1-SELECT för
  känt activityId, exakt ett numeriskt ID, JSON-POST med liten body.
- Referenser för arbetspass skickas i POST-body, **inte URL**:
  `{"intervals":[{"paceSecondsPerKm":300,"averageHeartRate":150,"timerSeconds":240}]}`
  (syntetiskt exempel). Enbart 1–20 intervaller godtas.
- Worker laddar original-FIT i minnet och matchar i ordning de arbetsvarv
  som har **verifierad FIT WorkoutStep-koppling**. Vid fel antal eller
  otillräcklig koppling: `status: "not_verifiable"`.
- Returvärde är **bara avrundade avvikelser per intervall** i
  sekunder/km, bpm och tid samt om respektive värde ligger inom tolerans.
  Ingen absolut Garmin- eller FIT-mätning, GPS, timestamp, FIT, aktivitetens
  namn, ID eller referensvärde returneras eller loggas av vår kod.
- Förhandsbestämda jämförelsetoleranser: ±3 s/km, ±1 bpm, ±1,5 s.
  Detta är tekniska verifieringsgränser, inte löpcoachningsmål.
  Garmin Connect **medeltempo** används som facit, **inte GAP**.
- Ingen D1-mutation, ingen AI, ingen PWA- eller main-ändring.
  Testet måste stängas genom att endast ordinarie Worker-version
  återställs till 100 %, och avslutande drift-/D1-kontroller.

**Status:** implementerad endast i forskningsgren, syntetiska tester i CI.
Inget live-test mot numeriska Garmin-värden genomfört ännu. Efter grön CI
krävs verifierad backup och ny inaktiv version med isolerad
flagga innan användaren kan genomföra ett tillfälligt 100/0-test.
Referensvärden, ID och token får inte checkas in eller klistras i PR.
