// The monster roster. Everyone starts with the Kaiju (the crystal-backed lizard, with its colour skins); the others
// are locked until their goal is met (lifetime stats, see game/Progress.js). Ids are stored in players'
// progress and leaderboard rows, so they never change; names are what players see. skins: a list of looks
// to choose from (Skins.js); monsters without one use `look`. The Kaiju and the Rex are unlocked from the
// start; new players begin with the Rex (Game: 'dragon.monster' defaults to 'rex').
// attack: how the breath looks when it is not the Kaiju's beam (the Kaiju and the Jade Hydra keep beams): 'teeth' (the
// Rex's teeth erupting from the ground), or an effect in world/Attacks.js: 'tornado', 'volley', 'stampede', 'swarm',
// 'storm'. It hits exactly what the beam would.
// trait: the monster's signature ability (game/Traits.js), on the existing buttons.
// attackName: the breath's name on the charge meter and in tips. beam: 'prism' draws the breath as the
// Kaiju's faceted crystal beam (Particles.js), otherwise a flowing one.
// skins[0] is the monster's own look; the rest are mastery looks (earn: XP earned as that monster, stat m_<id>), made
// by looks(): recolours that always keep the first look's build and score factor (checked below). A look has the
// fields of a skin in Skins.js (colours, breath, build; wing: a tint on the Hydra's wings; swatch: the colour of its
// button). hitX: hitbox width along x, which also scales score, as for skins; score (optional) overrides that
// factor for monsters with a gameplay edge. model: 'dragon' (default, Dragon.js with `variant`), 'moth' (Moth.js) or 'stormwing' (StormWing.js). glide: holding jump on
// the way down slows the fall. voice: pitch of the roar. sound: { roar: 'growl' | 'triple' | 'trill',
// breath: 'atomic' | 'gravity' | 'dust' } (Audio.js). Planned additions and their goals are in
// docs/ROADMAP.md.
import { SKINS, REX_SKINS } from './Skins.js';

// a monster's own look and its mastery looks: recolours that keep the build (hitX) and score factor
const looks = (base, list) => [base, ...list.map((k) => ({ ...base, ...k, hitX: base.hitX, score: base.score }))];
const mastery = (stat, need, who) => ({ stat, need, text: `Earn ${need.toLocaleString('en-US')} XP as ${who}` });

