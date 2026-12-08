// v12 generated fixture: shape=onmessage validation=partial-indexof sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
};
