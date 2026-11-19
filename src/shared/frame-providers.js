export const fallbackFrameProviders = {
  movy: 'Movy',
  royal_champion: 'Royal Champion I',
  barbarian: 'Barbarian I',
  super_pekka: 'Super PEKKA XVII',
  goblin: 'Goblin III',
  giant: 'Giant XI',
  super_barbarian: 'Super Barbarian XVI',
  bowler: 'Bowler XVIII',
};

const retiredProviders = new Set([
  'miner',
  'valkyrie',
  'headhunter',
  'electro_wizard',
  'lavahound',
  'hog_rider',
  'golem',
  'witch',
  'dragon',
  'pekka',
  'archer',
  'wizard',
  'mini_pekka',
  'wall_breaker',
  'yeti',
  'super_dragon',
  'ice_golem',
]);

export function isRetiredFrameProvider(id) {
  return retiredProviders.has(id);
}
