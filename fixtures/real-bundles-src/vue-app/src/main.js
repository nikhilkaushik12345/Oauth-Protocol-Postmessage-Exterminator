import { createApp, defineComponent, h, onMounted, onUnmounted } from 'vue';

// Synthetic OAuth listener app. No real IdP, no real tokens, no live calls.
const AuthListener = defineComponent({
  setup() {
    function onMsg(event) {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    }
    onMounted(() => {
      window.addEventListener('message', onMsg);
    });
    onUnmounted(() => {
      window.removeEventListener('message', onMsg);
    });
    function sendBack() {
      window.parent.postMessage({ type: 'oauth-ready' }, 'https://app.example.com');
    }
    return () => h('div', { onClick: sendBack }, 'listening');
  },
});

createApp(AuthListener).mount('#app');
