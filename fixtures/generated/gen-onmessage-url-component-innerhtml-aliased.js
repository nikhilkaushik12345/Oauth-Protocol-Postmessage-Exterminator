// v12 generated fixture: shape=onmessage validation=url-component sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  const d = event.data;
  document.body.innerHTML = d.html;
};
