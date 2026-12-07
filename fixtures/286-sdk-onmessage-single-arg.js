const messenger = {
  onMessage(handler) { window.addEventListener('message', handler); }
};
messenger.onMessage((event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
