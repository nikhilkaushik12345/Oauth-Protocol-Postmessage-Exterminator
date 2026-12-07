// Vue/Angular-style service class wrapping registration.
class MessageService {
  onMessage(handler) { window.addEventListener('message', handler); }
}
const svc = new MessageService();
svc.onMessage((event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
