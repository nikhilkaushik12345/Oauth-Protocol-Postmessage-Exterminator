// v12 generated fixture: shape=angular-constructor validation=exact-literal sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://app.example.com') return;
      window.parent.postMessage(event.data, '*');
    });
  }
}
new AuthService();
