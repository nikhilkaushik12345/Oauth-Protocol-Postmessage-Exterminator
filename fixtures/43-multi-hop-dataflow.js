// Fixture: multi-hop dataflow event.data -> step1 -> step2 -> fetch.
function step2(payload) { return fetch('/api/apply', { method: 'POST', body: JSON.stringify(payload) }); }
function step1(payload) { return step2(payload); }
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  step1(event.data);
});
