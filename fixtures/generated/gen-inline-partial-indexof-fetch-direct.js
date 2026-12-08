// v12 generated fixture: shape=inline validation=partial-indexof sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (event.origin.indexOf('https://app.example.com') !== 0) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
});
