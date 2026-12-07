// Sender to the opener's parent window.
window.opener.parent.postMessage({ type: 'done' }, 'https://app.example.com');
