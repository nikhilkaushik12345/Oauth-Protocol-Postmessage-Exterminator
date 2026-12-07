// Listener removed, then a second listener (no origin check) registered.
function h1(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
function h2(event) {
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', h1);
window.removeEventListener('message', h1);
window.addEventListener('message', h2);
