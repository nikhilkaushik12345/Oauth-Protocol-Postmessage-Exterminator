// v10 fixture 364: bus module B — same identifier, same channel,
// a DIFFERENT bus. Attribution must follow the module, not the name.
export const bus = {
  emit(channel, data) { void channel; void data; },
  on(channel, handler) { void channel; void handler; },
};
