// Taint fixture 29 (v16): LEAK (dom-sink + weak-validation-receipt) —
// the guard is hostname-only, which is a weak validation: any origin
// on the trusted hostname (including an attacker subdomain page)
// passes it, so the sink is still attacker-reachable.
window.addEventListener('message', (event) => {
  if (new URL(event.origin).hostname !== 'app.example.local') return;
  document.body.innerHTML = event.data.code;
});
