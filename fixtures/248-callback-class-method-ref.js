class Receiver {
  handleMessage(event) {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  }
}
const receiver = new Receiver();
window.addEventListener('message', receiver.handleMessage.bind(receiver));
