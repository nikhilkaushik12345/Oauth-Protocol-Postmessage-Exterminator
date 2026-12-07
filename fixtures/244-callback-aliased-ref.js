function handleMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
const handler = handleMessage;
window.addEventListener('message', handler);
