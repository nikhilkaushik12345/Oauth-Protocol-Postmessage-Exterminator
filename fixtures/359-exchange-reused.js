// v10 fixture 359: token exchange — code consumed TWICE.
// The code is exchanged twice, so it is not single-use and the
// correlation stays unverified.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
