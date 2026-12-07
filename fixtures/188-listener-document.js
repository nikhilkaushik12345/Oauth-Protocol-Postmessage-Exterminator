// document.addEventListener('message', ...) — same discovery path.
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

document.addEventListener('message', handleAuth);
