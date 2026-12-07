// Fixture: class with a bound listener method registered in the constructor.
class AuthBridge {
  constructor() {
    window.addEventListener('message', this.handle.bind(this));
  }
  handle(event) {
    if (event.origin !== 'https://app.example.com') return;
    window.parent.postMessage(event.data, 'https://app.example.com');
  }
}
new AuthBridge();
