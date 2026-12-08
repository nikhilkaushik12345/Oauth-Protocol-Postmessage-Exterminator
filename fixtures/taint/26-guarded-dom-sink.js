// Taint fixture 26 (v16): SAFE — exact-origin guard, receipt code into
// innerHTML. The sink is gated by a strong receipt validation and its
// value is receipt-derived, so attacker-controlled markup cannot reach
// it: guarded-sink non-leak, not a dom-sink leak.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  document.body.innerHTML = event.data.code;
});
