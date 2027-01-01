const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const code=fs.readFileSync(__dirname+'/spb-price-sync.js','utf8');
const KEYS=['index20','index23','market20','market23'];
function fixture({role='super_admin',status='active',loseAck=false,unreadable=false,verified=false,initial=[]}={}){
 const rows=[...initial],writes=[],ls=new Map(),els=new Map(),listeners={},requestList=[];
 const uid='00000000-0000-4000-8000-000000000001';
 let blocked=false;
 const element=id=>{if(!els.has(id))els.set(id,{value:'',hidden:false,disabled:false,textContent:'',style:{},events:{},addEventListener(k,fn){(this.events[k]??=[]).push(fn)},async dispatchEvent(e){for(const f of this.events[e.type]||[])await f(e);for(const f of listeners[e.type]||[])await f(e);}});return els.get(id);};
 const document={getElementById:element,addEventListener(k,fn){(listeners[k]??=[]).push(fn);}};
 const reply=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 const context={window:{SIM_SPB_CONFIG:{supabaseUrl:'https://test-project.supabase.co'.replace('-',''),publishableKey:'sb_publishable_TEST'},addEventListener(){}},document,navigator:{onLine:true},localStorage:{getItem:k=>ls.get(k)||null,setItem:(k,v)=>ls.set(k,v),removeItem:k=>ls.delete(k)},crypto:crypto.webcrypto,Intl,Date,Event:class{constructor(type){this.type=type;}},confirm:()=>true,URL,JSON,Math,Number,Object,Error,encodeURIComponent,fetch:async (raw,opts)=>{
 const u=new URL(raw);const p=u.pathname;requestList.push({p,method:opts.method});assert.equal(u.hostname,'testproject.supabase.co');assert.equal(opts.headers.apikey,'sb_publishable_TEST');
 if(p==='/auth/v1/token')return reply({access_token:'TEST_SESSION',user:{id:uid}});
 assert.equal(opts.headers.Authorization,'Bearer TEST_SESSION');
 if(p==='/auth/v1/user')return reply({id:uid});
 if(p==='/rest/v1/profiles')return reply([{id:uid,full_name:'Admin Uji',role,status}]);
 if(p==='/rest/v1/spb_records')return reply(verified?[{id:'test'}]:[]);
 if(p==='/rest/v1/published_prices'){
 const id=u.searchParams.get('id');if(id){if(blocked)throw Error('simulated network');return reply(rows.filter(x=>'eq.'+x.id===id));}
 if(u.searchParams.get('order'))return reply(rows.length?[{id:rows.at(-1).id}]:[]);
 return reply(rows);
 }
 if(p==='/rest/v1/rpc/publish_price_period'){
 const body=JSON.parse(opts.body);writes.push(body);
 if(!rows.find(x=>x.id===body.p_id)){const i=rows.findIndex(x=>x.effective_date===body.p_date&&x.end_date===body.p_end);if(i>=0)rows.splice(i,1);rows.push({id:body.p_id,effective_date:body.p_date,end_date:body.p_end,categories:body.p_categories,reason:body.p_reason,approved_by:uid});}
 if(unreadable)blocked=true;
 if(loseAck)throw Error('simulated loss');
 return reply(body.p_id);
 }
 throw Error(p);
 }};
 vm.runInNewContext(code,context);
 const e=element,trigger=async(id,type)=>{for(const fn of e(id).events[type]||[])await fn({preventDefault(){}})};
 const inputs=async()=>{for(const [k,v] of Object.entries({f00:'3484',f01:'3156',f03:'3220',f10:'3275',f11:'3156',f13:'3130',spbUniform:'3180',spbReason:'Uji terisolasi'}))e(k).value=v;await trigger('spbUniformApply','click');e('spbEnd').value=e('spbStart').value;};
 const login=async()=>{e('spbEmail').value='user@example.invalid';e('spbPassword').value='test-invalid';await trigger('spbLogin','submit');};
 return {e,inputs,login,writes,rows,ls,requestList,release:()=>{blocked=false},publish:()=>trigger('spbPublish','submit'),check:()=>trigger('spbCheck','click')};
}
(async()=>{
 let f=fixture();await f.inputs();assert.equal(f.e('spbFinal').disabled,true);await f.login();assert.equal(f.e('spbPassword').value,'');assert.equal(f.e('spbFinal').disabled,false);await f.publish();assert.match(f.e('spbState').textContent,/BERHASIL TERSINKRON/);assert.equal(f.writes.length,1);assert.deepEqual(KEYS.map(k=>{const c=f.writes[0].p_categories[k];return[c.factory,c.deduction,c.adjustment_type,c.adjustment_value]}),[[3484,304,'deduct',304],[3275,95,'deduct',95],[3156,-24,'add',24],[3156,-24,'add',24]]);assert.equal(f.ls.size,0);await f.publish();assert.equal(f.writes.length,1);assert.match(f.e('spbState').textContent,/sudah tercatat/);console.log('PASS admin, sinergi 4 kategori, satu harga, readback, duplikasi periode');
 f.e('spbUniform').value='3185';await f.e('spbUniformApply').dispatchEvent({type:'click'});await f.publish();assert.match(f.e('spbState').textContent,/BERHASIL TERSINKRON/);assert.equal(f.writes.length,2);assert.equal(f.rows.length,1);assert.equal(f.rows[0].categories.market20.deduction,-29);console.log('PASS revisi periode sama menggantikan harga sebelumnya, ID baru');
 for(const props of [{role:'field_user'},{status:'inactive'}]){f=fixture(props);await f.inputs();await f.login();assert.equal(f.e('spbFinal').disabled,true);await f.publish();assert.equal(f.writes.length,0);}console.log('PASS field user dan admin nonaktif tidak dapat menerbitkan');
 f=fixture({loseAck:true});await f.inputs();await f.login();await f.publish();assert.match(f.e('spbState').textContent,/BERHASIL TERSINKRON/);assert.equal(f.writes.length,1);console.log('PASS respons hilang; baca balik ID tepat');
 f=fixture({unreadable:true});await f.inputs();await f.login();await f.publish();assert.equal(f.writes.length,1);assert.equal(f.e('spbFinal').disabled,true);assert.ok(f.ls.get('kpumb-official-price-pending-v1'));assert.ok(![...f.ls.values()].join().includes('TEST_SESSION'));f.release();await f.check();assert.match(f.e('spbState').textContent,/BERHASIL TERSINKRON/);assert.equal(f.writes.length,1);console.log('PASS koneksi baca balik terputus; ID tertunda dikonfirmasi tanpa tulis ulang');
 f=fixture({verified:true});await f.inputs();await f.login();await f.publish();assert.match(f.e('spbState').textContent,/transaksi SPB/);assert.equal(f.writes.length,0);console.log('PASS periode dengan SPB terverifikasi dilindungi');
 f=fixture();await f.inputs();await f.login();f.e('f11').value='3140';await f.publish();assert.match(f.e('spbState').textContent,/Mitra Swadaya/);assert.equal(f.writes.length,0);console.log('PASS harga swadaya yang tidak sama ditolak');
 f=fixture({initial:[{id:'old',effective_date:'2000-01-01',end_date:'2099-01-01',categories:{}}]});await f.inputs();await f.login();await f.publish();assert.match(f.e('spbState').textContent,/bertumpang tindih/);assert.equal(f.writes.length,0);console.log('PASS periode tumpang tindih ditolak');
 f=fixture();await f.inputs();await f.login();f.e('spbStart').value='2026-01-01';await f.publish();assert.match(f.e('spbState').textContent,/hari ini/);assert.equal(f.writes.length,0);console.log('PASS harga berlaku mundur ditolak');
})().catch(e=>{console.error(e);process.exit(1)});
