// Taint fixture 33 (v16): SAFE — exact-origin guard, receipt code
// into document.write. Same shape as fixture 26 with the
// document.write DOM sink: guarded-sink non-leak.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  document.write(event.data.code);
});
