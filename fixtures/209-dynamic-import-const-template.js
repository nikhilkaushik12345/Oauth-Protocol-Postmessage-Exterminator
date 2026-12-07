const MOD = 'auth';
const SPEC = `./handlers/${MOD}.js`;
async function load() {
  const mod = await import(SPEC);
  return mod;
}
load();
