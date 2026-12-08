// v10 fixture 349: cross-window postMessage chain LEAK.
// The opener posts the code to its popup with targetOrigin '*'; the
// popup receives it unguarded and forwards it wildcard.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const popup = window.open('/popup.html', 'oauth');
popup.postMessage({ code: code }, '*');
