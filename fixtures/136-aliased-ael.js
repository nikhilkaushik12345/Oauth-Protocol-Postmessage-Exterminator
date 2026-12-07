// Aliased addEventListener: const on = window.addEventListener (v5).
const on = window.addEventListener;
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

on('message', handleAuth);
