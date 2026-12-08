// v12 generated fixture: shape=destructured validation=partial-startswith sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (!origin.startsWith('https://app.example')) return;
  const d = data;
  document.body.innerHTML = d.html;
});
