// Exact receiver check, but the sender leaks with targetOrigin '*'.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
window.parent.postMessage({ token: 'SYNTHETIC_TOKEN' }, '*');
