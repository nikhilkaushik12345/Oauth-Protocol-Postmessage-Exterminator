// v12 generated fixture: shape=destructured validation=regex-anchored sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!/^https:\/\/app\.example\.com$/.test(origin)) return;
  const { html } = data;
  document.body.innerHTML = html;
});
