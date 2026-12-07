const handlers = {
  handleMessage(event) {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  }
};
const { handleMessage } = handlers;
window.addEventListener('message', handleMessage);
