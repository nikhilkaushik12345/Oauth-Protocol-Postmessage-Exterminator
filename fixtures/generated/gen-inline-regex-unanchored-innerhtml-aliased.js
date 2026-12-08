// v12 generated fixture: shape=inline validation=regex-unanchored sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  const d = event.data;
  document.body.innerHTML = d.html;
});
