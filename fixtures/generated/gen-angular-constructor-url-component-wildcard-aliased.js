// v12 generated fixture: shape=angular-constructor validation=url-component sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
class AuthService {
  constructor() {
    window.addEventListener('message', (event) => {
      if (new URL(event.origin).protocol !== 'https:') return;
      const d = event.data;
      window.parent.postMessage(d, '*');
    });
  }
}
new AuthService();
