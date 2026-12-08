// v10 fixture 355: Referer leak SUPPRESSED (strict-origin-when-
// cross-origin). Cross-site, only the origin is sent — the code in
// the path/query is not disclosed. Not a leak.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('https://tracker.example/ping', { referrerPolicy: 'strict-origin-when-cross-origin' });
void code;
