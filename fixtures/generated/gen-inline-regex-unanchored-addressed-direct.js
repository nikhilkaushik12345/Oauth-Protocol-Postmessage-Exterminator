// v12 generated fixture: shape=inline validation=regex-unanchored sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
