# Vinterpuls – heuristisk UX-utvärdering

**Granskningsdatum:** 14 december 2026  
**Underlag:** GitHub-repot gangermark/vinterpuls, main på commit d52e56f7f735eb87a8948503e982fe90c49744ea.  
**Status:** Analys och koncept. Inte en implementerad design, inte ett användartest och inte en formell WCAG-certifiering.  
**Omfattning:** React/PWA, alla fyra huvudvyer, träningsprogrammen (29 programveckor), registrering, Garmin, statistik, historik, offline och mobil CSS.  
**Oförändrat:** Källkod, datamodeller, pass, historik, produktionsgren och GitHub Pages.

## A. Executive Summary

### Samlad expertbedömning

**UX-mognad: cirka 6,5/10 – funktionell och genomtänkt, men fortfarande mer träningskalender än personlig träningsassistent.** Betyget är en indikativ expertbedömning av den aktuella implementationen, inte ett mått från verkliga användare.

**Styrkor som bör skyddas:**
1. Fyra igenkännbara huvudområden (Idag, Veckoplan, Träningslogg, Statistik) och redan implementerad fast bottennavigering på mobil.
2. Detaljerade kvalitetspass med RPE, tempo, intervallsegment och möjlighet att flytta ett planerat pass.
3. Separat faktisk löpdistans och löp-/spinningtid, vilket undviker att spinning rapporteras som löpkilometer.
4. Lokal IndexedDB, JSON-export/import, dubblettskydd och möjlig offlineanvändning efter första onlinebesöket.
5. Garmin-granskning före import – automatiska förslag ersätter inte användarens kontroll.
6. Responsiva regler, mörkt tema, flera tryckytor med 44 px minimihöjd, tydliga status-/felmeddelanden.

**De viktigaste bristerna:**
1. **Idag visar inte nästa pass.** När inget är schemalagt idag visas i stället en tomvy som skickar användaren till Veckoplan. Detta ökar antal beslut och steg för att besvara ”vad händer härnäst?” (UX-01).
2. **Veckoplanen börjar med tävlingsmålen, inte det användaren ska göra.** Ett stort tävlingskort, nedräkning, metrics och veckonavigering föregår passlistan. På mobil riskerar användaren att behöva scrolla för att nå sin viktigaste åtgärd (UX-02).
3. **Statistiken är korrekt uppdelad men svår att tolka över 29 veckor.** Sex stolpar syns på mobil, men det finns inte tydlig riktning/scrollindikator, aktuell vecka eller visuell skillnad mellan framtida nollvärden och ej genomförda veckor (UX-03/04).
4. **Historik konkurrerar med en stor säkerhetskopieringssektion.** Första innehållet i Träningslogg är säkerhetskopiering, medan själva historiken kommer längre ned (UX-05).
5. **Mobil detaljinteraktion har hög informationskostnad.** Ett manuellt genomfört löppass behöver minst distans och tid, medan de detaljerade träningsinstruktionerna, aktivitetstyp och inmatningsformuläret finns i samma dialog (UX-06/07).
6. **Progression och styrka/återhämtning visas osymmetriskt.** Programprogression syns främst i den dolda desktop-sidebarens minispår; statistik räknar endast löpning/spinning. De tre styrkepassen kan ses som plan, inte som verifierad genomförd styrka (UX-08).
7. **Färgsystemet har växt organiskt.** Blå globala komponenter samsas med gröna tävlingskort; terminologi som ”Vecka 7” kan förväxlas med kalendervecka (UX-09/10).

**Huvudrekommendation:** Behåll befintlig navigationsmodell och tekniska grund, men gör Idag till en handlingsorienterad överblick med ”Idag / Nästa pass / Denna vecka”; flytta måldetaljer till sekundär nivå i Veckoplan; gör statistik kontextuell och förklara planerat kontra genomfört. Detta ger hög nytta med låg risk utan att bygga om lagringen.

### Evidensnivå och testbegränsningar

- **[KOD] Verifierat i nuvarande repo:** strukturer, regler, texter, datamodeller, interaktionsflöden och CSS. Exakta filer anges vid varje förbättring.
- **[BILD–ÄLDRE] Tidigare användartillhandahållna iPhone-skärmbilder:** visar bland annat veckostaplar, tabell längre ned och fast bottennavigering, men är från äldre Vinterpuls-versioner. De bekräftar inte hur senaste main faktiskt ser ut efter senare kodändringar.
- **[BERÄKNING] Statisk kontrastkontroll:** färger hämtade ur CSS; jämförda enligt WCAG:s relativa luminansformel. Exempel: #90a6c1 på #111f31 cirka 6,65:1 och #e7f0fa på #111f31 cirka 14,43:1. Detta är inte en full kontrastgranskning av alla tillstånd.
- **[HYPOTES] Kräver praktiskt test:** faktisk tresekundersförståelse, enhandsanvändning, överflöde på 320 px, skärmläsarbeteende och om användare upptäcker svepdiagram.
- **Ingen ny live-rendering genomförd.** Denna granskningsmiljö har Chromium/Playwright tillgängligt men saknar nätverksåtkomst till GitHub Pages och en lokal kopia av det aktuella repo som kan byggas i samma miljö. Därför anges ingen genomförd Playwright-/Lighthouse-/axe-körning och inga påhittade skärmdumpar.
- **Inga verkliga träningsloggar lästa.** Bedömningen av historik och dataskydd bygger på kod, inte en inspektion av personliga registreringar.
- Befintligt automatiskt GitHub-workflow för main på granskad commit hade status **success** 14 december 2026. Det styrker att projektets utvecklartester/bygge passerade, inte att UX- eller tillgänglighetsmålen är uppfyllda.

### Systemkarta

| Del | Faktisk implementation | UX-konsekvens |
|---|---|---|
| Skal | React 19 + TypeScript + Vite; en huvudkomponent i src/main.tsx med view-state | Snabbt att förstå som kod men många funktioner samlade i en stor komponent. |
| Navigering | Idag, Veckoplan, Träningslogg, Statistik. Sidomeny desktop, fast bottennav mobil | Bra igenkänning; ingen routad URL till en särskild vy/vecka. |
| Program | src/program.json + src/futureProgram.json; totalt 29 programveckor | Lång period som behöver fasindelning och tydlig aktuell kontext. |
| Pass | SessionCard i src/main.tsx, HillDetails/SegmentDetails | Mycket bra innehåll; presentation kan bli mer successiv. |
| Registrering | Dialog i src/main.tsx, GarminPanel, TcxImport | Säkert men flera steg och stora mängder information. |
| Planflytt | src/schedule.ts samt IndexedDB schedule i src/store.ts | Befintlig modell ska behållas; arbetet behöver inte dupliceras. |
| Distansval | Val 4/5/6 km på återstående vinterfredagar, sparas i samma planeringsstore | Bra flexibilitet, men ytterligare kontroll i redan täta passkort. |
| Statistik | src/summary.ts och chart/table i src/main.tsx | Rätt distinktion mellan löpning och spinning; kräver mer informationshierarki. |
| Logg | IndexedDB + import/export, app-påminnelse för backup | Offline och datakontroll bra; lokal-only data kräver begriplig riskkommunikation. |
| Garmin | Cloudflare Worker + manuell bekräftelse; anslutning i browser localStorage | Integrationskontroll bra men onboarding och status kan vara tydligare. |
| PWA | public/manifest.webmanifest, scripts/offline.mjs, DeviceStatus | Offline-stöd finns, men beror på förstagångsbesök online och SW-installation. |

