// v10 fixture 353: Referer leak SUPPRESSED (element policy).
// The image's referrerPolicy is set before its src, so the third-party
// pixel load sends no Referer. Not a leak.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const img = new Image();
img.referrerPolicy = 'no-referrer';
img.src = 'https://tracker.example/pixel.png';
void code;
