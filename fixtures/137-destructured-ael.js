// Destructured addEventListener from window (v5).
const { addEventListener } = window;
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

addEventListener('message', handleAuth);
