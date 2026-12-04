/* ═══════════════════════════════════════════════════════════════════
   سيرة برو (2) — حفظ ومشاركة الملفات، تصدير PDF مباشر، السيرة بالإنجليزية،
   النسخ الاحتياطي والاسترجاع. يُحمَّل بعد pro.js.
   ═══════════════════════════════════════════════════════════════════ */
(function(){
'use strict';
function $(id){ return document.getElementById(id); }
function ic(n,c){ return '<span class="material-symbols-outlined'+(c?' '+c:'')+'">'+n+'</span>'; }
function pro(){ return window.isPro && isPro(); }

/* ───────────── 1) حفظ ومشاركة الملفات (يعمل داخل تطبيق أندرويد) ───────────── */
function native(){ return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); }
function blobToB64(blob){ return new Promise(function(res,rej){ var r=new FileReader(); r.onload=function(){ res(String(r.result).split(',')[1]); }; r.onerror=rej; r.readAsDataURL(blob); }); }
function safeName(n){ return String(n||'ملف').replace(/[\\/:*?"<>|]+/g,'_').trim(); }
function saveFile(blob, filename){
  filename = safeName(filename);
  if(native()){
    var FS=Capacitor.Plugins.Filesystem, SH=Capacitor.Plugins.Share;
    return blobToB64(blob).then(function(b64){
      return FS.writeFile({ path: filename, data: b64, directory: 'CACHE' });
    }).then(function(r){
      return SH.share({ title: filename, url: r.uri, dialogTitle: 'حفظ أو مشاركة الملف' });
    }).catch(function(e){ if(!/cancel/i.test(String(e&&e.message))) toast('تعذّر حفظ الملف'); });
  }
  var url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); },2000);
  return Promise.resolve();
}
window.proSaveFile = saveFile;
// استبدال دالة التحميل القديمة (كانت لا تعمل داخل WebView)
window.dlFile = function(content, mime, filename){ saveFile(new Blob([content],{type:mime}), filename); };

/* ───────────── 2) تصدير PDF مباشر (بدون نافذة الطباعة) ───────────── */
var busy=false;
function overlay(on){
  var o=$('pdf-ov');
  if(!o){ o=document.createElement('div'); o.id='pdf-ov'; o.style.cssText='position:fixed;inset:0;z-index:9998;background:rgba(11,27,51,.55);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center'; o.innerHTML='<div style="background:#fff;border-radius:18px;padding:22px 26px;text-align:center;font-family:Cairo,sans-serif;color:#002045;box-shadow:0 18px 48px rgba(0,0,0,.25)"><div class="pdf-spin"></div><div style="font-weight:700;margin-top:10px">جاري إنشاء ملف PDF...</div></div>'; document.body.appendChild(o); }
  o.style.display=on?'flex':'none';
}
function makePDF(html, filename){
  if(busy) return; if(!window.html2canvas||!window.jspdf){ toast('مكتبة PDF غير متوفرة'); return; }
  busy=true; overlay(true);
  var W=794; // عرض A4 بدقة 96dpi
  var box=document.createElement('div');
  box.style.cssText='position:fixed;top:0;left:-10000px;width:'+W+'px;background:#fff;padding:0;z-index:-1';
  box.innerHTML=html; document.body.appendChild(box);
  (document.fonts?document.fonts.ready:Promise.resolve()).then(function(){
    return html2canvas(box,{ scale:2, backgroundColor:'#ffffff', useCORS:true, logging:false, windowWidth:W });
  }).then(function(canvas){
    var J=window.jspdf.jsPDF, pdf=new J({ unit:'pt', format:'a4', compress:true });
    var pw=pdf.internal.pageSize.getWidth(), ph=pdf.internal.pageSize.getHeight();
    var pxPerPt=canvas.width/pw, pageH=Math.floor(ph*pxPerPt);
    var y=0, first=true;
    while(y < canvas.height - 4){
      var h=Math.min(pageH, canvas.height-y);
      var c=document.createElement('canvas'); c.width=canvas.width; c.height=h;
      var g=c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,h); g.drawImage(canvas,0,y,canvas.width,h,0,0,canvas.width,h);
      if(!first) pdf.addPage(); first=false;
      pdf.addImage(c.toDataURL('image/jpeg',0.92),'JPEG',0,0,pw,h/pxPerPt);
      y+=pageH;
    }
    return saveFile(pdf.output('blob'), filename);
  }).then(function(){ toast('تم إنشاء ملف PDF ✓'); })
  .catch(function(){ toast('تعذّر إنشاء PDF — جرّب زر الطباعة'); })
  .then(function(){ box.remove(); overlay(false); busy=false; });
}
window.proMakePDF = makePDF;
var WM='<div style="text-align:center;font-size:10px;color:#9ca3af;padding:10px 0 4px;font-family:Tajawal,sans-serif">تم الإنشاء بتطبيق سيرة — اشترك في برو لإزالة هذه العلامة</div>';
window.proPdfCV = function(){
  makePDF('<div style="padding:26px">'+buildCV(cv,true)+(pro()?'':WM)+'</div>', (cv.personal.fullName||'سيرة')+(cv.lang==='en'?' CV':'')+'.pdf');
};
if(window.proLt){
  proLt.print = function(){
    proLt.save();
    var t=document.getElementById('lt-title'); var name=(t?t.textContent:'خطاب')+'.pdf';
    makePDF('<div style="padding:40px"><div class="paper" style="box-shadow:none;border:none;font-size:15px;padding:0">'+proLt.html()+'</div></div>', name);
  };
}