## B. UX Scorecard

Indikativa expertbetyg, **1 = mycket svagt, 10 = mycket starkt**. Betygen gäller den aktuella koden och tidigare referensbilder, inte mätningar med användare.

| Dimension | Betyg | Motivering | Nästa steg |
|---|---:|---|---|
| Visuell hierarki | **6/10** | Tydliga kort och rubriker, men tävlingskort och säkerhetskopiering kan dominera över vardagens primära uppgift. | Prioritera dagens/nästa pass. |
| Navigering | **7/10** | Bra fyra flikar och fast bottennav mobil. Bakåtknapp/URL återspeglar inte vy och vald vecka. | Behåll struktur; förbättra etiketter och navigationsåtergång. |
| Informationsarkitektur | **6/10** | Program, träning och logg separerade; Garmin och backup ligger i Logg/Idag och 29 veckor saknar snabb fasöversikt. | Gruppera på uppgift och fas. |
| Kognitiv belastning | **5/10** | Många kort, värden, handlingsalternativ och instruktioner samtidigt. | Progressive disclosure. |
| Mobilanpassning | **7/10** | Dedikerade media queries, bottennav, safe area och stora formulär; mycket innehåll konkurrerar vid små höjder. | Testa 320–430 px och stora textstorlekar. |
| Interaktionsdesign | **6/10** | Passflytt, redigering, alternativ och Garmin-stöd fungerar i arkitekturen; ingen synlig nästa-pass-handling. | Kortare dagligt flöde, tydligare återkoppling. |
| Visuell konsekvens | **6/10** | Kort-/knappspråk återkommer, men två accentfärgsfamiljer och upprepade överstyrningar i CSS. | Design tokens och semantiska varianter. |
| Tillgänglighet | **6/10** | Bra grundkontrast på flera textfärger, labels och reducerad rörelse. Full WCAG- och fokusgranskning saknas. | Tangentbord, voiceover, zoom och kontrast i alla tillstånd. |
| Motivation/progression | **6/10** | Tävlingsmål och veckosiffror finns; veckans återhämtning och faktisk progression är inte alltid lika tydliga. | Lugn plan-vs-utfall-vy utan krav på streaks. |
| Prestanda/återkoppling | **7/10** | Lokal lagring, korta övergångar, offline-status och tydliga async-tillstånd. Grafens veckoberäkningar upprepas. | Mät interaktions- och renderingstid. |
| Övergripande UX | **6,5/10** | Fungerande träningsverktyg, med tydlig möjlighet att bli en hjälpsam träningsassistent. | Genomför Fas 1–2 och validera. |

### PACMAD – sju dimensioner

| Dimension | Expertbetyg | Styrka/brist | Föreslagen validering |
|---|---:|---|---|
| Effectiveness | 7 | Alla grunduppgifter har motsvarande funktion, men ”nästa pass” saknas direkt i Idag. | Be testperson peka ut vad som ska tränas nu och härnäst. |
| Efficiency | 6 | Öppna/registrera kräver dialog och formulär; Garmin kräver granskning av goda skäl. | Tid och klick från start till sparat pass. |
| Satisfaction | 6 | Mörkt gränssnitt och datakontroll sannolikt positiva; många kort kan upplevas tunga. | SUS eller SEQ efter uppgifter, ej infererat nöjdhetsvärde. |
| Learnability | 7 | Välkända flikar och passkort; begreppen programvecka/kalendervecka bör särskiljas. | Förstagångsanvändning utan instruktion. |
| Memorability | 7 | Ikoner, svenska etiketter och samma veckomönster återkommer. | Återkommande test efter 1–2 veckor. |
| Errors | 6 | Validering, duplicatdialog och backup finns; återhämtningsvägar kan bli enklare att upptäcka. | Felsparning, avbruten import, flyttad aktivitet. |
| Cognitive load | 5 | Stor informationsdensitet i Plan, Logg och dialog. | Think-aloud + skattad mental ansträngning. |

## C. Heuristisk utvärdering

### C1. Nielsens tio heuristiker

| # | Heuristik | Observerat i Vinterpuls | Bedömning och förbättring |
|---|---|---|---|
| 1 | Visibility of system status | DeviceStatus visar offline-beredskap; knappar visar ”Hämtar…”; notices och importstatus finns. | **Styrka.** Gör dagens status och nästa aktivitet lika synliga. Visa sparbekräftelse nära handlingen; behåll global felbanner som reserv. UX-01/12. |
| 2 | Match with real world | Svenska passnamn, datum, tempo och RPE. ”Vecka 7” betyder programvecka. | Skriv ”Programvecka 7” på utvalda nyckelställen och använd faktiska datum intill. UX-10. |
| 3 | User control and freedom | Flytta datum, återställ, ändra fredagsdistans, redigera/ta bort registrering, avbryt import. | **Styrka.** Bevara funktionerna; förtydliga när en handling påverkar plan eller genomfört pass. UX-11. |
| 4 | Consistency and standards | Samma kort i dag/plan, gemensamma navikoner, men gröna tävlingskort på blå övergripande tema. | Samla semantiska färger, knappar och etiketter i tokens. UX-09. |
| 5 | Error prevention | Inmatningsgränser, datumvalidering, dubblettvarning och granskad Garmin-import. | **Styrka.** Behåll bekräftelsesteg för dubbletter; göra formulärens krav tydligare innan Spara. UX-06/12. |
| 6 | Recognition rather than recall | Planerade pass syns i lista; nuvarande dag markeras; next pass saknas på startsidan. | Visa nästa schemalagda pass direkt, särskilt på vilodagar. UX-01. |
| 7 | Flexibility and efficiency | Spinneralternativ, datumflytt och Garmin-matchning möjliggör olika arbetssätt. | Behåll avancerade flöden; tillför snabbare väg för den vanliga återkommande uppgiften. UX-06. |
| 8 | Aesthetic and minimalist design | Statistik har flera mätkort, 29 stolpar och 29 tabellrader; veckoplanen inleds med stort tävlingskort. | Visa först det som behövs nu; låt full historik och detaljer öppnas vid behov. UX-02/03/05. |
| 9 | Error recovery | Feltexter för förlorad lagring, Garmin-401, TCX-fel och import; vissa fel visas som globalt meddelande. | Fel ska finnas intill berörd kontroll, med vad som kan göras härnäst. UX-12. |
| 10 | Help and documentation | Det finns pedagogiska texter för offline, export, TCX och anslutning. | Hjälpen är texttung på Logg; samla kortfattad kontextuell hjälp i små expanderbara sektioner. UX-05/18. |

