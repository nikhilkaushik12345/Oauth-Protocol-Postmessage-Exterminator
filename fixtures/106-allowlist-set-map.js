// Allowlist check combining Set.has and Array.includes.
const SET = new Set(['https://app.example.com']);
const LIST = ['https://auth.example.com'];
window.addEventListener('message', (event) => {
  if (!SET.has(event.origin) && !LIST.includes(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
