// Taint fixture 31 (v16): SAFE — exact-origin guard, receipt code
// destructured out of event.data and then into innerHTML. The value
// is receipt-derived through the destructuring hop, so the sink is a
// guarded-sink non-leak.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  const { code } = event.data;
  document.body.innerHTML = code;
});
