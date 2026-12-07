// globalThis registration.
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

globalThis.addEventListener('message', handleAuth);
