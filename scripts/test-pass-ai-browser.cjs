const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const app=process.env.UX_TEST_URL??'http://127.0.0.1:4173/';
(async()=>{
 const executablePath=process.env.UX_BROWSER_EXECUTABLE;
 const browser=await chromium.launch(executablePath?{executablePath}:{});
 try {
  for(const [width,enabled] of [[320,false],[320,true],[1440,true]]){
   const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
   await context.addInitScript(()=>localStorage.setItem('vinterpuls-garmin-connection',JSON.stringify({url:'https://ai-test.invalid',code:'synthetic-pass-test-code',automatic:false})));
   let posts=0;
   const blocked=[];
   await context.route('**/*',async route=>{
    if(new URL(route.request().url()).origin===new URL(app).origin)return route.continue();
    blocked.push(new URL(route.request().url()).origin);
    return route.abort();
   });
   await context.route('https://ai-test.invalid/**',async route=>{
    const headers={'access-control-allow-origin':'*'};
    if(route.request().url().includes('/history'))return route.fulfill({headers,json:{passAiEnabled:enabled,activities:[{id:'100',name:'Syntetiskt löppass',date:'2026-12-05',activityType:'running',distanceKm:13,durationMinutes:83}]}});
    assert.equal(route.request().method(),'POST');
    const body=route.request().postDataJSON();
    assert.equal(body.consent,true);
    assert(!JSON.stringify(body).includes('Syntetiskt'));
    posts++;
    return route.fulfill({headers,json:{analysis:'Syntetiskt analyssvar.'}});
   });
   const page=await context.newPage();page.setDefaultTimeout(10000);
   await page.goto(app);
   await page.locator('nav').getByRole('button',{name:'Statistik',exact:true}).click();
   await page.getByRole('button',{name:'Hämta Garmin-pass'}).click();
   await page.getByRole('combobox',{name:'Passkategori'}).waitFor();
   const panel=page.getByRole('region',{name:'AI-analys inför Göteborgsvarvet'});
   if(enabled){
    await panel.getByRole('combobox',{name:'Välj löppass'}).selectOption('100');
    assert.equal(posts,0);
    await panel.getByRole('button',{name:'Skicka underlaget till OpenAI och analysera'}).click();
    await panel.getByText('Syntetiskt analyssvar.').waitFor();
    assert.equal(posts,1);
   }else{assert.equal(await panel.count(),0);assert.equal(posts,0);}
   assert.deepEqual(blocked,[]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log('PASS '+width+' px, AI '+(enabled?'endast efter uttryckligt klick':'dold när avstängd'));
   await context.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
