window.addEventListener('message', (event) => {
  window.name = event.data.token;
});
