// v10 fixture 357: token exchange COMPROMISED.
// The code is posted wildcard to the opener BEFORE the exchange
// completes, so the exchange is compromised — one stitched finding
// with the ordering as evidence.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
window.opener.postMessage({ code: code }, '*');
fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
