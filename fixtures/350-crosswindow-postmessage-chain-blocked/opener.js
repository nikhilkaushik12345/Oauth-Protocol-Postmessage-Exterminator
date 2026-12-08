// v10 fixture 350: cross-window chain TRAP (guarded receipt).
// Same opener as 349, but the popup validates origin exactly and
// forwards addressed — the chain stops at the receipt.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const popup = window.open('/popup.html', 'oauth');
popup.postMessage({ code: code }, '*');