### C2. Laws of UX och kognitiv psykologi

| Princip | Konkret evidens | Slutsats och förbättring |
|---|---|---|
| Hick's Law | Plan- och loggvyerna visar många möjliga handlingar samtidigt: tävlingsmål, vecka, passflytt, registrering, export, import och Garmin. | Prioritera en primär åtgärd per vy, övriga som sekundära. |
| Fitts's Law | CSS anger min-height:44px för knappar, input och select; passkortens flytt-/öppna-knappar står nära varandra. | Bra grund, men verifiera avstånd mellan konkurrerande knappar i 320 px. |
| Jakob's Law | Fyra tabbar, ikon + etikett och granskning före import liknar etablerade mobilmönster. | Bevara navigeringsmodellen; byt inte arkitektur bara för nyhetens skull. |
| Miller's Law | 29 sammanhängande veckor exponeras i samma veckoväljare och statistik. | Gruppera 12 veckor Vinterbas, 5 veckor övergång och 12 veckor halvmaraton. |
| Cognitive Load Theory | Detaljdialog kombinerar träningsinstruktion, alternativ, datum, formulär och TCX. | Dela upp i översikt och expanderbara detaljer, utan att gömma viktig säkerhetsinformation. |
| Progressive Disclosure | TCX och extrafält ligger redan i details, men passinstruktioner är alltid fullt synliga när dialogen öppnas. | Visa först dos/intensitet och huvudknapp; segment på begäran vid långa pass. |
| Gestalt | Korten grupperar datum, typ och distans, men veckoplanen separerar dagens handling från tävlingsmål högre upp. | Samla dagens/nästa pass och relevant veckoöversikt i samma visuella block. |
| Von Restorff | Den markerade aktiva fliken är tydlig; tävlingsmål får stark visuell plats. | Låt dagens viktigaste pass vara mest framträdande – inte alltid nedräkningen. |
| Goal-Gradient | Nedräkning till Göteborgsvarvet och 29-veckors-spår på desktop. | Gör progression synlig även på mobil och behandla vilodagar som planerad återhämtning. |
| Aesthetic-Usability | Dark mode och rundade kort ger identitet; blandning av blå/gröna detaljer ger friktion. | En sammanhängande färg- och komponentskala. |
| Tesler's Law | Garmin föreslår matchningar och planerade km summeras automatiskt. | Låt systemet också härleda nästa pass så att användaren slipper leta. |
| Doherty Threshold | Offline-lokal sparning ger snabb respons, Garmin visar busy-state; ingen mätt latency. | Mät klick-till-bekräftelse och undvik att stora statistikberäkningar gör scroll trög. |

Principer med tydlig praktisk nytta här: Recognition > recall, Cognitive Load, Hick, Progressive Disclosure och Fitts. Övriga används som stöd, inte som argument för dekorativa funktioner.

### C3. Mobil, PWA och tillgänglighet

**Mobile first / one-handed / glanceability**
- **[KOD]** Vid högst 760 px flyttas sidebar till fast bottennav. Media queries anpassar passkort, dialoger, statistik, kalenderkontroller och safe-area-bottom. Detta är en stark bas.
- **[KOD]** Veckoöversikten innehåller stor tävlingspanel innan passlistan och Idag kan visa enbart tomvy. **[HYPOTES]** Det kan fördröja att rätt pass hittas inom tre sekunder.
- **[KOD]** Den kompakta valbara fredagsdistansen ligger i samma åtgärdsrad som datumflytt och öppna. **[HYPOTES]** Trängsel på 320 px och med förstorad text.
- **[KOD]** Diagrammet visar sex veckor med horisontellt svep på mobil; yttre sidscroll är inte avsiktlig. **[HYPOTES]** Svepmöjligheten kan vara svår att upptäcka utan visuell indikator.

**WCAG 2.2 AA – kända styrkor och kontrollpunkter**
- **[BERÄKNING]** Normaltext #90a6c1 på kortbakgrund #111f31 ≈ 6,65:1; primärtext #e7f0fa på #111f31 ≈ 14,43:1; ljusblå accent #99d3ff på #091321 ≈ 11,64:1. Dessa *specifika par* når minst 4,5:1.
- **[KOD]** Många formfält har riktiga label; aria-label används på vissa ikonknappar och diagramvärden; fokusindikator definieras med :focus-visible.
- **[KOD]** Mörkt tema via color-scheme:dark; användarens reducerade rörelse respekteras i animationens CSS.
- **[KONTROLL ÅTERSTÅR]** Alla text-/bakgrunds- och fokuspar, zoom till 200/400 %, reflow vid 320 px, checkboxar i Garmin, modalers fokusåtergång, skärmläsare för den horisontella statistiken och felmeddelandens uppläsning.
- **[KODRISK]** Huvudpassdialogen använder open-attribut med egen tangentbordsfälla, till skillnad från Garmins showModal. Kontrollera verkligt modalt fokus, bakgrundsinteraktion och återgångsfokus innan eventuella ändringar.
- **[MÅL]** Minst 44 × 44 CSS-pixlar som *designmål* för primära tryckytor, miniminivå enligt relevanta WCAG-kriterier för övriga och adekvat avstånd. Anta inte att generell min-height garanterar bra mål-/avstånd i alla komponenter.

**PWA / offline / status**
- **[KOD]** manifest med standalone och relativa start/scope, service worker genererad efter bygget; appresurser cachas och registrerad logg ligger i IndexedDB. Första onlinebesöket och lyckad cacheinstallation krävs för offline.
- **[KOD]** Navigering har network-first med cache-fallback, statiska resurser cache-first; enhetens statusindikator och ”Ny version klar” finns.
- **[HYPOTES]** På mobila skärmar kan permanent systemstatus i överkant ta värdefull yta. Förslag: diskret onlineläge, synlig offlinevarning och uppdateringstips när det faktiskt är relevant.
- **[KONTROLL ÅTERSTÅR]** Offline efter omstart, cache efter uppdatering, installerat läge på iOS/Android, skiftande anslutning under Garmin-hämtning, skärm med stora textinställningar.

### C4. Centrala användarresor

**Metod för interaktionsantal:** Nedan visas minsta antal tryck/klick efter att appen är öppnad med relevant data. Inmatade siffror, scrollning, väntan och systemdialoger redovisas separat. Detta är kodhärledda uppskattningar, inte observerade tider.

