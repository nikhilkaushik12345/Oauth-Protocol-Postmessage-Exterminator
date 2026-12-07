// Polyfill pattern: postMessage invoked via .call().
window.parent.postMessage.call(window.parent, { token: 'SYNTHETIC_TOKEN' }, 'https://app.example.com');
