function listen(fn) { window.addEventListener('message', fn); }
function handleMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
listen(handleMessage);
