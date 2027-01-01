(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const config = window.SIM_SPB_CONFIG || {};
  const BASE = String(config.supabaseUrl || '').replace(/\/$/, '');
  const API = String(config.publishableKey || '');
  const KEYS = ['index20','index23','market20','market23'];
  const NAMES = ['Indeks K U10–20','Indeks K U23–30','Mitra Swadaya U10–20','Mitra Swadaya U23–30'];
  const PENDING = 'kpumb-official-price-pending-v1';
  const validConfig = /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(BASE) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(API);
  let token = null, profile = null, busy = false;
  const money = n => new Intl.NumberFormat('id-ID',{maximumFractionDigits:2}).format(n);
  const dayWIB = () => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
  };
  const dateOK=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&!isNaN(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
  const cents = v => {
    if(v==='' || v===null || !/^\d+(?:\.\d{1,2})?$/.test(String(v))) throw Error('Isi harga positif, maksimal dua angka desimal.');
    const n=Math.round(Number(v)*100);
    if(!Number.isSafeInteger(n)||n<=0||n>100000000)throw Error('Harga harus positif dan tidak melebihi Rp1.000.000/kg.');
    return n;
  };
  const item = (factory,farmer) => {
    const f=cents(factory),h=cents(farmer), d=f-h;
    return {factory:f/100,deduction:d/100,adjustment_type:d<0?'add':'deduct',adjustment_value:Math.abs(d)/100};
  };
  function categories(){
    const m0 = $('f01').value, m1 = $('f11').value;
    if(cents(m0)!==cents(m1))throw Error('Harga pabrik Mitra Swadaya kedua kelompok harus sama.');
    const c={index20:item($('f00').value,$('f03').value),index23:item($('f10').value,$('f13').value),market20:item(m0,$('f03').value),market23:item(m1,$('f13').value)};
    return c;
  }
  function farmer(c){return (Math.round(c.factory*100)-Math.round(c.deduction*100))/100;}
  const canonical = c => JSON.stringify(KEYS.map(k=>[k,Number(c?.[k]?.factory),Number(c?.[k]?.deduction),c?.[k]?.adjustment_type,Number(c?.[k]?.adjustment_value)]));
  function matches(row,p) {
    return row?.id===p.p_id&&row.effective_date===p.p_date&&row.end_date===p.p_end&&canonical(row.categories)===canonical(p.p_categories)&&row.reason===p.p_reason;
  }
  function updateStatus(msg){$('spbState').textContent=msg;}
  function readPending(){
    const raw=localStorage.getItem(PENDING);
    if(!raw)return null;
    const p=JSON.parse(raw);
    if(!p?.body||!p.owner||!p.body.p_id)throw Error('Draf tertunda tidak dapat dibaca. Jangan terbitkan ulang sampai diperiksa.');
    return p;
  }
  function writePending(p){localStorage.setItem(PENDING,JSON.stringify(p));}
  function clearPending(){localStorage.removeItem(PENDING);}
  function setBusy(x){busy=x;refreshUI();}
  function refreshUI(){
    let valid=false;
    try{
      const c=categories();
      $('spbPreview').textContent=KEYS.map((k,i)=>NAMES[i]+': Rp'+money(farmer(c[k]))+'/kg (pabrik Rp'+money(c[k].factory)+', '+(c[k].deduction<0?'tambah ':'potong ')+'Rp'+money(c[k].adjustment_value)+')').join('\n');
      $('spbPreview').style.whiteSpace='pre-line'; valid=true;
    }catch(e){$('spbPreview').textContent=e.message;}
    let pending=null, storageOK=true;
    try{pending=readPending();}catch{storageOK=false;}
    $('spbLogin').hidden=!!profile;
    $('spbSignedIn').hidden=!profile;
    $('spbAccount').textContent=profile?'Terhubung: '+(profile.full_name||'Super Admin'):'';
    $('spbSignIn').disabled=busy||!validConfig;
    $('spbSignOut').disabled=busy;
    $('spbFinal').disabled=busy||!profile||!valid||!storageOK||!!pending||navigator.onLine===false;
    $('spbCheck').hidden=!pending;
    $('spbCheck').disabled=busy||!profile||navigator.onLine===false;
    if(!storageOK)updateStatus('Penyimpanan draf tidak tersedia. Harga resmi tidak boleh diterbitkan.');
  }
  async function api(path,{method='GET',body,auth=true}={}){
    if(!validConfig)throw Error('Koneksi SIM SPB belum dikonfigurasi.');
    if(auth&&!token)throw Error('Masuk terlebih dahulu sebagai Super Admin.');
    const headers={apikey:API,'Content-Type':'application/json'};
    if(auth)headers.Authorization='Bearer '+token;
    let response;
    try{response=await fetch(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error'});}
    catch{throw Error('Koneksi gagal. Tidak ada konfirmasi penyimpanan; periksa status sebelum mengulang.');}
    if(!response.ok){const e=new Error(auth?'Permintaan SIM SPB ditolak (HTTP '+response.status+').':'Masuk gagal. Periksa akun atau kata sandi.');e.status=response.status;throw e;}
    let result;
    try{result=await response.json();}catch{throw Error('Respons SIM SPB tidak dapat diverifikasi. Periksa status permintaan.');}
    return result;
  }
  async function verifyProfile(id){
    const rows=await api('/rest/v1/profiles?select=id,full_name,role,status&id=eq.'+encodeURIComponent(id));
    const p=Array.isArray(rows)&&rows.find(x=>x.id===id);
    if(!p||p.role!=='super_admin'||p.status!=='active')throw Error('Hanya akun Super Admin aktif yang dapat menerbitkan harga.');
    return p;
  }
  const select = 'id,effective_date,end_date,categories,reason,approved_at,approved_by';
  async function byId(id){
    const rows=await api('/rest/v1/published_prices?select='+select+'&id=eq.'+encodeURIComponent(id)+'&limit=1');
    if(!Array.isArray(rows))throw Error('Riwayat harga tidak dapat diperiksa.');
    return rows[0]||null;
  }
  async function latest(){
    const rows=await api('/rest/v1/published_prices?select=id&order=approved_at.desc,id.desc&limit=1');
    if(!Array.isArray(rows))throw Error('Riwayat harga tidak dapat diperiksa.');
    return rows[0]?.id||null;
  }
  async function overlap(start,end){
    const rows=await api('/rest/v1/published_prices?select='+select+'&effective_date=lte.'+encodeURIComponent(end)+'&or=(end_date.gte.'+encodeURIComponent(start)+',end_date.is.null)&limit=2');
    if(!Array.isArray(rows))throw Error('Periode harga tidak dapat diperiksa.');
    return rows;
  }
  async function anySPB(start,end){
    const rows=await api('/rest/v1/spb_records?select=id&spb_date=gte.'+encodeURIComponent(start)+'&spb_date=lte.'+encodeURIComponent(end)+'&limit=1');
    if(!Array.isArray(rows))throw Error('Transaksi SPB tidak dapat diperiksa.');
    return rows.length>0;
  }
  function success(row,p){
    if(!matches(row,p))throw Error('Data harga terbaca berbeda; jangan terbitkan ulang.');
    clearPending();
    updateStatus('BERHASIL TERSINKRON • '+row.effective_date+' s.d. '+row.end_date+' • '+KEYS.map((k,i)=>NAMES[i]+' Rp'+money(farmer(row.categories[k]))).join(' | '));
  }
  async function retry(p){
    if(p.owner!==profile.id)throw Error('Draf tertunda milik akun lain. Gunakan akun yang membuat draf.');
    const existing=await byId(p.body.p_id);
    if(existing){success(existing,p.body);return;}
    if(p.body.p_end<dayWIB()||(!p.revisionOf&&p.body.p_date<dayWIB()))throw Error('Periode draf tidak berlaku lagi. Jangan terbitkan mundur; minta peninjauan.');
    // Optimistic lock and overlapping-period guard. Same ID is always reused, never a second write.
    if(await latest()!==p.body.p_previous)throw Error('Harga resmi telah berubah. Draf tertunda tidak akan ditimpa; periksa riwayat SIM SPB.');
    const periods=await overlap(p.body.p_date,p.body.p_end);
    if(p.revisionOf ? periods.length!==1||periods[0].id!==p.revisionOf : periods.length!==0)throw Error('Harga periode telah berubah. Periksa riwayat SIM SPB.');
    if(await anySPB(p.body.p_date,p.body.p_end))throw Error('Sudah ada transaksi SPB pada periode tersebut. Harga lama dipertahankan.');
    let rejected=null;
    try{const result=await api('/rest/v1/rpc/publish_price_period',{method:'POST',body:p.body});if(result!==p.body.p_id)throw Error('ID konfirmasi berbeda. Periksa status sebelum mengulang.');}
    catch(e){rejected=e;}
    // A failed response can still represent an accepted request. Always verify the exact ID.
    const row=await byId(p.body.p_id);
    if(row){success(row,p.body);return;}
    if(rejected?.status&&rejected.status>=400&&rejected.status<500&&rejected.status!==401&&rejected.status!==408&&rejected.status!==429){
      clearPending();throw Error('Penerbitan ditolak dan ID belum tercatat. Periksa periode dan data sebelum membuat draf baru.');
    }
    throw Error('Belum ada konfirmasi resmi. Gunakan Cek status / lanjutkan permintaan yang sama; jangan membuat transaksi baru.');
  }
  $('spbLogin').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const email=$('spbEmail').value.trim();const password=$('spbPassword').value;$('spbPassword').value='';
    setBusy(true);
    try{
      const r=await api('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password},auth:false});
      if(typeof r?.access_token!=='string'||!r.user?.id)throw Error('Sesi masuk tidak tersedia.');
      token=r.access_token;
      const u=await api('/auth/v1/user');
      if(u?.id!==r.user.id)throw Error('Identitas sesi tidak cocok.');
      profile=await verifyProfile(u.id);
      updateStatus(readPending()?'Terhubung. Draf tertunda harus diperiksa sebelum penerbitan baru.':'Terhubung. Simulasi belum menjadi harga resmi.');
    }catch(e){token=null;profile=null;updateStatus(e.message);}
    finally{setBusy(false);}
  });
  $('spbSignOut').addEventListener('click',()=>{token=null;profile=null;$('spbPassword').value='';updateStatus('Sesi TBS ditutup. Tidak mengubah sesi SIM SPB.');refreshUI();});
  $('spbUniformApply').addEventListener('click',()=>{try{const value=cents($('spbUniform').value)/100;$('f03').value=value;$('f13').value=value;$('f03').dispatchEvent(new Event('input',{bubbles:true}));refreshUI();}catch(e){updateStatus(e.message);}});
  $('spbPublish').addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!profile)return;
    let p;
    try{
      if(readPending())throw Error('Selesaikan draf tertunda terlebih dahulu.');
      const start=$('spbStart').value,end=$('spbEnd').value,reason=$('spbReason').value.trim(),cats=categories();
      if(!dateOK(start)||!dateOK(end)||end<dayWIB()||end<start)throw Error('Periode harus valid, belum berakhir (WIB), dan akhir tidak sebelum mulai.');
      if(reason.length<5||reason.length>300)throw Error('Isi alasan penetapan 5–300 karakter.');
      setBusy(true);
      const active=await verifyProfile(profile.id);
      const prev=await latest();
      const conflicts=await overlap(start,end);
      let revision=null;
      if(conflicts.length){
        if(conflicts.length!==1||conflicts[0].effective_date!==start||conflicts[0].end_date!==end)throw Error('Periode bertumpang tindih sebagian dengan harga resmi. Tentukan periode yang sama persis atau periode baru.');
        revision=conflicts[0];
        if(canonical(revision.categories)===canonical(cats)){updateStatus('Harga yang sama sudah tercatat resmi untuk periode ini; tidak diterbitkan dua kali.');return;}
      }else if(start<dayWIB())throw Error('Harga baru harus mulai hari ini (WIB) atau setelahnya.');
      if(await anySPB(start,end))throw Error('Sudah ada transaksi SPB dalam periode ini. Harga lama dipertahankan.');
      const heading=revision?'REVISI harga resmi: harga sebelumnya akan digantikan, dan sejarah revisi disimpan.':'Terbitkan harga RESMI';
      if(!confirm(heading+' '+start+' s.d. '+end+'?\n'+KEYS.map((k,i)=>NAMES[i]+(revision?': Rp'+money(farmer(revision.categories[k]))+' → ':': ')+'Rp'+money(farmer(cats[k]))+'/kg').join('\n')+'\nHarga ini akan digunakan SIM SPB.'))return;
      p={owner:active.id,revisionOf:revision?.id||null,body:{p_id:crypto.randomUUID(),p_date:start,p_end:end,p_categories:cats,p_previous:prev,p_reason:reason}};
      if(readPending())throw Error('Draf lain muncul di perangkat ini. Periksa draf tertunda terlebih dahulu.');
      writePending(p);
      await retry(p);
    }catch(e){if(e.status===401){token=null;profile=null;}updateStatus(e.message);}
    finally{setBusy(false);}
  });
  $('spbCheck').addEventListener('click',async ()=>{if(busy||!profile)return;setBusy(true);try{const p=readPending();if(!p)throw Error('Tidak ada draf tertunda.');await verifyProfile(profile.id);await retry(p);}catch(e){if(e.status===401){profile=null;token=null;}updateStatus(e.message);}finally{setBusy(false);}});
  document.addEventListener('input',refreshUI);
  // Existing app's recommendation/reset buttons change inputs programmatically.
  for(const id of ['apply0','apply1','reset'])$(id)?.addEventListener('click',refreshUI);
  window.addEventListener('online',refreshUI);window.addEventListener('offline',refreshUI);
  $('spbStart').value=dayWIB();refreshUI();
})();
