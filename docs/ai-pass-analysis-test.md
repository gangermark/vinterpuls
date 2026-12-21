# Isolerat test av AI-analys för valt löppass

## Kör nu med testdata

Kör `pnpm test` och `pnpm build`. För webbläsarkontrollen, kör `pnpm preview` och använd `node scripts/test-pass-ai-browser.cjs` med Playwright installerat separat, som för befintliga webbläsartester. Vid behov kan `UX_TEST_URL` och `UX_BROWSER_EXECUTABLE` anges. All analysdata i webbläsartestet är syntetisk. Worker-testet använder en simulerad Responses API-server. Ingen extern AI-nyckel, Garmin-anslutning eller databas behövs.

Kontrollera att analysen är dold vid avstängd funktion. I det simulerat aktiva läget väljer testet ett löppass, kontrollerar att valet inte skickar något och bekräftar att ett klick på den uttryckliga knappen skickar exakt en begäran och visar svaret.

## Uppgifter som skickas

Workern skickar det fasta tävlingsmålet (Göteborgsvarvet, datum, 21,0975 km och under 120 minuter) och en summering för valt pass samt högst två tidigare pass. Varje summering kan innehålla distans, tid, omräknat helpasstempo, snittpuls, RPE, passkategori och planmatchningens säkerhet. Frånvarande puls och RPE kan anges som null. Passens datum, namn och Garmin-ID, anteckningar, GPS och rå FIT filtreras bort. Uppgifterna är fortfarande träningsdata även när personidentifierare utelämnas.

Svaret lagras inte av Vinterpuls. `store:false` sätts i API-anropet. Kontrollera tillämpliga villkor för tjänstens behandling och kvarhållande av API-data innan verkliga träningsuppgifter godkänns för delning. [OpenAI API Data Controls](https://platform.openai.com/docs/guides/your-data)

## Före ett eventuellt betalt test

- Använd en separat Worker utan produktionens D1, Secrets eller Cron. Använd syntetiska pass och separat åtkomst. Skapa inget och aktivera inget före godkännande.
- Lägg till en räknare som håller över samtidiga anrop och Worker-instansers omstart. Föreslagen testgräns är totalt fem försök. Reservera ett försök före leverantörsanropet, räkna även timeout och misslyckade anrop och ge HTTP 429 vid gränsen. Automatisk retry ska vara avstängd. Räknaren behöver enbart antal, ingen passdata.
- Använd en separat OpenAI-nyckel med en tillåten modell, låg anropsgräns och verifierad hård utgiftsgräns där den stöds. Budgetlarm används för uppföljning. En hård utgiftsgräns kan verkställas med fördröjning, så den kompletterar räknaren. [OpenAI-projekt och utgiftsgränser](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
- PR #21 har redan en gräns på 4 KiB för indata, högst två jämförelsepass och högst 600 utdata-token per anrop. Den har i nuläget ingen total anropskvot, ingen serverbaserad spärr mot samtidiga anrop och inget verifierat kostnadstak.