export const MONSTERS = [
  {
    id: 'kaiju', name: 'Kaiju', variant: 'kaiju', skins: SKINS, sound: { roar: 'growl', breath: 'atomic' },
    attackName: 'PRISM BEAM', beam: 'prism', trait: 'burst',
    note: 'A giant lizard with crystals growing from its back. Its prism beam throws off crystal shards. CRYSTAL BURST: duck + breath at half a charge shatters everything close by. Twelve free skins, six more in the shop, two more at Kaiju Levels 10 and 20.',
  },
  {
    id: 'ghidorah', name: 'Jade Hydra', variant: 'ghidorah', sound: { roar: 'triple', breath: 'gravity' },
    attackName: 'TRIPLE FIRE', trait: 'flap',
    note: 'Three horned heads, jade wings, green fire from every mouth (it hits a gunship twice as hard). WING FLAP: jump again in mid-air.',
    goal: { stat: 'gunships', need: 5, text: 'Down 5 bosses in total' },
    skins: looks({
      id: 'ghidorah', name: 'Jade', note: 'Jade hide, sage belly, green fire', swatch: 0x2a6650,
      skin: [1, 1, 1], plate: [1, 1, 1], glow: 0x6dff8a, eye: 0xffc21a, crack: 0x000000, metal: 0.12, rough: 0.5,
      // wide (hitbox 115%), but the flap makes up for it: score ×1.0 since v33 (×1.15 before)
      sheen: 0x2f9c74, beam: [[0.3, 1.75, 0.35], [1.9, 3.4, 1.5]], spark: [1.0, 3.0, 0.6], hitX: 1.15, score: 1,
    }, [
      {
        id: 'hydra-ember', name: 'Ember', note: 'Charcoal hide with glowing cracks, orange fire', swatch: 0x2b2725, earn: mastery('m_ghidorah', 1500, 'the Jade Hydra'),
        flat: 0x2b2725, plate: [1.35, 0.8, 0.55], wing: [2.0, 0.75, 0.3], glow: 0xff7a2a, eye: 0xffe14a, crack: 0xff5a1a, crackGain: 1.3, metal: 0.1, rough: 0.7,
        sheen: 0x5a1e08, beam: [[1.8, 0.45, 0.06], [3.4, 2.0, 0.6]], spark: [3.2, 1.2, 0.3],
      },
      {
        id: 'hydra-tide', name: 'Tide', note: 'Sea-blue hide, coral wings, aqua fire', swatch: 0x1f5f86, earn: mastery('m_ghidorah', 4000, 'the Jade Hydra'),
        skin: [0.55, 0.9, 1.5], plate: [1.25, 1.2, 1.35], wing: [2.3, 1.15, 0.95], glow: 0x3ae6ff, eye: 0xffd23a, metal: 0.1, rough: 0.5,
        sheen: 0x60c0ff, beam: [[0.1, 1.3, 1.9], [1.6, 3.1, 3.4]], spark: [0.6, 2.6, 3.2],
      },
    ]),
  },
  {
    id: 'mothra', name: 'Moth Queen', model: 'moth', glide: true, voice: 2.3, sound: { roar: 'trill', breath: 'swarm' },
    attack: 'swarm', attackName: 'MOON SWARM', trait: 'scale',
    note: 'Giant moon moth with long-tailed jade wings: hold jump on the way down to glide, let go to drop. Her MOON SWARM pours a ribbon of glowing moths from her wings that engulfs what is ahead. SCALE STORM: her swarm lasts longer and sweeps up crystals. Gliding is an edge: score ×0.9.',
    goal: { stat: 'crystals', need: 500, text: 'Collect 500 crystals in total' },
    skins: looks({
      id: 'mothra', name: 'Moonlit', note: 'Pale jade wings with violet crescents', swatch: 0xa8d8b0,
      // skin: body fur tint; plate: wing tint; glow: tint of the wing patterns' glow (the patterns carry their own colours)
      skin: [1, 1, 1], plate: [1, 1, 1], glow: 0xece4ff, eye: 0xb07aff, crack: 0x000000, metal: 0, rough: 0.95,
      beam: [[1.05, 0.85, 1.75], [3.0, 2.9, 3.4]], spark: [2.5, 2.3, 3.2], hitX: 1, score: 0.9,
    }, [
      {
        id: 'moth-tiger', name: 'Tiger Moth', note: 'Amber wings, dark fur, golden dust', swatch: 0xd08a2a, earn: mastery('m_mothra', 1500, 'the Moth Queen'),
        skin: [0.75, 0.5, 0.3], plate: [2.9, 1.0, 0.22], glow: 0xffb347, eye: 0xff6a2a,
        beam: [[1.9, 1.1, 0.25], [3.4, 2.9, 1.4]], spark: [3.2, 2.2, 0.6],
      },
      {
        id: 'moth-night', name: 'Night Moth', note: 'Indigo wings with glowing violet patterns', swatch: 0x2e2a5a, earn: mastery('m_mothra', 4000, 'the Moth Queen'),
        skin: [0.45, 0.42, 0.7], plate: [0.38, 0.34, 0.65], glow: 0xb07aff, eye: 0xfff27a,
        beam: [[1.2, 0.5, 2.2], [3.0, 2.5, 3.4]], spark: [2.4, 1.5, 3.4],
      },
    ]),
  },
  {
    id: 'stormwing', name: 'Storm Wing', model: 'stormwing', voice: 1.5, sound: { roar: 'trill', breath: 'thunder' },
    attack: 'storm', attackName: 'THUNDERSTRIKE', trait: 'dive',
    note: 'A giant storm pterosaur whose wing veins glow like lightning. Its THUNDERSTRIKE calls a storm over the track: bolts strike down on everything ahead. SONIC DIVE: hold duck in mid-air to plunge; the boom on landing shatters what is just ahead.',
    goal: { stat: 'gunships', need: 1, text: 'Down your first boss' },
    skins: looks({
      id: 'stormwing', name: 'Storm', note: 'Storm-blue hide, lightning veins', swatch: 0x3a5068,
      // skin: hide tint; plate: wing tint; glow: the wing veins
      skin: [1, 1, 1], plate: [1, 1, 1], glow: 0x7fe8ff, eye: 0xffd23a, crack: 0x000000, metal: 0, rough: 0.8,
      beam: [[0.35, 1.1, 2.2], [2.2, 3.0, 3.4]], spark: [1.6, 2.6, 3.4], hitX: 1,
    }, [
      {
        id: 'storm-aurora', name: 'Aurora Wing', note: 'Teal hide, green-lit veins', swatch: 0x2f6a62, earn: mastery('m_stormwing', 1500, 'Storm Wing'),
        skin: [0.75, 1.15, 1.0], plate: [0.6, 1.3, 1.1], glow: 0x4dff6a, eye: 0xfff27a,
        beam: [[0.3, 1.9, 1.1], [1.8, 3.4, 2.8]], spark: [0.9, 3.2, 2.2],
      },
      {
        id: 'storm-violet', name: 'Violet Storm', note: 'Dusk-purple wings, violet lightning', swatch: 0x5a3a7a, earn: mastery('m_stormwing', 4000, 'Storm Wing'),
        skin: [1.15, 0.85, 1.4], plate: [1.25, 0.7, 1.5], glow: 0xff3cff, eye: 0xfff27a,
        beam: [[1.3, 0.45, 2.2], [3.2, 2.4, 3.4]], spark: [2.6, 1.4, 3.4],
      },
    ]),
  },
  {
    id: 'rex', name: 'Rex', variant: 'rex', skins: REX_SKINS, voice: 1.2, sound: { roar: 'growl', breath: 'quake' },
    note: 'A tyrant lizard: huge head, tiny arms, no plates. Built from cubes or sculpted, with more looks in the shop and from mastery. Its attack is a quake of giant teeth.',
    attack: 'teeth', attackName: 'TOOTH QUAKE',
  },
  {
    // since: the day (dayId) it joins the Daily Challenge's rotation, so no day's featured monster changes under it
    id: 'ramhead', name: 'Ramhead', variant: 'ramhead', model: 'beast', voice: 0.82, sound: { roar: 'growl', breath: 'stampede' },
    attack: 'stampede', attackName: 'STAMPEDE', trait: 'bash', since: 20798,
    note: 'A four-legged charger, built like a boulder, with a dome of bone on its skull and two great curling horns. It rears and stamps, and its STAMPEDE sends a herd of rams made of amber light charging down the track. SKULL BASH: its headbutt breaks rocks and steel barriers too, reaches farther and recovers faster. That reach is an edge: score ×0.95.',
    goal: { stat: 'smashes', need: 300, text: 'Smash 300 things in total' },
    skins: looks({
      id: 'ramhead', name: 'Slate', note: 'Slate hide, great curling horns, an amber stampede', swatch: 0x5b564e,
      skin: [1, 1, 1], plate: [1, 1, 1], glow: 0xffb347, eye: 0xffc21a, crack: 0x000000, metal: 0, rough: 0.95,
      beam: [[1.6, 1.0, 0.3], [3.3, 2.7, 1.4]], spark: [3.0, 2.0, 0.6], hitX: 1, score: 0.95,
    }, [
      {
        id: 'ram-basalt', name: 'Basalt', note: 'Black basalt hide, red-hot knobs, a red stampede', swatch: 0x24201e, earn: mastery('m_ramhead', 1500, 'Ramhead'),
        skin: [0.5, 0.45, 0.45], glow: 0xff5a1a, eye: 0xffe14a, crack: 0xff4a10, crackGain: 1.4, rough: 0.85,
        beam: [[1.9, 0.35, 0.06], [3.4, 1.8, 0.5]], spark: [3.2, 1.0, 0.2],
      },
      {
        id: 'ram-sand', name: 'Sandstone', note: 'Sandstone hide, a golden stampede', swatch: 0xb08a5a, earn: mastery('m_ramhead', 4000, 'Ramhead'),
        skin: [1.7, 1.4, 1.05], glow: 0xffd56a, eye: 0x3ad0ff, rough: 0.9,
        beam: [[2.0, 1.4, 0.3], [3.4, 3.1, 1.8]], spark: [3.2, 2.6, 0.9],
      },
    ]),
  },
  {
    id: 'dunegolem', name: 'Dune Golem', variant: 'dunegolem', model: 'beast', voice: 0.7, sound: { roar: 'growl', breath: 'tornado' },
    attack: 'tornado', attackName: 'SAND TORNADO', trait: 'sand', since: 20798,
    note: 'An ancient desert guardian built of sandstone blocks, amber light in every seam, a cactus growing on its back. It walks on its fists like a great ape, and its fists slam a SAND TORNADO down the track. SANDFORM: the first hit in each stage turns it to sand instead of ending the run, and it re-forms a moment later. That safety net is an edge: score ×0.85.',
    goal: { stat: 'bestL1', need: 8000, text: 'Score 8,000 in one Desert run' },
    skins: looks({
      id: 'dunegolem', name: 'Dune', note: 'Desert sandstone, amber light in the seams, a sand tornado', swatch: 0xa8653a,
      skin: [1, 1, 1], plate: [1, 1, 1], crystal: 0xff9e48, glow: 0xffb347, eye: 0xffc04a, crack: 0xff9a2a, crackGain: 0.8, metal: 0, rough: 1,
      beam: [[1.7, 1.25, 0.45], [3.4, 3.0, 1.9]], spark: [3.0, 2.4, 1.0], hitX: 1, score: 0.85,
    }, [
      {
        id: 'golem-redrock', name: 'Red Rock', note: 'Red sandstone, ember light', swatch: 0x9a4a2c, earn: mastery('m_dunegolem', 1500, 'the Dune Golem'),
        skin: [1.35, 0.72, 0.55], crystal: 0xffa070, glow: 0xff7a2a, eye: 0xffe14a, crack: 0xff5a1a, crackGain: 1.0,
        beam: [[1.9, 0.6, 0.2], [3.4, 2.2, 1.0]], spark: [3.2, 1.4, 0.5],
      },
      {
        id: 'golem-glass', name: 'Desert Glass', note: 'Fused sand turned to green glass', swatch: 0x5f8f6a, earn: mastery('m_dunegolem', 4000, 'the Dune Golem'),
        skin: [0.45, 1.05, 1.0], crystal: 0xb0ffe0, glow: 0x6dffb0, eye: 0xb0fff0, crack: 0x7dffb0, crackGain: 0.7, metal: 0.25, rough: 0.3, sheen: 0x9fffd0,
        beam: [[0.5, 1.8, 1.0], [2.2, 3.4, 2.8]], spark: [1.2, 3.0, 2.0],
      },
    ]),
  },
  {
    id: 'geode', name: 'Geode', variant: 'geode', model: 'beast', voice: 0.9, sound: { roar: 'growl', breath: 'volley' },
    attack: 'volley', attackName: 'CRYSTAL VOLLEY', trait: 'field', since: 20798,
    note: 'A grey boulder of a beast in banded armour, split open along its back like a geode, big crystals glowing in the split. Its CRYSTAL VOLLEY fires crystals from the split in arcs down the track. CRYSTAL FIELD: everything the volley shatters leaves crystals behind, and its Kaiju Rage pulls crystals in from twice as far. Those crystals are an edge: score ×0.9.',
    goal: { stat: 'rages', need: 15, text: 'Unleash Kaiju Rage 15 times in total' },
    skins: looks({
      // plate: the crystals in the split; glow: their light
      id: 'geode', name: 'Amethyst', note: 'Grey rock, violet crystals, a violet volley', swatch: 0x6f6a64,
      skin: [1, 1, 1], plate: [1.5, 1.1, 1.9], crystal: 0x7a38e0, glow: 0xa050ff, eye: 0xd9b0ff, crack: 0x000000, metal: 0, rough: 0.95,
      beam: [[1.2, 0.4, 2.2], [3.0, 2.4, 3.4]], spark: [2.4, 1.2, 3.4], hitX: 1, score: 0.9,
    }, [
      {
        id: 'geode-citrine', name: 'Citrine', note: 'Sandstone rock, golden crystals', swatch: 0x9a7a4a, earn: mastery('m_geode', 1500, 'Geode'),
        skin: [1.35, 1.1, 0.8], plate: [2.0, 1.6, 0.7], crystal: 0xe0a020, glow: 0xffb020, eye: 0xffe14a,
        beam: [[2.0, 1.3, 0.15], [3.4, 3.0, 1.4]], spark: [3.2, 2.4, 0.5],
      },
      {
        id: 'geode-ice', name: 'Ice Quartz', note: 'Blue-grey rock, ice-blue crystals', swatch: 0x5a6878, earn: mastery('m_geode', 4000, 'Geode'),
        skin: [0.85, 0.95, 1.2], plate: [1.5, 1.9, 2.2], crystal: 0x58b8f0, glow: 0x7ad8ff, eye: 0xc0f4ff,
        beam: [[0.5, 1.4, 2.2], [2.6, 3.2, 3.4]], spark: [1.6, 2.8, 3.4],
      },
    ]),
  },
];

// earned looks are cosmetic: the build and score factor of the monster's own look
for (const m of MONSTERS) {
  const b = m.skins[0];
  for (const k of m.skins) {
    if (k.earn && (k.hitX !== b.hitX || (k.score ?? k.hitX) !== (b.score ?? b.hitX))) throw new Error(`look ${k.id} must keep the build and score of ${b.id}`);
  }
}

/** A monster's look earned by stat (its mastery, or Kaiju XP for the Kaiju's level skins), for the screens. */
export const earnedLooks = (m) => m.skins.filter((k) => k.earn);
