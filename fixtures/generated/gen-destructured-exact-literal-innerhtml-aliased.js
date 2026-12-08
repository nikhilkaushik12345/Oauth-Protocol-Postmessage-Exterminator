// v12 generated fixture: shape=destructured validation=exact-literal sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== 'https://app.example.com') return;
  const d = data;
  document.body.innerHTML = d.html;
});
