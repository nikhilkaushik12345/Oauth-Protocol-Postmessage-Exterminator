const MOD = 'auth';
async function load(name) {
  const mod = await import(`./handlers/${MOD}-${name}.js`);
  return mod;
}
load('x');
