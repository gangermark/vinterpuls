# Passanalys 1.1 – Garmin-dataverifiering (forskningsgren, ej produktionskod)

## Syfte
Avgör vilka detaljer Garmin **faktiskt** tillåter Vinterpuls att läsa för (1) ett strukturerat intervallpass och (2) ett långpass. Kontrollera om Garmin-data räcker för individuell passanalys utan att användaren manuellt exporterar TCX.

**Detta är inte en AI-analys och aktiverar inget AI-anrop.** Ingen ändring ska göras i Vinterpuls produktion, Cloudflare Worker, D1, Secrets, träningsplan eller historik.

## Vad vi vet från koden och offentlig dokumentation
- Vinterpuls Worker läser Garmin-aktiviteters sammanfattningar via Garmin Personal API. RPE hämtas redan från aktivitetens detaljpost.
- Befintliga Passanalys 1.0 jämför helhetssnitt, inte arbete/vila per intervall.
- Garmins **splitSummaries** är aggregerade summeringar och får inte tolkas som individuella intervallvarv.
- Dokumenterade eller community-verifierade detaljvägar att prova: /activity-service/activity/{id}/laps, /splits, /details?maxChartSize=2000&maxPolylineSize=0, /workouts.
- Garmins Personal API-nyckel kan ha andra rättigheter än en vanlig Garmin Connect-session. Ett 404/403 bevisar inte att informationen saknas i Garmin Connect.
- Reservlösning för senare steg: Garmin Personal API har stöd för nedladdning av ursprunglig FIT-fil via /download-service/files/activity/{id}. Det innebär **serverstyrd bearbetning utan manuell TCX-export**, men behöver utvärderas separat och får inte införas utan test och godkännande.

Källor: [Garmin Personal API](https://developer.garmin.com/gc-developer-program/personal/swagger-docs), [API-endpoints i python-garminconnect](https://github.com/cyberjunky/python-garminconnect/blob/master/docs/API_ENDPOINTS.md), [Personal-API-test av FIT/laps](https://github.com/kbsa00/garmin-mcp/blob/main/ENDPOINTS.md).

## Läsbara verifieringssteg i Codex på en säker lokal maskin
1. Verifiera att testsviten går igenom: **pnpm test**.
2. Kontrollera att GARMIN_API_KEY redan finns säkert tillgänglig som miljövariabel för den lokala processen (samma Personal API som befintlig Worker). **Kopiera aldrig in API-nyckeln i chatten, kod, commit, loggar eller ett shell-kommando som sparas i historiken.** Cloudflare Secrets kan inte normalt läsas tillbaka i klartext. Om nyckeln enbart finns i Cloudflare: rapportera blockeringen. Starta inte ny Worker-driftsättning som genväg.
3. Kör **node scripts/garmin-detail-probe.mjs --recent** för automatiskt valda *kandidater* (utifrån namn och längd). Eftersom namn ibland bara är ”Löpning” kan skriptet missa kvalitetspass; resultaten bevisar inte att ett säkert intervallpass valts.
4. Om känt Garmin-ID för ett faktiskt intervallpass och långpass finns via befintlig privat historik, kör istället **node scripts/garmin-detail-probe.mjs --id INTERVALL_ID --id LANGPASS_ID**. Skriptet visar inte ID, titel, datum, platser, GPS-spår, detaljerade pulskurvor, rådata eller Secrets.
5. Dokumentera endast en **anonymiserad sammanfattning** för vardera typen: HTTP-status per läsväg, varvantal och hur många varv som har distans/tid/puls/fart, och om tidsserier för puls, fart, kadens och effekt är tillgängliga. De rena resultatmåtten kan delas tillbaka i PR:n; inga råa svar eller FIT-filer.
6. Om Garmin rapporterar flera varv: fastställ först om dessa är **automatiska kilometer-splits eller faktiska arbets-/vilointervaller**. intensityType=ACTIVE bevisar inte arbetsintervall. Om API:t bara ger kilometersplits är det ett viktigt begränsande fynd.
7. Om detaljvägarna är tomma/404: föreslå **separat säker FIT-parser** i nästa draft-PR, med stöd för Garmin-lap/FIT-record, men implementera inte nu utan dataunderlag och godkännande.

## Beslutskriterier
- **A – fullgod intervallanalys:** Arbets-/vilaintervall går att särskilja, med distans, tider och medelpuls, och verklig träningsstruktur kan länkas till planerad struktur.
- **B – delvis användbar:** tidsserier finns men varv avser bara km; intervallidentifiering kräver ytterligare logik och validering mot plan.
- **C – otillräcklig JSON:** endast hela passets data finns genom tillåten API-nyckel; utvärdera automatiserad server-side FIT-inläsning istället.
- **D – åtkomst blockerad:** key finns inte lokalt eller läsanropen nekas; rapportera utan att ändra behörigheter.

## Säkerhetsvillkor
- Endast GET till Garmin-aktivitetsvägar och POST för Garmin-token enligt nuvarande Personal API.
- Ingen skrivning till GitHub av användardata, inga uppladdningar och ingen D1-migration.
- Ingen aktivering av AI_ANALYSIS_ENABLED.
- Ingen driftsättning eller merge av denna forsknings-PR före separat godkännande.
