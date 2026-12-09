// v18 dead-exact, switch shape: the case literal carries :443, which
// no serialized origin can equal, so the case is dead and the sink
// inside it is unguarded.
window.addEventListener('message', (event) => {
  switch (event.origin) {
    case 'https://app.example.com:443':
      document.body.innerHTML = event.data.html;
      break;
    default:
      break;
  }
});
