// v12 generated fixture: shape=destructured validation=url-component sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (new URL(origin).protocol !== 'https:') return;
  const { html } = data;
  document.body.innerHTML = html;
});
