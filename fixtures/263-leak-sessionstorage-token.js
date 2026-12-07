window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  sessionStorage.setItem('access_token', event.data.access_token);
});
