// Popup blocked: window.open returns null, no postMessage happens.
const w = window.open('https://auth.example.com/authorize', 'popup');
if (!w) {
  document.body.innerHTML = 'popup blocked';
} else {
  w.postMessage({ type: 'start' }, 'https://auth.example.com');
}
