/* ═══════════════════════════════════════════════════════════════════
   سيرة برو — الاشتراكات، القوالب الإضافية، الخطابات، الملاحظات، الأدوات الذكية
   يُحمَّل بعد السكربت الرئيسي في index.html ويوسّع وظائفه دون كسرها.
   ═══════════════════════════════════════════════════════════════════ */
(function(){
'use strict';

/* ───────────────────────── إعدادات قابلة للتعديل ───────────────────────── */
var CFG = {
  products: { monthly: 'sira_pro_monthly', yearly: 'sira_pro_yearly' }, // معرفات Google Play
  // أسعار احتياطية تُعرض إن لم يكن متجر Google Play متاحاً (تُستبدل تلقائياً بأسعار المتجر)
  fallbackPrice: { monthly: '2.99 $', yearly: '19.99 $', yearlyPerMonth: '1.67 $', monthlyX12: '35.88 $' },
  saveLabel: 'وفّر 44%',
  trialDays: 3,                 // أيام تجربة مجانية (تُضبط من Play Console للاشتراك الفعلي)
  freeCvLimit: 3,               // حد السير للمستخدم المجاني
  freeNoteLimit: 10,            // حد الملاحظات للمستخدم المجاني
  contactWhatsApp: '',          // رقم واتساب لشراء كود التفعيل بالتحويل البنكي (مثال: '249912345678') — اتركه فارغاً لإخفاء الخيار
  codeSalt: 'SIRA-PRO-2026'     // يجب أن يطابق scripts/gen-code.js
};

/* ───────────────────────── حالة الاشتراك ───────────────────────── */
var PRO_KEY = 'sira_pro';
function getPro(){ try{ return JSON.parse(localStorage.getItem(PRO_KEY)||'null'); }catch(e){ return null; } }
function setPro(o){ try{ localStorage.setItem(PRO_KEY, JSON.stringify(o)); }catch(e){} refreshProUI(); }
function isPro(){
  var p = getPro(); if(!p) return false;
  if(p.source==='store') return true;              // المتجر يدير التجديد والإلغاء
  return p.expires && new Date(p.expires) > new Date();
}
window.isPro = isPro;
function planLabel(p){ return p && p.plan==='yearly' ? 'الاشتراك السنوي' : 'الاشتراك الشهري'; }
function fmtDate(iso){ try{ return new Date(iso).toLocaleDateString('ar-SD',{year:'numeric',month:'long',day:'numeric'}); }catch(e){ return ''; } }

/* ───────────────────────── Google Play Billing ─────────────────────────
   يعمل عبر cordova-plugin-purchase (CdvPurchase). في المتصفح أو بدون الإضافة
   تُعرض خيارات بديلة (كود التفعيل). */
var store = null, storePrices = {};
function initBilling(){
  var C = window.CdvPurchase; if(!C || !C.store) return;
  store = C.store;
  try{
    store.register([
      { id: CFG.products.monthly, type: C.ProductType.PAID_SUBSCRIPTION, platform: C.Platform.GOOGLE_PLAY },
      { id: CFG.products.yearly,  type: C.ProductType.PAID_SUBSCRIPTION, platform: C.Platform.GOOGLE_PLAY }
    ]);
    store.when()
      .productUpdated(function(){ readStore(); })
      .approved(function(t){ t.verify(); })
      .verified(function(r){ r.finish(); })
      .finished(function(){ readStore(); });
    store.initialize([C.Platform.GOOGLE_PLAY]).then(readStore);
  }catch(e){ store = null; }
}
function readStore(){
  if(!store) return;
  ['monthly','yearly'].forEach(function(k){
    var pr = store.get(CFG.products[k]);
    if(!pr) return;
    try{ var ph = pr.pricing || (pr.offers&&pr.offers[0]&&pr.offers[0].pricingPhases&&pr.offers[0].pricingPhases.slice(-1)[0]); if(ph&&ph.price) storePrices[k]=ph.price; }catch(e){}
    if(pr.owned){
      var cur = getPro();
      if(!cur || cur.source!=='store' || cur.plan!==k) setPro({ plan:k, source:'store', since:new Date().toISOString() });
    }
  });
  var anyOwned = ['monthly','yearly'].some(function(k){ var p=store.get(CFG.products[k]); return p&&p.owned; });
  var cur = getPro();
  if(!anyOwned && cur && cur.source==='store' && store.isReady) { localStorage.removeItem(PRO_KEY); refreshProUI(); }
  if(document.getElementById('s-pro').classList.contains('active')) renderPro();
}
function buy(plan){
  if(store){
    var pr = store.get(CFG.products[plan]);
    var off = pr && pr.getOffer && pr.getOffer();
    if(off){ off.order().then(function(err){ if(err && err.code!==window.CdvPurchase.ErrorCode.PAYMENT_CANCELLED) toast('تعذّر إتمام الشراء'); }); return; }
    toast('المنتج غير متاح حالياً في المتجر'); return;
  }
  openAltPay(plan);
}
function restore(){
  if(store){ store.restorePurchases().then(function(){ readStore(); toast(isPro()?'تمت استعادة اشتراكك ✓':'لا يوجد اشتراك سابق'); }); return; }
  toast(isPro()?'اشتراكك مفعّل ✓':'لا يوجد اشتراك على هذا الجهاز');
}

/* ───────────────────────── أكواد التفعيل (للدفع بالتحويل) ───────────────────────── */
function fnv(s){ var h=0x811c9dc5; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=(h+((h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24)))>>>0; } return h>>>0; }
function codeSig(type, body){ return ('0000'+fnv(CFG.codeSalt+'|'+type+'|'+body).toString(36).toUpperCase()).slice(-5); }
function redeem(raw){
  var c = String(raw||'').trim().toUpperCase().replace(/\s+/g,'');
  var m = c.match(/^SIRA-([MY])-([A-Z0-9]{6})-([A-Z0-9]{5})$/);
  if(!m || codeSig(m[1],m[2])!==m[3]) return false;
  var used = JSON.parse(localStorage.getItem('sira_codes')||'[]');
  if(used.indexOf(c)>=0) return 'used';
  used.push(c); localStorage.setItem('sira_codes', JSON.stringify(used));
  var days = m[1]==='Y' ? 366 : 31;
  var base = isPro() && getPro().expires ? new Date(getPro().expires) : new Date();
  base.setDate(base.getDate()+days);
  setPro({ plan: m[1]==='Y'?'yearly':'monthly', source:'code', since:new Date().toISOString(), expires: base.toISOString() });
  return true;
}

/* ───────────────────────── أدوات واجهة مشتركة ───────────────────────── */
function $(id){ return document.getElementById(id); }
var CAIRO = "font-family:'Cairo',sans-serif;";
function ic(n, extra){ return '<span class="material-symbols-outlined'+(extra?' '+extra:'')+'">'+n+'</span>'; }
function proTag(){ return '<span class="pro-tag">'+ic('workspace_premium','fi')+'PRO</span>'; }
function topbar(title, back){
  return '<header class="topbar"><div style="display:flex;align-items:center;gap:9px"><button class="ibtn" onclick="'+(back||'goBack()')+'">'+ic('arrow_forward')+'</button><span class="brand">'+title+'</span></div><div id="tb-'+Math.random().toString(36).slice(2,6)+'"></div></header>';
}
function navHtml(active){
  var it = [['s-home','dashboard','الرئيسية'],['s-docs','description','المستندات'],['s-tpl','style','القوالب'],['s-tools','apps','الأدوات'],['s-set','settings','الإعدادات']];
  return '<nav class="botnav">'+it.map(function(x){ var on=x[0]===active; return '<div data-tools="1" class="ni'+(on?' on':'')+'" '+(on?'':'onclick="G(\''+x[0]+'\')"')+'>'+ic(x[1], on?'fi':'')+'<span>'+x[2]+'</span></div>'; }).join('')+'</nav>';
}
function addScreen(id, html){ var d=document.createElement('div'); d.id=id; d.className='screen'; d.innerHTML=html; var anchor=document.getElementById('m-edu'); document.body.insertBefore(d, anchor); return d; }
function addModal(id, inner){ var d=document.createElement('div'); d.id='m-'+id; d.className='modal'; d.setAttribute('onclick',"if(event.target===this)closeM('"+id+"')"); d.innerHTML='<div class="msh"><div class="mhdl"></div>'+inner+'</div>'; document.body.appendChild(d); return d; }
function gate(reason){ if(isPro()) return true; openPaywall(reason); return false; }
window.proGate = gate;

/* ═══════════════════════════ 1) القوالب الإضافية ═══════════════════════════ */
// [id, الاسم, الفئة, التخطيط, لون رئيسي, لون مميز, خلفية, الوصف]
var NEW_T = [
 ['royal','الملكي','luxury','G','#1e1b4b','#d4a24c','#fff','فخامة ملكية بتدرج أنيق'],
 ['emerald','الزمرد','luxury','G','#064e3b','#fbbf24','#fff','أخضر زمردي مع ذهبي'],
 ['onyx','الأونيكس','luxury','D','#111827','#d4a24c','#fff','أسود فاخر بلمسات ذهبية'],
 ['pearl','اللؤلؤ','luxury','L','#334155','#c9a96e','#fdfcf9','هدوء اللؤلؤ ونقاؤه'],
 ['sapphire','الياقوت الأزرق','luxury','G','#1e3a8a','#93c5fd','#fff','أزرق ملكي عميق'],
 ['ruby','الياقوت الأحمر','luxury','R','#7f1d1d','#f59e0b','#fff','حضور قوي ومميز'],
 ['platinum','البلاتيني','luxury','D','#3f3f46','#a1a1aa','#fafafa','رمادي بلاتيني راقٍ'],
 ['nile','النيل','pro','G','#0c4a6e','#22d3ee','#fff','مستوحى من النيل الأزرق'],
 ['khartoum','الخرطوم','pro','D','#14532d','#eab308','#fff','هوية سودانية معاصرة'],
 ['consultant','المستشار','pro','L','#0f172a','#0ea5e9','#fff','للاستشاريين والخبراء'],
 ['banker','المصرفي','pro','D','#1e293b','#16a34a','#fff','للقطاع المصرفي والمالي'],
 ['accountant','المحاسب','pro','B','#1e3a5f','#0891b2','#f8fafc','ترتيب دقيق للمحاسبين'],
 ['manager','المدير','pro','R','#172554','#f97316','#fff','لمدراء المشاريع'],
 ['lawyer','القانوني','pro','L','#292524','#b45309','#fffbf5','للمحامين والمستشارين'],
 ['hr','الموارد البشرية','pro','B','#4c1d95','#f472b6','#fff','لأخصائيي الموارد البشرية'],
 ['sales','المبيعات','pro','R','#9a3412','#facc15','#fff','لمحترفي البيع والتسويق'],
 ['doctor','الطبيب','medical','L','#075985','#14b8a6','#fff','للأطباء والكوادر الطبية'],
 ['nurse','التمريض','medical','B','#0f766e','#5eead4','#f0fdfa','للتمريض والصحة'],
 ['pharma','الصيدلي','medical','D','#065f46','#34d399','#fff','للصيادلة والمختبرات'],
 ['dentist','طبيب الأسنان','medical','G','#0e7490','#a5f3fc','#fff','نقاء واحترافية'],
 ['teacher','المعلم','edu','B','#1d4ed8','#fbbf24','#fffdf5','للمعلمين والمربين'],
 ['lecturer','المحاضر','edu','L','#312e81','#a78bfa','#fff','للمحاضرين الجامعيين'],
 ['graduate','الخريج','edu','G','#0369a1','#f472b6','#fff','لحديثي التخرج'],
 ['student','الطالب','edu','R','#4338ca','#22c55e','#fff','لطلاب الجامعات والتدريب'],
 ['civil','المهندس المدني','tech','D','#1c1917','#f59e0b','#fff','للمهندسين المدنيين'],
 ['data','محلل البيانات','tech','L','#0f172a','#8b5cf6','#fff','لعلماء ومحللي البيانات'],
 ['cyber','الأمن السيبراني','tech','K','#020617','#22c55e','#020617','للأمن السيبراني'],
 ['cloud','السحابي','tech','G','#1e40af','#38bdf8','#fff','لمهندسي السحابة'],
 ['mobile','مطور التطبيقات','tech','B','#18181b','#a855f7','#fafafa','لمطوري تطبيقات الجوال'],
 ['ux','مصمم UX','creative','G','#831843','#fb7185','#fff','لمصممي تجربة المستخدم'],
 ['photo','المصور','creative','R','#18181b','#f43f5e','#fff','للمصورين وصناع المحتوى'],
 ['writer','الكاتب','creative','L','#3f2d20','#d97706','#fffaf0','للكتاب والصحفيين'],
 ['marketing','التسويق الرقمي','creative','B','#7c2d12','#fb923c','#fff7ed','للمسوقين الرقميين'],
 ['architect','المعماري','creative','D','#27272a','#ef4444','#fff','للمعماريين والمصممين'],
 ['sky','السماء','simple','G','#0284c7','#bae6fd','#fff','خفة وانتعاش'],
 ['mint','النعناع','simple','B','#047857','#6ee7b7','#f0fdf4','ألوان منعشة هادئة'],
 ['sand','الرمال','simple','L','#78350f','#fbbf24','#fffbeb','دفء الصحراء'],
 ['lavender','اللافندر','simple','R','#5b21b6','#c4b5fd','#faf5ff','ناعم ومريح'],
 ['coral','المرجان','simple','D','#9f1239','#fda4af','#fff','حيوية المرجان'],
 ['slate','الأردوازي','simple','B','#334155','#64748b','#f8fafc','حياد احترافي'],
 ['ngo','المنظمات','pro','L','#1e3a8a','#10b981','#fff','للعمل الإنساني والمنظمات'],
 ['gov','الحكومي','academic','D','#14532d','#ca8a04','#fff','للوظائف الحكومية والرسمية']
];
NEW_T.forEach(function(r){ T.push({ id:r[0], n:r[1], c:r[2], l:r[3], p:r[4], a:r[5], bg:r[6], desc:r[7], f:0, t:0, pro:1 }); });

var CAT_LBL = { pro:'احترافي', simple:'بسيط', creative:'إبداعي', academic:'أكاديمي', tech:'تقني', luxury:'فاخر', medical:'طبي', edu:'تعليمي' };

function sudanBlock(p, ac, fp, cols){
  if(!(p.gender||p.dob||p.nationality||p.religion||p.nationalId||p.marital)) return '';
  var f = fp?'9px':'10px';
  var rows = [['الجنس',p.gender],['الحالة',p.marital],['الميلاد',p.dob],['مكان الميلاد',p.pob],['الجنسية',p.nationality],['الديانة',p.religion],['الرقم الوطني',p.nationalId]].filter(function(x){return x[1];});
  return '<div style="display:grid;grid-template-columns:'+(cols===1?'1fr':'1fr 1fr')+';gap:3px 10px;font-size:'+f+';opacity:.8">'+rows.map(function(x){return '<div><b>'+x[0]+':</b> '+esc(x[1])+'</div>';}).join('')+'</div>';
}
function photo(p, size, border){ return p.photo ? '<img src="'+p.photo+'" alt="" style="width:'+size+'px;height:'+size+'px;border-radius:50%;object-fit:cover;'+(border||'')+'"/>' : ''; }
function contacts(p, fp, sep){ var a=[]; if(p.email)a.push('✉ '+esc(p.email)); if(p.phone)a.push('☎ '+esc(p.phone)); if(p.address)a.push('⌖ '+esc(p.address)); return a.join(sep||'&nbsp;&nbsp;·&nbsp;&nbsp;'); }
function hx(h, al){ // hex + alpha
  h=h.replace('#',''); if(h.length===3) h=h.split('').map(function(c){return c+c;}).join('');
  var n=parseInt(h,16); return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+al+')';
}
function secT(title, ac, fp, style){ // عنوان قسم بخط سفلي
  return '<h2 style="'+CAIRO+'font-size:'+(fp?'11.5px':'13px')+';font-weight:800;margin:0 0 7px;display:flex;align-items:center;gap:8px;'+(style||'')+'">'+esc(title)+'<span style="flex:1;height:1.5px;background:'+hx(ac,.45)+'"></span></h2>';
}
function blk(title, html, ac, fp, style){ return html ? '<div style="margin-bottom:'+(fp?'10px':'13px')+'">'+secT(title,ac,fp,style)+html+'</div>' : ''; }
function sumP(d, fp){ return d.summary ? '<p style="font-size:'+(fp?'10.5px':'11.5px')+';opacity:.78;line-height:1.75;margin:0">'+esc(d.summary)+'</p>' : ''; }
function tlExp(d, fp, ac){
  return d.experience.map(function(e){
    return '<div style="display:flex;gap:10px;margin-bottom:9px">'
      +'<div style="width:'+(fp?'62px':'70px')+';flex-shrink:0;font-size:'+(fp?'8.5px':'9.5px')+';opacity:.6;padding-top:2px;line-height:1.4">'+esc(e.startDate)+'<br>'+esc(e.endDate)+'</div>'
      +'<div style="flex:1;border-right:2px solid '+hx(ac,.5)+';padding-right:10px;position:relative">'
      +'<span style="position:absolute;right:-5px;top:4px;width:8px;height:8px;border-radius:50%;background:'+ac+'"></span>'
      +'<div style="'+CAIRO+'font-weight:700;font-size:'+(fp?'11px':'12px')+'">'+esc(e.title)+'</div>'
      +'<div style="font-size:'+(fp?'10px':'11px')+';font-weight:600;color:'+ac+'">'+esc(e.company)+'</div>'
      +(e.description?'<p style="font-size:'+(fp?'9.5px':'10.5px')+';opacity:.7;margin:3px 0 0;line-height:1.6">'+esc(e.description)+'</p>':'')
      +'</div></div>';
  }).join('');
}
function listEdu(d, fp, ac){ return d.education.map(function(e){ return '<div style="margin-bottom:6px"><div style="'+CAIRO+'font-weight:700;font-size:'+(fp?'10.5px':'11.5px')+'">'+esc(e.degree)+'</div><div style="font-size:'+(fp?'9px':'10px')+';opacity:.65">'+esc(e.school)+(e.startYear||e.endYear?' · '+esc(e.startYear)+(e.endYear?' — '+esc(e.endYear):''):'')+'</div></div>'; }).join(''); }
function listCrs(d, fp, ac){ return d.courses.map(function(c){ return '<div style="margin-bottom:5px;font-size:'+(fp?'9.5px':'10.5px')+'"><b>'+esc(c.name)+'</b>'+(c.provider?'<span style="opacity:.6"> — '+esc(c.provider)+'</span>':'')+(c.date?'<span style="opacity:.5"> · '+esc(c.date)+'</span>':'')+'</div>'; }).join(''); }
function skBars(d, fp, ac, light){
  if(!d.skills.length) return '';
  return d.skills.map(function(s,i){ var w=95-((i*7)%35); return '<div style="margin-bottom:5px"><div style="font-size:'+(fp?'9px':'10px')+';margin-bottom:2px">'+esc(s)+'</div><div style="height:4px;border-radius:3px;background:'+(light?'rgba(255,255,255,.2)':'rgba(0,0,0,.08)')+'"><div style="height:100%;width:'+w+'%;border-radius:3px;background:'+ac+'"></div></div></div>'; }).join('');
}
function skPills(d, fp, bg, col){ return skH(d, fp, bg, col); }

/* L — خط زمني أنيق */
function bTimeline(d, t, fp){
  var p=d.personal, pc=t.p, ac=t.a;
  return '<div style="font-family:\'Tajawal\',sans-serif;direction:rtl;text-align:right;color:'+pc+';background:'+(t.bg||'#fff')+';padding:'+(fp?'18px':'20px 18px')+'">'
   +'<div style="display:flex;align-items:center;gap:14px;padding-bottom:12px;border-bottom:3px solid '+pc+';margin-bottom:12px">'
   +photo(p, fp?58:64, 'border:3px solid '+ac)
   +'<div style="flex:1"><h1 style="'+CAIRO+'font-size:'+(fp?'20px':'23px')+';font-weight:800;margin:0;line-height:1.2">'+esc(p.fullName||'الاسم الكامل')+'</h1>'
   +(p.title?'<div style="font-size:'+(fp?'11px':'12.5px')+';font-weight:700;color:'+ac+';margin-top:2px">'+esc(p.title)+'</div>':'')
   +'<div style="font-size:'+(fp?'9px':'10px')+';opacity:.7;margin-top:5px">'+contacts(p,fp)+'</div></div></div>'
   +blk('نبذة مهنية', sumP(d,fp), ac, fp)
   +blk('البيانات الشخصية', sudanBlock(p,ac,fp), ac, fp)
   +blk('الخبرة العملية', tlExp(d,fp,ac), ac, fp)
   +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">'
   +'<div>'+blk('التعليم', listEdu(d,fp,ac), ac, fp)+blk('الدورات', listCrs(d,fp,ac), ac, fp)+'</div>'
   +'<div>'+blk('المهارات', skPills(d,fp,hx(ac,.15),pc), ac, fp)+'</div>'
   +'</div></div>';
}

/* G — ترويسة متدرجة مع عمود جانبي */
function bGrad(d, t, fp){
  var p=d.personal, pc=t.p, ac=t.a;
  return '<div style="font-family:\'Tajawal\',sans-serif;direction:rtl;text-align:right;color:#1f2937;background:'+(t.bg||'#fff')+'">'
   +'<div style="background:linear-gradient(135deg,'+pc+' 0%,'+pc+' 45%,'+hx(ac,.9)+' 160%);color:#fff;padding:'+(fp?'18px':'22px 18px')+';display:flex;align-items:center;gap:14px;border-radius:0 0 '+(fp?'0 0':'26px 0')+'">'
   +photo(p, fp?62:70, 'border:3px solid rgba(255,255,255,.85);box-shadow:0 6px 18px rgba(0,0,0,.25)')
   +'<div style="flex:1"><h1 style="'+CAIRO+'font-size:'+(fp?'19px':'22px')+';font-weight:800;margin:0">'+esc(p.fullName||'الاسم الكامل')+'</h1>'
   +(p.title?'<div style="font-size:'+(fp?'11px':'12px')+';opacity:.9;margin-top:2px;display:inline-block;background:rgba(255,255,255,.15);padding:2px 10px;border-radius:20px">'+esc(p.title)+'</div>':'')
   +'<div style="font-size:'+(fp?'9px':'10px')+';opacity:.85;margin-top:7px;line-height:1.7">'+contacts(p,fp,'<br>')+'</div></div></div>'
   +'<div style="display:flex;gap:0">'
   +'<div style="flex:1.6;padding:'+(fp?'12px':'14px')+';color:'+pc+'">'
   +blk('الملخص المهني', sumP(d,fp), ac, fp)+blk('الخبرة العملية', tlExp(d,fp,ac), ac, fp)
   +'</div>'
   +'<div style="flex:1;background:'+hx(pc,.05)+';padding:'+(fp?'12px 10px':'14px 12px')+';color:'+pc+'">'
   +blk('البيانات', sudanBlock(p,ac,fp,1), ac, fp)+blk('التعليم', listEdu(d,fp,ac), ac, fp)+blk('المهارات', skBars(d,fp,ac), ac, fp)+blk('الدورات', listCrs(d,fp,ac), ac, fp)
   +'</div></div></div>';
}

/* B — أقسام بطاقات */
function bBox(d, t, fp){
  var p=d.personal, pc=t.p, ac=t.a, bg=t.bg||'#f8fafc';
  function card(title, icon, html){ if(!html) return ''; return '<div style="background:#fff;border:1px solid '+hx(pc,.1)+';border-radius:10px;padding:'+(fp?'9px 11px':'11px 12px')+';margin-bottom:9px;box-shadow:0 1px 3px rgba(0,0,0,.04)"><div style="display:flex;align-items:center;gap:7px;margin-bottom:7px"><span style="width:20px;height:20px;border-radius:6px;background:'+ac+';color:#fff;font-size:11px;display:inline-flex;align-items:center;justify-content:center;font-weight:800">'+icon+'</span><span style="'+CAIRO+'font-weight:800;font-size:'+(fp?'11.5px':'12.5px')+'">'+title+'</span></div>'+html+'</div>'; }
  return '<div style="font-family:\'Tajawal\',sans-serif;direction:rtl;text-align:right;color:'+pc+';background:'+bg+';padding:'+(fp?'14px':'16px 14px')+'">'
   +'<div style="background:'+pc+';color:#fff;border-radius:14px;padding:'+(fp?'14px':'16px')+';display:flex;align-items:center;gap:12px;margin-bottom:10px">'
   +photo(p, fp?54:60, 'border:2px solid '+ac)
   +'<div style="flex:1"><h1 style="'+CAIRO+'font-size:'+(fp?'18px':'20px')+';font-weight:800;margin:0">'+esc(p.fullName||'الاسم الكامل')+'</h1>'
   +(p.title?'<div style="font-size:'+(fp?'10.5px':'11.5px')+';color:'+ac+';font-weight:700">'+esc(p.title)+'</div>':'')+'</div></div>'
   +'<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;font-size:'+(fp?'9px':'10px')+'">'
   +[p.email&&'✉ '+esc(p.email), p.phone&&'☎ '+esc(p.phone), p.address&&'⌖ '+esc(p.address)].filter(Boolean).map(function(x){return '<span style="background:#fff;border:1px solid '+hx(pc,.12)+';padding:3px 9px;border-radius:20px">'+x+'</span>';}).join('')+'</div>'
   +card('الملخص','✦',sumP(d,fp))+card('البيانات الشخصية','◉',sudanBlock(p,ac,fp))
   +card('الخبرة العملية','◆',eH(d,fp))
   +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px">'
   +'<div>'+card('التعليم','▲',listEdu(d,fp,ac))+'</div><div>'+card('المهارات','★',skPills(d,fp,hx(ac,.15),pc))+card('الدورات','✓',listCrs(d,fp,ac))+'</div></div></div>';
}

/* D — ترويسة مزدوجة وعمودين */
function bDual(d, t, fp){
  var p=d.personal, pc=t.p, ac=t.a;
  return '<div style="font-family:\'Tajawal\',sans-serif;direction:rtl;text-align:right;color:'+pc+';background:'+(t.bg||'#fff')+'">'
   +'<div style="height:6px;background:linear-gradient(90deg,'+ac+','+pc+')"></div>'
   +'<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:'+(fp?'14px 16px':'18px')+'">'
   +'<div style="display:flex;align-items:center;gap:12px">'+photo(p, fp?56:62, 'border:2px solid '+pc)
   +'<div><h1 style="'+CAIRO+'font-size:'+(fp?'20px':'22px')+';font-weight:800;margin:0;letter-spacing:-.3px">'+esc(p.fullName||'الاسم الكامل')+'</h1>'
   +(p.title?'<div style="font-size:'+(fp?'10.5px':'12px')+';letter-spacing:.5px;color:'+ac+';font-weight:700">'+esc(p.title)+'</div>':'')+'</div></div>'
   +'<div style="font-size:'+(fp?'9px':'10px')+';opacity:.75;text-align:left;line-height:1.8;direction:ltr">'+[p.email,p.phone,p.address].filter(Boolean).map(esc).join('<br>')+'</div></div>'
   +'<div style="display:flex;gap:16px;padding:0 '+(fp?'16px 14px':'18px 16px')+'">'
   +'<div style="flex:1.65">'+blk('الملخص', sumP(d,fp), ac, fp)+blk('الخبرة العملية', eH(d,fp), ac, fp)+blk('الدورات', listCrs(d,fp,ac), ac, fp)+'</div>'
   +'<div style="flex:1;border-right:1px solid '+hx(pc,.12)+';padding-right:12px">'+blk('البيانات', sudanBlock(p,ac,fp,1), ac, fp)+blk('التعليم', listEdu(d,fp,ac), ac, fp)+blk('المهارات', skBars(d,fp,ac), ac, fp)+'</div>'
   +'</div></div>';
}

/* R — شريط جانبي ملون وأقسام مرقمة */
function bRibbon(d, t, fp){
  var p=d.personal, pc=t.p, ac=t.a, n=0;
  function nb(title, html){ if(!html) return ''; n++; return '<div style="display:flex;gap:10px;margin-bottom:'+(fp?'10px':'13px')+'"><div style="'+CAIRO+'font-size:'+(fp?'16px':'19px')+';font-weight:800;color:'+ac+';line-height:1;width:24px;flex-shrink:0">0'+n+'</div><div style="flex:1"><div style="'+CAIRO+'font-size:'+(fp?'11.5px':'13px')+';font-weight:800;margin-bottom:6px;text-transform:uppercase">'+title+'</div>'+html+'</div></div>'; }
  return '<div style="font-family:\'Tajawal\',sans-serif;direction:rtl;text-align:right;color:'+pc+';background:'+(t.bg||'#fff')+';display:flex">'
   +'<div style="width:'+(fp?'10px':'12px')+';background:linear-gradient(180deg,'+pc+','+ac+');flex-shrink:0"></div>'
   +'<div style="flex:1;padding:'+(fp?'16px':'20px 16px')+'">'
   +'<div style="display:flex;align-items:flex-end;gap:12px;margin-bottom:14px">'
   +'<div style="flex:1"><h1 style="'+CAIRO+'font-size:'+(fp?'22px':'25px')+';font-weight:800;margin:0;line-height:1.1">'+esc(p.fullName||'الاسم الكامل')+'</h1>'
   +'<div style="width:46px;height:5px;background:'+ac+';border-radius:3px;margin:6px 0"></div>'
   +(p.title?'<div style="font-size:'+(fp?'11px':'12.5px')+';font-weight:700;opacity:.8">'+esc(p.title)+'</div>':'')
   +'<div style="font-size:'+(fp?'9px':'10px')+';opacity:.65;margin-top:4px">'+contacts(p,fp)+'</div></div>'
   +photo(p, fp?62:70, 'border-radius:14px;border:3px solid '+ac).replace('border-radius:50%;','')+'</div>'
   +nb('نبذة', sumP(d,fp))+nb('البيانات الشخصية', sudanBlock(p,ac,fp))+nb('الخبرة', eH(d,fp))+nb('التعليم', listEdu(d,fp,ac))+nb('الدورات', listCrs(d,fp,ac))+nb('المهارات', skPills(d,fp,hx(ac,.18),pc))
   +'</div></div>';
}

var NEW_BUILDERS = { L:bTimeline, G:bGrad, B:bBox, D:bDual, R:bRibbon };
var OLD_BUILDERS = { K:bTech, S:bSide, T:bTop, M:bMin, C:bClean, H:bHeader };

// تخصيص الألوان (برو)
function applyCustom(tpl, data){
  var c = data.custom; if(!c || !isPro()) return tpl;
  var o = {}; for(var k in tpl) o[k]=tpl[k];
  if(c.a) o.a=c.a; if(c.p) o.p=c.p;
  return o;
}
window.buildCV = function(data, fp){
  var tpl = applyCustom(getTpl(data.template), data);
  var fn = NEW_BUILDERS[tpl.l] || OLD_BUILDERS[tpl.l] || bHeader;
  return fn(data, tpl, fp);
};

// صور مصغرة للتخطيطات الجديدة
var _thumb = window.buildThumb;
function ln(w, c, h, m){ return '<div style="height:'+(h||2.5)+'px;background:'+c+';border-radius:2px;width:'+w+'%;margin-bottom:'+(m||4)+'px"></div>'; }
window.buildThumb = function(t){
  var p=t.p, a=t.a, bg=t.bg||'#fff', g='#e5e7eb';
  if(t.l==='L') return '<div style="width:100%;height:100%;background:'+bg+';padding:10px"><div style="display:flex;gap:6px;align-items:center;border-bottom:2.5px solid '+p+';padding-bottom:6px;margin-bottom:7px"><div style="width:20px;height:20px;border-radius:50%;background:'+a+'"></div><div style="flex:1">'+ln(70,p,6,3)+ln(45,a,3,0)+'</div></div>'+[1,2,3].map(function(){return '<div style="display:flex;gap:5px;margin-bottom:6px"><div style="width:16%">'+ln(100,g,2,2)+'</div><div style="flex:1;border-right:1.5px solid '+a+';padding-right:5px">'+ln(60,p,3,2)+ln(85,g,2,2)+ln(70,g,2,0)+'</div></div>';}).join('')+'<div style="display:flex;gap:6px"><div style="flex:1">'+ln(50,p,2.5)+ln(80,g,2)+'</div><div style="flex:1;display:flex;flex-wrap:wrap;gap:2px"><span style="width:16px;height:5px;background:'+a+';opacity:.4;border-radius:2px"></span><span style="width:12px;height:5px;background:'+a+';opacity:.4;border-radius:2px"></span><span style="width:18px;height:5px;background:'+a+';opacity:.4;border-radius:2px"></span></div></div></div>';
  if(t.l==='G') return '<div style="width:100%;height:100%;background:'+bg+'"><div style="background:linear-gradient(135deg,'+p+','+p+' 45%,'+a+' 160%);padding:12px 9px;display:flex;gap:6px;align-items:center;border-radius:0 0 14px 0"><div style="width:24px;height:24px;border-radius:50%;background:rgba(255,255,255,.85)"></div><div style="flex:1">'+ln(75,'rgba(255,255,255,.9)',6,3)+ln(45,'rgba(255,255,255,.45)',3,0)+'</div></div><div style="display:flex"><div style="flex:1.6;padding:8px">'+ln(45,p,3)+ln(90,g,2)+ln(80,g,2,7)+ln(45,p,3)+ln(85,g,2)+ln(75,g,2)+'</div><div style="flex:1;background:'+p+'0d;padding:8px 6px">'+ln(70,p,2.5)+ln(90,a,3)+ln(70,a,3)+ln(80,a,3)+'</div></div></div>';
  if(t.l==='B') return '<div style="width:100%;height:100%;background:'+bg+';padding:8px"><div style="background:'+p+';border-radius:6px;padding:8px;display:flex;gap:5px;align-items:center;margin-bottom:6px"><div style="width:18px;height:18px;border-radius:50%;background:'+a+'"></div><div style="flex:1">'+ln(70,'rgba(255,255,255,.9)',5,2)+ln(40,a,2.5,0)+'</div></div>'+[1,2].map(function(){return '<div style="background:#fff;border:1px solid #eee;border-radius:5px;padding:6px;margin-bottom:5px"><div style="display:flex;gap:3px;align-items:center;margin-bottom:4px"><span style="width:7px;height:7px;border-radius:2px;background:'+a+'"></span>'+ln(35,p,3,0)+'</div>'+ln(90,g,2,2)+ln(75,g,2,0)+'</div>';}).join('')+'<div style="display:flex;gap:5px"><div style="flex:1;background:#fff;border:1px solid #eee;border-radius:5px;height:22px"></div><div style="flex:1;background:#fff;border:1px solid #eee;border-radius:5px;height:22px"></div></div></div>';
  if(t.l==='D') return '<div style="width:100%;height:100%;background:'+bg+'"><div style="height:4px;background:linear-gradient(90deg,'+a+','+p+')"></div><div style="display:flex;justify-content:space-between;align-items:center;padding:9px"><div style="display:flex;gap:5px;align-items:center"><div style="width:20px;height:20px;border-radius:50%;border:2px solid '+p+'"></div><div style="width:46px">'+ln(100,p,5,2)+ln(70,a,2.5,0)+'</div></div><div style="width:22%">'+ln(100,g,2,2)+ln(80,g,2,2)+ln(90,g,2,0)+'</div></div><div style="display:flex;gap:7px;padding:0 9px"><div style="flex:1.6">'+ln(40,p,3)+ln(90,g,2)+ln(80,g,2,7)+ln(40,p,3)+ln(85,g,2)+ln(70,g,2)+'</div><div style="flex:1;border-right:1px solid #eee;padding-right:5px">'+ln(60,p,2.5)+ln(85,a,3)+ln(65,a,3)+ln(75,a,3)+'</div></div></div>';
  if(t.l==='R') return '<div style="width:100%;height:100%;background:'+bg+';display:flex"><div style="width:7px;background:linear-gradient(180deg,'+p+','+a+')"></div><div style="flex:1;padding:10px 8px"><div style="display:flex;gap:6px;align-items:flex-end;margin-bottom:8px"><div style="flex:1">'+ln(80,p,7,3)+ln(25,a,3.5,3)+ln(50,g,2.5,0)+'</div><div style="width:22px;height:22px;border-radius:5px;background:'+a+'"></div></div>'+[1,2,3].map(function(i){return '<div style="display:flex;gap:5px;margin-bottom:6px"><div style="width:9px;height:7px;background:'+a+';opacity:.8;border-radius:1px"></div><div style="flex:1">'+ln(40,p,3,2)+ln(90,g,2,2)+ln(70,g,2,0)+'</div></div>';}).join('')+'</div></div>';
  return _thumb(t);
};

// بطاقة القالب + الاختيار
window.tplCard = function(tpl){
  var isUL = tpl.f || isPro() || (!tpl.pro && unlocked.indexOf(tpl.id)>=0);
  var badge;
  if(tpl.f) badge='<span style="position:absolute;top:7px;left:7px;background:rgba(22,163,74,.9);color:#fff;padding:2px 7px;border-radius:6px;font-size:9px;font-weight:700">مجاني</span>';
  else if(tpl.pro) badge='<span class="pro-tag" style="position:absolute;top:7px;left:7px">'+(isPro()?ic('check','fi'):ic('workspace_premium','fi'))+'PRO</span>';
  else if(isUL) badge='<span style="position:absolute;top:7px;left:7px;background:rgba(234,179,8,.9);color:#1a1a1a;padding:2px 7px;border-radius:6px;font-size:9px;font-weight:700">مفتوح</span>';
  else badge='<span style="position:absolute;top:7px;left:7px;background:rgba(0,0,0,.6);color:#fff;padding:2px 7px;border-radius:6px;font-size:9px;font-weight:700;display:inline-flex;align-items:center;gap:2px;backdrop-filter:blur(4px)">'+ic('play_circle','fi').replace('">','" style="font-size:11px">')+'إعلان '+tpl.t+'ث</span>';
  return '<div class="tpl-card" onclick="chooseTpl(\''+tpl.id+'\')">'
    +'<div style="aspect-ratio:3/4;position:relative;overflow:hidden">'+buildThumb(tpl)+badge
    +'<span style="position:absolute;top:7px;right:7px;background:rgba(0,0,0,.45);color:#fff;padding:2px 7px;border-radius:6px;font-size:9px;font-weight:700;backdrop-filter:blur(4px)">'+(CAT_LBL[tpl.c]||'')+'</span></div>'
    +'<div style="padding:9px;text-align:right"><div style="'+CAIRO+'font-size:13px;font-weight:700;color:var(--p);margin-bottom:1px">'+tpl.n+'</div><div style="font-size:11px;color:var(--onv)">'+tpl.desc+'</div></div></div>';
};
window.chooseTpl = function(id){
  var tpl = getTpl(id);
  if(tpl.f || isPro()) return selTpl(id);
  if(tpl.pro) return openPaywall('tpl');
  if(unlocked.indexOf(id)>=0) return selTpl(id);
  openAd(tpl);
};
window.renderTpl = function(){
  var search=(($('tpl-search')||{}).value||'').trim();
  var el=$('tpl-grid'); if(!el) return;
  var list=T.slice();
  if(tplCat==='free') list=list.filter(function(t){return t.f;});
  else if(tplCat==='vip') list=list.filter(function(t){return t.pro;});
  else if(tplCat!=='all') list=list.filter(function(t){return t.c===tplCat;});
  if(search) list=list.filter(function(t){return t.n.indexOf(search)>=0||t.desc.indexOf(search)>=0||(CAT_LBL[t.c]||'').indexOf(search)>=0;});
  if(tplCat==='all') list.sort(function(a,b){ return (b.f?2:b.pro?1:0)-(a.f?2:a.pro?1:0); });
  var banner = (!isPro() && (tplCat==='all'||tplCat==='vip')) ? '<div class="pro-banner" style="grid-column:1/-1;margin-bottom:0" onclick="openPaywall(\'tpl\')"><span class="pro-tag">'+ic('workspace_premium','fi')+'PRO</span><h3>'+NEW_T.length+' قالب فاخر حصري لمشتركي برو</h3><p>افتح كل القوالب ('+T.length+' قالب) فوراً وبدون إعلانات، مع تخصيص الألوان.</p></div>' : '';
  el.innerHTML = banner + (list.length ? list.map(tplCard).join('') : '<div style="grid-column:1/-1;text-align:center;padding:30px;color:var(--onv)">لا توجد قوالب مطابقة</div>');
};

/* ═══════════════════════════ 2) قيود المجاني + العلامة المائية ═══════════════════════════ */
var _newCV = window.newCV;
window.newCV = function(){
  if(!isPro() && cvList.length >= CFG.freeCvLimit){ openPaywall('cvlimit'); return; }
  _newCV();
};
var WM = '<div style="text-align:center;font-size:9px;color:#9ca3af;padding:8px 0 0;font-family:Tajawal,sans-serif">تم الإنشاء بتطبيق سيرة — اشترك في برو لإزالة هذه العلامة</div>';
window.printCV = function(){
  var wrap=$('cvprint'); if(!wrap) return;
  wrap.innerHTML='<div style="padding:18px;max-width:800px;margin:0 auto">'+buildCV(cv,true)+(isPro()?'':WM)+'</div>';
  document.fonts.ready.then(function(){ setTimeout(function(){window.print();},320); setTimeout(function(){wrap.innerHTML='';},4500); });
};
var _wordBody = window.buildWordBody;
window.buildWordBody = function(d){ return _wordBody(d) + (isPro()?'':'<p style="text-align:center;color:#999;font-size:9pt;margin-top:30px">تم الإنشاء بتطبيق سيرة</p>'); };
function printHtml(html){
  var wrap=$('cvprint'); if(!wrap) return;
  wrap.innerHTML='<div style="padding:26px;max-width:800px;margin:0 auto">'+html+'</div>';
  document.fonts.ready.then(function(){ setTimeout(function(){window.print();},320); setTimeout(function(){wrap.innerHTML='';},4500); });
}

/* ═══════════════════════════ 3) الخطابات ═══════════════════════════ */
var LKEY='sira_letters';
var letters = []; try{ letters=JSON.parse(localStorage.getItem(LKEY)||'[]'); }catch(e){}
function saveLetters(){ try{ localStorage.setItem(LKEY, JSON.stringify(letters)); }catch(e){} }
function V(v,k,ph){ return (v[k]&&String(v[k]).trim()) || ph; }
var LT = [
 { id:'cover', n:'خطاب تقديم لوظيفة', ic:'send', col:'#2563eb', free:1, d:'Cover Letter احترافي يُرفق مع سيرتك',
   f:[['to','الجهة / الشركة','مدير الموارد البشرية — شركة ...'],['job','الوظيفة المتقدم لها','محاسب أول'],['years','سنوات الخبرة','5'],['skills','أبرز المهارات','إعداد التقارير المالية، التحليل، Excel'],['why','لماذا هذه الشركة؟','سمعتها الرائدة في السوق',1]],
   b:function(v){ return 'السادة / '+V(v,'to','مدير الموارد البشرية')+'\nالمحترمين،\n\nتحية طيبة وبعد،\n\nيسعدني أن أتقدم بطلبي لشغل وظيفة «'+V(v,'job','...')+'» لديكم. أمتلك خبرة عملية تمتد إلى '+V(v,'years','...')+' سنوات، اكتسبت خلالها مهارات متقدمة في '+V(v,'skills','...')+'، وأسهمت في تحقيق نتائج ملموسة في المؤسسات التي عملت بها.\n\nما يجذبني إلى الانضمام إليكم هو '+V(v,'why','رؤيتكم وقيمكم المؤسسية')+'، وأؤمن بأن خبراتي ستضيف قيمة حقيقية لفريقكم وتساعد في تحقيق أهدافكم.\n\nأرفقت لكم سيرتي الذاتية للاطلاع، وأتطلع إلى فرصة مقابلة شخصية لمناقشة كيف يمكنني الإسهام في نجاح مؤسستكم.\n\nشاكراً لكم حسن تعاونكم ووقتكم الكريم.\n\nوتفضلوا بقبول فائق الاحترام والتقدير،'; } },
 { id:'apply', n:'طلب توظيف', ic:'work', col:'#0891b2', free:1, d:'طلب رسمي للعمل لدى جهة',
   f:[['to','الجهة','مدير عام الشركة'],['job','الوظيفة','موظف إداري'],['qual','المؤهل','بكالوريوس إدارة أعمال — جامعة الخرطوم']],
   b:function(v){ return 'السيد / '+V(v,'to','المدير العام')+'\nالمحترم،\n\nالموضوع: طلب توظيف\n\nتحية طيبة وبعد،\n\nأتقدم إلى سيادتكم بطلبي هذا راجياً التكرم بالموافقة على تعييني في وظيفة «'+V(v,'job','...')+'»، علماً بأنني حاصل على '+V(v,'qual','...')+'، ولدي الرغبة الصادقة والقدرة على العمل بجد وإخلاص.\n\nمرفق لسيادتكم السيرة الذاتية وصور المستندات المطلوبة.\n\nآمل أن ينال طلبي هذا القبول والموافقة.\n\nولكم جزيل الشكر والتقدير،'; } },
 { id:'resign', n:'خطاب استقالة', ic:'logout', col:'#dc2626', free:1, d:'استقالة مهذبة تحفظ العلاقة',
   f:[['to','المدير المباشر','أ. ...'],['job','المسمى الوظيفي','مهندس مبيعات'],['last','آخر يوم عمل','30 / 12 / 2026'],['reason','السبب (اختياري)','الانتقال إلى فرصة مهنية جديدة',1]],
   b:function(v){ return 'السيد / '+V(v,'to','المدير المباشر')+'\nالمحترم،\n\nالموضوع: خطاب استقالة\n\nتحية طيبة وبعد،\n\nأتقدم إليكم باستقالتي من وظيفة «'+V(v,'job','...')+'»، على أن يكون آخر يوم عمل لي هو '+V(v,'last','...')+'، وذلك بسبب '+V(v,'reason','ظروف شخصية')+'.\n\nأود أن أعرب عن خالص شكري وامتناني للفرص التي أُتيحت لي خلال فترة عملي، وللدعم الذي تلقيته منكم ومن الزملاء. وسأحرص على تسليم جميع المهام وتدريب البديل خلال فترة الإشعار لضمان انتقال سلس.\n\nمتمنياً للمؤسسة دوام التقدم والنجاح.\n\nوتفضلوا بقبول وافر الاحترام،'; } },
 { id:'exper', n:'طلب شهادة خبرة', ic:'verified', col:'#16a34a', d:'لطلب إفادة خبرة من جهة العمل',
   f:[['to','الجهة','إدارة الموارد البشرية'],['job','المسمى الوظيفي','محاسب'],['from','تاريخ الالتحاق','2020'],['until','تاريخ الانتهاء','2025']],
   b:function(v){ return 'السادة / '+V(v,'to','إدارة الموارد البشرية')+'\nالمحترمين،\n\nالموضوع: طلب شهادة خبرة\n\nتحية طيبة وبعد،\n\nأرجو التكرم بمنحي شهادة خبرة تفيد بأنني عملت لديكم في وظيفة «'+V(v,'job','...')+'» خلال الفترة من '+V(v,'from','...')+' إلى '+V(v,'until','...')+'، موضحاً فيها طبيعة العمل والمهام التي قمت بها، وذلك لتقديمها للجهات المعنية.\n\nشاكراً لكم تعاونكم الدائم.\n\nوتفضلوا بقبول فائق الاحترام،'; } },
 { id:'leave', n:'طلب إجازة', ic:'beach_access', col:'#f59e0b', d:'سنوية / مرضية / طارئة',
   f:[['to','المدير','المدير المباشر'],['type','نوع الإجازة','سنوية'],['days','عدد الأيام','7'],['from','من تاريخ','1 / 1 / 2027'],['sub','الموظف البديل (اختياري)','أ. ...']],
   b:function(v){ return 'السيد / '+V(v,'to','المدير المباشر')+'\nالمحترم،\n\nالموضوع: طلب إجازة '+V(v,'type','سنوية')+'\n\nتحية طيبة وبعد،\n\nأرجو التكرم بالموافقة على منحي إجازة '+V(v,'type','سنوية')+' لمدة ('+V(v,'days','...')+') أيام، اعتباراً من تاريخ '+V(v,'from','...')+'.'+(v.sub?'\n\nوسيقوم الزميل/ة '+v.sub+' بتسيير المهام خلال فترة غيابي.':'')+'\n\nوأتعهد بإنجاز ما بيدي من أعمال قبل بدء الإجازة.\n\nولكم جزيل الشكر،'; } },
 { id:'recom', n:'خطاب توصية', ic:'thumb_up', col:'#7c3aed', d:'توصية لموظف أو طالب',
   f:[['person','اسم الموصى به','أ. أحمد محمد'],['rel','علاقتك به','مديره المباشر لمدة 3 سنوات'],['job','المسمى / التخصص','مطور برمجيات'],['traits','أبرز صفاته','الالتزام، الإبداع، روح الفريق',1]],
   b:function(v){ return 'إلى من يهمه الأمر،\n\nالموضوع: خطاب توصية\n\nيسعدني أن أكتب هذه التوصية بحق '+V(v,'person','...')+'، بصفتي '+V(v,'rel','...')+'. وقد عمل خلال هذه الفترة '+V(v,'job','...')+' وأثبت كفاءة عالية وتميزاً واضحاً.\n\nمن أبرز ما يميزه: '+V(v,'traits','...')+'. كما كان مثالاً في الانضباط وحسن التعامل مع الزملاء والعملاء، ويملك قدرة ملحوظة على التعلم السريع وتحمل المسؤولية.\n\nلذا أوصي به بشدة دون أي تحفظ، وأنا على ثقة بأنه سيكون إضافة قيمة لأي مؤسسة ينضم إليها.\n\nوللاستفسار يمكن التواصل معي عبر البيانات المذكورة أعلاه.\n\nمع خالص التحية،'; } },
 { id:'raise', n:'طلب زيادة راتب', ic:'trending_up', col:'#059669', d:'بأسلوب مقنع ومدعوم بالإنجازات',
   f:[['to','المدير','المدير المباشر'],['job','المسمى','أخصائي تسويق'],['years','مدة الخدمة','3 سنوات'],['ach','أبرز الإنجازات','زيادة المبيعات 30%، إطلاق حملتين ناجحتين',1]],
   b:function(v){ return 'السيد / '+V(v,'to','المدير المباشر')+'\nالمحترم،\n\nالموضوع: طلب مراجعة الراتب\n\nتحية طيبة وبعد،\n\nأتشرف بأن أعمل لديكم في وظيفة «'+V(v,'job','...')+'» منذ '+V(v,'years','...')+'، وقد حرصت خلالها على أداء مهامي بأعلى درجات الالتزام والمسؤولية.\n\nومن أبرز ما حققته خلال هذه الفترة: '+V(v,'ach','...')+'.\n\nوبناءً على ذلك، وعلى المسؤوليات الإضافية التي أتولاها، أرجو التكرم بالنظر في مراجعة راتبي بما يتناسب مع حجم العمل والإنجازات، وأنا على استعداد تام لمناقشة الأمر في الوقت الذي يناسبكم.\n\nشاكراً لكم دعمكم المستمر.\n\nوتفضلوا بقبول فائق الاحترام،'; } },
 { id:'intern', n:'طلب تدريب', ic:'school', col:'#0284c7', d:'للطلاب وحديثي التخرج',
   f:[['to','الجهة','إدارة التدريب — ...'],['major','التخصص','هندسة الحاسوب'],['uni','الجامعة','جامعة السودان للعلوم والتكنولوجيا'],['dur','مدة التدريب','شهرين']],
   b:function(v){ return 'السادة / '+V(v,'to','إدارة التدريب')+'\nالمحترمين،\n\nالموضوع: طلب تدريب عملي\n\nتحية طيبة وبعد،\n\nأنا طالب/ة بتخصص '+V(v,'major','...')+' في '+V(v,'uni','...')+'، وأرغب في الالتحاق ببرنامج التدريب العملي لديكم لمدة '+V(v,'dur','...')+'، وذلك لاكتساب الخبرة الميدانية وربط ما تعلمته نظرياً ببيئة العمل الحقيقية.\n\nأتمتع بالرغبة في التعلم والالتزام بالمواعيد والعمل ضمن فريق، وأتطلع إلى أن أكون عنصراً فاعلاً خلال فترة التدريب.\n\nآمل أن ينال طلبي القبول.\n\nوتفضلوا بقبول فائق الاحترام،'; } },
 { id:'thanks', n:'شكر بعد المقابلة', ic:'favorite', col:'#e11d48', d:'يترك انطباعاً احترافياً بعد المقابلة',
   f:[['to','اسم من أجرى المقابلة','أ. ...'],['job','الوظيفة','مدير مشروع'],['point','نقطة مميزة من المقابلة','خطط التوسع في الولايات',1]],
   b:function(v){ return 'الأستاذ/ة '+V(v,'to','...')+'\nالمحترم/ة،\n\nتحية طيبة،\n\nأود أن أشكركم على وقتكم الثمين خلال المقابلة الخاصة بوظيفة «'+V(v,'job','...')+'». لقد استمتعت كثيراً بالحديث عن '+V(v,'point','رؤية المؤسسة')+'، وزاد ذلك من حماسي للانضمام إلى فريقكم.\n\nأنا على ثقة بأن خبراتي ومهاراتي تتوافق مع متطلبات الوظيفة، ويسعدني تقديم أي معلومات إضافية تحتاجونها.\n\nأتطلع إلى سماع ردكم قريباً.\n\nمع خالص الشكر والتقدير،'; } },
 { id:'accept', n:'قبول عرض وظيفي', ic:'task_alt', col:'#16a34a', d:'تأكيد قبول العرض رسمياً',
   f:[['to','الجهة','إدارة الموارد البشرية'],['job','الوظيفة','محلل بيانات'],['start','تاريخ المباشرة','1 / 2 / 2027'],['sal','الراتب المتفق عليه (اختياري)','']],
   b:function(v){ return 'السادة / '+V(v,'to','إدارة الموارد البشرية')+'\nالمحترمين،\n\nالموضوع: قبول العرض الوظيفي\n\nتحية طيبة وبعد،\n\nيسعدني أن أؤكد قبولي للعرض الوظيفي المقدم لي لشغل وظيفة «'+V(v,'job','...')+'»'+(v.sal?' براتب '+v.sal:'')+'، وسأباشر العمل بإذن الله بتاريخ '+V(v,'start','...')+'.\n\nأشكركم على ثقتكم، وأتطلع إلى العمل معكم والإسهام في نجاح المؤسسة. وأرجو إفادتي بأي مستندات أو إجراءات مطلوبة قبل تاريخ المباشرة.\n\nمع خالص التقدير،'; } },
 { id:'decline', n:'اعتذار عن عرض وظيفي', ic:'do_not_disturb_on', col:'#64748b', d:'رفض مهذب يُبقي الباب مفتوحاً',
   f:[['to','الجهة','إدارة الموارد البشرية'],['job','الوظيفة','مهندس شبكات']],
   b:function(v){ return 'السادة / '+V(v,'to','إدارة الموارد البشرية')+'\nالمحترمين،\n\nتحية طيبة وبعد،\n\nأشكركم جزيل الشكر على العرض الكريم لشغل وظيفة «'+V(v,'job','...')+'»، وعلى الوقت الذي منحتموني إياه خلال مراحل التوظيف.\n\nبعد تفكير متأنٍ، أعتذر عن قبول العرض في الوقت الحالي لارتباطي بفرصة أخرى تتناسب مع مساري المهني الحالي. وأتمنى أن تتاح لنا فرصة التعاون مستقبلاً.\n\nمتمنياً لكم دوام التوفيق،'; } },
 { id:'transfer', n:'طلب نقل', ic:'swap_horiz', col:'#0d9488', d:'نقل إلى قسم أو فرع آخر',
   f:[['to','الجهة','مدير الموارد البشرية'],['from','القسم / الفرع الحالي','فرع بحري'],['dest','القسم / الفرع المطلوب','الفرع الرئيسي — الخرطوم'],['reason','السبب','قرب السكن وظروف أسرية',1]],
   b:function(v){ return 'السيد / '+V(v,'to','مدير الموارد البشرية')+'\nالمحترم،\n\nالموضوع: طلب نقل\n\nتحية طيبة وبعد،\n\nأرجو التكرم بالموافقة على نقلي من '+V(v,'from','...')+' إلى '+V(v,'dest','...')+'، وذلك بسبب '+V(v,'reason','...')+'.\n\nمع التزامي التام بمواصلة أداء مهامي بنفس الكفاءة وتسليم ما لدي من أعمال قبل النقل.\n\nولكم جزيل الشكر والتقدير،'; } },
 { id:'complaint', n:'شكوى رسمية', ic:'report', col:'#b91c1c', d:'صياغة رسمية متزنة لشكوى',
   f:[['to','الجهة','إدارة خدمة العملاء — ...'],['subj','موضوع الشكوى','تأخير تسليم الطلب'],['det','التفاصيل','بتاريخ ... تم ...',1],['req','المطلوب','معالجة المشكلة وتعويض مناسب']],
   b:function(v){ return 'السادة / '+V(v,'to','...')+'\nالمحترمين،\n\nالموضوع: شكوى بخصوص '+V(v,'subj','...')+'\n\nتحية طيبة وبعد،\n\nأتقدم إليكم بهذه الشكوى للإفادة بما يلي:\n'+V(v,'det','...')+'\n\nوعليه، أرجو التكرم بـ'+V(v,'req','النظر في الأمر واتخاذ اللازم')+' في أقرب وقت ممكن.\n\nشاكراً لكم حسن تعاونكم،'; } },
 { id:'scholar', n:'طلب منحة دراسية', ic:'workspace_premium', col:'#9333ea', d:'خطاب دافع لمنحة دراسية',
   f:[['to','الجهة المانحة','لجنة المنح — ...'],['prog','البرنامج','ماجستير الصحة العامة'],['gpa','المعدل','3.6 / 4'],['goal','هدفك المستقبلي','الإسهام في تطوير النظام الصحي في السودان',1]],
   b:function(v){ return 'السادة / '+V(v,'to','لجنة المنح')+'\nالمحترمين،\n\nالموضوع: طلب الحصول على منحة دراسية\n\nتحية طيبة وبعد،\n\nأتقدم بطلبي للحصول على منحة لدراسة '+V(v,'prog','...')+'، حيث تخرجت بمعدل '+V(v,'gpa','...')+'، وأسعى إلى تطوير معارفي الأكاديمية والمهنية في هذا المجال.\n\nإن هدفي هو '+V(v,'goal','...')+'، وأؤمن بأن هذه المنحة ستكون نقطة تحول تمكنني من تحقيق ذلك ورد الجميل لمجتمعي.\n\nأرفقت لكم المستندات المطلوبة، وآمل أن يحظى طلبي باهتمامكم.\n\nوتفضلوا بقبول فائق الاحترام والتقدير،'; } },
 { id:'salarycert', n:'طلب شهادة راتب / تعريف', ic:'badge', col:'#0369a1', d:'للبنوك والسفارات والجهات الرسمية',
   f:[['to','الجهة','إدارة الموارد البشرية'],['for','الجهة الموجهة إليها','بنك ... / سفارة ...'],['type','النوع','شهادة راتب']],
   b:function(v){ return 'السادة / '+V(v,'to','إدارة الموارد البشرية')+'\nالمحترمين،\n\nالموضوع: طلب '+V(v,'type','شهادة راتب')+'\n\nتحية طيبة وبعد،\n\nأرجو التكرم بإصدار '+V(v,'type','شهادة راتب')+' باسمي موجهة إلى '+V(v,'for','...')+'، وذلك لاستكمال بعض الإجراءات الخاصة.\n\nشاكراً لكم سرعة الاستجابة.\n\nوتفضلوا بقبول فائق الاحترام،'; } },
 { id:'absence', n:'اعتذار عن غياب', ic:'event_busy', col:'#ea580c', d:'تبرير غياب بشكل رسمي',
   f:[['to','المدير','المدير المباشر'],['date','تاريخ الغياب','... / ... / 2026'],['reason','السبب','ظرف صحي طارئ',1]],
   b:function(v){ return 'السيد / '+V(v,'to','المدير المباشر')+'\nالمحترم،\n\nالموضوع: اعتذار عن غياب\n\nتحية طيبة وبعد،\n\nأعتذر عن غيابي عن العمل بتاريخ '+V(v,'date','...')+'، وذلك بسبب '+V(v,'reason','...')+'، وقد تعذّر عليّ إبلاغكم مسبقاً.\n\nوأتعهد بتعويض ما فاتني من مهام في أقرب وقت. وأرجو قبول عذري.\n\nولكم جزيل الشكر،'; } },
 { id:'promo', n:'طلب ترقية', ic:'military_tech', col:'#ca8a04', d:'للمطالبة بالترقية بناءً على الأداء',
   f:[['to','المدير','المدير العام'],['cur','المسمى الحالي','محاسب'],['next','المسمى المطلوب','محاسب أول'],['ach','الإنجازات','إعداد نظام تقارير شهري وفّر 20% من الوقت',1]],
   b:function(v){ return 'السيد / '+V(v,'to','المدير العام')+'\nالمحترم،\n\nالموضوع: طلب ترقية\n\nتحية طيبة وبعد،\n\nأعمل لديكم في وظيفة «'+V(v,'cur','...')+'»، وقد حرصت على تطوير أدائي وتحمل مسؤوليات تتجاوز نطاق وظيفتي الحالية، ومن ذلك: '+V(v,'ach','...')+'.\n\nلذا أرجو التكرم بالنظر في ترقيتي إلى وظيفة «'+V(v,'next','...')+'»، وأنا على ثقة بقدرتي على تحمل أعبائها والإسهام بشكل أكبر في تحقيق أهداف المؤسسة.\n\nوتفضلوا بقبول فائق الاحترام،'; } },
 { id:'follow', n:'متابعة طلب توظيف', ic:'forward_to_inbox', col:'#4f46e5', d:'تذكير مهذب بعد التقديم',
   f:[['to','الجهة','إدارة التوظيف'],['job','الوظيفة','مسؤول مشتريات'],['date','تاريخ التقديم','... / ... / 2026']],
   b:function(v){ return 'السادة / '+V(v,'to','إدارة التوظيف')+'\nالمحترمين،\n\nتحية طيبة،\n\nأتواصل معكم لمتابعة طلبي لوظيفة «'+V(v,'job','...')+'» الذي تقدمت به بتاريخ '+V(v,'date','...')+'. ولا زلت مهتماً جداً بالانضمام إلى فريقكم، ويسعدني تقديم أي معلومات أو مستندات إضافية.\n\nشاكراً لكم وقتكم، وأتطلع إلى ردكم.\n\nمع خالص التحية،'; } }
];
function ltById(id){ return LT.filter(function(x){return x.id===id;})[0]; }
var curLetter = null; // {id, type, v:{}, sender:{}, updatedAt}

function renderLetters(){
  var el=$('lt-list'); if(!el) return;
  var saved = letters.length ? '<div class="sec-h"><h2>خطاباتي ('+letters.length+')</h2></div>'+letters.map(function(l){ var t=ltById(l.type)||LT[0]; return '<div class="lt-item" onclick="proLt.open(\''+l.id+'\')"><div class="lt-ic" style="background:'+t.col+'1a;color:'+t.col+'">'+ic(t.ic,'fi')+'</div><div style="flex:1;min-width:0"><div class="lt-t">'+t.n+'</div><div class="lt-d">'+esc((l.v&&(l.v.to||l.v.job))||'')+' · '+fmtD(l.updatedAt)+'</div></div><button class="ibtn" onclick="event.stopPropagation();proLt.del(\''+l.id+'\')">'+ic('delete').replace('">','" style="color:var(--err);font-size:19px">')+'</button></div>'; }).join('') : '';
  el.innerHTML = saved + '<div class="sec-h" style="margin-top:8px"><h2>قوالب الخطابات ('+LT.length+')</h2></div>'
    + LT.map(function(t){ var lock=!t.free&&!isPro(); return '<div class="lt-item" onclick="proLt.create(\''+t.id+'\')"><div class="lt-ic" style="background:'+t.col+'1a;color:'+t.col+'">'+ic(t.ic,'fi')+'</div><div style="flex:1;min-width:0"><div class="lt-t">'+t.n+'</div><div class="lt-d">'+t.d+'</div></div>'+(t.free?'<span style="font-size:10px;font-weight:700;color:#16a34a;background:#dcfce7;padding:2px 8px;border-radius:10px">مجاني</span>':(lock?proTag():ic('chevron_left')))+'</div>'; }).join('');
}
function senderFrom(){ var p=(window.cv&&cv.personal)||{}; return { name:p.fullName||userName||'', phone:p.phone||'', email:p.email||'', addr:p.address||'' }; }
function guessFromCV(t){
  var v={}; var c=window.cv||{personal:{}};
  if(t.id==='cover'){ v.job=c.personal.title||''; v.skills=(c.skills||[]).slice(0,4).join('، '); v.years=c.experience&&c.experience.length?String(Math.max(1,c.experience.length*2)):''; }
  if(['resign','exper','raise','promo','apply'].indexOf(t.id)>=0 && c.personal.title){ v.job=c.personal.title; v.cur=c.personal.title; }
  return v;
}
var proLt = window.proLt = {
  create:function(type){
    var t=ltById(type); if(!t) return;
    if(!t.free && !gate('letters')) return;
    curLetter={ id:'l'+Date.now(), type:type, v:guessFromCV(t), sender:senderFrom(), updatedAt:new Date().toISOString(), isNew:true };
    G('s-letter');
  },
  open:function(id){ var l=letters.filter(function(x){return x.id===id;})[0]; if(!l) return; curLetter=JSON.parse(JSON.stringify(l)); G('s-letter'); },
  del:function(id){ openM('del'); $('del-ok').onclick=function(){ letters=letters.filter(function(x){return x.id!==id;}); saveLetters(); closeM('del'); renderLetters(); toast('تم الحذف'); }; },
  input:function(k,el){ curLetter.v[k]=el.value; proLt.preview(); },
  sinput:function(k,el){ curLetter.sender[k]=el.value; proLt.preview(); },
  html:function(){
    var t=ltById(curLetter.type), s=curLetter.sender, today=new Date().toLocaleDateString('ar-SD',{year:'numeric',month:'long',day:'numeric'});
    return '<div class="lh"><b>'+esc(s.name||'اسمك')+'</b><span>'+[s.phone,s.email,s.addr].filter(Boolean).map(esc).join(' · ')+'</span></div>'
      +'<div style="text-align:left;font-size:12px;color:#6b7280;margin-bottom:10px;white-space:normal">التاريخ: '+today+'</div>'
      +esc(t.b(curLetter.v))
      +'\n\n<b style="font-family:Cairo,sans-serif">'+esc(s.name||'')+'</b>\nالتوقيع: ....................'
      +(isPro()?'':'<div class="wm">تم الإنشاء بتطبيق سيرة</div>');
  },
  preview:function(){ var p=$('lt-paper'); if(p) p.innerHTML=proLt.html(); },
  save:function(){ curLetter.updatedAt=new Date().toISOString(); delete curLetter.isNew; var i=letters.findIndex(function(x){return x.id===curLetter.id;}); var c=JSON.parse(JSON.stringify(curLetter)); if(i>=0) letters[i]=c; else letters.unshift(c); saveLetters(); toast('تم حفظ الخطاب ✓'); },
  print:function(){ proLt.save(); printHtml('<div class="paper" style="box-shadow:none;border:none;font-size:14px">'+proLt.html()+'</div>'); },
  word:function(){ proLt.save(); var t=ltById(curLetter.type); var h='<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;direction:rtl;margin:50px;font-size:13pt;line-height:1.9;white-space:pre-wrap}.lh{border-bottom:2px solid #002045;padding-bottom:8px;margin-bottom:14px;white-space:normal}.lh b{font-size:16pt;color:#002045;display:block}.wm{color:#999;font-size:9pt;text-align:center;margin-top:30px}</style></head><body>'+proLt.html()+'</body></html>'; dlFile('﻿'+h,'application/msword',t.n+'.doc'); toast('تم إنشاء ملف Word ✓'); },
  copy:function(){ var t=ltById(curLetter.type); var txt=t.b(curLetter.v)+'\n\n'+(curLetter.sender.name||''); copyText(txt); }
};
function copyText(txt){
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(function(){toast('تم النسخ ✓');},fallback); } else fallback();
  function fallback(){ var ta=document.createElement('textarea'); ta.value=txt; document.body.appendChild(ta); ta.select(); try{document.execCommand('copy');toast('تم النسخ ✓');}catch(e){toast('تعذّر النسخ');} ta.remove(); }
}
function renderLetter(){
  var t=ltById(curLetter.type), el=$('lt-edit'); if(!el) return;
  $('lt-title').textContent=t.n;
  var s=curLetter.sender;
  el.innerHTML = '<div class="card" style="margin-bottom:12px"><div style="'+CAIRO+'font-weight:700;color:var(--p);margin-bottom:10px;display:flex;align-items:center;gap:6px">'+ic('edit_note','fi')+'تفاصيل الخطاب</div>'
    + t.f.map(function(f){ var val=esc(curLetter.v[f[0]]||''); return '<div style="margin-bottom:10px"><label class="flbl">'+f[1]+'</label>'+(f[3]?'<textarea class="fld" rows="3" placeholder="'+esc(f[2])+'" oninput="proLt.input(\''+f[0]+'\',this)">'+val+'</textarea>':'<input class="fld" placeholder="'+esc(f[2])+'" value="'+val+'" oninput="proLt.input(\''+f[0]+'\',this)"/>')+'</div>'; }).join('')
    + '<details style="margin-top:4px"><summary style="cursor:pointer;font-size:13px;font-weight:700;color:var(--s)">بيانات المرسل (تُملأ من سيرتك)</summary><div style="margin-top:10px">'
    + [['name','الاسم'],['phone','الهاتف'],['email','البريد'],['addr','العنوان']].map(function(f){ return '<div style="margin-bottom:8px"><label class="flbl">'+f[1]+'</label><input class="fld" value="'+esc(s[f[0]]||'')+'" oninput="proLt.sinput(\''+f[0]+'\',this)"/></div>'; }).join('')
    + '</div></details></div>'
    + '<div class="sec-h"><h2>المعاينة</h2></div><div id="lt-paper" class="paper"></div><div style="height:16px"></div>';
  proLt.preview();
}

