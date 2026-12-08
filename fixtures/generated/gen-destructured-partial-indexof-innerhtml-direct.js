// v12 generated fixture: shape=destructured validation=partial-indexof sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  if (origin.indexOf('https://app.example.com') !== 0) return;
  document.body.innerHTML = data.html;
});
