// v13: boolean-literal comparison — `X === false` negates the validation
// call, so the return in its consequent validates the sink after it.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (ALLOWED.includes(event.origin) === false) return;
  document.body.innerHTML = event.data.html;
});
