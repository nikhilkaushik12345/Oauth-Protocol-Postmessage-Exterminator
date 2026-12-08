// v12 generated fixture: shape=destructured validation=regex-anchored sink=addressed data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!/^https:\/\/app\.example\.com$/.test(origin)) return;
  const d = data;
  window.parent.postMessage(d, 'https://app.example.com');
});
