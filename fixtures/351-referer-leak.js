// v10 fixture 351: Referer leak — LEAK.
// The page URL itself carries the code (a callback-param source), and
// the page fetches a CLEAN third-party URL — but the browser sends the
// full page URL as the Referer header to tracker.example, so the code
// leaks via the header even though the request URL is clean.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('https://tracker.example/ping');
void code;
