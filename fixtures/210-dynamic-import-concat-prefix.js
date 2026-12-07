async function load(name) {
  const mod = await import('./handlers/' + name + '.js');
  return mod;
}
load('auth');
