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

