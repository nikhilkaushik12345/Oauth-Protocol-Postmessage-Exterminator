// v10 fixture 364: bus module A (one of two buses sharing the
// identifier 'bus' and the channel 'auth').
export const bus = {
  emit(channel, data) { void channel; void data; },
  on(channel, handler) { void channel; void handler; },
};
