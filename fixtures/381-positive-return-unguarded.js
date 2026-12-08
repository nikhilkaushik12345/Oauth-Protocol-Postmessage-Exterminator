// v13: polarity pin — `if (origin === X) return;` returns on the TRUSTED
// origin, so the sink after it runs exactly for untrusted origins: unguarded.
// Pre-v13 the linker marked this guarded (it ignored test polarity).
window.addEventListener('message', (event) => {
  if (event.origin === 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
