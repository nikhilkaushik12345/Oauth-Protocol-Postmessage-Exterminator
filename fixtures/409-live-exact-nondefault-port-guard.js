// v18 live control: :8443 is NOT a default port, so it survives
// origin serialization — 'https://app.example.com:8443' is a real
// origin value, the early-return guard is live EXACT, and the sink
// below it is guarded. Pins that dead-exact detection does not
// over-fire on non-default ports.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com:8443') return;
  document.body.innerHTML = event.data.html;
});
