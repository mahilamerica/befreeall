// Which language a place speaks: a city override, then its region (ISO 3166-2), then its country, then English.
// Codes are keys of i18n/messages.json. Kept warm, not political: the language most people there would recognise as theirs.

const COUNTRY = {
  // the Americas
  mx: 'es', gt: 'es', sv: 'es', hn: 'es', ni: 'es', cr: 'es', pa: 'es', cu: 'es', do: 'es', pr: 'es', co: 'es', ve: 'es',
  ec: 'es', pe: 'es', bo: 'es', cl: 'es', ar: 'es', uy: 'es', py: 'gn', br: 'pt', sr: 'nl', gf: 'fr', ht: 'ht',
  gp: 'fr', mq: 'fr', bl: 'fr', mf: 'fr', pm: 'fr', aw: 'nl', cw: 'nl', sx: 'nl', bq: 'nl',
  // europe
  fr: 'fr', mc: 'fr', be: 'nl', nl: 'nl', lu: 'lb', de: 'de', at: 'de', li: 'de', ch: 'de', it: 'it', sm: 'it', va: 'it',
  es: 'es', ad: 'ca', pt: 'pt', gr: 'el', cy: 'el', mt: 'mt', ie: 'ga', is: 'is', no: 'nb', sj: 'nb', se: 'sv', dk: 'da',
  fo: 'da', gl: 'da', fi: 'fi', ax: 'sv', ee: 'et', lv: 'lv', lt: 'lt', pl: 'pl', cz: 'cs', sk: 'sk', hu: 'hu', si: 'sl',
  hr: 'hr', ba: 'bs', rs: 'sr', me: 'sr', mk: 'mk', al: 'sq', xk: 'sq', bg: 'bg', ro: 'ro', md: 'ro', ua: 'uk', by: 'be',
  ru: 'ru', tr: 'tr', ge: 'ka', am: 'hy', az: 'az',
  // asia
  kz: 'kk', kg: 'ky', uz: 'uz', tm: 'tk', tj: 'tg', mn: 'mn', cn: 'zh', tw: 'zh-Hant', hk: 'yue', mo: 'yue', jp: 'ja',
  kr: 'ko', kp: 'ko', vn: 'vi', th: 'th', la: 'lo', kh: 'km', mm: 'my', my: 'ms', bn: 'ms', id: 'id', ph: 'fil', tl: 'pt',
  in: 'hi', pk: 'ur', bd: 'bn', lk: 'si', np: 'ne', af: 'fa', ir: 'fa', iq: 'ar', sy: 'ar', lb: 'ar', jo: 'ar', il: 'he',
  ps: 'ar', sa: 'ar', ye: 'ar', om: 'ar', ae: 'ar', qa: 'ar', bh: 'ar', kw: 'ar',
  // africa
  eg: 'ar', ly: 'ar', tn: 'ar', dz: 'ar', ma: 'ar', eh: 'ar', mr: 'ar', sd: 'ar', td: 'ar', so: 'so', dj: 'so', et: 'am',
  er: 'ti', ke: 'sw', tz: 'sw', ug: 'lg', rw: 'rw', bi: 'rn', cd: 'ln', cg: 'ln', za: 'zu', ls: 'st', bw: 'tn', zw: 'sn',
  mw: 'ny', mg: 'mg', gh: 'ak', tg: 'ee', sn: 'wo', ml: 'bm', gn: 'ff', ne: 'ha', ng: 'pcm', cm: 'fr', ci: 'fr', bf: 'fr',
  bj: 'fr', ga: 'fr', cf: 'fr', mu: 'fr', km: 'fr', re: 'fr', yt: 'fr', sc: 'fr', ao: 'pt', mz: 'pt', gw: 'pt', st: 'pt',
  cv: 'pt', gq: 'es',
  // oceania
  pg: 'tpi', fj: 'fj', ws: 'sm', as: 'sm', to: 'to', nc: 'fr', pf: 'fr', wf: 'fr',
};

