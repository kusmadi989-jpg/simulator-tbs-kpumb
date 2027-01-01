const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=__dirname;const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;const f=path.join(root,p==='/'?'index.html':p);if(!fs.existsSync(f)){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript':'text/html'});res.end(fs.readFileSync(f));});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
const results=[];
async function fixture({role='super_admin',status='active',ackLoss=false,verified=false,overlapRows=[],missingReadback=false}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}}),page=await context.newPage();
 const rows=[...overlapRows],writes=[],queries=[],errors=[];let lost=false,blockReadback=false;
 page.on('pageerror',x=>errors.push(x.message));page.on('dialog',d=>d.accept());
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin===origin)return route.continue();
  assert.equal(u.hostname,'oaummnjrynxtbamdhccc.supabase.co','no unexpected host');
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}});
  assert.ok(route.request().headers().apikey?.startsWith('sb_publishable_'),'only published key');
  const method=route.request().method(),p=u.pathname;queries.push({p,method});
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(body)});
  const uid='00000000-0000-4000-8000-000000000001';
  if(p==='/auth/v1/token')return json({access_token:'synthetic-test-token',user:{id:uid}});
  assert.equal(route.request().headers().authorization,'Bearer synthetic-test-token');
  if(p==='/auth/v1/user')return json({id:uid});
  if(p==='/rest/v1/profiles')return json([{id:uid,full_name:'Uji Lokal',role,status}]);
  if(p==='/rest/v1/spb_records')return json(verified?[{id:'test'}]:[]);
  if(p==='/rest/v1/published_prices'){
    const id=u.searchParams.get('id');if(id){if(blockReadback)return route.abort();return json(rows.filter(x=>'eq.'+x.id===id));}
    if(u.searchParams.get('order'))return json(rows.length?[{id:rows[rows.length-1].id}]:[]);
    return json(rows);
  }
  if(p==='/rest/v1/rpc/publish_price_period'){
    assert.equal(method,'POST');const body=route.request().postDataJSON();
    writes.push(body);
    if(!rows.find(x=>x.id===body.p_id)){const i=rows.findIndex(x=>x.effective_date===body.p_date&&x.end_date===body.p_end);if(i>=0)rows.splice(i,1);rows.push({id:body.p_id,effective_date:body.p_date,end_date:body.p_end,categories:body.p_categories,reason:body.p_reason,approved_by:uid});}
    if(missingReadback){blockReadback=true;}
    if(ackLoss&&!lost){lost=true;return route.abort();}
    return json(body.p_id);
  }
  throw Error('unexpected fetch '+p);
 });
 await page.goto(origin);await page.locator('#spbFinal').waitFor();
 async function login(){await page.locator('#spbEmail').fill('admin@example.invalid');await page.locator('#spbPassword').fill('synthetic-password');await page.locator('#spbSignIn').click();await page.waitForFunction(()=>document.querySelector('#spbState').textContent.includes('Terhubung')||document.querySelector('#spbState').textContent.includes('Hanya akun'));}
 async function inputs(){for(const [id,v] of Object.entries({f00:'3484',f01:'3156',f02:'100',f03:'3220',f10:'3275',f11:'3156',f12:'85',f13:'3130'}))await page.locator('#'+id).fill(v);await page.locator('#spbUniform').fill('3180');await page.locator('#spbUniformApply').click();await page.locator('#spbEnd').fill(await page.locator('#spbStart').inputValue());await page.locator('#spbReason').fill('Uji harga final terisolasi');}
 async function publish(){await page.locator('#spbFinal').click();await page.waitForFunction(()=>!document.querySelector('#spbSignOut').disabled);}
 return {context,page,rows,writes,queries,errors,login,inputs,publish,allowReadback:()=>{blockReadback=false;}};
}
try{
 let f=await fixture();await f.inputs();assert(await f.page.locator('#spbFinal').isDisabled());await f.login();assert.equal(await f.page.locator('#f03').inputValue(),'3180');assert.equal(await f.page.locator('#f13').inputValue(),'3180');assert.equal(await f.page.locator('#spbPassword').inputValue(),'');await f.publish();assert.match(await f.page.locator('#spbState').innerText(),/BERHASIL TERSINKRON/);assert.equal(f.writes.length,1);assert.deepEqual(Object.values(f.writes[0].p_categories).map(c=>[c.factory,c.deduction,c.adjustment_type,c.adjustment_value]),[[3484,304,'deduct',304],[3275,95,'deduct',95],[3156,-24,'add',24],[3156,-24,'add',24]]);assert.equal(await f.page.evaluate(()=>localStorage.getItem('kpumb-official-price-pending-v1')),null);assert.equal((await f.page.evaluate(()=>JSON.stringify(localStorage))).includes('synthetic-test-token'),false);await f.publish();assert.equal(f.writes.length,1);assert.match(await f.page.locator('#spbState').innerText(),/sudah tercatat/);await f.page.locator('#spbUniform').fill('3185');await f.page.locator('#spbUniformApply').click();await f.publish();assert.match(await f.page.locator('#spbState').innerText(),/BERHASIL TERSINKRON/);assert.equal(f.writes.length,2);assert.equal(f.rows.length,1);assert.equal(f.rows[0].categories.market20.deduction,-29);assert.deepEqual(f.errors,[]);await f.context.close();results.push('PASS 4 kategori, satu harga, baca kembali, duplikat periode, tanpa token tersimpan');
 f=await fixture({role:'field_user'});await f.inputs();await f.login();assert(await f.page.locator('#spbFinal').isDisabled());assert.equal(f.writes.length,0);await f.context.close();results.push('PASS Petugas Lapangan tidak dapat menerbitkan');
 f=await fixture({status:'inactive'});await f.inputs();await f.login();assert(await f.page.locator('#spbFinal').isDisabled());assert.equal(f.writes.length,0);await f.context.close();results.push('PASS Admin nonaktif ditolak');
 f=await fixture({ackLoss:true});await f.inputs();await f.login();await f.publish();assert.match(await f.page.locator('#spbState').innerText(),/BERHASIL TERSINKRON/);assert.equal(f.writes.length,1);await f.context.close();results.push('PASS respons hilang setelah tulis tetapi baca balik cocok');
 f=await fixture({missingReadback:true});await f.inputs();await f.login();await f.publish();assert.equal(f.writes.length,1);assert(await f.page.locator('#spbFinal').isDisabled());assert(await f.page.locator('#spbCheck').isVisible());f.allowReadback();await f.page.locator('#spbCheck').click();await f.page.waitForFunction(()=>document.querySelector('#spbState').textContent.includes('BERHASIL TERSINKRON'));assert.equal(f.writes.length,1);await f.context.close();results.push('PASS readback tertunda; cek ID lama tanpa tulis ulang');
 f=await fixture({verified:true});await f.inputs();await f.login();await f.publish();assert.match(await f.page.locator('#spbState').innerText(),/transaksi SPB/);assert.equal(f.writes.length,0);await f.context.close();results.push('PASS perlindungan SPB terverifikasi');
 f=await fixture();await f.inputs();await f.login();await f.page.locator('#f11').fill('3140');assert(await f.page.locator('#spbFinal').isDisabled());assert.equal(f.writes.length,0);await f.context.close();results.push('PASS harga pabrik swadaya berbeda diblokir');
 console.log(results.join('\n'));
}finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
