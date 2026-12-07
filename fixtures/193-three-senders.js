// Three senders: parent static, opener static, frame wildcard.
window.parent.postMessage({ a: 1 }, 'https://app.example.com');
window.opener.postMessage({ b: 2 }, 'https://app.example.com');
document.getElementById('f').contentWindow.postMessage({ c: 3 }, '*');
