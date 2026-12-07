export function send() {
  window.parent.postMessage('hello', 'https://app.example.com');
}
