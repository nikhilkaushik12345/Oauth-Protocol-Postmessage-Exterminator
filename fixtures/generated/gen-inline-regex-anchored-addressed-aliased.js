// v12 generated fixture: shape=inline validation=regex-anchored sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, 'https://app.example.com');
});
