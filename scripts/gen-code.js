#!/usr/bin/env node
// مولّد أكواد تفعيل «سيرة برو» — للبيع بالتحويل البنكي خارج Google Play.
// الاستخدام:  node scripts/gen-code.js Y 10   (Y = سنوي، M = شهري، 10 = عدد الأكواد)
// ملاحظة: SALT يجب أن يطابق CFG.codeSalt في www/pro.js — غيّره قبل النشر واحتفظ به سراً.
const SALT = process.env.SIRA_CODE_SALT || 'SIRA-PRO-2026';
const type = (process.argv[2] || 'M').toUpperCase();
const n = parseInt(process.argv[3] || '1', 10);
if (!['M', 'Y'].includes(type)) { console.error('النوع يجب أن يكون M أو Y'); process.exit(1); }
function fnv(s){ let h=0x811c9dc5; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=(h+((h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24)))>>>0; } return h>>>0; }
const sig = (t, b) => ('0000' + fnv(SALT + '|' + t + '|' + b).toString(36).toUpperCase()).slice(-5);
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const crypto = require('crypto');
for (let i = 0; i < n; i++) {
  const body = Array.from(crypto.randomBytes(6), x => A[x % A.length]).join('');
  console.log(`SIRA-${type}-${body}-${sig(type, body)}`);
}
