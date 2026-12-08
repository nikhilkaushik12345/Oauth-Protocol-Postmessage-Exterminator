// v12 generated fixture: shape=angular-constructor validation=url-component sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (new URL(event.origin).protocol !== 'https:') return;
      window.parent.postMessage(event.data, '*');
    });
  }
}
new AuthService();
