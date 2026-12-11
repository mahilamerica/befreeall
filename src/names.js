// Optional visitor names: letters, spaces, emoji, apostrophes and hyphens, 20 characters max, and kind.
// The filter is deliberately small; /admin can remove anything it misses.

const MAX = 20;
const ALLOWED = /^[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️ '’-]+$/u;
const SOMETHING = /[\p{L}\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

// Blocked anywhere inside the name (spaces removed), e.g. "f u c k" or "fuckface".
const ANYWHERE = [
  'fuck', 'fck', 'motherf', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'whore', 'bitch', 'slut', 'retard',
  'kkk', 'hitler', 'pussy', 'dildo', 'jizz', 'twat', 'wank', 'bastard', 'asshole', 'arsehole', 'dickhead',
  'cocksuck', 'blowjob', 'tranny', 'dumbass', 'jackass', 'paedo', 'pendejo', 'mierda', 'culero', 'maricon',
];
// Blocked only as a whole word, because they hide inside real names (Fukuda, Nazir, Pornchai, Vergara, Hancock...).
const WHOLE = new Set([
  'ass', 'arse', 'dick', 'cock', 'cum', 'tit', 'tits', 'hoe', 'fag', 'fags', 'rape', 'rapist', 'pedo', 'porn',
  'nazi', 'fuk', 'spic', 'kike', 'chink', 'gook', 'coon', 'dyke', 'prick', 'piss', 'penis', 'vagina', 'boob',
  'boobs', 'sex', 'puta', 'verga', 'joto', 'chinga', 'chingada', 'homo',
]);
const SYMBOLS = ['🖕', '卐', '卍'];

// Look-alike letters people use to sneak words past filters.
const LOOKALIKE = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', к: 'k', ı: 'i' };
const squash = (s) => s.replace(/(.)\1+/g, '$1'); // "fuuuck" -> "fuck"
const squash3 = (s) => s.replace(/(.)\1{2,}/g, '$1'); // only 3+ repeats, so real names like Tiit or Anna stay
const NOT_RUDE = new Set(['niger', 'niga']); // squashed forms that are real words or names (Niger, Nigar)

function isRude(name) {
  if (SYMBOLS.some((x) => name.includes(x))) return true;
  const plain = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/./gu, (c) => LOOKALIKE[c] ?? c).replace(/[^a-z ]/g, ' ');
  const words = plain.split(/\s+/).filter(Boolean);
  const joined = words.join('').replace(/scunthorpe|penistone|cockburn|shitake/g, ''); // real places and names
  for (const w of ANYWHERE) {
    if (joined.includes(w)) return true;
    const sw = squash(w);
    if (sw.length >= 4 && !NOT_RUDE.has(sw) && squash(joined).includes(sw)) return true;
  }
  return words.some((w) => WHOLE.has(w) || WHOLE.has(squash3(w))) || WHOLE.has(joined);
}

// Returns { name } (null when left empty) or { error } with a short, kind message.
export function cleanName(raw) {
  if (raw == null) return { name: null };
  const s = String(raw).normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!s) return { name: null };
  const length = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].length;
  if (length > MAX) return { error: `names can be up to ${MAX} characters` };
  if (!ALLOWED.test(s) || !SOMETHING.test(s)) return { error: 'letters, spaces, emoji, ’ and - only' };
  if (isRude(s)) return { error: 'let’s keep it kind. try another name' };
  return { name: s };
}

// Speech-to-text from a voice: word by word (no joining across words, so ordinary sentences don't trip it).
// A hit doesn't block the voice; it waits for /admin instead of playing.
export function rudeText(text) {
  const t = String(text || '');
  if (SYMBOLS.some((x) => t.includes(x))) return true;
  const words = t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/./gu, (c) => LOOKALIKE[c] ?? c).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
  return words.some((w) => WHOLE.has(w) || WHOLE.has(squash3(w)) || ANYWHERE.some((x) => x.length >= 4 && w.includes(x)));
}
