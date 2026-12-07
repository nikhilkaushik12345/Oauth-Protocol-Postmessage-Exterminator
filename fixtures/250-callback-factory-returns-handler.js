window.addEventListener('message', handleMessage);
function handleMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