/* ═══════════════════════════ 4) الملاحظات ═══════════════════════════ */
var NKEY='sira_notes';
var notes=[]; try{ notes=JSON.parse(localStorage.getItem(NKEY)||'[]'); }catch(e){}
function saveNotes(){ try{ localStorage.setItem(NKEY, JSON.stringify(notes)); }catch(e){} }
var NCOL=['#ffffff','#fef3c7','#dcfce7','#dbeafe','#fce7f3','#ede9fe','#ffedd5','#e0f2fe'];
var NT=[
 {id:'blank',n:'ملاحظة فارغة',ic:'note_add',col:'#64748b',free:1,c:'#ffffff',body:''},
 {id:'todo',n:'قائمة مهام',ic:'checklist',col:'#16a34a',free:1,c:'#dcfce7',body:'# مهام اليوم\n[ ] \n[ ] \n[ ] \n\n# لاحقاً\n[ ] '},
 {id:'meeting',n:'محضر اجتماع',ic:'groups',col:'#2563eb',free:1,c:'#dbeafe',body:'# بيانات الاجتماع\n- التاريخ: \n- الحاضرون: \n- الموضوع: \n\n# النقاط المطروحة\n- \n- \n\n# القرارات\n- \n\n# المهام والمسؤوليات\n[ ] المهمة — المسؤول — الموعد\n[ ] '},
 {id:'interview',n:'التحضير لمقابلة عمل',ic:'record_voice_over',col:'#7c3aed',c:'#ede9fe',body:'# عن الشركة\n- النشاط: \n- الرؤية والقيم: \n- المنافسون: \n\n# أسئلة متوقعة وإجاباتي\n- حدثني عن نفسك: \n- لماذا تريد العمل معنا؟ \n- نقاط قوتك وضعفك: \n- أين ترى نفسك بعد 5 سنوات؟ \n- موقف صعب واجهته وكيف تعاملت معه (STAR): \n\n# أسئلة سأطرحها\n- كيف يبدو يوم العمل المعتاد؟\n- ما معايير النجاح في هذه الوظيفة؟\n\n# قبل المقابلة\n[ ] طباعة نسخ من السيرة الذاتية\n[ ] تجهيز الشهادات الأصلية\n[ ] تحديد الطريق والوصول مبكراً 15 دقيقة\n[ ] تجهيز الملابس'},
 {id:'tracker',n:'متتبع طلبات التوظيف',ic:'work_history',col:'#0891b2',c:'#e0f2fe',body:'# الطلبات المرسلة\n[ ] الشركة — الوظيفة — تاريخ التقديم — الحالة\n[ ] \n[ ] \n\n# مقابلات قادمة\n- \n\n# المتابعات المطلوبة\n[ ] إرسال خطاب متابعة بعد أسبوع\n[ ] '},
 {id:'daily',n:'مخطط يومي',ic:'today',col:'#f59e0b',c:'#fef3c7',body:'# أهم 3 أولويات\n[ ] \n[ ] \n[ ] \n\n# الجدول\n- 08:00 \n- 10:00 \n- 12:00 \n- 14:00 \n- 16:00 \n\n# ملاحظات\n- \n\n# امتنان اليوم\n- '},
 {id:'weekly',n:'مراجعة أسبوعية',ic:'date_range',col:'#0d9488',c:'#dcfce7',body:'# ما الذي أنجزته؟\n- \n\n# ما الذي لم يكتمل ولماذا؟\n- \n\n# ما الذي تعلمته؟\n- \n\n# أهداف الأسبوع القادم\n[ ] \n[ ] \n[ ] '},
 {id:'study',n:'خطة مذاكرة',ic:'menu_book',col:'#4f46e5',c:'#ede9fe',body:'# المادة / الدورة\n- الاسم: \n- موعد الامتحان: \n\n# المحاور\n[ ] المحور 1\n[ ] المحور 2\n[ ] المحور 3\n\n# الجدول الأسبوعي\n- السبت: \n- الأحد: \n- الإثنين: \n\n# مراجعة نهائية\n[ ] حل نماذج سابقة\n[ ] مراجعة الملخصات'},
 {id:'project',n:'خطة مشروع',ic:'rocket_launch',col:'#dc2626',c:'#ffedd5',body:'# الهدف\n- \n\n# النطاق والمخرجات\n- \n\n# المراحل\n[ ] التخطيط — الموعد: \n[ ] التنفيذ — الموعد: \n[ ] الاختبار — الموعد: \n[ ] الإطلاق — الموعد: \n\n# الفريق\n- \n\n# المخاطر والحلول\n- \n\n# الميزانية\n- '},
 {id:'goals',n:'أهداف ذكية SMART',ic:'flag',col:'#ca8a04',c:'#fef3c7',body:'# الهدف\n- \n\n# محدد (Specific)\n- \n# قابل للقياس (Measurable)\n- \n# قابل للتحقيق (Achievable)\n- \n# واقعي (Relevant)\n- \n# محدد بزمن (Time-bound)\n- \n\n# الخطوات\n[ ] \n[ ] \n[ ] '},
 {id:'budget',n:'ميزانية شهرية',ic:'account_balance_wallet',col:'#059669',c:'#dcfce7',body:'# الدخل\n- الراتب: \n- دخل إضافي: \n\n# المصروفات الثابتة\n- السكن: \n- الكهرباء والماء: \n- المواصلات: \n- الإنترنت والهاتف: \n\n# المصروفات المتغيرة\n- الطعام: \n- أخرى: \n\n# الادخار\n[ ] ادخار 10% من الدخل\n\n# الملخص\n- إجمالي الدخل: \n- إجمالي المصروفات: \n- المتبقي: '},
 {id:'reading',n:'ملخص كتاب / دورة',ic:'auto_stories',col:'#9333ea',c:'#fce7f3',body:'# البيانات\n- العنوان: \n- المؤلف / المدرب: \n\n# الفكرة الرئيسية\n- \n\n# أهم 5 أفكار\n- \n- \n- \n- \n- \n\n# اقتباسات\n- \n\n# كيف سأطبقها؟\n[ ] '},
 {id:'career',n:'خطة التطوير المهني',ic:'stairs',col:'#1d4ed8',c:'#dbeafe',body:'# أين أنا الآن؟\n- المسمى: \n- المهارات الحالية: \n\n# أين أريد أن أكون بعد سنة؟\n- \n\n# المهارات المطلوب تطويرها\n[ ] \n[ ] \n\n# الدورات والشهادات المستهدفة\n[ ] \n[ ] \n\n# شبكة العلاقات\n[ ] التواصل مع 3 أشخاص في مجالي شهرياً'}
];
var curNote=null, noteMode='view';
function noteById(id){ return notes.filter(function(n){return n.id===id;})[0]; }
function renderNotes(){
  var el=$('nt-list'); if(!el) return;
  var q=(($('nt-q')||{}).value||'').trim();
  var list=notes.slice().sort(function(a,b){ return (b.pin?1:0)-(a.pin?1:0) || new Date(b.updatedAt)-new Date(a.updatedAt); });
  if(q) list=list.filter(function(n){ return (n.title+' '+n.body).indexOf(q)>=0; });
  var cnt = isPro() ? notes.length+' ملاحظة' : notes.length+' / '+CFG.freeNoteLimit+' ملاحظة';
  $('nt-cnt').textContent=cnt;
  el.innerHTML = list.length ? '<div class="nt-grid">'+list.map(function(n){ var done=(n.body.match(/^\[x\]/gmi)||[]).length, all=(n.body.match(/^\[( |x)\]/gmi)||[]).length; return '<div class="nt-card" style="background:'+n.color+'" onclick="proNt.open(\''+n.id+'\')">'+(n.pin?ic('push_pin','fi nt-pin'):'')+'<div class="h">'+esc(n.title||'بدون عنوان')+'</div><div class="b">'+esc(n.body.replace(/^# /gm,'').replace(/^\[ \] /gm,'☐ ').replace(/^\[x\] /gmi,'☑ ').slice(0,180))+'</div><div class="m">'+ic('schedule').replace('">','" style="font-size:12px">')+fmtD(n.updatedAt)+(all?' · ✓ '+done+'/'+all:'')+'</div></div>'; }).join('')+'</div>'
    : '<div style="text-align:center;padding:26px 10px;color:var(--onv)">'+ic('sticky_note_2').replace('">','" style="font-size:46px;opacity:.25;display:block;margin-bottom:6px">')+'<div style="font-size:13px">'+(q?'لا توجد نتائج':'لا توجد ملاحظات بعد — اختر قالباً للبدء')+'</div></div>';
  var tg=$('nt-tpls');
  if(tg) tg.innerHTML = NT.map(function(t){ var lock=!t.free&&!isPro(); return '<button class="tcard" style="min-height:0;padding:12px" onclick="proNt.create(\''+t.id+'\')">'+(lock?proTag():'')+'<div class="ic" style="background:'+t.col+'1a;width:36px;height:36px">'+ic(t.ic,'fi').replace('">','" style="color:'+t.col+';font-size:20px">')+'</div><div class="tt" style="font-size:13px">'+t.n+'</div></button>'; }).join('');
}
function mdView(body){
  return body.split('\n').map(function(line,i){
    if(/^# /.test(line)) return '<h3>'+esc(line.slice(2))+'</h3>';
    var m=line.match(/^\[( |x)\] ?(.*)$/i);
    if(m) return '<div class="ck'+(m[1].toLowerCase()==='x'?' done':'')+'" onclick="proNt.toggle('+i+')"><span class="bx"></span><span class="tx">'+(esc(m[2])||'&nbsp;')+'</span></div>';
    if(/^- /.test(line)) return '<div class="li">'+esc(line.slice(2))+'</div>';
    if(!line.trim()) return '<div style="height:6px"></div>';
    return '<div>'+esc(line)+'</div>';
  }).join('');
}
var proNt = window.proNt = {
  create:function(id){
    var t=NT.filter(function(x){return x.id===id;})[0]; if(!t) return;
    if(!t.free && !gate('notes')) return;
    if(!isPro() && notes.length>=CFG.freeNoteLimit){ openPaywall('notelimit'); return; }
    curNote={ id:'n'+Date.now(), title:t.id==='blank'?'':t.n, body:t.body, color:t.c, pin:false, updatedAt:new Date().toISOString() };
    notes.unshift(curNote); saveNotes(); noteMode='edit'; G('s-note');
  },
  open:function(id){ curNote=noteById(id); if(!curNote) return; noteMode='view'; G('s-note'); },
  save:function(){ if(!curNote) return; curNote.updatedAt=new Date().toISOString(); saveNotes(); },
  mode:function(m){ noteMode=m; renderNote(); },
  toggle:function(i){ var ls=curNote.body.split('\n'); var m=ls[i].match(/^\[( |x)\]/i); if(!m) return; ls[i]=(m[1]===' '?'[x]':'[ ]')+ls[i].slice(3); curNote.body=ls.join('\n'); proNt.save(); renderNote(); },
  color:function(c){ curNote.color=c; proNt.save(); renderNote(); },
  pin:function(){ curNote.pin=!curNote.pin; proNt.save(); renderNote(); toast(curNote.pin?'تم التثبيت':'تم إلغاء التثبيت'); },
  del:function(){ openM('del'); $('del-ok').onclick=function(){ notes=notes.filter(function(n){return n.id!==curNote.id;}); saveNotes(); closeM('del'); curNote=null; G('s-notes',true); toast('تم الحذف'); }; },
  ins:function(txt){ var ta=$('nt-body'); if(!ta) return; var s=ta.selectionStart, pre=ta.value.slice(0,s), nl=(pre&&!/\n$/.test(pre))?'\n':''; ta.value=pre+nl+txt+ta.value.slice(ta.selectionEnd); curNote.body=ta.value; proNt.save(); ta.focus(); var p=(pre+nl+txt).length; ta.setSelectionRange(p,p); },
  share:function(){ var txt=(curNote.title?curNote.title+'\n\n':'')+curNote.body.replace(/^# /gm,'').replace(/^\[ \] /gm,'☐ ').replace(/^\[x\] /gmi,'☑ '); if(navigator.share){ navigator.share({title:curNote.title||'ملاحظة',text:txt}).catch(function(){}); } else copyText(txt); },
  print:function(){ if(!gate('export')) return; printHtml('<div style="font-family:Tajawal,sans-serif;direction:rtl;text-align:right"><h1 style="font-family:Cairo,sans-serif;color:#002045;border-bottom:2px solid #002045;padding-bottom:6px">'+esc(curNote.title||'ملاحظة')+'</h1><div class="nt-view">'+mdView(curNote.body)+'</div></div>'); }
};
function renderNote(){
  var el=$('nt-edit'); if(!el||!curNote) return;
  $('nt-pinbtn').innerHTML=ic('push_pin', curNote.pin?'fi':'');
  $('s-note').querySelector('.sb').style.background=curNote.color;
  var tabs='<div style="display:flex;gap:6px;margin-bottom:12px"><button class="fchip'+(noteMode==='view'?' on':'')+'" onclick="proNt.mode(\'view\')">'+'عرض'+'</button><button class="fchip'+(noteMode==='edit'?' on':'')+'" onclick="proNt.mode(\'edit\')">تحرير</button><div style="flex:1"></div><div class="nt-colors">'+NCOL.map(function(c){return '<button class="'+(c===curNote.color?'on':'')+'" style="background:'+c+';width:24px;height:24px" onclick="proNt.color(\''+c+'\')"></button>';}).join('')+'</div></div>';
  if(noteMode==='edit'){
    el.innerHTML=tabs+'<input class="fld" style="'+CAIRO+'font-size:18px;font-weight:700;margin-bottom:10px;background:rgba(255,255,255,.7)" placeholder="العنوان" value="'+esc(curNote.title)+'" oninput="proNt_t(this)"/>'
      +'<div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap"><button class="fchip" onclick="proNt.ins(\'# \')"># عنوان</button><button class="fchip" onclick="proNt.ins(\'[ ] \')">☐ مهمة</button><button class="fchip" onclick="proNt.ins(\'- \')">• نقطة</button><button class="fchip" onclick="proNt.ins(new Date().toLocaleDateString(\'ar-SD\'))">📅 التاريخ</button></div>'
      +'<textarea id="nt-body" class="fld" style="min-height:52vh;line-height:1.9;background:rgba(255,255,255,.7)" placeholder="اكتب ملاحظتك..." oninput="proNt_b(this)">'+esc(curNote.body)+'</textarea>';
  } else {
    el.innerHTML=tabs+'<h1 style="'+CAIRO+'font-size:20px;font-weight:800;color:var(--p);margin-bottom:6px">'+esc(curNote.title||'بدون عنوان')+'</h1><div style="font-size:11px;color:var(--onv);margin-bottom:10px">آخر تعديل: '+fmtD(curNote.updatedAt)+'</div><div class="nt-view">'+(curNote.body.trim()?mdView(curNote.body):'<div style="color:var(--onv)">ملاحظة فارغة — اضغط «تحرير»</div>')+'</div>';
  }
}
window.proNt_t=function(el){ curNote.title=el.value; proNt.save(); };
window.proNt_b=function(el){ curNote.body=el.value; proNt.save(); };

/* ═══════════════════════════ 5) محلل السيرة (ATS) ═══════════════════════════ */
var VERBS=['قمت','أدرت','طورت','أنشأت','حققت','قدت','نفذت','صممت','حسنت','رفعت','خفضت','أشرفت','نظمت','أسست','ساهمت','أطلقت','درّبت','دربت','وفرت','زدت','بنيت','أعددت','حللت','تابعت','نسقت','أنجزت','مسؤول'];
function analyze(c){
  var p=c.personal, R=[];
  function add(ok, w, t, tip, pro){ R.push({ok:ok, w:w, t:t, tip:tip, pro:pro}); }
  add(!!p.fullName && !!p.title, 10, 'الاسم والمسمى الوظيفي', 'أضف مسمى وظيفياً واضحاً يطابق الوظيفة المستهدفة (مثل: محاسب أول).');
  add(!!p.email && !!p.phone, 10, 'بيانات التواصل', 'أضف البريد الإلكتروني ورقم الهاتف — أصحاب العمل يتصلون فوراً بالمرشح المتميز.');
  var sl=(c.summary||'').length;
  add(sl>=150 && sl<=700, 12, 'الملخص المهني', sl<150?'الملخص قصير جداً ('+sl+' حرف). اكتب 3–4 جمل (150–600 حرف) تلخص خبرتك وقيمتك.':'الملخص طويل ('+sl+' حرف). اختصره إلى 3–4 جمل مركزة.', 0);
  add(c.experience.length>=1, 12, 'الخبرة العملية', 'أضف خبرة عملية واحدة على الأقل — حتى التدريب أو العمل التطوعي يُحتسب.');
  var withDesc=c.experience.filter(function(e){return (e.description||'').length>=40;}).length;
  add(c.experience.length && withDesc===c.experience.length, 10, 'وصف المهام', 'اكتب وصفاً (40 حرفاً على الأقل) لكل خبرة يوضح مسؤولياتك وإنجازاتك.', 1);
  var allText=(c.summary||'')+' '+c.experience.map(function(e){return e.description||'';}).join(' ');
  var hasNum=/[0-9٠-٩]+\s*(%|٪|مليون|ألف|عميل|مشروع|موظف|سنة|سنوات)?/.test(c.experience.map(function(e){return e.description||'';}).join(' '));
  add(hasNum, 10, 'إنجازات قابلة للقياس', 'استخدم أرقاماً: «رفعت المبيعات 25%»، «أدرت فريقاً من 8 موظفين». الأرقام تضاعف فرص القبول.', 1);
  var vc=VERBS.filter(function(v){return allText.indexOf(v)>=0;}).length;
  add(vc>=3, 8, 'أفعال إنجاز قوية', 'ابدأ الجمل بأفعال قوية مثل: أدرت، طورت، حققت، أطلقت، حسّنت. (وُجد '+vc+')', 1);
  add(c.skills.length>=6, 10, 'المهارات', 'أضف 6–12 مهارة تجمع بين التقنية (Excel، برامج تخصصك) والشخصية (القيادة، التواصل). لديك '+c.skills.length+'.');
  add(c.education.length>=1, 10, 'التعليم', 'أضف مؤهلك الدراسي مع اسم المؤسسة وسنة التخرج.');
  add(c.courses.length>=1, 4, 'الدورات والشهادات', 'أضف الدورات التدريبية والشهادات المهنية — تميزك عن المنافسين.', 1);
  add(!!p.photo, 4, 'الصورة الشخصية', 'صورة رسمية بخلفية فاتحة تعطي انطباعاً احترافياً (مستحسنة في السوق السوداني والخليجي).', 1);
  var score=0, tot=0; R.forEach(function(r){ tot+=r.w; if(r.ok) score+=r.w; });
  return { score:Math.round(score/tot*100), items:R };
}
function renderAnalyzer(){
  var el=$('an-body'); if(!el) return;
  var src = window.cv && (cv.personal.fullName||cvList.length===0) ? cv : (cvList[0]||cv);
  var sel = '<select class="fld" style="margin-bottom:14px" onchange="proAn(this.value)">'+(cvList.length?cvList.map(function(c){return '<option value="'+c.id+'"'+(c.id===anId?' selected':'')+'>'+esc(c.personal.fullName||'سيرة بدون اسم')+' — '+esc(c.personal.title||'')+'</option>';}).join(''):'<option>السيرة الحالية</option>')+'</select>';
  if(anId){ var f=cvList.filter(function(c){return c.id===anId;})[0]; if(f) src=f; }
  var a=analyze(src), col=a.score>=80?'#16a34a':a.score>=55?'#d97706':'#dc2626', lbl=a.score>=80?'ممتازة':a.score>=55?'جيدة — تحتاج تحسينات':'ضعيفة — تحتاج عملاً';
  var C=2*Math.PI*56, off=C*(1-a.score/100);
  var pro=isPro();
  el.innerHTML = sel + '<div class="card" style="text-align:center;margin-bottom:14px"><div class="ring"><svg width="132" height="132"><circle cx="66" cy="66" r="56" stroke="#eef0f4" stroke-width="12" fill="none"/><circle cx="66" cy="66" r="56" stroke="'+col+'" stroke-width="12" fill="none" stroke-linecap="round" stroke-dasharray="'+C+'" stroke-dashoffset="'+off+'" style="transition:stroke-dashoffset .8s"/></svg><div class="v"><b>'+a.score+'</b><span>من 100</span></div></div><div style="'+CAIRO+'font-weight:800;font-size:16px;color:'+col+'">'+lbl+'</div><div style="font-size:12px;color:var(--onv);margin-top:4px">تقييم توافق السيرة مع أنظمة الفرز (ATS) ومعايير مسؤولي التوظيف</div></div>'
   + '<div class="card" style="margin-bottom:14px">'+a.items.map(function(r){ var locked=r.pro&&!pro; return '<div class="chk">'+(r.ok?ic('check_circle','fi').replace('">','" style="color:#16a34a">'):ic(locked?'lock':'error','fi').replace('">','" style="color:'+(locked?'#d4a24c':'#dc2626')+'">'))+'<div style="flex:1"><b>'+r.t+'</b>'+(r.ok?'<span class="d">ممتاز ✓</span>':'<span class="d" style="'+(locked?'filter:blur(4px);user-select:none':'')+'">'+r.tip+'</span>')+'</div></div>'; }).join('')+'</div>'
   + (pro?'':'<div class="pro-banner" onclick="openPaywall(\'analyzer\')"><span class="pro-tag">'+ic('workspace_premium','fi')+'PRO</span><h3>اكشف كل التوصيات</h3><p>احصل على النصائح الكاملة ومكتبة العبارات الاحترافية لرفع تقييمك إلى 90+.</p><span class="cta">ترقية الآن '+ic('arrow_back')+'</span></div>')
   + '<button class="btnp" onclick="openCV(\''+(src.id||'')+'\');setTimeout(editCV,50)">'+ic('edit')+'تحسين السيرة الآن</button><div style="height:16px"></div>';
}
var anId=null; window.proAn=function(id){ anId=id; renderAnalyzer(); };

/* ═══════════════════════════ 6) مكتبة العبارات الاحترافية ═══════════════════════════ */
var PH = {
 'محاسب':{s:['محاسب معتمد بخبرة تزيد عن 5 سنوات في إعداد القوائم المالية والتسويات البنكية وإدارة الحسابات الدائنة والمدينة. متمكن من أنظمة ERP وبرنامج Excel المتقدم، وأتميز بالدقة العالية والالتزام بالمعايير المحاسبية الدولية (IFRS).','محاسب طموح حاصل على بكالوريوس المحاسبة، أمتلك أساساً قوياً في المحاسبة المالية والتكاليف وإعداد التقارير الشهرية، وأسعى للمساهمة في تحسين الأداء المالي للمؤسسة.'],b:['أعددت القوائم المالية الشهرية والسنوية وفق معايير IFRS بنسبة دقة 100%.','خفضت زمن إقفال الحسابات الشهري من 10 أيام إلى 5 أيام عبر أتمتة التسويات.','أدرت حسابات أكثر من 200 مورد وعميل وتابعت التحصيل بنسبة نجاح 95%.'],k:['IFRS','Excel المتقدم','أنظمة ERP','QuickBooks','التسويات البنكية','إعداد الميزانيات','تحليل التكاليف','الضرائب والزكاة']},
 'مهندس':{s:['مهندس مدني بخبرة 6 سنوات في الإشراف على تنفيذ المشاريع الإنشائية ومتابعة الجودة والجداول الزمنية. متمكن من AutoCAD وPrimavera، وأتميز بالقدرة على قيادة الفرق الميدانية وحل المشكلات الفنية بكفاءة.','مهندس حديث التخرج شغوف بالتصميم والتنفيذ، أمتلك معرفة قوية ببرامج التصميم الهندسي وخبرة تدريبية ميدانية، وأسعى لتطبيق معارفي في بيئة عمل احترافية.'],b:['أشرفت على تنفيذ مشروع سكني بقيمة 3 ملايين دولار وتسليمه قبل الموعد بشهر.','خفضت هدر المواد بنسبة 15% من خلال تحسين التخطيط ومتابعة الكميات.','قدت فريقاً ميدانياً من 25 عاملاً وفنياً مع الحفاظ على سجل سلامة خالٍ من الحوادث.'],k:['AutoCAD','Revit','Primavera P6','إدارة المشاريع','حساب الكميات','ضبط الجودة','السلامة المهنية','قراءة المخططات']},
 'معلم':{s:['معلم متميز بخبرة 8 سنوات في تدريس المرحلة الثانوية، أتبنى أساليب التعلم النشط ودمج التقنية في الفصل. ساهمت في رفع نسب نجاح الطلاب وتطوير المناهج والأنشطة اللاصفية.','معلم شغوف بالتعليم وتنمية قدرات الطلاب، أمتلك مهارات عالية في إدارة الصف والتواصل مع أولياء الأمور، وأسعى لخلق بيئة تعليمية محفزة.'],b:['رفعت نسبة نجاح طلابي في الشهادة السودانية من 78% إلى 94% خلال عامين.','صممت ونفذت برنامجاً للتقوية استفاد منه أكثر من 120 طالباً.','دربت 15 معلماً جديداً على استراتيجيات التعلم النشط وإدارة الصف.'],k:['التعلم النشط','إدارة الصف','التقويم التربوي','إعداد الخطط الدراسية','التعليم الإلكتروني','Google Classroom','التواصل الفعال','الإرشاد الطلابي']},
 'طبيب / تمريض':{s:['طبيب عام بخبرة 4 سنوات في أقسام الطوارئ والباطنية، أتميز بسرعة التشخيص واتخاذ القرار تحت الضغط، وملتزم بأعلى معايير رعاية المرضى والسلامة الطبية.','ممرض/ة مرخص/ة بخبرة في العناية المركزة ورعاية المرضى، أتميز بالتعاطف والدقة في تنفيذ الخطط العلاجية والعمل ضمن فريق طبي متعدد التخصصات.'],b:['قدمت الرعاية لأكثر من 40 مريضاً يومياً في قسم الطوارئ بمعدل رضا مرتفع.','ساهمت في خفض معدل العدوى المكتسبة بنسبة 20% عبر تطبيق بروتوكولات التعقيم.','شاركت في حملات صحية مجتمعية وصلت إلى أكثر من 5,000 مستفيد.'],k:['الإسعافات المتقدمة ACLS','BLS','التشخيص السريري','مكافحة العدوى','السجلات الطبية الإلكترونية','رعاية المرضى','العمل تحت الضغط','التثقيف الصحي']},
 'مطور برمجيات':{s:['مطور برمجيات Full-Stack بخبرة 5 سنوات في بناء تطبيقات الويب والجوال باستخدام React وNode.js. أتميز بكتابة كود نظيف قابل للتوسع، والعمل بمنهجية Agile ضمن فرق متعددة.','مطور ويب حديث التخرج شغوف بالتقنيات الحديثة، أنجزت عدة مشاريع شخصية ومفتوحة المصدر، وأسعى للانضمام إلى فريق تقني يتيح لي النمو السريع.'],b:['طورت تطبيقاً للدفع الإلكتروني يخدم أكثر من 50,000 مستخدم نشط.','حسّنت سرعة تحميل الموقع بنسبة 60% عبر تحسين الاستعلامات والتخزين المؤقت.','أطلقت واجهة برمجية REST تتعامل مع مليون طلب يومياً بمعدل توفر 99.9%.'],k:['JavaScript','React','Node.js','Python','SQL','Git','REST APIs','Docker']},
 'مبيعات وتسويق':{s:['أخصائي مبيعات وتسويق بخبرة 6 سنوات في تطوير الأعمال وإدارة علاقات العملاء، حققت باستمرار أهداف المبيعات وتجاوزتها، وأمتلك مهارات تفاوض وإقناع عالية.','مسوق رقمي مبدع متخصص في إدارة حملات وسائل التواصل الاجتماعي وصناعة المحتوى، أعتمد على تحليل البيانات لتحسين النتائج وزيادة العائد على الاستثمار.'],b:['حققت 130% من هدف المبيعات السنوي لثلاث سنوات متتالية.','زدت عدد متابعي صفحات الشركة من 5 آلاف إلى 80 ألف خلال عام واحد.','أبرمت عقوداً جديدة بقيمة 500 ألف دولار مع عملاء من القطاع الخاص.'],k:['التفاوض','إدارة علاقات العملاء CRM','التسويق الرقمي','Meta Ads','تحليل السوق','صناعة المحتوى','خدمة العملاء','Google Analytics']},
 'إداري / سكرتارية':{s:['موظف إداري محترف بخبرة 5 سنوات في إدارة المكاتب وتنظيم الملفات والمراسلات وتنسيق الاجتماعات. أتميز بالدقة والتنظيم العالي وإتقان برامج Microsoft Office.','سكرتير/ة تنفيذي/ة بخبرة في دعم الإدارة العليا وإدارة الجداول والمواعيد والسفر، أتعامل مع المعلومات بسرية تامة واحترافية عالية.'],b:['نظمت أرشيف الشركة إلكترونياً مما وفّر 40% من وقت البحث عن المستندات.','نسقت أكثر من 200 اجتماع وفعالية سنوياً دون أي تعارض في المواعيد.','أدرت المراسلات الرسمية مع أكثر من 50 جهة حكومية وخاصة.'],k:['Microsoft Office','إدارة المكاتب','الأرشفة الإلكترونية','كتابة المراسلات','تنظيم الاجتماعات','إدارة الوقت','السرية','خدمة العملاء']},
 'موارد بشرية':{s:['أخصائي موارد بشرية بخبرة 5 سنوات في التوظيف والتدريب وإدارة شؤون الموظفين، ملم بقانون العمل السوداني، وأسعى لبناء بيئة عمل محفزة ترفع الأداء والولاء.'],b:['وظفت أكثر من 120 موظفاً في تخصصات متنوعة وخفضت زمن التوظيف بنسبة 35%.','صممت برنامج تقييم أداء ربط الحوافز بالنتائج ورفع الإنتاجية 18%.','خفضت معدل دوران الموظفين من 22% إلى 12% خلال عامين.'],k:['التوظيف والاستقطاب','قانون العمل','تقييم الأداء','التدريب والتطوير','الرواتب والأجور','إدارة شؤون الموظفين','المقابلات','HRIS']},
 'خريج جديد':{s:['خريج حديث بتقدير ممتاز، أمتلك أساساً أكاديمياً قوياً وخبرة تدريبية عملية، وأتميز بسرعة التعلم والعمل ضمن فريق، وأسعى لبدء مسيرتي المهنية في بيئة تتيح لي التطور والإسهام الفعال.','طالب/ة طموح/ة في السنة الأخيرة، شاركت في أنشطة تطوعية وطلابية متعددة صقلت مهاراتي القيادية والتواصلية، وأبحث عن فرصة تدريب أو وظيفة مبتدئة.'],b:['أنجزت مشروع تخرج حصل على أعلى تقدير في الدفعة.','شاركت في تنظيم فعالية طلابية حضرها أكثر من 500 شخص.','أكملت تدريباً عملياً لمدة 3 أشهر في شركة رائدة في مجال تخصصي.'],k:['سرعة التعلم','العمل الجماعي','التواصل','Microsoft Office','حل المشكلات','إدارة الوقت','اللغة الإنجليزية','القيادة']}
};
var phCat='محاسب';
function renderPhrases(){
  var el=$('ph-body'); if(!el) return;
  var d=PH[phCat], pro=isPro();
  var chips='<div class="sbh" style="display:flex;gap:7px;overflow-x:auto;padding-bottom:10px;margin-bottom:6px">'+Object.keys(PH).map(function(k){return '<button class="fchip'+(k===phCat?' on':'')+'" onclick="proPh(\''+k+'\')">'+k+'</button>';}).join('')+'</div>';
  function card(txt, i, kind){ var locked=!pro&&i>0; return '<div class="phr" style="'+(locked?'position:relative':'')+'"><div style="'+(locked?'filter:blur(4px);user-select:none':'')+'">'+esc(txt)+'</div><div class="act">'+(locked?'<button onclick="openPaywall(\'phrases\')">'+ic('lock')+'متاح في برو</button>':(kind==='s'?'<button onclick="proPhUse(\'s\','+i+')">'+ic('add')+'استخدم كملخص</button>':'')+'<button onclick="proPhCopy(\''+kind+'\','+i+')">'+ic('content_copy')+'نسخ</button>')+'</div></div>'; }
  el.innerHTML = chips
    + '<div class="sec-h"><h2>ملخصات مهنية</h2></div>'+d.s.map(function(t,i){return card(t,i,'s');}).join('')
    + '<div class="sec-h"><h2>إنجازات للخبرة العملية</h2></div>'+d.b.map(function(t,i){return card(t,i,'b');}).join('')
    + '<div class="sec-h"><h2>مهارات مقترحة</h2>'+(pro?'<button class="fchip" onclick="proPhSkills()">+ أضف الكل لسيرتي</button>':'')+'</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:18px">'+d.k.map(function(k,i){var locked=!pro&&i>2; return '<span class="chip" style="'+(locked?'filter:blur(3px)':'')+'">'+esc(k)+'</span>';}).join('')+'</div>';
}
window.proPh=function(k){ phCat=k; renderPhrases(); };
window.proPhCopy=function(kind,i){ copyText(PH[phCat][kind][i]); };
window.proPhUse=function(kind,i){ if(i>0&&!gate('phrases')) return; cv.summary=PH[phCat].s[i]; autoSave(); syncList(); toast('تم وضعه كملخص لسيرتك الحالية ✓'); };
window.proPhSkills=function(){ if(!gate('phrases')) return; var n=0; PH[phCat].k.forEach(function(k){ if(cv.skills.indexOf(k)<0){ cv.skills.push(k); n++; } }); autoSave(); syncList(); toast('تمت إضافة '+n+' مهارة ✓'); };
function syncList(){ var i=cvList.findIndex(function(c){return c.id===cv.id;}); if(i>=0){ cvList[i]=JSON.parse(JSON.stringify(cv)); autoSave(); } }

/* ═══════════════════════════ 7) شاشة الاشتراك (Paywall) ═══════════════════════════ */
var selPlan='yearly', pwReason='';
var REASONS={ tpl:'هذا القالب حصري لمشتركي برو', cvlimit:'وصلت للحد المجاني ('+CFG.freeCvLimit+' سير)', notelimit:'وصلت للحد المجاني من الملاحظات', letters:'هذا الخطاب متاح لمشتركي برو', notes:'هذا القالب متاح لمشتركي برو', analyzer:'التحليل الكامل متاح لمشتركي برو', phrases:'مكتبة العبارات الكاملة متاحة لمشتركي برو', custom:'تخصيص الألوان متاح لمشتركي برو', export:'التصدير متاح لمشتركي برو', english:'السيرة بالإنجليزية متاحة لمشتركي برو' };
window.openPaywall=function(reason){ pwReason=reason||''; G('s-pro'); };
function price(k){ return storePrices[k] || CFG.fallbackPrice[k]; }
function renderPro(){
  var el=$('pw-body'); if(!el) return;
  var p=getPro(), act=isPro();
  var feats=[
    ['style','+'+NEW_T.length+' قالب سيرة فاخر','كل القوالب ('+T.length+') بدون إعلانات'],
    ['mail',''+LT.length+' قالب خطاب رسمي','تقديم، استقالة، توصية، إجازة، ترقية...'],
    ['sticky_note_2',NT.length+' قالب ملاحظات ذكية','تحضير مقابلات، متتبع وظائف، خطط...'],
    ['insights','محلل السيرة ATS الكامل','نصائح دقيقة ترفع فرص قبولك'],
    ['auto_awesome','مكتبة العبارات الاحترافية','ملخصات وإنجازات جاهزة لـ'+Object.keys(PH).length+' مجالات'],
    ['translate','السيرة بالإنجليزية','للشركات والمنظمات وفرص الخليج'],
    ['palette','تخصيص ألوان القوالب','اجعل سيرتك فريدة بهويتك'],
    ['all_inclusive','سير وملاحظات بلا حدود','بدلاً من '+CFG.freeCvLimit+' سير و'+CFG.freeNoteLimit+' ملاحظات'],
    ['verified','تصدير بدون علامة مائية','PDF و Word بمظهر احترافي نظيف']
  ];
  var cmp=[['قوالب السيرة','5 + 25 بإعلان','الكل ('+T.length+')'],['قوالب الخطابات','3',''+LT.length],['قوالب الملاحظات','3',''+NT.length],['عدد السير',''+CFG.freeCvLimit,'∞'],['محلل ATS','النتيجة فقط','كامل'],['العبارات الجاهزة','محدودة','كاملة'],['السيرة بالإنجليزية','✕','✓'],['تخصيص الألوان','✕','✓'],['العلامة المائية','موجودة','بدون'],['الإعلانات','موجودة','بدون']];
  var head = '<div class="pw-hero"><div class="pw-crown">'+ic('workspace_premium','fi')+'</div><h1>سيرة برو</h1><p>'+(pwReason&&REASONS[pwReason]&&!act?'<b style="color:#f6d58e">'+REASONS[pwReason]+'</b><br>':'')+'كل ما تحتاجه للحصول على وظيفة أحلامك<br>في تطبيق واحد — بخصوصية تامة وبدون إنترنت</p></div>';
  if(act){
    el.innerHTML = head + '<div class="pw-active">'+ic('verified','fi').replace('">','" style="font-size:36px;display:block;margin:0 auto 6px">')+'<b>أنت مشترك في سيرة برو 🎉</b><div style="font-size:12px">'+planLabel(p)+(p.expires?' — صالح حتى '+fmtDate(p.expires):' — يتجدد تلقائياً عبر Google Play')+'</div></div>'
      + '<div class="pw-feats">'+feats.map(function(f){return '<div class="pw-feat"><div class="fic">'+ic(f[0],'fi')+'</div><div style="flex:1"><b>'+f[1]+'</b><span class="d">'+f[2]+'</span></div>'+ic('check_circle','fi').replace('">','" style="color:#4ade80">')+'</div>';}).join('')+'</div>'
      + '<p class="pw-note">لإدارة أو إلغاء الاشتراك: Google Play ← الملف الشخصي ← المدفوعات والاشتراكات.</p>';
    $('pw-foot').innerHTML='<button class="pw-cta" onclick="goBack()">'+ic('arrow_forward')+'متابعة</button>';
    return;
  }
  el.innerHTML = head
    + '<div class="pw-feats">'+feats.map(function(f){return '<div class="pw-feat"><div class="fic">'+ic(f[0],'fi')+'</div><div style="flex:1"><b>'+f[1]+'</b><span class="d">'+f[2]+'</span></div></div>';}).join('')+'</div>'
    + '<div class="pw-plans">'
    + '<button class="pw-plan'+(selPlan==='yearly'?' sel':'')+'" onclick="proPlan(\'yearly\')"><span class="pw-save">'+CFG.saveLabel+' · الأكثر اختياراً</span><span class="rd"></span><div><div class="nm">سنوي</div><div class="sb2">'+(CFG.trialDays?CFG.trialDays+' أيام تجربة مجانية · ':'')+'دفعة واحدة كل سنة</div></div><div class="pr"><s>'+CFG.fallbackPrice.monthlyX12+'</s><b>'+price('yearly')+'</b><small>≈ '+CFG.fallbackPrice.yearlyPerMonth+' / شهر</small></div></button>'
    + '<button class="pw-plan'+(selPlan==='monthly'?' sel':'')+'" onclick="proPlan(\'monthly\')"><span class="rd"></span><div><div class="nm">شهري</div><div class="sb2">مرونة كاملة · ألغِ في أي وقت</div></div><div class="pr"><b>'+price('monthly')+'</b><small>/ شهر</small></div></button>'
    + '</div>'
    + '<div class="pw-cmp"><table><tr><th style="text-align:right">الميزة</th><th>مجاني</th><th class="g">برو</th></tr>'+cmp.map(function(r){return '<tr><td>'+r[0]+'</td><td class="n" style="opacity:.55">'+r[1]+'</td><td class="y">'+r[2]+'</td></tr>';}).join('')+'</table></div>'
    + '<p class="pw-note">يتجدد الاشتراك تلقائياً ما لم يتم إلغاؤه قبل 24 ساعة على الأقل من نهاية الفترة الحالية. يمكنك الإلغاء في أي وقت من إعدادات Google Play. بياناتك تبقى على جهازك دائماً.</p>';
  $('pw-foot').innerHTML = '<button class="pw-cta" onclick="proBuy()">'+ic('workspace_premium','fi')+(selPlan==='yearly'&&CFG.trialDays?'ابدأ التجربة المجانية':'اشترك الآن')+'</button>'
    + '<div class="pw-links"><button onclick="proRestore()">استعادة المشتريات</button><button onclick="openM(\'code\')">لدي كود تفعيل</button></div>';
}
window.proPlan=function(p){ selPlan=p; renderPro(); };
window.proBuy=function(){ buy(selPlan); };
window.proRestore=restore;
function openAltPay(plan){
  var b=$('alt-body');
  b.innerHTML='<div style="text-align:center;margin-bottom:12px">'+ic('info','fi').replace('">','" style="font-size:40px;color:var(--s)">')+'</div>'
    +'<p style="font-size:14px;color:var(--onv);line-height:1.8;text-align:center;margin-bottom:14px">الدفع عبر Google Play غير متاح في هذه النسخة أو على هذا الجهاز.'+(CFG.contactWhatsApp?'<br>يمكنك الاشتراك بالتحويل البنكي (بنكك / فوري) والحصول على كود تفعيل فوري:':'<br>إن حصلت على كود تفعيل يمكنك إدخاله الآن.')+'</p>'
    +(CFG.contactWhatsApp?'<a class="btnp" style="text-decoration:none;margin-bottom:10px;background:#16a34a" href="https://wa.me/'+CFG.contactWhatsApp+'?text='+encodeURIComponent('أرغب في الاشتراك في سيرة برو — '+(plan==='yearly'?'سنوي':'شهري'))+'" target="_blank">'+ic('chat')+'اطلب كود التفعيل عبر واتساب</a>':'')
    +'<button class="btno" onclick="closeM(\'alt\');openM(\'code\')">'+ic('key')+'إدخال كود التفعيل</button>';
  openM('alt');
}
window.proRedeem=function(){
  var r=redeem(($('code-inp')||{}).value);
  if(r===true){ closeM('code'); $('code-inp').value=''; toast('تم تفعيل سيرة برو 🎉'); renderPro(); }
  else if(r==='used') toast('هذا الكود مستخدم مسبقاً على هذا الجهاز');
  else toast('الكود غير صحيح — تأكد من كتابته كما هو');
};

/* ═══════════════════════════ 8) مركز الأدوات + حقن الواجهات ═══════════════════════════ */
function tcard(fn, icn, col, t, d, pro){ return '<button class="tcard" onclick="'+fn+'">'+(pro&&!isPro()?proTag():'')+'<div class="ic" style="background:'+col+'1a">'+ic(icn,'fi').replace('">','" style="color:'+col+'">')+'</div><div><div class="tt">'+t+'</div><div class="ds">'+d+'</div></div></button>'; }
function toolsGrid(){
  return tcard("newCV()",'description','#002045','سيرة ذاتية',T.length+' قالب احترافي')
   + tcard("G('s-letters')",'mail','#1f6f78','الخطابات',LT.length+' قالب رسمي جاهز')
   + tcard("G('s-notes')",'sticky_note_2','#775a19','الملاحظات',NT.length+' قالب منظم')
   + tcard("G('s-cert')",'workspace_premium','#6b4226','الشهادات','خبرة، تقدير، دورات')
   + tcard("G('s-an')",'insights','#8a3b2b','محلل السيرة','تقييم ATS ونصائح',1)
   + tcard("G('s-ph')",'auto_awesome','#a3792f','عبارات احترافية','ملخصات وإنجازات جاهزة',1);
}
function renderTools(){ var g=$('tools-grid'); if(g) g.innerHTML=toolsGrid(); var b=$('tools-pro'); if(b) b.innerHTML=bannerHtml(true); }
function bannerHtml(compact){
  if(isPro()){ var p=getPro(); return '<div class="pro-banner active" onclick="openPaywall()"><span class="pro-tag">'+ic('verified','fi')+'PRO</span><h3>أنت مشترك في سيرة برو</h3><p>'+planLabel(p)+(p.expires?' · حتى '+fmtDate(p.expires):'')+' — جميع الميزات مفتوحة.</p></div>'; }
  if(compact) return '<div class="pro-banner slim" onclick="openPaywall()"><span class="pro-tag">'+ic('workspace_premium','fi')+'PRO</span><h3>افتح كل الأدوات والقوالب</h3><span class="cta">'+(CFG.trialDays?'جرّب '+CFG.trialDays+' أيام مجاناً':'اشترك الآن')+' '+ic('arrow_back')+'</span></div>';
  return '<div class="pro-banner" onclick="openPaywall()"><span class="pro-tag">'+ic('workspace_premium','fi')+'PRO</span><h3>ارتقِ إلى سيرة برو</h3><p>'+T.length+' قالب سيرة · '+LT.length+' خطاب رسمي · '+NT.length+' قالب ملاحظات · محلل ATS · بدون إعلانات أو علامة مائية</p><span class="cta">'+(CFG.trialDays?'جرّب '+CFG.trialDays+' أيام مجاناً':'اشترك الآن')+' '+ic('arrow_back')+'</span></div>';
}

function inject(){
  // شاشات جديدة
  addScreen('s-pro', '<header class="topbar" style="background:transparent;border:none;box-shadow:none;position:absolute;top:0;left:0;right:0;z-index:5"><div></div><button class="ibtn" style="color:#fff;background:rgba(255,255,255,.08)" onclick="goBack()">'+ic('close')+'</button></header><div class="sb" id="pw-body" style="padding-top:30px"></div><div class="pw-foot" id="pw-foot"></div>');
  addScreen('s-tools', topbar('الأدوات',"G('s-home')")+'<div class="sb pat" style="padding:16px 18px 10px"><div id="tools-pro"></div><div class="sec-h"><h2>كل الأدوات</h2></div><div class="tgrid" id="tools-grid"></div></div>'+navHtml('s-tools'));
  addScreen('s-letters', topbar('الخطابات',"G('s-tools')")+'<div class="sb pat" style="padding:14px 16px 20px"><div class="tip" style="margin-bottom:14px">'+ic('lightbulb','fi').replace('">','" style="color:var(--s);font-size:18px">')+'<p style="font-size:12px;color:var(--onv);line-height:1.65">اختر قالباً، املأ الحقول، وستُكتب الصياغة الرسمية تلقائياً مع بياناتك من سيرتك الذاتية.</p></div><div id="lt-list"></div></div>'+navHtml('s-tools'));
  addScreen('s-letter', topbar('<span id="lt-title">خطاب</span>',"G('s-letters',true)")+'<div class="sb" style="padding:14px 16px" id="lt-edit"></div><div class="ffoot"><div style="display:flex;gap:8px"><button class="btnp" style="flex:1" onclick="proLt.print()">'+ic('picture_as_pdf')+'PDF</button><button class="btno" style="width:auto;padding:0 14px" onclick="proLt.word()">'+ic('article')+'Word</button><button class="btno" style="width:auto;padding:0 14px" onclick="proLt.copy()">'+ic('content_copy')+'</button><button class="btno" style="width:auto;padding:0 14px" onclick="proLt.save()">'+ic('save')+'</button></div></div>');
  addScreen('s-notes', topbar('الملاحظات',"G('s-tools')")+'<div class="sb pat" style="padding:14px 16px 20px"><input id="nt-q" class="fld" placeholder="ابحث في ملاحظاتك..." style="margin-bottom:14px" oninput="proRenderNotes()"/><div class="sec-h"><h2>ملاحظاتي</h2><span id="nt-cnt" style="font-size:12px;color:var(--onv)"></span></div><div id="nt-list" style="margin-bottom:18px"></div><div class="sec-h"><h2>ابدأ من قالب</h2></div><div class="tgrid" id="nt-tpls"></div></div>'+navHtml('s-tools'));
  addScreen('s-note', '<header class="topbar"><div style="display:flex;align-items:center;gap:9px"><button class="ibtn" onclick="G(\'s-notes\',true)">'+ic('arrow_forward')+'</button><span class="brand">ملاحظة</span></div><div style="display:flex;gap:2px"><button class="ibtn" id="nt-pinbtn" onclick="proNt.pin()"></button><button class="ibtn" onclick="proNt.share()">'+ic('share')+'</button><button class="ibtn" onclick="proNt.print()">'+ic('print')+'</button><button class="ibtn" onclick="proNt.del()">'+ic('delete').replace('">','" style="color:var(--err)">')+'</button></div></header><div class="sb" style="padding:14px 16px 24px;transition:background .3s"><div id="nt-edit"></div></div>');
  addScreen('s-an', topbar('محلل السيرة',"G('s-tools')")+'<div class="sb pat" style="padding:14px 16px" id="an-body"></div>'+navHtml('s-tools'));
  addScreen('s-ph', topbar('العبارات الاحترافية',"G('s-tools')")+'<div class="sb pat" style="padding:14px 16px" id="ph-body"></div>'+navHtml('s-tools'));

  addModal('code', '<div class="mtit">إدخال كود التفعيل</div><p style="font-size:13px;color:var(--onv);margin-bottom:12px;line-height:1.7">أدخل الكود بالصيغة: SIRA-Y-XXXXXX-XXXXX</p><input id="code-inp" class="fld ltr" placeholder="SIRA-Y-XXXXXX-XXXXX" style="margin-bottom:12px;text-transform:uppercase;letter-spacing:1px" onkeydown="if(event.key===\'Enter\')proRedeem()"/><button class="btnp" onclick="proRedeem()">'+ic('key')+'تفعيل</button>');
  addModal('alt', '<div class="mtit">طرق الاشتراك</div><div id="alt-body"></div>');

  // شريط تنقل: إضافة «الأدوات» لكل شريط سفلي موجود
  document.querySelectorAll('.botnav').forEach(function(nav){
    if(nav.querySelector('[data-tools]')) return;
    var items=nav.querySelectorAll('.ni'); var set=items[items.length-1];
    var d=document.createElement('div'); d.className='ni'; d.setAttribute('data-tools','1'); d.setAttribute('onclick',"G('s-tools')"); d.innerHTML=ic('apps')+'<span>الأدوات</span>';
    nav.insertBefore(d, set && set.textContent.indexOf('الإعدادات')>=0 ? set : null);
  });
  // شريط المعاينة (ليس botnav)
  var pv=document.querySelector('#s-prv .ni.on'); if(pv && pv.parentNode){ var d2=document.createElement('div'); d2.className='ni'; d2.setAttribute('onclick',"G('s-an')"); d2.innerHTML=ic('insights')+'<span style="font-size:10px">التحليل</span>'; pv.parentNode.insertBefore(d2, pv.parentNode.lastElementChild); }

  // الرئيسية: بانر برو + أدوات
  var hl=$('hlist');
  if(hl && hl.previousElementSibling){
    var wrap=document.createElement('div');
    wrap.innerHTML='<div id="home-pro"></div><div class="sec-h"><h2>أدوات احترافية</h2><button onclick="G(\'s-tools\')" style="background:none;border:none;color:var(--s);font-size:13px;font-weight:700;cursor:pointer">الكل</button></div><div class="tgrid" id="home-tools"></div>';
    hl.parentNode.insertBefore(wrap, hl.previousElementSibling);
  }
  // الإعدادات: بطاقة الاشتراك
  var ss=document.querySelector('#s-set .sb');
  if(ss){ var c=document.createElement('div'); c.id='set-pro'; ss.insertBefore(c, ss.firstChild); }
  // القوالب: فلتر برو
  var catBtn=document.querySelector('[data-cat="all"]');
  if(catBtn && !document.querySelector('[data-cat="vip"]')){
    var b=document.createElement('button'); b.className='fchip'; b.setAttribute('data-cat','vip'); b.setAttribute('onclick',"setCat(this,'vip')"); b.innerHTML='👑 برو ('+NEW_T.length+')';
    catBtn.parentNode.insertBefore(b, catBtn.nextSibling);
    [['luxury','فاخر'],['medical','طبي'],['edu','تعليمي']].forEach(function(x){ var e=document.createElement('button'); e.className='fchip'; e.setAttribute('data-cat',x[0]); e.setAttribute('onclick',"setCat(this,'"+x[0]+"')"); e.textContent=x[1]; var fr=catBtn.parentNode.querySelector('[data-cat="free"]'); catBtn.parentNode.insertBefore(e, fr); });
    // تحديث الأعداد
    catBtn.parentNode.querySelectorAll('[data-cat]').forEach(function(e){ var k=e.getAttribute('data-cat'); if(k==='free'||k==='vip') return; var n=k==='all'?T.length:T.filter(function(t){return t.c===k;}).length; e.textContent=(CAT_LBL[k]||'الكل')+' ('+n+')'; });
  }
  document.querySelectorAll('#s-tpl *').forEach(function(n){ if(n.childNodes.length===1 && n.firstChild.nodeType===3 && /مجانية من 30/.test(n.textContent)) n.textContent='5 مجانية من '+T.length; });
  // المعاينة: لوحة تخصيص الألوان
  var cp=$('cv-prv');
  if(cp){ var cu=document.createElement('div'); cu.id='cust'; cu.className='cust'; cp.parentNode.insertBefore(cu, cp); }

  // تحديث نصوص قديمة تذكر 30 قالب
  document.querySelectorAll('#s-landing *, #s-home *').forEach(function(n){ if(n.childNodes.length===1 && n.firstChild.nodeType===3 && /30 قالب/.test(n.textContent)) n.textContent=n.textContent.replace('30 قالب', T.length+' قالب'); });
}
window.proRenderNotes=renderNotes;

var SW=['#d4a24c','#e11d48','#2563eb','#16a34a','#7c3aed','#ea580c','#0891b2','#db2777','#65a30d','#111827'];
var SWP=['#002045','#0f172a','#14532d','#7f1d1d','#4c1d95','#0c4a6e','#3f3f46','#78350f'];
function renderCust(){
  var el=$('cust'); if(!el) return;
  var c=cv.custom||{}, pro=isPro();
  el.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:9px"><span style="'+CAIRO+'font-weight:700;font-size:13px;color:var(--p);display:flex;align-items:center;gap:5px">'+ic('palette','fi').replace('">','" style="font-size:18px;color:var(--s)">')+'تخصيص الألوان</span>'+(pro?(c.a||c.p?'<button class="fchip" onclick="proCust(\'reset\')">الافتراضي</button>':''):proTag())+'</div>'
   +'<div class="row" style="margin-bottom:8px"><span style="font-size:11px;color:var(--onv);width:52px">المميز</span>'+SW.map(function(s){return '<span class="sw'+(c.a===s?' on':'')+'" style="background:'+s+'" onclick="proCust(\'a\',\''+s+'\')"></span>';}).join('')+'</div>'
   +'<div class="row"><span style="font-size:11px;color:var(--onv);width:52px">الرئيسي</span>'+SWP.map(function(s){return '<span class="sw'+(c.p===s?' on':'')+'" style="background:'+s+'" onclick="proCust(\'p\',\''+s+'\')"></span>';}).join('')+'</div>';
}
window.proCust=function(k,v){
  if(!gate('custom')) return;
  if(k==='reset') cv.custom={}; else { cv.custom=cv.custom||{}; cv.custom[k]=v; }
  autoSave(); syncList(); renderPrv(); renderCust();
};

function renderSetPro(){
  var el=$('set-pro'); if(!el) return;
  var p=getPro();
  el.innerHTML = bannerHtml().replace('margin-bottom:18px','')
    + '<div style="display:flex;gap:8px;margin:-6px 0 14px"><button class="btno" style="min-height:40px;font-size:13px" onclick="proRestore()">'+ic('restore')+'استعادة المشتريات</button><button class="btno" style="min-height:40px;font-size:13px" onclick="openM(\'code\')">'+ic('key')+'كود تفعيل</button></div>';
}
function refreshProUI(){
  var hp=$('home-pro'); if(hp) hp.innerHTML=bannerHtml();
  var ht=$('home-tools'); if(ht) ht.innerHTML=toolsGrid().split('</button>').slice(1,5).join('</button>')+'</button>';
  renderSetPro();
}

// توسيع دالة التنقل
var _G=window.G;
window.G=function(id,noH){
  _G(id,noH);
  if(id==='s-home') refreshProUI();
  if(id==='s-set') renderSetPro();
  if(id==='s-pro') renderPro();
  if(id==='s-tools') renderTools();
  if(id==='s-letters') renderLetters();
  if(id==='s-letter') renderLetter();
  if(id==='s-notes') renderNotes();
  if(id==='s-note') renderNote();
  if(id==='s-an'){ anId=null; renderAnalyzer(); }
  if(id==='s-ph') renderPhrases();
  if(id==='s-prv') renderCust();
};

inject();
refreshProUI();
document.addEventListener('deviceready', initBilling, false);
if(window.CdvPurchase) initBilling();
// التحقق الدوري من انتهاء اشتراك الكود
setInterval(function(){ var p=getPro(); if(p&&p.source==='code'&&!isPro()){ refreshProUI(); } }, 60000);
})();
