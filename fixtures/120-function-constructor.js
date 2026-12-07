// Listener built with the Function constructor: static analysis cannot resolve it.
const fn = new Function('event', "if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html;");
window.addEventListener('message', fn);
