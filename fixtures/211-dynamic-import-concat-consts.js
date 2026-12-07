const DIR = './handlers/';
const MOD = DIR + 'auth';
async function load() {
  const mod = await import(MOD + '.js');
  return mod;
}
load();
