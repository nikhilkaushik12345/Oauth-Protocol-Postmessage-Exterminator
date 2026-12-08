// v12 generated fixture: shape=destructured validation=regex-anchored sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!/^https:\/\/app\.example\.com$/.test(origin)) return;
  document.body.innerHTML = data.html;
});
