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

const retiredProviders = {
  miner: 'Miner XIX',
  valkyrie: 'Valkyrie VI',
  headhunter: 'Headhunter XXXI',
  electro_wizard: 'Electro Wizard XXXII',
  lavahound: 'Lava Hound XII',
  hog_rider: 'Hog Rider XX',
  golem: 'Golem VII',
  witch: 'Witch VIII',
  dragon: 'Dragon IX',
  pekka: 'P.E.K.K.A IV',
  archer: 'Archer II',
  wizard: 'Wizard V',
  mini_pekka: 'Pekka X',
  wall_breaker: 'Wall Breaker XIV',
  yeti: 'Yeti XV',
  super_dragon: 'Super Dragon XIII',
  ice_golem: 'Ice Golem',
};

function normalizeProvider(value) {
  return typeof value === 'string' ? value.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
}

const retiredKeys = new Set(
  [...Object.keys(retiredProviders), ...Object.values(retiredProviders), 'valkyrye'].map(
    normalizeProvider,
  ),
);

export function isRetiredFrameProvider(id, name) {
  return retiredKeys.has(normalizeProvider(id)) || retiredKeys.has(normalizeProvider(name));
}

export const featuredProviders = Object.freeze(['latinobrid', 'aiostreams']);
const displayPriority = [
  ...featuredProviders,
  'royal_champion',
  'addon_latam',
  'movy',
  'giant',
  'super_barbarian',
  'bowler',
  'dragon_rider',
  'super_pekka',
  'barbarian',
  'goblin',
];

const displayRank = new Map(displayPriority.map((id, index) => [id, index]));

export function compareFrameProviderDisplay(left, right) {
  return (displayRank.get(left) ?? displayRank.size) - (displayRank.get(right) ?? displayRank.size);
}

export const framePlaybackPaused = true;
