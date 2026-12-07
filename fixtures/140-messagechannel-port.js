// MessageChannel: port.postMessage sender + port.onmessage listener.
const ch = new MessageChannel();
ch.port1.postMessage({ type: 'ping' }, 'https://app.example.com');
ch.port2.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
};
