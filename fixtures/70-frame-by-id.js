// Fixture: sender to a frame obtained by id.
const frame = document.getElementById('auth-frame');
frame.contentWindow.postMessage({ type: 'ping' }, 'https://child.example.com');
