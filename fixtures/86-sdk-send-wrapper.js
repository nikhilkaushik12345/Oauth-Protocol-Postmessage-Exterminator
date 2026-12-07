// SDK helper that sends: the internal postMessage is the sender.
function sendAuth(data) {
  window.parent.postMessage(data, 'https://app.example.com');
}
sendAuth({ token: 'SYNTHETIC_TOKEN' });
