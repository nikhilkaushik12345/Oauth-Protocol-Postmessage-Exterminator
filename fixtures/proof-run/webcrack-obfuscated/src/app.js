// Synthetic OAuth receiver app (webcrack target, v16). No real IdP, no
// real tokens: the "code" is a placeholder string carried through
// postMessage only, so the bundle can be analysed end to end.
// Ground truth: listeners 2 (1 guarded EXACT, 1 unguarded),
// senders 2 (1 wildcard, 1 addressed STATIC), leaks 4
// (unguarded-listener-receipt, dom-sink, wildcard-send, storage).
// The guarded listener's innerHTML sink is a guarded-sink non-leak.
const TRUSTED = 'https://app.example.com';

function handleTrusted(event) {
  if (event.origin !== TRUSTED) return;
  const code = event.data.code;
  document.getElementById('out').innerHTML = code;
}

function handleOpen(event) {
  const code = event.data.code;
  document.getElementById('out').innerHTML = code;
  localStorage.setItem('oauth-code', code);
  window.parent.postMessage({ type: 'code', code: code }, '*');
}

window.addEventListener('message', handleTrusted);
window.addEventListener('message', handleOpen);
window.opener.postMessage({ type: 'ready' }, TRUSTED);
