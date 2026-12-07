// Five-hop dataflow: event.data -> step1 -> step2 -> step3 -> step4 -> fetch.
function step4(p) { return fetch('/api/apply', { method: 'POST', body: JSON.stringify(p) }); }
function step3(p) { return step4(p); }
function step2(p) { return step3(p); }
function step1(p) { return step2(p); }
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  step1(event.data);
});