| # | Användarresa | Nuvarande flöde och antal tryck | Friktion / kognitiv belastning / felrisk | Förbättrat flöde och förväntad nytta |
|---|---|---|---|---|
| 1 | Förstå dagens pass | Idag är startvy: 0 tryck; dagens passkort visas. | Många metadata, ingen direkt nästa-pass-kontroll. Medel belastning, låg felrisk. | Ett prioriterat idagkort med aktivitet, distans, RPE och tydlig status. Förstå inom tre sekunder (testhypotes). |
| 2 | Läsa dagens instruktion | Tryck Öppna/Registrera: 1 tryck. | Huvuddata och formulär delar dialog; komplexa intervallsegment blir långa. Medel belastning. | Öppna detaljvy med dos/intensitet först, segment expanderbara. Fortsatt 1 tryck. |
| 3 | Hitta nästa pass | Ingen separat knapp. Veckoplan: minst 1 tryck och orientering/scroll; vid annan vecka tillkommer val. | Hög sökbelastning på vilodag, risk att anta att inget finns. | ”Nästa pass: onsdag…” direkt på Idag, 0 tryck för att se. |
| 4 | Se aktuell vecka | Veckoplan: 1 tryck; därefter scroll för pass. | Tävlingsmål och metrics föregår listan. Medel–hög belastning. | Visa veckosammanfattning och första pass omedelbart, mål som sekundärt block. |
| 5 | Se framtida vecka | Veckoplan 1 tryck + veckoväljare 1 + val 1 (cirka 3). | 29 programveckor i en lista; kalenderveckor kan förväxlas. Medel belastning. | Fasval + närliggande veckor + ”hoppa till aktuell”, med tydligt datumspann. |
| 6 | Markera genomfört | Vanligt löppass kräver dialog, obligatorisk distans/tid och Spara; minst 2 tryck + inmatning. | Tvåtrycksmål uppfylls inte som ”utan inmatning”. Högre felrisk om tid/distans gissas. | Behåll kvalitetssäkring; ”Spara registrerat Garmin-pass” med granskning; särskilt snabbflöde endast vid fullständiga förifyllda värden. |
| 7 | Registrera manuellt löppass | Öppna pass 1 + ange distans/tid + Spara 1; fler tryck för spinning, TCX eller extra fält. | Många val i modal; felaktig aktivitet kan registreras. | Primärt ”Registrera” och kontextuella alternativ; små tydliga fält, förifyll när korrekt. |
| 8 | Korrigera registrering | Träningslogg 1 + tryck loggrad 1 + ändra + Spara 1; Ta bort finns i dialog. | Ingen särskild ”redigera”-ikon på loggrad, men flödet finns. Risk för oavsiktlig borttagning bör bekräftas. | Tydlig Redigera och Ta bort som sekundär destruktiv åtgärd. |
| 9 | Se veckans löpkilometer | Statistik 1 + hitta rätt vecka i svepdiagram, alternativt Veckoplan 1 + kort. | Diagrammet startar V1 och saknar aktuell-vecka-indikator. | Visa aktuell vecka överst och låt diagram behålla kronologisk scroll. |
| 10 | Se total träningstid | Statistik 1 + scroll till veckotabell, eller Veckoplan 1 för vald vecka. | Totaltiden i statistiken är löpning + spinning, inte styrka. Medel belastning. | En kompakt ”Denna vecka: tid” med uppdelning och konsekvent avgränsning. |
| 11 | Se balans löpning/styrka/vila | Veckoplan 1, läs passlistan. | Styrka visas planerat men registreras inte; faktisk belastningsbalans kan inte utläsas. | Visa planerad fördelning, inte falsk statistik över genomförd styrka. |
| 12 | Se gamla veckor | Statistik 1 + horisontell scroll, alternativt Träningslogg 1 + vertikal scroll. | Olika sätt att se historia utan gemensam datumkontext. | Historik med veckogrupper och genväg till detaljer, aktuell period först. |
| 13 | Förstå programprogression | Veckoplan 1 + veckoselektor/navigering; målnedräkning visas. | Desktop har minispår, mobil döljer sidebar; 29 veckor svår att överblicka. | Mobilvänlig fasöversikt: Vinterbas → Övergång → Halvmaraton; aktuell fas/vecka och nästa milstolpe. |

**Observera:** Underlag stödjer inte ett automatiskt ”genomfört styrkepass”-flöde i nuvarande planerade styrkeupplägg. Det vore missvisande att rita en sådan handling som befintlig funktion.

## D. Prioriterad förbättringsbacklog

**Skalor:** Severity S0–S4 enligt Nielsen; nytta N1–N5 (5 = störst); komplexitet K1–K5 (5 = störst); risk L/M/H. Prioritet utgår från effekt, evidens, säkerhet och omfattning. Alla lösningar är **förslag, inte genomförda ändringar**.

