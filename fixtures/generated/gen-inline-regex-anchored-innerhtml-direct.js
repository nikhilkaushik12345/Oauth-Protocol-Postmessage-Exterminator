// v12 generated fixture: shape=inline validation=regex-anchored sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
