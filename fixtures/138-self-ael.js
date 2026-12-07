// Worker / self registration: self.addEventListener.
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

self.addEventListener('message', handleAuth);
