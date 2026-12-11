// Edit this file to change the site without touching code.
window.BEFREE = {
  start: 'austin',          // every visit starts here
  flipEvery: 9000,          // ms each place stays up (with only austin, it stays on austin)
  // The opening, in ms. Each of the five lines types with its letters evenly spaced; a pair splits the line in half
  // by words: [800, 1200] = "spread love and" in 0.8s, then "make art <3" in 1.2s.
  // After each line (and after "be free") a soak pause, then "be free" types, the heart fades in, then the place.
  type: [1000, 1500, 1600, 1600, [800, 1200]],
  soak: 600,
  beFree: 1000,
  heart: 1000,
  // Meetup spot. Leave null to hide it. Example:
  // meetup: { text: 'come anytime · zilker park, by the big oak', map: 'https://maps.google.com/?q=zilker+park' },
  meetup: null,
  // Cloudflare Turnstile site key (public, safe to keep here). On your computer it uses Cloudflare's test key.
  turnstile: ['localhost', '127.0.0.1'].includes(location.hostname) ? '1x00000000000000000000BB' : '0x4AAAAAAGnMZ45FohtTeg0B',
};