| ID | Problem | Förslag | UX-princip | Sev | Nytta | Kompl. | Risk | Berörd fil / acceptanskriterium |
|---|---|---|---|---:|---:|---:|---|---|
| UX-01 | Nästa pass saknas på Idag | Visa närmast kommande synliga session med dag, distans och typ | Recognition, Doherty | **3** | **5** | 2 | L | src/main.tsx. Nästa pass visas även på vilodag utan att behöva öppna Veckoplan. |
| UX-02 | Tävlingskort före ordinarie veckoåtgärd | Veckans sammanfattning + pass före kompakta milstolpar | Von Restorff, Hick | **3** | **5** | 2 | L | src/main.tsx, src/style.css. Första planerade passet syns utan extra scroll vid 390×844, normal text. |
| UX-03 | 29 veckor i statistik utan aktuell orientering | Markera aktuell vecka och komplettera med ”visar Vx–Vy av 29” | Recognition, Gestalt | **3** | **4** | 2 | L | src/main.tsx, CSS. Användaren hittar aktuell vecka inom ett tryck. |
| UX-04 | Framtida 0 km ser ut som missad träning | Separera ej påbörjad vecka från genomförd nollvecka genom etikett/stil, inte bara färg | Error prevention, Goal-Gradient | **3** | **5** | 2 | L | src/main.tsx. Framtida dagar framstår aldrig som ”misslyckade”. |
| UX-05 | Backup kommer före faktisk historik | Flytta sammanfattning/lista först; backup som tryggt sekundärt kort med status | Progressive Disclosure | **3** | **4** | 2 | M | src/main.tsx. Fem senaste aktiviteterna nås utan att scrolla förbi hela backupkortet. |
| UX-06 | Registrering och instruktioner tränger ihop varandra | Låt huvuddos/intensitet visas direkt; dölj avancerade segment och extra importfält bakom expanderbara delar | Cognitive Load | **3** | **4** | 3 | M | src/main.tsx, SegmentDetails.tsx, HillDetails.tsx. Kärninstruktionen nås med högst 1 tryck och formulärfält tappas inte bort. |
| UX-07 | Små val konkurrerar i passkort | Prioritera Öppna/Registrera och lägg datumflytt/distansjustering i tydlig sekundär zon | Fitts, Hick | **2** | **4** | 2 | M | src/main.tsx, CSS. På 320 px finns inga överlappande tryckytor och alla kontroller nås. |
| UX-08 | Progressionsbild saknas på mobil | Visa ”fas 2 av 3, programvecka 7 av 29” i planöversikt | Goal-Gradient | **2** | **4** | 2 | L | src/main.tsx. Fas + vecka kan avläsas utan scroll/desktop-sidebar. |
| UX-09 | Blå bas + grön målkomponent utan gemensam semantik | Design tokens och semantiska kategorier; bevara mörkt tema | Consistency | **2** | **3** | 3 | M | src/style.css. Varje träningskategori har konsekvent färg + ikon + text. |
| UX-10 | ”Vecka” kan tolkas som kalendervecka | Skriv Programvecka + datum och fas där sammanhang kräver | Match, Recognition | **2** | **4** | 1 | L | src/main.tsx. Inga otydliga V-etiketter vid veckobyten. |
| UX-11 | ”Planerat” och ”genomfört” blandas i flera vyer | Separera måldistans, verklig distans och ersättning med spinning | Match, Error prevention | **2** | **4** | 2 | M | src/main.tsx, summary.ts (endast presentation). Inga spinningkilometer blandas med löpning. |
| UX-12 | Felbekräftelse ligger ibland långt från åtgärden | Inline-validering och återhämtningstext nära knapp/formulär, behåll global varning | System status, Recovery | **2** | **4** | 3 | M | src/main.tsx, GarminPanel.tsx. Fel kan förstås och rättas utan vybyte. |
| UX-13 | Ingen säker verifiering av fullt reflow/zoom | Test och justera 320 px, 200 % zoom, 400 % zoom, stora textstorlekar och modal-fokus | Fitts, WCAG | **3*** | **5** | 3 | M | src/style.css/dialog. Inget horisontellt överflöde eller oåtkomlig CTA. *Riskhypotes, inte bekräftad överträdelse.* |
| UX-14 | Diagramets horisontella scroll är svår att upptäcka | Visuellt diskret scrollbar/sveptips och valfri fas-/veckofilter | Recognition | **2** | **4** | 2 | L | src/main.tsx, CSS. Testperson upptäcker fler veckor utan instruktion. |
| UX-15 | Stor 29-raders träningsperiodtabell | ”Senaste 6 veckorna” som standard, visa alla vid behov, fasgrupper | Miller, Disclosure | **2** | **3** | 2 | L | src/main.tsx. Senaste tidens löpning/spinning kan läsas utan lång vertikal scroll. |
| UX-16 | Styrketräning saknar utfallsdata | Visa endast *planerad* styrka/vila vid veckobalans | Error prevention | **2** | **3** | 1 | L | src/main.tsx. UI påstår inte att Garminstyrka är registrerad i Vinterpuls. |
| UX-17 | Uppdaterings-/offline-status tar plats även när allt fungerar | Lågmält statusläge; tydlig varning/uppdateringsknapp vid avvikelse | Doherty, Minimalism | **2** | **3** | 2 | L | src/DeviceStatus.tsx, CSS. Offline-status förblir tillgänglig och uppläst. |
| UX-18 | Viktig hjälp är texttung eller ligger långt ned | Kortare kontexttips för RPE, spinning, datalagring och Garmin | Help, Disclosure | **2** | **3** | 2 | L | src/main.tsx, GarminPanel.tsx. Användaren hittar hjälp från relevant kontroll. |
| UX-19 | Dialogers tangentbords- och skärmläsarflöde inte verifierat | Tillgänglighetsgranskning av fokusfälla, Escape, aria och fokusåtergång | WCAG, Error recovery | **3*** | **5** | 3 | M | src/main.tsx, GarminPanel.tsx. Tangentbords- och VoiceOver-testpass. *Kräver test.* |
| UX-20 | Browser Back återger inte intern vy/vecka | Utred enkel state/URL-historik utan att bryta PWA/offline | Jakob, User control | **2** | **3** | 3 | M | src/main.tsx. Back returnerar till tidigare vy i webbläsaren om beslut fattas att stödja detta. |

**Riskavgränsning:** UX-13 och UX-19 har en hög *möjlig* konsekvens, men är ännu inte verifierade fel; ska först testas. Inga severity 4-problem kan ärligt fastställas utifrån tillgänglig evidens.


## E. Visuella förbättringsförslag – separata konceptuella wireframes

Detta är **textbaserade konceptskisser för granskning**, inte skärmdumpar av produktionsappen och inte kod som har implementerats. Skisserna utgår från en stående telefon omkring 390 px bred. Målet är att illustrera informationsprioritering, inte slutlig pixelposition, färgsättning eller exakt kopia av Garmin, Strava, Apple Fitness, Nike Run Club, Runna, TrainingPeaks eller Gentler Streak.

### E1. Startvy: första intrycket

**Nuvarande:** Appen öppnar Idag, visar status, header och eventuella passkort. Saknas pass visas tomvy med knapp till Veckoplan. Nästa pass visas inte direkt.

**Föreslaget koncept:**

```text
┌─────────────────────────────────────┐
│ Vinterpuls                   Offline✓│
│ Måndag 14 december                  │
│                                     │
│ IDAG                                │
│ Benstyrka                           │
│ Planerat · Följ i Garmin            │
│                                     │
│ NÄSTA PASS                          │
│ Onsdag · 3 × 10 min tröskel         │
│ [Visa passdetaljer]                 │
│                                     │
│ DEN HÄR VECKAN                     │
│ Planerat: 29 km    Registrerat: 0 km│
│ Löpning 3 · Styrka 3 · Vila 1       │
│                                     │
│ [Idag] [Veckoplan] [Logg] [Statistik]│
└─────────────────────────────────────┘
```

**Ändring:** Visa en tydlig huvudaktivitet, därefter nästa aktivitet och en kompakt veckosummering. Styrka presenteras **planerat**, aldrig som verifierat genomförd. Källor: src/main.tsx (today-view, planned, weekSessions, SessionCard), src/style.css.

**Test:** Utan instruktion ska en testperson kunna identifiera dagens och nästa pass på mindre än tre sekunder (hypotes). 0 extra tryck för att läsa nästa aktivitet.

### E2. Dagens träningspass: handlingsorienterat när löpning är planerad

**Nuvarande:** SessionCard innehåller dag, ikon, titel, förhandsrad, ”Flytta datum”, distans och en Öppna/Registrera-knapp. För fredagslöpning kan även distansväljaren visas i kortet.

**Föreslaget koncept:**

```text
┌─────────────────────────────────────┐
│ IDAG · ONSDAG                       │
│                                     │
│ Kvalitet – 3 × 10 min tröskel      │
│ Ca 10 km  ·  RPE 6–7               │
│ 15 min uppvärmning                  │
│ 3 × 10 min, joggvila 2 min          │
│ 10 min nedjogg                      │
│                                     │
│ [Visa hela passet]                  │
│                                     │
│ [Registrera genomfört pass]         │
│                                     │
│ Mer · Flytta planerat datum         │
│                                     │
│ NÄSTA: Fredag · Återhämtning 4 km  │
└─────────────────────────────────────┘
```

**Ändring:** Öppna detaljer är fortfarande ett tryck, men enbart nödvändig information står på startkortet. ”Flytta” förblir tillgängligt men har lägre visuell vikt. Ett avklarat löppass får saklig bekräftelse, inte poängbaserade belöningar.

**Test:** Användare ska utan extern hjälp skilja Öppna, Registrera och Flytta. När Garmin har fullständiga granskade data bör antalet bekräftelsetryck minimeras utan att dubblettskydd försvinner.

