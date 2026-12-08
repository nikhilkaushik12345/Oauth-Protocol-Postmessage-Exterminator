import { createApp, defineComponent, h, onMounted } from 'vue';

// Synthetic OAuth iframe embed (proof-run target, NOT a benchmark
// fixture). No real IdP, no real tokens, no live calls. Shapes the
// 337-339 bundles do not cover: a code persisted to localStorage and
// forwarded to the parent wildcard, plus a BroadcastChannel receiver
// with no origin check.
// Ground truth (read from this source, before any tool runs):
//  listeners 1 (BroadcastChannel onmessage, no origin check),
//  senders 1 (parent postMessage, wildcard),
//  leaks: storage + wildcard-send.
const channel = new BroadcastChannel('oauth-events');

const Embed = defineComponent({
  setup() {
    onMounted(() => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      if (code) {
        localStorage.setItem('oauth-code', code);
        window.parent.postMessage({ type: 'code', code: code }, '*');
      }
      channel.onmessage = (event) => {
        document.body.innerHTML = event.data.html;
      };
    });
    return () => h('div', 'embed');
  },
});

createApp(Embed).mount('#app');
