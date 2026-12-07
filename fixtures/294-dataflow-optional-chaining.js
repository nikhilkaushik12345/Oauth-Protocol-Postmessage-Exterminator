window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const token = event.data?.token;
  fetch('https://api.example.com/verify?token=' + token);
});
