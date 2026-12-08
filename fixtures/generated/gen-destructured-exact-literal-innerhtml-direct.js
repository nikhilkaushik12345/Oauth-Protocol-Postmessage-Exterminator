// v12 generated fixture: shape=destructured validation=exact-literal sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin !== 'https://app.example.com') return;
  document.body.innerHTML = data.html;
});
