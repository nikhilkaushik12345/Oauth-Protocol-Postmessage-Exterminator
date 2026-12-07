// Vue composition API: inline arrow, allowlist check.
function onMounted(fn) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://admin.example.com'];
onMounted(() => {
  window.addEventListener('message', (event) => {
    if (!ALLOWED.includes(event.origin)) return;
    document.body.innerHTML = event.data.html;
  });
});
