// Sender into a nested iframe: frames[0].frames[0].contentWindow.
const frame = document.getElementById('f');
frame.contentWindow.frames[0].postMessage({ type: 'auth' }, 'https://app.example.com');
