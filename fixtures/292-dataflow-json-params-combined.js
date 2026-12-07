window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const parsed = JSON.parse(event.data);
  const params = new URLSearchParams(parsed);
  fetch('https://api.example.com/verify?token=' + params.get('token'));
});
