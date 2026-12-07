// Listener registered inside setTimeout — async context, exact guard.
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

setTimeout(() => { window.addEventListener('message', handleAuth); }, 100);