### E3. Veckoöversikt: fokus på denna vecka före tävlingsnedräkning

**Nuvarande:** stort målkort + veckometrics + veckonavigering + lista med pass, ofta en lång sida på mobil.

**Föreslaget koncept:**

```text
┌─────────────────────────────────────┐
│ VECKOPLAN                           │
│ Vinterbas · programvecka 7 av 29   │
│ 14–20 december             [Idag]   │
│  ◀ [Välj vecka] ▶                  │
│                                     │
│ PLAN                UTFALL          │
│ 29 km               0 km           │
│                                     │
│ Mån  Benstyrka       Garmin         │
│ Tis  Styrka          Garmin         │
│ Ons  Tröskel 10 km  [Öppna]         │
│ Tor  Styrka          Garmin         │
│ Fre  Lugnt [4|5|6] km              │
│ Lör  Långpass 15 km [Flytta]        │
│ Sön  Vila – planerad återhämtning  │
│                                     │
│ ▸ Mot Göteborgsvarvet · 159 dagar  │
└─────────────────────────────────────┘
```

**Ändring:** Tidig veckokontroll och passlista, mindre målkort nedanför; fas och programveckonummer tydligt. Befintlig flyttfunktion används oförändrad. Styrka räknas inte som löpdistans. Söndag visas som planerad återhämtning, inte ”0 av 1 pass”.

**Test:** Planerad löpvolym och första aktivitet syns vid 390×844 utan extra vertikal scroll. Flyttat långpass syns en gång på rätt dag och bevarar metadata.

### E4. Träningsdetaljer: översikt först, segment på begäran

**Nuvarande:** En lång dialog samlar passinstruktioner, ev. HillDetails/SegmentDetails, datum, aktivitetstyp och formulär. Vissa detaljer är redan dolda i details-element.

**Föreslaget koncept:**

```text
┌─────────────────────────────────────┐
│ [×]  PASSDETALJER                   │
│ Ons · Tröskelintervaller            │
│                                     │
│ 3 × 10 min · RPE 6–7               │
│ Måltempo 5:20–5:30 min/km           │
│ Referens: LT 5:14 / 173 bpm         │
│                                     │
│ UPPVÄRMNING  15 min                 │
│ HUVUDDEL     3 × 10 min             │
│ JOGGVILA      2 min mellan          │
│ NEDJOGG      10 min                 │
│                                     │
│ ▸ Full instruktion och segment      │
│ ▸ Spinning som alternativ           │
│                                     │
│ [Registrera genomfört pass]         │
│                                     │
│ Träningsdatum och extra uppgifter   │
│ syns först när registrering öppnas. │
└─────────────────────────────────────┘
```

**Ändring:** Föreslagen separation av läsning från datainmatning **utan** att ändra innehåll, tempo eller val. Spinning ska fortsätta ersätta passet, inte lägga till ett extra. Dubblettvarningar behålls.

**Test:** Grundupplägget kan läsas utan scroll inom dialogen vid 390×844. Exakt innehåll bakom expanderbara delar är nåbart via tangentbord/VoiceOver.

### E5. Statistik: aktuell vecka och tydlig kronologisk historik

**Nuvarande:** Totalmätkort, 29 stolpar i ett horisontellt svepdiagram och veckotabell för löpning/spinning. Staplarna använder kompakt format som ”13,1k”; 0 betyder både framtid och avsaknad av registrering. Tidigare användarskärmbilder visar att tätt placerade siffror kan vara en utmaning på stående mobil.

**Föreslaget koncept:**

```text
┌─────────────────────────────────────┐
│ STATISTIK                           │
│ DEN HÄR VECKAN                      │
│ Löpning  0,0 km    Träningstid 0 min│
│                                     │
│ LÖPNING PER PROGRAMVECKA            │
│ V1    V2    V3    V4    V5    V6   │
│ █     ███   ████  ██    ·     ·     │
│                       planerad/ej  │
│                       påbörjad     │
│ ← Svep för fler veckor →            │
│ Visar V1–V6 av 29                  │
│ [Hoppa till aktuell vecka]          │
│                                     │
│ TRÄNINGSTID                         │
│ Löpning  | Spinning | Totalt        │
│ Aktuell vecka + senaste 6 veckorna  │
│ [Visa alla 29 veckor]               │
└─────────────────────────────────────┘
```

**Ändring:** Behåll 6 staplar, kronologisk V1→V29 och en decimal, men skilj framtida dagar från faktiskt 0 km med text/markör, erbjud hopp till aktuell vecka. Gör större rapport till sekundärt val. Undvik att kalla löpning+spinning ”all träningstid” när styrka inte loggas i samma funktion.

**Test:** En användare ska tolka framtida ej påbörjad vecka korrekt och hitta föregående samt aktuell vecka utan instruktion. Scroll finns enbart inne i avsett diagram.

### E6. Historik: logg före hjälp och backup

**Nuvarande:** Träningslogg inleds med stort säkerhetskopieringskort, sedan export/import, loggradlista och flytthjälp; Garmin-panel syns även här.

**Föreslaget koncept:**

```text
┌─────────────────────────────────────┐
│ TRÄNINGSHISTORIK                    │
│ 8 registrerade konditionspass       │
│ [Löpning] [Spinning] [Alla]          │
│                                     │
│ 12 dec   Långpass       14,3 km     │
│ 10 dec   Tröskelpass    9,7 km      │
│  8 dec   Spinning       30 min      │
│                                     │
│ [Visa äldre pass]                   │
│                                     │
│ ▸ Garmin – hämta och matcha         │
│ ▸ Export, import och säkerhetskopia │
│ Backupstatus: sparad för 3 dagar s. │
└─────────────────────────────────────┘
```

**Ändring:** Gör historiken hittbar direkt. Backup förblir tillgänglig och kan bli mer synlig *när* den behöver åtgärdas. Visa endast ”senast exporterad” om export faktiskt genomförts enligt kodens betydelse; appen kan inte veta om filen behållits.

**Test:** De senaste tre löp-/spinningpassen syns före backupinstruktioner vid normal mobilhöjd. Säkerhetskopiering och återställning fungerar oförändrat.

### E7. Navigation: behåll fyra flikar, förfina begripligheten

**Nuvarande:** Fast bottennavigering på mobil med Idag, Veckoplan, Träningslogg, Statistik. Sidomeny desktop. Inget behov har visats som motiverar fem flikar eller helt ny navarkitektur.

**Föreslaget koncept (första valet):**

```text
┌─────────────────────────────────────┐
│                                     │
│         SIDANS INNEHÅLL             │
│                                     │
├─────────────────────────────────────┤
│ ♥         ▣          ⇄        ▥     │
│ Idag     Veckoplan   Logg   Statistik│
└─────────────────────────────────────┘
```

**Alternativ att användartesta, inte besluta i förväg:** etiketterna ”Program” och ”Historik” i stället för ”Veckoplan” och ”Träningslogg”, men **samma fyra positioner och ansvar**. De befintliga Lucide-ikonerna ska återanvändas snarare än att lägga till dekorativa symboler från skissen.

