// Angular-style injectable service wrapping registration.
class AuthService {
  onMessage(handler) { window.addEventListener('message', handler); }
}
const svc = new AuthService();
svc.onMessage((event) => {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
});
