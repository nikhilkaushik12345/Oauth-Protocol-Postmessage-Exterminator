// Nuxt onMounted: allowlist check, inline arrow.
function onMounted(fn) { fn(); }
const TRUSTED = ['https://app.example.com'];
onMounted(() => {
  window.addEventListener('message', (event) => {
    if (!TRUSTED.includes(event.origin)) return;
    document.body.innerHTML = event.data.html;
  });
});
