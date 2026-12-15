/* Kör med Playwright installerat separat, utan att ändra appens beroenden. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.UX_TEST_URL??'http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const sizes=[[320,568],[375,667],[390,844],[430,932],[768,1024],[1440,900]];
 try{
  for(const [width,height]of sizes){
   const context=await browser.newContext({viewport:{width,height},locale:'sv-SE'});
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url,{waitUntil:'networkidle'});await page.locator('.app').waitFor();
   await page.locator('nav').getByRole('button',{name:'Veckoplan'}).click();
   await page.locator('.phase-progress').waitFor();
   assert.match(await page.locator('.phase-progress').innerText(),/Fas \d av 3/);
   await page.locator('.weekcontrols select').selectOption('18');
   assert.match(await page.locator('.weekbar').innerText(),/Programvecka 19/);
   await page.goBack();await page.waitForTimeout(100);
   assert.doesNotMatch(await page.locator('.weekbar').innerText(),/Programvecka 19/);
   const running=page.locator('.session.running .session-open').first();
   await running.click();
   const dialog=page.locator('dialog[aria-labelledby="modal-title"]');
   assert(await dialog.evaluate(el=>el.matches(':modal')),'Passdialog ska vara riktig modal');
   await page.keyboard.press('Tab');
   assert(await dialog.evaluate(el=>el.contains(document.activeElement)),'Tangentbordsfokus stannar i passdialogen');
   await page.keyboard.press('Escape');
   assert.equal(await dialog.count(),0,'Escape stänger passdialog');
   assert(await page.evaluate(()=>document.activeElement?.classList.contains('session-open')),'Fokus återgår till öppnaknappen');
   await page.locator('.session.running .session-planning .move-date').first().click();
   const moving=page.locator('dialog[aria-labelledby="move-title"]');
   assert(await moving.evaluate(el=>el.matches(':modal')));
   await page.keyboard.press('Escape');assert.equal(await moving.count(),0);
   await page.locator('nav').getByRole('button',{name:'Statistik'}).click();
   assert.equal(await page.locator('.table-scroll tbody tr').count(),6);
   await page.getByRole('button',{name:/Visa alla 29 programveckor/}).click();
   assert.equal(await page.locator('.table-scroll tbody tr').count(),29);
   await page.getByRole('button',{name:/Visa senaste sex programveckorna/}).click();
   assert.equal(await page.locator('.table-scroll tbody tr').count(),6);
   const analysis=page.locator('.cloud-analysis');
   assert(await analysis.isVisible(),'Molnanalyskort ska finnas i Statistik');
   await analysis.getByRole('button',{name:'Visa Garmin-analys'}).click();
   assert.match(await analysis.innerText(),/Koppla först Garmin/,'Ingen personlig anslutningskod ska krävas för att visa annat innehåll');
   if(width===390||width===1440){
    await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
    const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}}));
    const blockers=result.violations.filter(v=>v.impact==='critical'||v.impact==='serious');
    assert.deepEqual(blockers.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),[],'Inga kritiska/allvarliga axe WCAG-fel');
    console.log(`PASS: axe WCAG screening ${width}px`);
   }
   const dimensions=await page.evaluate(()=>({
    sw:document.documentElement.scrollWidth,
    iw:innerWidth,
    chartScroll:document.querySelector('.bars').scrollWidth>document.querySelector('.bars').clientWidth
   }));
   assert(dimensions.sw<=dimensions.iw+2,`Horisontell sidscroll på ${width}px: ${JSON.stringify(dimensions)}`);
   if(width<=760)assert(dimensions.chartScroll,'Diagrammet ska kunna svepas horisontellt');
   assert.deepEqual(errors,[],'Inga javascriptfel');
   console.log(`PASS: browser ${width}x${height}, modal, back, sexveckorsvyn, scroll`);
   await context.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
