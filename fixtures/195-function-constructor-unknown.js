// Listener code inside a Function constructor is statically unresolvable.
const fn = new Function('event', "document.body.innerHTML = event.data.html;");
window.addEventListener('message', fn);
