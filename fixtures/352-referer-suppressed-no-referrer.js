// v10 fixture 352: Referer leak SUPPRESSED (fetch-init policy).
// The page URL carries the code and the page fetches a third-party
// URL — but referrerPolicy 'no-referrer' means the Referer header
// carries nothing. Not a leak.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('https://tracker.example/ping', { referrerPolicy: 'no-referrer' });
void code;