/* ───────────── 3) السيرة بالإنجليزية ───────────── */
var EN = [
 ['البيانات الشخصية','Personal Details'],['المعلومات الشخصية','Personal Details'],['الملخص المهني','Professional Summary'],['نبذة مهنية','Profile'],
 ['الخبرة العملية','Work Experience'],['التعليم والمؤهلات','Education'],['الدورات التدريبية','Training & Courses'],['الاسم الكامل','Full Name'],
 ['مكان الميلاد','Place of Birth'],['الرقم الوطني','National ID'],['الجنسية','Nationality'],['الديانة','Religion'],['الميلاد','Date of Birth'],
 ['الجنس','Gender'],['الحالة','Marital Status'],['الحالي','Present'],['البيانات','Details'],['الملخص','Summary'],['نبذة','Profile'],
 ['الخبرة','Experience'],['التعليم','Education'],['الدورات','Courses'],['المهارات','Skills'],
 ['تم الإنشاء بتطبيق سيرة — اشترك في برو لإزالة هذه العلامة','Created with Sira app'],['تم الإنشاء بتطبيق سيرة','Created with Sira app']
];
function swapLR(s){ return s==='right'?'left':'right'; }
function toEN(html){
  EN.forEach(function(p){ html=html.split(p[0]).join(p[1]); });
  return html
    .replace(/direction:\s*rtl/g,'direction:ltr')
    .replace(/dir="rtl"/g,'dir="ltr"')
    .replace(/(border|padding|margin)-(right|left)/g,function(m,a,b){ return a+'-'+swapLR(b); })
    .replace(/(text-align|float):\s*(right|left)/g,function(m,a,b){ return a+':'+swapLR(b); })
    .replace(/([;"'{\s])(right|left):/g,function(m,a,b){ return a+swapLR(b)+':'; })
    .replace(/flex-direction:\s*row-reverse/g,'flex-direction:row');
}
window.proToEN = toEN;
var _build = window.buildCV;
window.buildCV = function(d, fp){ var h=_build(d,fp); return (d.lang==='en' && pro()) ? toEN(h) : h; };
var _down = window.downloadWord;
window.downloadWord = function(){
  if(!(cv.lang==='en' && pro())) return _down();
  var p=cv.personal;
  var html='<!DOCTYPE html><html dir="ltr" lang="en"><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;direction:ltr;margin:40px;font-size:12pt}h1{color:#002045;font-size:18pt;margin-bottom:4px}h2{color:#002045;font-size:13pt;border-left:4px solid #775a19;padding-left:8px}p,div{line-height:1.6}table{width:100%;border-collapse:collapse}td{padding:4px 8px;vertical-align:top}</style></head><body>'+toEN(buildWordBody(cv))+'</body></html>';
  dlFile('﻿'+html,'application/msword',(p.fullName||'CV')+' CV.doc'); toast('تم إنشاء ملف Word ✓');
};
window.proLang = function(l){
  if(l==='en' && !proGate('english')) return;
  cv.lang=l; autoSave();
  var i=cvList.findIndex(function(c){return c.id===cv.id;}); if(i>=0){ cvList[i]=JSON.parse(JSON.stringify(cv)); autoSave(); }
  renderPrv(); renderLangBar();
  if(l==='en') toast('اكتب بياناتك بالإنجليزية من «تعديل»');
};
function renderLangBar(){
  var el=$('langbar'); if(!el) return;
  var en=cv.lang==='en';
  el.innerHTML='<div style="display:flex;align-items:center;gap:8px"><span style="font-family:Cairo,sans-serif;font-weight:700;font-size:13px;color:var(--p);display:flex;align-items:center;gap:5px;flex:1">'+ic('translate','fi').replace('">','" style="font-size:18px;color:var(--s)">')+'لغة السيرة</span>'
   +'<button class="fchip'+(en?'':' on')+'" onclick="proLang(\'ar\')">العربية</button>'
   +'<button class="fchip'+(en?' on':'')+'" onclick="proLang(\'en\')">English'+(pro()?'':' 👑')+'</button></div>'
   +(en?'<div style="font-size:11px;color:var(--onv);margin-top:7px;line-height:1.6">العناوين والاتجاه تتحول للإنجليزية تلقائياً. اكتب محتواك (الاسم، الخبرات...) بالإنجليزية. نصيحة: «نسخ السيرة» من قائمة المستندات لتحتفظ بنسخة عربية وأخرى إنجليزية.</div>':'');
}

/* ───────────── 4) النسخ الاحتياطي والاسترجاع ───────────── */
var EXCLUDE=['sira_pro','sira_codes']; // الاشتراك لا يُنقل عبر النسخة الاحتياطية
function backup(){
  var data={ app:'sira', v:1, at:new Date().toISOString(), data:{} };
  for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if(k.indexOf('sira_')===0 && EXCLUDE.indexOf(k)<0) data.data[k]=localStorage.getItem(k); }
  var d=new Date(), stamp=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
  saveFile(new Blob([JSON.stringify(data)],{type:'application/json'}), 'سيرة-نسخة-احتياطية-'+stamp+'.json').then(function(){
    localStorage.setItem('sira_last_backup', new Date().toISOString()); renderBackup();
  });
}
function restorePick(){ var f=$('bk-file'); f.value=''; f.click(); }
function restoreFile(input){
  var file=input.files&&input.files[0]; if(!file) return;
  var r=new FileReader();
  r.onload=function(){
    var j; try{ j=JSON.parse(r.result); }catch(e){ j=null; }
    if(!j || j.app!=='sira' || !j.data){ toast('الملف غير صالح — اختر ملف نسخة احتياطية من سيرة'); return; }
    var cvs=0, nts=0, lts=0;
    try{ cvs=JSON.parse(j.data.sira_cl||'[]').length; nts=JSON.parse(j.data.sira_notes||'[]').length; lts=JSON.parse(j.data.sira_letters||'[]').length; }catch(e){}
    $('rs-info').innerHTML='النسخة بتاريخ <b>'+new Date(j.at).toLocaleDateString('ar-SD',{year:'numeric',month:'long',day:'numeric'})+'</b> وتحتوي على:<br>'+cvs+' سيرة · '+lts+' خطاب · '+nts+' ملاحظة<br><br><b style="color:var(--err)">سيتم استبدال بياناتك الحالية بها.</b>';
    $('rs-ok').onclick=function(){
      Object.keys(localStorage).forEach(function(k){ if(k.indexOf('sira_')===0 && EXCLUDE.indexOf(k)<0) localStorage.removeItem(k); });
      Object.keys(j.data).forEach(function(k){ if(k.indexOf('sira_')===0 && EXCLUDE.indexOf(k)<0) localStorage.setItem(k, j.data[k]); });
      toast('تمت الاستعادة ✓ جاري إعادة التحميل...'); setTimeout(function(){ location.reload(); },700);
    };
    openM('rs');
  };
  r.readAsText(file);
}
window.proBackup=backup; window.proRestorePick=restorePick; window.proRestoreFile=restoreFile;
function renderBackup(){
  var el=$('set-bk'); if(!el) return;
  var last=localStorage.getItem('sira_last_backup');
  el.innerHTML='<div style="display:flex;align-items:center;gap:9px;margin-bottom:6px">'+ic('backup','fi').replace('">','" style="color:#0891b2">')+'<span style="font-family:Cairo,sans-serif;font-size:15px;font-weight:700;color:var(--p)">النسخ الاحتياطي</span></div>'
   +'<p style="font-size:12px;color:var(--onv);line-height:1.7;margin-bottom:12px">احفظ كل سيرك وخطاباتك وملاحظاتك في ملف واحد (على Google Drive أو واتساب أو الجهاز) لتستعيدها عند تغيير الهاتف.<br><span style="color:'+(last?'#16a34a':'#d97706')+'">'+(last?'آخر نسخة: '+new Date(last).toLocaleDateString('ar-SD',{month:'long',day:'numeric',year:'numeric'}):'لم تأخذ نسخة احتياطية بعد')+'</span></p>'
   +'<div style="display:flex;gap:8px"><button class="btnp" style="min-height:44px;font-size:14px" onclick="proBackup()">'+ic('cloud_upload')+'نسخ احتياطي</button><button class="btno" style="min-height:44px;font-size:14px" onclick="proRestorePick()">'+ic('restore_page')+'استعادة</button></div>'
   +'<input type="file" id="bk-file" accept=".json,application/json" style="display:none" onchange="proRestoreFile(this)"/>';
}

/* ───────────── حقن الواجهة ───────────── */
function inject(){
  // زر PDF في المعاينة ← تصدير مباشر
  document.querySelectorAll('#s-prv button').forEach(function(b){
    if(b.getAttribute('onclick')==='printCV()' && b.classList.contains('btnp')) b.setAttribute('onclick','proPdfCV()');
  });
  // شريط اللغة فوق لوحة الألوان
  var cu=$('cust'); if(cu){ var lb=document.createElement('div'); lb.id='langbar'; lb.className='cust'; cu.parentNode.insertBefore(lb, cu); }
  // بطاقة النسخ الاحتياطي في الإعدادات
  var sp=$('set-pro'); if(sp){ var c=document.createElement('div'); c.id='set-bk'; c.style.cssText='background:white;border-radius:16px;border:1px solid var(--ov);padding:16px;margin-bottom:14px'; sp.parentNode.insertBefore(c, sp.nextSibling); }
  // نافذة تأكيد الاستعادة
  var m=document.createElement('div'); m.id='m-rs'; m.className='modal'; m.setAttribute('onclick',"if(event.target===this)closeM('rs')");
  m.innerHTML='<div class="msh"><div class="mhdl"></div><div class="mtit">استعادة نسخة احتياطية</div><p id="rs-info" style="font-size:14px;color:var(--onv);line-height:1.8;margin-bottom:16px"></p><div style="display:flex;gap:8px"><button class="btnp" id="rs-ok">'+ic('restore')+'استعادة</button><button class="btno" onclick="closeM(\'rs\')">إلغاء</button></div></div>';
  document.body.appendChild(m);
  var st=document.createElement('style'); st.textContent='.pdf-spin{width:38px;height:38px;border-radius:50%;border:4px solid #e5e7eb;border-top-color:#d4a24c;margin:0 auto;animation:pdfs 0.8s linear infinite}@keyframes pdfs{to{transform:rotate(360deg)}}'; document.head.appendChild(st);
}
inject();
var _G=window.G;
window.G=function(id,noH){ _G(id,noH); if(id==='s-prv') renderLangBar(); if(id==='s-set') renderBackup(); };
})();
