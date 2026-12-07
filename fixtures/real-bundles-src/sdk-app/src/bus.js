// Minimal SDK event bus (synthetic; no network, no tokens).
export const bus = {
  handlers: {},
  on(channel, fn) { this.handlers[channel] = fn; },
  emit(channel, event) {
    const h = this.handlers[channel];
    if (h) h(event);
  },
};
