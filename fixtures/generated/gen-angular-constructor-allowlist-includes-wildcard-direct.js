// v12 generated fixture: shape=angular-constructor validation=allowlist-includes sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (!ALLOWED.includes(event.origin)) return;
      window.parent.postMessage(event.data, '*');
    });
  }
}
new AuthService();
