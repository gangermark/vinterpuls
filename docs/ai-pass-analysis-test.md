# Isolerat test av AI-analys för valt löppass

## Kör nu med testdata

Kör `pnpm test` och `pnpm build`. För webbläsarkontrollen, kör `pnpm preview` och använd `node scripts/test-pass-ai-browser.cjs` med Playwright installerat separat, som för befintliga webbläsartester. Vid behov kan `UX_TEST_URL` och `UX_BROWSER_EXECUTABLE` anges. All analysdata i webbläsartestet är syntetisk. Worker-testet använder en simulerad Responses API-server. Ingen extern AI-nyckel, Garmin-anslutning eller databas behövs.

Kontrollera att analysen är dold vid avstängd funktion. I det simulerat aktiva läget väljer testet ett löppass, kontrollerar att valet inte skickar något och bekräftar att ett klick på den uttryckliga knappen skickar exakt en begäran och visar svaret.

## Lokal Wrangler-miljö med riktig försöksräknare

Starta miljön enbart lokalt med `npx wrangler dev --local --ip 127.0.0.1 --port 8791 --config worker/wrangler.pass-ai-lab.jsonc --persist-to <privat-lokal-katalog>`. Kör sedan `node scripts/test-pass-ai-local-lab.mjs`. Använd en ny tillståndskatalog för varje nytt fullständigt test. Starta om Wrangler med samma katalog och kör `node scripts/test-pass-ai-local-lab.mjs --after-restart` för att verifiera att gränsen står kvar.

Testets första anrop simulerar en leverantörstimeout. Av tolv samtidiga anrop därefter ska fyra få svar och åtta få HTTP 429. Miljön använder en lokal Durable Object-räknare, en syntetisk Garmin-rad och en simulerad AI-tjänst. Den är byggd för loopback och saknar produktions-D1, produktionsnycklar och Cron. Testkonfigurationen ska inte laddas upp.

## Uppgifter som skickas

Workern skickar det fasta tävlingsmålet (Göteborgsvarvet, datum, 21,0975 km och under 120 minuter) och en summering för valt pass samt högst två tidigare pass. Varje summering kan innehålla distans, tid, omräknat helpasstempo, snittpuls, RPE, passkategori och planmatchningens säkerhet. Frånvarande puls och RPE kan anges som null. Passens datum, namn och Garmin-ID, anteckningar, GPS och rå FIT filtreras bort. Uppgifterna är fortfarande träningsdata även när personidentifierare utelämnas.

Svaret lagras inte av Vinterpuls. `store:false` sätts i API-anropet. Kontrollera tillämpliga villkor för tjänstens behandling och kvarhållande av API-data innan verkliga träningsuppgifter godkänns för delning. [OpenAI API Data Controls](https://platform.openai.com/docs/guides/your-data)

## Före ett eventuellt betalt test

- Använd en separat Worker utan produktionens D1, Secrets eller Cron. Använd syntetiska pass och separat åtkomst. Skapa inget och aktivera inget före godkännande.
- Den separata Worker-miljön måste ha en egen `PASS_AI_QUOTA`-bindning. En enda Durable Object-räknare per bindning reserverar atomiskt ett av totalt fem försök före leverantörsanropet och sparar bara antalet. Även timeout och leverantörsfel förbrukar försöket. Gränsen nollställs inte automatiskt. Efter fem avvisas en giltig begäran med HTTP 429. Utan bindning är funktionen avstängd och vid räknarfel skickas inget anrop.
- Använd en separat OpenAI-nyckel med en tillåten modell, låg anropsgräns och verifierad hård utgiftsgräns där den stöds. Budgetlarm används för uppföljning. En hård utgiftsgräns kan verkställas med fördröjning, så den kompletterar räknaren. [OpenAI-projekt och utgiftsgränser](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
- PR #21 har redan en gräns på 4 KiB för indata, högst två jämförelsepass och högst 600 utdata-token per anrop. Femförsöksgränsen är en anropsgräns. Något kostnadstak i kronor har inte konfigurerats eller verifierats.

## Separat Cloudflare-labb med AI avstängd

`worker/wrangler.pass-ai-cloud-lab.jsonc` gäller bara `vinterpuls-pass-ai-research`. Den har syntetisk historik, egen Durable Object-bindning och varken D1 eller Cron. Använd inte produktionskonfigurationen. Efter godkänd labbdriftsättning ska `/status` visa `aiEnabled:false` och `quotaConfigured:true`, och ett POST till `/ai/pass-analysis` ska ge HTTP 404. `/sync` ska också ge 404.

Inför test anger användaren en separat `APP_ACCESS_TOKEN` som Secret på labb-Workern. För ett senare betalt test behövs dessutom en separat, begränsad `OPENAI_API_KEY` som Secret och vald `OPENAI_MODEL` som variabel. Välj origin för testklienten, som standard `http://127.0.0.1:4173`. Ingen Garmin API-nyckel behövs. Behåll båda AI-flaggorna på false tills ett verkligt anrop och dess kostnad är uttryckligen godkända.
