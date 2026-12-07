const MOD = 'auth';
async function load() {
  const mod = await import(`./handlers/${MOD}.js`);
  return mod;
}
load();
