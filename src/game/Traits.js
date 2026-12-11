// Signature abilities (program part G, GP-05): one move per monster, on the buttons players already use.
// Every trait is optional and leaves the hitbox heights alone. The autopilot never uses the active ones
// (it jumps only when grounded and breathes only at a full meter), so the bot matrix stays a fair check.
// Game reads these by Monsters.js `trait` id; the tips are shown once each.
export const TRAITS = {
  // the Kaiju: duck + breath with the meter at least half full (but not full) shatters everything close by
  burst: {
    name: 'CRYSTAL BURST',
    key: 'Hold ↓ and press F with the meter half full: everything close by shatters, rocks and shells too. Costs half a charge.',
    touch: 'Hold the duck button and tap the flame with the meter half full: everything close by shatters. Costs half a charge.',
  },
  // the Hydra: a second jump in mid-air; his triple fire takes 2 hit points off a gunship
  flap: {
    name: 'WING FLAP',
    key: 'Press jump again in mid-air for a wing flap: high enough for fuel tanks and pillars. Mind the high flyers.',
    touch: 'Tap again in mid-air for a wing flap: high enough for fuel tanks and pillars. Mind the high flyers.',
  },
  // the Moth Queen: her moon swarm lasts longer and sweeps up every crystal it touches
  scale: {
    name: 'SCALE STORM',
    key: 'Her Moon Swarm sweeps up every crystal it touches, and lasts longer.',
    touch: 'Her Moon Swarm sweeps up every crystal it touches, and lasts longer.',
  },
  // Ramhead: the smash is a headbutt that breaks solids too, reaches farther and recovers faster after a miss
  bash: {
    name: 'SKULL BASH',
    key: 'Its headbutt (→) breaks rocks and steel barriers too, reaches farther and recovers faster after a miss.',
    touch: 'Its headbutt (the claw button) breaks rocks and steel barriers too, reaches farther and recovers faster after a miss.',
  },
  // the Dune Golem: the hit that would end the run turns it to sand instead; it re-forms a moment later (once per stage)
  sand: {
    name: 'SANDFORM',
    key: 'The first hit in each stage turns it to sand instead of ending the run: it re-forms a moment later.',
    touch: 'The first hit in each stage turns it to sand instead of ending the run: it re-forms a moment later.',
  },
  // Geode: everything its crystal volley shatters leaves crystals behind, and its Kaiju Rage pulls crystals from twice as far
  field: {
    name: 'CRYSTAL FIELD',
    key: 'Everything its Crystal Volley shatters leaves two crystals behind, and its Kaiju Rage pulls crystals in from twice as far.',
    touch: 'Everything its Crystal Volley shatters leaves two crystals behind, and its Kaiju Rage pulls crystals in from twice as far.',
  },
  // Storm Wing: hold duck in mid-air to dive; the sonic boom on landing shatters what is just ahead
  dive: {
    name: 'SONIC DIVE',
    key: 'In mid-air, hold ↓ to dive: the sonic boom on landing shatters what is just ahead.',
    touch: 'In mid-air, hold the duck button to dive: the sonic boom on landing shatters what is just ahead.',
  },
};

/** SKULL BASH (Ramhead): smash reach multiplier, cooldown after a miss (s), and the solids it breaks, with their points. */
export const BASH = { reach: 1.35, miss: 0.25, breaks: { rock: 15, hedgehog: 15 } };
/** SANDFORM (the Dune Golem): seconds as a cloud of sand, and seconds that obstacles pass through it (no points, no close calls). */
export const SAND = { scatter: 0.55, ghost: 1.3 };
/** CRYSTAL FIELD (Geode): crystals left by each thing burned (bonus ones: skipping them costs nothing), and the Rage magnet's reach. */
export const FIELD = { drop: [-0.6, 0.6], reach: 18 };
/** Breath duration in seconds for a trait (others use the default). */
export const BREATH_TIME = { scale: 1.6 };
/** Gravity multiplier while diving (Storm Wing), instead of the fast fall's. */
export const DIVE_FALL = 4.2;
/** A landing this soon after diving makes the sonic boom. */
export const DIVE_WINDOW = 0.4;
