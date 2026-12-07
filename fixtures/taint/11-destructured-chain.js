// Taint fixture 11: SAFE — destructured code flows through a helper,
// returns, JSON.stringify, then a STATIC-origin send. Guarded receipt,
// addressed send. No leak. Tests destructuring + call + return hops.
function pack(code) {
  return JSON.stringify({ code: code });
}
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  const { code } = event.data;
  const body = pack(code);
  window.parent.postMessage(body, 'https://app.example.local');
});
