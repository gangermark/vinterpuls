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
