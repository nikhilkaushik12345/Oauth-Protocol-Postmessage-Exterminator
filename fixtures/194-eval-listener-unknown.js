// Listener code inside an eval() string is statically unresolvable.
eval("window.addEventListener('message', function (e) { document.body.innerHTML = e.data.html; })");