**Test:** Användare hittar statistik och tidigare pass utan instruktion; active state identifieras med både text och visuell behandling. Bottennav förblir klickbart med en hand och respekterar iOS safe area.

## F. Föreslaget designsystem

**Avsikt:** konsolidera befintliga färger och former. Föreslagna tokens är *rekommendationer för senare implementering*, inte redan införda CSS-variabler.

### F1. Färg och semantik

| Token (förslag) | Värde/utgångspunkt | Funktion | Krav |
|---|---|---|---|
| color-bg | #091321 (befintligt) | Applikationsbakgrund | Behåll dark mode. |
| color-surface | #111f31 (befintligt) | Kort och primära ytor | Kontrastkontroll i alla states. |
| color-raised | #1a304a (befintligt i flera kort) | Dialog och sekundär yta | Ska skiljas från bakgrund även utan färgseende. |
| color-text | #e7f0fa (befintligt) | Primär text | Minst 4,5:1 för vanlig text. |
| color-text-secondary | #a8b9ce (befintligt) | Sekundär text | Kontroll mot varje faktisk bakgrund. |
| color-primary | #99d3ff (befintligt) | Primär handling/aktiv flik | Använd konsekvent, inte som kategori ”klart”. |
| color-border | #304b68 (befintligt) | Avgränsning | Kontrollera också 3:1 för relevanta UI-gränser. |
| color-complete | #a7d989 (finns i målkomponent) | Registrerat klart/status där lämpligt | Kombinera alltid med ikon/text; återanvänd inte för planerad vila. |
| color-warning | Förslag att definiera i tokensteg | Felrisk/uppmärksamhet | Testa kontrast; reservera för betydelse. |
| color-error | Befintlig ljus feltext som utgångspunkt | Formfel/importfel | Fel måste förklaras med text och åtgärd. |
| color-rest | Neutral sekundär text + ikon | Vila/återhämtning | Ingen skuld- eller misslyckandefärg. |

**Semantiska träningskategorier:** kvalitet (ikon + tydlig etikett), lugn distans, långpass, styrka, återhämtning, vila och registrerat pass. Inför först etikett-/ikonmatris och därefter eventuella färgskillnader, så att färg inte är enda informationsbäraren.

### F2. Typografi och hierarki

| Nivå | Rekommendation | Tillämpning |
|---|---|---|
| Huvudrubrik | 28–32 px, 700, systemfont, radavstånd ca 1,15 | ”Ditt pass idag” / sida. |
| Sektionsrubrik | 20–22 px, 650–700 | Denna vecka, Nästa pass, Historik. |
| Korttitel | 17–19 px, 600–700 | Kvalitetspass, Långpass. |
| Brödtext | 16–17 px, radavstånd 1,5 | Instruktion och hjälp. |
| Metadata | 13–14 px, minst tydlig kontrast | Datum, period, passkategori. Undvik att lägga kritisk info endast här. |
| Nyckeltal | 25–32 px med tabulära siffror | Km/min, med enhet och beskrivning nära. |
| Diagrametikett | 13–14 px beroende på faktisk tillgänglig bredd | Sex stolpar; aria-label med full distans. |

Använd systemfont när offline, undvik beroende av fjärrteckensnitt. Gör textskalning till ett testkrav; pixlarna ovan är startvärden, inte hårda maxgränser.

### F3. Spacing, former och tryckytor

- **Spacing-skala:** 4 / 8 / 12 / 16 / 24 / 32 px. Kort-inre marginal helst 16–20 px på mobil.
- **Rundning:** 8 px kontroller, 12 px kort, 16 px större dialoger. Undvik att samma funktion har olika rundningar utan skäl.
- **Ikoner:** cirka 20–24 px i navigering och åtgärder; 24–28 px i passkort. Ikon + text för aktivitetstyp.
- **Tryckytor:** minst 44 × 44 px som designmål för centrala handlingar; primärknapp gärna 52–56 px hög. Minst tydlig separation mellan två intilliggande destruktiva eller primära handlingar.
- **Säkra ytor:** env(safe-area-inset-bottom) i bottennav och dialog; testa 320 px bred layout och tangentbord öppet.
- **Stolpdiagram:** sex synliga veckor i stående mobilformat, indikator för fler veckor, medelpunkt mot aktuell vecka vid aktivt användande; välj datumområde utan att ändra datamodell.

### F4. Komponentkontrakt och tillstånd

| Komponent | Primär information | Sekundära handlingar | Tillstånd / feedback |
|---|---|---|---|
| TodayCard | Dagens aktivitet, distans/RPE, status | Detaljer, flytta | Idag/planerad/genomförd/vila. |
| NextSession | Närmsta schemalagda kommande pass | Öppna detaljer | Saknas endast om alla framtida sessioner är slut. |
| WeekSwitcher | Fas, programvecka, datumspann | Föregående/nästa/hoppa till idag | Förhindrar förväxling med kalendervecka. |
| SessionCard | Typ, datum, planerad dos, status | Flytta, valbar fredagsdistans, öppna | Ej registrerad/registrerad, spinning ersätter löpning. |
| SessionDetails | Sammanfattning, tempo, RPE, segment | Visa fler instruktioner / registrera | Fokusåtergång och tydlig modal navigering. |
| StatWeekBar | Veckonr, faktisk km, temporal status | Svep/hoppa | Ej påbörjad skiljs från faktiskt 0. |
| GarminStatus | Ansluten/ej ansluten, senast hämtat | Hämta, anslut | Fel lokalt med begriplig lösning. |
| BackupStatus | Senaste export, ej exporterade ändringar | Export/import | Ingen falsk garanti för kopians existens. |

**Interaktionsprinciper:** snabb visuell respons, bekräftelse nära handling, fokusring synlig med tangentbord, inaktiva handlingar med begriplig anledning och destruktiva åtgärder separerade från primära.

## G. Implementationsroadmap – föreslagen, inte påbörjad

Ingen av dessa faser ska implementeras före uttryckligt godkännande av utvärderingen. Utveckla helst i separat gren och behåll produktionsdata intakta.

| Fas | Fokus, ordning och beroenden | Acceptanskriterier | Bedömd risk |
|---|---|---|---|
| **1. Quick Wins** | UX-01, UX-10, UX-14, UX-17, delar av UX-04. Bygger på befintligt planned/allWeeks; ingen lagringsändring. | Nästa pass syns på Idag; programvecka/datum tydligt; sex staplar och sveptips; ingen ny oavsiktlig scroll. | Låg |
| **2. Core UX** | UX-02, UX-05, UX-06, UX-07, UX-11. Beror på att Fas 1:s primära handlingshierarki är vald. | Veckans pass syns direkt; historik före backup; detaljer nås med högst 1 tryck; data/inmatning och datumsparande oförändrade. | Medel |
| **3. Design System** | UX-09, UX-16; konsolidera tokens, komponentvarianter och visningsregler. Efter stabil hierarki från Fas 2. | Samma typografi, ikon/etikett, spacing och tillstånd på Idag/Veckoplan/Logg/Statistik; kontrast testad. | Medel |
| **4. Experience Refinement** | UX-03, UX-08, UX-12/13/15/18/19/20. Iterera först efter användartestning. | Klart veckoläge, alla flöden tillgängliga med tangentbord, inga tillgänglighetsblockerare eller kritiska mobila layoutfel. | Medel |

