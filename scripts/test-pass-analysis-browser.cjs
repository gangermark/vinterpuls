/* Kör mot ett lokalt produktionsbygge med Playwright installerat separat. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.UX_TEST_URL??'http://127.0.0.1:4173/';
const worker='https://garmin.test';
const runs=[
 {id:'101',date:'2026-11-28',name:'Testlångpass 1',activityType:'running',distanceKm:12,durationMinutes:80,averageHeartRate:145,perceivedExertion:4},
 {id:'102',date:'2026-12-05',name:'Testlångpass 2',activityType:'running',distanceKm:13,durationMinutes:84,averageHeartRate:144,perceivedExertion:3},
 {id:'103',date:'2026-01-02',name:'Okänt pass',activityType:'running',distanceKm:5,durationMinutes:30},
];
(async()=>{
 const options={headless:true};
 if(process.env.UX_BROWSER_EXECUTABLE)options.executablePath=process.env.UX_BROWSER_EXECUTABLE;
 const browser=await chromium.launch(options);
 try{
  for(const [width,height] of [[320,568],[390,844],[768,1024],[1440,900]]){
   const context=await browser.newContext({viewport:{width,height},locale:'sv-SE',timezoneId:'Europe/Stockholm'});
   await context.addInitScript(worker=>localStorage.setItem('vinterpuls-garmin-connection',JSON.stringify({url:worker,code:'synthetic-pass-analysis-code',automatic:false})),worker);
   await context.route(worker+'/**',async route=>{
    assert.equal(route.request().method(),'GET');
    assert.equal(new URL(route.request().url()).pathname,'/history');
    await route.fulfill({json:{activities:[...runs,runs[0]]},headers:{'access-control-allow-origin':'*'}});
   });
   const page=await context.newPage();
   const errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+01:00'));
   await page.goto(url);
   await page.locator('nav').getByRole('button',{name:'Statistik',exact:true}).click();
   const panel=page.getByRole('region',{name:'Passanalys'});
   const fetchButton=panel.getByRole('button',{name:'Hämta Garmin-pass'});
   await fetchButton.focus();
   await page.keyboard.press('Enter');
   const select=panel.getByRole('combobox',{name:'Passkategori'});
   await select.waitFor();
   const comparison=panel.locator('.pass-analysis-comparison');
   await comparison.getByText('Testlångpass 2',{exact:false}).first().waitFor();
   assert.equal(await comparison.count(),1);
   const comparisonText=await comparison.innerText();
   for(const expected of ['Testlångpass 1','12 km','13 km','145 slag/min','144 slag/min','4 / 10','3 / 10','6:28 min/km','−12 sek/km']){
    assert(comparisonText.includes(expected),expected);
   }
   assert.equal(await comparison.locator('.pass-analysis-pair').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),width<=600?1:2);
   await select.focus();
   assert.equal(await select.evaluate(el=>document.activeElement===el),true);
   await select.selectOption('unknown');
   assert.equal(await select.inputValue(),'unknown');
   const disclosure=panel.locator('summary').filter({hasText:'Osäkra eller omatchade pass'});
   await disclosure.focus();
   await page.keyboard.press('Enter');
   await panel.getByText(/Okänt pass/).waitFor();
   assert.equal(await comparison.count(),0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Ingen horisontell sidscroll');
   assert.deepEqual(errors,[]);
   console.log(`PASS: Passanalys ${width}×${height}, tangentbord, etiketter och jämförelsedata.`);
   await context.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
