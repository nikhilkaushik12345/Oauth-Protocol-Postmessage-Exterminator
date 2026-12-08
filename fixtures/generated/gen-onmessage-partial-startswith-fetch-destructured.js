// v12 generated fixture: shape=onmessage validation=partial-startswith sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!event.origin.startsWith('https://app.example')) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
};