const REGION = {
  'CA-QC': 'fr', 'US-PR': 'es',
  'ES-CT': 'ca', 'ES-IB': 'ca', 'ES-GA': 'gl', 'ES-PV': 'eu', 'GB-WLS': 'cy',
  'BE-WAL': 'fr', 'BE-BRU': 'fr', 'CH-GE': 'fr', 'CH-VD': 'fr', 'CH-NE': 'fr', 'CH-JU': 'fr', 'CH-FR': 'fr', 'CH-VS': 'fr', 'CH-TI': 'it',
  'FI-01': 'sv', 'RU-TA': 'tt', 'CN-XJ': 'ug', 'CN-HK': 'yue', 'CN-MO': 'yue',
  'IN-WB': 'bn', 'IN-TR': 'bn', 'IN-AS': 'as', 'IN-TN': 'ta', 'IN-PY': 'ta', 'IN-KL': 'ml', 'IN-KA': 'kn', 'IN-AP': 'te', 'IN-TG': 'te',
  'IN-TS': 'te', 'IN-MH': 'mr', 'IN-GJ': 'gu', 'IN-PB': 'pa', 'IN-OR': 'or', 'IN-OD': 'or', 'IN-SK': 'ne', 'IN-JK': 'ur', 'IN-BR': 'hi',
  'PK-SD': 'sd', 'PK-KP': 'ps', 'LK-4': 'ta', 'LK-5': 'ta', 'AF-KAN': 'ps',
  'IQ-AR': 'ckb', 'IQ-SU': 'ckb', 'IQ-DA': 'ku', 'IQ-KR': 'ckb',
  'ET-OR': 'om', 'ET-TI': 'ti', 'ET-SO': 'so', 'GH-TV': 'ee',
  'NG-LA': 'yo', 'NG-OY': 'yo', 'NG-OG': 'yo', 'NG-OS': 'yo', 'NG-ON': 'yo', 'NG-EK': 'yo',
  'NG-KN': 'ha', 'NG-KD': 'ha', 'NG-KT': 'ha', 'NG-SO': 'ha', 'NG-ZA': 'ha', 'NG-BA': 'ha', 'NG-JI': 'ha', 'NG-KE': 'ha',
  'NG-AN': 'ig', 'NG-EN': 'ig', 'NG-IM': 'ig', 'NG-AB': 'ig', 'NG-EB': 'ig',
  'ZA-WC': 'af', 'ZA-NC': 'af', 'ZA-EC': 'xh', 'ZA-FS': 'st', 'ZA-NW': 'tn', 'ZA-LP': 'nso',
  'ID-JT': 'jv', 'ID-JI': 'jv', 'ID-YO': 'jv', 'ID-JB': 'su',
  'PH-07': 'ceb', 'PH-10': 'ceb', 'PH-11': 'ceb', 'PH-13': 'ceb',
  'PE-CUS': 'qu', 'PE-PUN': 'qu', 'PE-APU': 'qu', 'PE-AYA': 'qu',
  'NZ-AUK': 'en',
};

// a city whose own language differs from its region's (Karachi sits in Sindh, but speaks Urdu)
const CITY = { 'pk:karachi': 'ur', 'pk:hyderabad': 'sd', 'es:valencia': 'es', 'es:barcelona': 'ca' };

export function langOf(p, have) {
  if (!p) return 'en';
  const ok = (c) => (c && have.has(c) ? c : null);
  const cc = String(p.cc || '').toLowerCase();
  const region = String(p.region || '').toUpperCase();
  return ok(CITY[`${cc}:${String(p.name || '').toLowerCase()}`]) || ok(REGION[region]) || ok(COUNTRY[cc]) || 'en';
}

// one flag per language in the picker: the country where most of its speakers live (or its home)
const FLAG = {
  en: 'us', es: 'es', fr: 'fr', ar: 'eg', de: 'de', nl: 'nl', it: 'it', pt: 'br', zh: 'cn', 'zh-Hant': 'tw', yue: 'hk', hi: 'in',
  ms: 'my', sw: 'tz', ha: 'ng', ca: 'ad', eu: 'es', gl: 'es', cy: 'gb', ga: 'ie', tt: 'ru', ug: 'cn', ckb: 'iq', ku: 'iq', ps: 'af',
  mi: 'nz', ee: 'gh', mai: 'in', bho: 'in', fa: 'ir', sr: 'rs', ru: 'ru', bn: 'bd', so: 'so', ta: 'in', ln: 'cd', sv: 'se', da: 'dk',
};
export function langFlag(code) {
  if (FLAG[code]) return FLAG[code];
  for (const [cc, l] of Object.entries(COUNTRY)) if (l === code) return cc;
  for (const [r, l] of Object.entries(REGION)) if (l === code) return r.slice(0, 2).toLowerCase();
  return null;
}
