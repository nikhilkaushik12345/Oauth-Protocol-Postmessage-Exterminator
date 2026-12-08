// v12 generated fixture: shape=onmessage validation=partial-startswith sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
};
