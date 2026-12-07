// Taint fixture 18: URL echo — LEAK (url-echo-send).
// Semrush #314814 (2018): the success page runs
// opener.postMessage({url: location.href}, '*') — the code in the URL
// is broadcast to any opener. No origin check on the listener is needed
// for this leak: the echo itself is the gadget.
window.addEventListener('message', (event) => {
  if (event.data.type !== 'ping') return;
  window.opener.postMessage({ url: window.location.href }, '*');
});
