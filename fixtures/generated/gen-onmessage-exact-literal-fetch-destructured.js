// v12 generated fixture: shape=onmessage validation=exact-literal sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
};