### Föreslagna godkännandesteg

1. **Besluta prioritering:** godkänn eller ändra Fas 1-backlog, framför allt hur nästa pass och programvecka ska synas. Beslut om ny etikett ”Program”/”Historik” kräver ingen bred omstrukturering.
2. **Skapa designprototyp:** separat gren/figurskiss, aldrig ändra produktionsapp i utvärderingsfasen.
3. **Testa verkliga uppgifter:** minst 5 representativa mobilanvändare (indikativt kvalitativt stickprov, inte statistisk generalisering) med mål: hitta dagens pass, nästa pass, 4–6 km fredag, flytta långpass, redigera, förstå spinning och veckostatistik.
4. **Säkra datakontrakt:** snapshot/export före test, syntetiska testpass och ID-stabilitet; samma IndexedDB-schema, programId, sessionId och historiska genomförandedatum så länge dessa ändringar är rent visuella.
5. **Implementera en fas per PR:** Godkänd visuell granskning, automatiska regressionstester, manuell mobil- och skärmläsargranskning och därefter eventuell deployment.

### Praktisk testplan och status

| Test | Målsituation | Genomförts i denna granskning? | Vad behövs |
|---|---|---|---|
| Läs repo och program | Senaste main, vyer, lagring, PWA | **Ja** | GitHub-läsning; inga skrivningar i kod. |
| Statiskt visuellt underlag | Tidigare skärmbilder av statistik/Garmin | **Ja, äldre versioner** | Måste uppdateras innan designbeslut. |
| Kontraststickprov | Utvalda färgpar i CSS | **Ja, beräknat** | Komplettera alla dynamiska states. |
| 320 × 568 | Smal telefon | **Nej** | Playwright-skärmbild + reflow + touchmål. |
| 375 × 667 | Kompakt telefon | **Nej** | Samma, inklusive tangentbord. |
| 390 × 844 | Typisk iPhone | **Nej** | Flödestid, bottennav, scroll, modal. |
| 430 × 932 | Större telefon | **Nej** | Layout, dialogs, passkort. |
| 768 × 1024 | Surfplatta | **Nej** | Sidebar-brytpunkt och täthet. |
| 1440 × 900 | Desktop | **Nej** | Meny, bredd, hierarki. |
| Playwright | Regression för Idag→Detaljer→Spara, flytta lör→sön, fredagsdistans, Garmin | **Nej** | Testdata / tillgänglig lokal körning. |
| axe-core | WCAG-automatiserad screening | **Nej** | Browser + DOM på flera vyer. |
| Lighthouse | Performance, PWA, accessibility | **Nej** | Lokal eller nåbar Pages-miljö. |
| VoiceOver/TalkBack | Skärmläsare, modal, diagram, nav | **Nej** | Faktiska enheter. |
| 200/400 % zoom | Reflow och textskalning | **Nej** | Browser- och enhetstest. |
| Offline/PWA | Första online-cache, omladdning offline, uppdateringsbanner | **Nej** | Installerat PWA på mobil. |
| Dataregression | Ingen ändring av historik/registreringar i UX-faser | **Ej tillämpligt nu** | Vid implementation med syntetisk testlogg och exportjämförelse. |

**Befintlig utvecklar-CI (inte denna granskning):** senaste main-körning av ”Build, test and deploy Pages” var godkänd för commit d52e56f7f735eb87a8948503e982fe90c49744ea. Detta ersätter inte testerna ovan.

### Tvärgående acceptanskriterier för en framtida implementation

- Dagens aktivitet kan identifieras på cirka **3 sekunder**, efter mätning med testpersoner.
- Fullständiga instruktioner kan nås på **högst ett tryck** från dagens pass.
- Ett redan komplett, korrekt förifyllt pass kan granskas och markeras på **högst två tryck**; manuell registrering kräver legitim datainmatning och ska inte bedömas som fel enbart på grund av tangenttryck.
- Nuvarande vecka visar både **planerad löpdistans** och **faktiskt genomförda km** med korrekta enheter.
- Framtida veckor markeras aldrig som misslyckade på grund av 0 km.
- **Styrka och vila** behandlas som giltiga planerade aktiviteter; styrka utges aldrig för automatiskt registrerad konditionsträning.
- Genuint **offline-läge** och befintliga loggar fungerar som tidigare.
- Ingen **oavsiktlig horisontell sidscroll**; diagrammets avsiktliga svep behålls.
- Alla väsentliga knappar når designmålet **44 × 44 px** eller har likvärdigt tillgängligt mål/avstånd enligt relevanta standarder.
- Kontrast, fokus, textskalning och relevant **WCAG 2.2 AA** verifieras i körande applikation.
- Ingen förändring av **programmet, träningshistoriken, Garmin-logiken eller lagringsformatet** ingår i denna rapport.

## Tio viktigaste rekommendationerna – prioriterad slutlista

1. **Visa nästa träningspass på Idag.** Dagens aktivitet och kommande aktivitet ska förstås utan att leta i Veckoplan (UX-01).
2. **Låt veckoplanens pass komma före tävlingskortet.** Träningsbeslutet nu är viktigare än nedräkningen (UX-02).
3. **Markera aktuell programvecka tydligt i statistik och plan.** Behåll hela 29-veckorshistoriken men gör sammanhanget begripligt (UX-03/10).
4. **Skilj framtida ej påbörjade veckor från faktiskt 0 km.** Undvik falska signaler om missade pass (UX-04).
5. **Visa träningshistorik före säkerhetskopieringsinstruktioner.** Flytta backup till kontextuell sekundär position med tydlig riskstatus (UX-05).
6. **Förenkla läsning och registrering av pass.** Huvudupplägg synligt direkt, fulla segment och avancerade formulär vid behov (UX-06).
7. **Förbättra de mobila passkortens handlingshierarki.** Prioritera Öppna/Registrera före flytt och distansval i trånga layouter (UX-07).
8. **Visa programfas och progression även på mobil.** Vinterbas → Övergång → Halvmaraton, utan krav på serier eller straff för vila (UX-08).
9. **Standardisera färger, ikoner och tillstånd.** Ett mörkt designsystem som markerar kvalitet, långpass, styrka, vila och genomfört konsekvent (UX-09).
10. **Verifiera i verkliga mobila miljöer och med hjälpmedel före release.** Sex viewportstorlekar, stora texter, skärmläsare, offline, manuell loggning och Garmin-testdata (UX-13/19).

---

**Beslutsunderlag:** Den rekommenderade första leveransen är Fas 1 (UX-01, UX-03/04, UX-10, UX-14 och diskretare DeviceStatus), under förutsättning att den godkänns i separat designgranskning. **Ingen appkod, träningshistorik, programdata eller deployment har ändrats av denna audit.**
