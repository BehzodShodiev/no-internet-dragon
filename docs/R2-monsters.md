# R2: designed monsters and attacks of their own

Plan and notes for R2. Built on branch `monsters-v2`; now merged into `game-100x`.

## Status (11.12.2026, home laptop): done

- **Merged and published.** `monsters-v2` was merged into `game-100x` after L6 (the Aurora Serpent) was
  committed, with no conflicts, and the merge was tested as a whole (results in the L6 and R2 rows of
  `docs/ROADMAP.md`). Both went live together as artifact v52 (version `1797004260-6bee`).
- The `dragon-monsters` worktree was on the work laptop; remove it there if it still exists (unlink the
  node_modules junction with `cmd /c rmdir` first).
- The sections below are the hand-off as it was written before the merge: kept for the design notes, the
  test commands and the tools.
- **Superseded look (R3, 2026-12-11):** after v52 the owner said "I just dont like the geode and sand to be pixelated".
  The designs below stay, but the two monsters are no longer cubes: `src/entities/SculptArt.js` (which replaced
  `VoxelArt.js`) meshes the same shape recipes as smooth surfaces, and the attacks throw rock chunks and faceted
  crystals instead of cubes. See ROADMAP row R3.

## What the owner asked (11.12.2026)

"Dune golem and geode look awful. The only that I like is Rex pixelated one. I want you to design those like
actual designer, but not the 5 year old kid. In addition, their power blast are the same as kaiju, I want
different stuff, maybe for golem make a sand tornado going forward, for others too. Only let kaiju and hydra
have that blast."

## Decisions

- **Style:** cubes, like the Pixel Rex (the one monster the owner likes), on its grid (0.0744 world units a
  cube). They are sculpted in cubes from the start (`src/entities/VoxelArt.js`), not voxelised from a smooth
  model. Ramhead keeps its smooth body, because only the Golem and Geode were asked for; it could get the same
  treatment later.
- **Attacks change only the look and sound.** What they hit is still the beam's rule in `Game.js` (a front
  racing out at 75 units/s to 34, everything in between, the boss while the breath is strong). So scores, the
  leaderboard and the bot matrix stay comparable, as with the Rex's Tooth Quake. The Kaiju (Prism Beam), Jade
  Hydra (Triple Fire) and Rex (Tooth Quake) keep theirs.
- **Names:** SAND TORNADO (Dune Golem), CRYSTAL VOLLEY (Geode), STAMPEDE (Ramhead), MOON SWARM (Moth Queen),
  THUNDERSTRIKE (Storm Wing).
- **2D readability:** 2D shows about 20 units ahead. The tornado therefore stops 12 units ahead in 2D and
  wrecks further on are torn into it; in 3D it rides the real front. The herd, swarm and bolts stream across
  the screen for the whole attack.
- **Colour:** the first Golem in sand colours vanished on the Desert's sand at play size, so it is terracotta
  sandstone. Lesson: judge every model at 2D play size against the level's ground (`closeup --views game`).
- **Why a worktree:** another Claude session was building Frostfall (L4-L6) in `C:/Projects/no-internet-dragon`
  at the same time, so this work was done in `C:/Projects/dragon-monsters` (`git worktree`, node_modules
  joined by a junction). Remove that worktree when done (unlink the junction with `cmd /c rmdir` first).

## What changed (files)

- `src/entities/VoxelArt.js` (new): voxel sculpting. Shapes (box, ball, capsule, crystal, line), CSG (inter,
  thicken, skin, rough, move), `Sculpt.add/carve/recolor/set`, and `mesh()` with voxel ambient occlusion.
- `src/entities/Beast.js`: new `dunegolem` and `geode` builds (`voxel: true`, per-part sculpts), voxel
  materials (crystal glow follows the value ramp), `crystal` colour per look, `glowGain`, `neckUp`, `legBend`,
  `jaw`, attack poses (`attackPose`: slam, brace, rear), `getAttackWorld`, and `ghostGeometry` (Ramhead's body
  baked for the herd).
- `src/world/Attacks.js` (new): Tornado, Volley, Stampede, Swarm and Storm, all behind one interface
  (setSkin, start, update, hit, hitBoss, tick, clear).
- `src/game/Game.js`: effects created at load, driven in the breath block, `_explode(o, points, fx)` kill
  styles, `_attackCtx`, `_wreckColor` (keep it in step with `_debris`).
- `src/game/Audio.js`: breath kinds `tornado`, `volley`, `stampede`, `swarm`, `thunder`.
- `src/entities/Monsters.js`, `src/game/Traits.js`: attacks, names, notes, crystal colours.
- Tools: `closeup.mjs` (`--pose`, `--boxes`, `--silhouette`, `--views game`, `--size`), `attackshots.mjs`
  (new: frame strips of an attack), `audiocheck.mjs` (every attack sound over everything), `perf.mjs` (scenes
  `desert-tornado-3d`, `desert-swarm-2d`).
- Docs: `README.md` (monster table, abilities, layout), `docs/ROADMAP.md` row R2, `tools/README.md`.

## Tests

Passed on the work laptop:
- `node tools/missiontest.mjs`: all pass.
- `node tools/datatest.mjs`: all pass.
- `node tools/audiocheck.mjs`: all pass. Each attack sound with everything else at once peaks at 0.82-0.84.
- `node tools/hitcheck.mjs`: all pass. Golem +0.002, Geode +0.001; hitboxes come from the hidden Kaiju rig.
- `node tools/botmatrix.mjs --monsters dunegolem,geode`: **40/40 at 0 deaths** (all 5 levels, 2D and 3D).
- Full `npm test`: stopped at 8 of 160 matrix jobs, all passing, because the laptop was too slow.

Still to run, on the home laptop:

```
git fetch
git checkout monsters-v2          # or: git pull, if already on it
npm install
npm test                          # missions, data, audio, hitbox parity, full bot matrix (every level, view, monster): 0 deaths
node tools/botmatrix.mjs --daily 7                # the next 7 Daily Challenges
npm run test:perf -- --scenes desert-noon-3d,desert-night-2d,desert-tornado-3d,desert-swarm-2d
npm run test:load                 # loading time: the new effects add 4 shader programs, compiled at load
```

- A matrix job failing with "no title" is a page-load timeout, not a death. Rerun only those jobs with
  `--levels/--views/--monsters/--seeds`.
- Score guard: only visuals changed, so points per game second should be within about ±1-2% of the last
  matrix report.
- Perf: the budget is p95 at most 16.7 ms and no frame over 50 ms (the tool exits 1 if over). For a fair
  comparison, run the same old scenes on `9513b6b` back to back (a temporary worktree), not against
  `docs/perf`.
- To look at things: `node tools/closeup.mjs <dir> --monster dunegolem --views side,front,game --pose run --boxes 1`,
  and `node tools/attackshots.mjs <dir> --monster geode --view 2d` (or `--view 3d`).

## Publishing (CLAUDE.md flow)

1. `get_artifact` for slug `11387afd-29c1-4131-8302-8213afd9bdca`. If the live version is still
   `1796985039-3a47` (v51), it is safe to publish from `monsters-v2`. If it is newer, someone published
   something this branch lacks (most likely L6, the Aurora Serpent): merge `game-100x` into `monsters-v2`
   first, rerun the tests, then publish.
2. `npm run artifact`, then `list_files`, then `publish_files` with files
   `[{ as: "index.html", path: <repo>/dist-single/artifact.html }]`, the live version as `base_version`, and
   `shared_live: "org"`. Outside guests are invited, so the first call may be refused: send the same call again.
3. Put the new version in the R2 row of `docs/ROADMAP.md` (status "Done ... artifact v52 (version ...)"),
   commit, then merge into `game-100x` and push.

## Warning: merge before anyone publishes from game-100x

At 16:40 another session was building **L6, Frostfall's boss (the Aurora Serpent)**, uncommitted, in the main
folder on `game-100x`. If that work is published from `game-100x` before `monsters-v2` is merged in, the live
game loses the new monsters. Order: let L6 be committed, then `git merge monsters-v2` on `game-100x` (likely
conflicts in `Game.js`, `README.md` and `docs/ROADMAP.md`), rerun the tests, then publish once with both.

## Open

- Feel and timing: the attacks and animations were judged from still frames and frame strips (the headless
  browser can't show motion). The owner should play each one and say what to tune.
- Possible follow-ups: Ramhead in cubes; bigger moths in the swarm if they read small on phones; the old
  "Hydra and Rex share the Kaiju body" note still stands.

---

## The approved plan (11.12.2026)


### Context

The owner says the Dune Golem and Geode "look awful" and that of all the monsters they like only the **Pixel Rex**. They want both redesigned with a real designer's process. They also want the breath attacks changed: today the Golem (Sandblast), Geode (Geode Beam), Ramhead (Quake Roar), Moth Queen (Wing Dust) and Storm Wing (Thunder Beam) all fire the Kaiju's beam in a different colour. Only the Kaiju (Prism Beam) and the Jade Hydra (Triple Fire) keep a beam. The Golem gets a sand tornado that travels forward, and the others get attacks of their own. The Rex already has the Tooth Quake and stays as it is.

**Why the current two fail** (from the v49 renders): the Golem is a pile of identical potato lumps, all the same shape, size and colour. It has no value structure and no focal point, and gaps open at its joints. The Geode is a smooth grey egg on four cylinders with tiny pastel cones for crystals and a platypus jaw, so the geode idea (dull outside, brilliant inside) never comes across. **Why the Pixel Rex works:** it has one consistent style (cubes), a clean silhouette, a small palette with countershading (dark dorsal stripes, cream belly) and clear focal points (a white tooth row and one glowing eye).

**Found while exploring:** someone, either another session or the owner, is building **level 5 "Frostfall"** in this same working tree right now. There are 17 uncommitted files, including Game.js, Audio.js, README.md and ROADMAP.md, and they kept changing during exploration. The roadmap row says its matrix passed, but it isn't committed or published yet. This work must not collide with it (see Integration below).

### Design method (applied to both monsters, and the checks used to review them)

1. A one-line identity, then a **silhouette first** that reads in the 2D side view at gameplay size (2D is the main view).
2. A **shape language**: the Golem uses squares and slabs (stable, ancient, strong); the Geode uses a dome with triangular crystals (sturdy outside, dangerous sparkle inside).
3. A **palette** of 3–5 shades with hue shift (cooler, more saturated shadows; warmer, paler lights), split 60/30/10 across the main material, the secondary material and one glowing accent.
4. A **detail hierarchy**: big forms, then medium ones (blocks, bands, clusters), then small detail placed only at the focal points (face, core, crystal split). The other areas stay calm.
5. The **voxel style of the Pixel Rex**, on the same grid (0.12 × DRAGON_SCALE ≈ 0.074 world units a cube), so the pixel monsters read as one family. Per-vertex voxel ambient occlusion (the corner-neighbour rule) gives them the solidity of a MagicaVoxel render.
6. **Review loop:** turnaround (side, front, head, back), a black silhouette check, the hitbox overlay, a pose sheet (run, jump, duck, smash, attack), every look, noon, dusk and night, Very Low and High. Iterate until each brief below is met.

#### Dune Golem: "an ancient desert guardian built from the ruins' own sandstone, held together by amber light"
- **Silhouette:** a top-heavy trapezoid like a gorilla. Two broad, flat-topped shoulder blocks; long, thick arms ending in huge block fists (it still knuckle-walks); a small head sunk low and forward under a heavy brow; short stumpy legs. A stepped ridge of slabs down its back, like a toppled pillar, gives it a distinctive top line in 2D.
- **Construction:** each part is 2–4 chipped masonry blocks (rounded-box SDFs with noise-chipped edges) with one-voxel seams between them, some glowing amber. Horizontal strata bands (pale, mid, rust) echo the striped mesas.
- **Focal points:** a carved stone face mask with glowing amber eye slits and a dark mouth slot, plus a glowing heart-stone in a crack in the chest that pulses with the charge meter.
- **Story details:** a small saguaro and a few pebbles growing on one shoulder (it has stood in the desert for centuries).
- **Palette:** sandstone at 0x6b4426, 0xc48a52 and 0xe2b57a, bands at 0xa8603a and 0xf0d29a, dark seams at 0x3a2414; the glow is the skin's amber.

#### Geode: "a plain grey boulder of a beast, until you see the split along its back packed with glowing amethyst"
- **Silhouette:** a low, wide dome shell (glyptodont or tortoise) broken by a jagged crown of **big** crystal clusters along the spine. Two or three hero crystals sit in the middle and smaller ones toward the ends, to give the top line a rhythm. A heavy wedge head with a blunt beak and a hex-crystal horn; stout elephant legs with flat toenails; a tail club that is itself a cracked geode (it rhymes with the back).
- **Shell:** transverse armour bands with dark grooves, a thick darker rim, a few large chipped plates and sparse lichen. **The key detail** is the crack's three layers: grey rock, then a pale agate rind band, then the crystals. That banding makes it read as a geode at a glance.
- **Crystals:** voxel hexagonal prisms with pointed tips, 3–7 to a cluster, fanned outward. Their vertex colour is a value ramp only, so `skin.plate` sets the hue (Amethyst, Citrine and Ice Quartz all keep working); they glow through the plate material and burn red in Rage.
- **Palette:** rock at 0x2e2b33, 0x4b4752, 0x6e6a75 and 0x948f99, rind at 0xd8d2c8, violet glow.

Mastery looks (Red Rock, Desert Glass; Citrine, Ice Quartz) stay recolours through the existing `setSkin` multipliers and are checked in renders. Ramhead keeps its smooth body (not part of the request). It uses the same Beast pipeline, so it could get this treatment later.

### Attacks

**Rule (as the Rex's Tooth Quake):** every new attack only replaces how the breath looks and sounds. What it hits stays the beam's rule in `Game.js` (front `len` growing 75 units/s to 34; obstacles with `o.x - w/2 < mouth.x + len`; boss when `breathAmt > 0.5`). Scores, the bot matrix and the leaderboard stay comparable, and all visual randomness uses `Math.random`, never the seeded streams. Each effect follows the 5-beat VFX timing (anticipation, launch, impact, sustain, aftermath), uses a 3-value palette (dark rim, mid body, hot core) and has a distinct shape. In 2D only about 20 units of track show, so each effect leaves ground-anchored traces that scroll into view, the way the Rex's teeth do.

| Monster | Attack (meter name) | Look | When something is hit | Sound |
|---|---|---|---|---|
| Dune Golem | **SAND TORNADO** | The Golem slams both fists down and a twisting sand funnel spins up at them and races forward at the beam's front. The funnel is a shader body with diagonal scrolling sand bands and amber streaks inside, plus an instanced swirl of sand cubes and stone blocks (the pixel signature). Small dust devils and a scoured groove stay behind on the ground. When the breath ends it drifts on, thins out and collapses into dust. | The wreck is lifted into the swirl and flung out: no fireball. | A rising wind howl, a low rumble, gritty crackle |
| Geode | **CRYSTAL VOLLEY** | The shell split flares and voxel crystal shards fire from the back in rapid arcs, landing just ahead of the front. They plant in the ground, then shatter into glitter (reusing `Shards.js`). | Shards impale it and it shatters into violet glass (`audio.glass`). Crystal Field still drops its 2 crystals. | Glassy launches, chiming impacts |
| Ramhead | **STAMPEDE** | Ramhead rears and stamps, and a herd of rams made of amber light (its own body, baked into one instanced mesh, rim-lit and additive) gallops out ahead in a stream. Hoof dust marks their path. | A ram butts it high into the air with a shock ring and a thud. | A drumroll of hooves |
| Moth Queen | **MOON SWARM** | Her wings beat and a ribbon of hundreds of tiny glowing moths pours forward from them (instanced quads, flapping in the shader, with crescent marks in her skin colours). Scale Storm still sweeps up crystals and lasts 1.6 s. | The moths engulf it and it dissolves into glitter. | A fluttering whir and shimmer |
| Storm Wing | **THUNDERSTRIKE** | It screeches and a dark cloud gathers above the track ahead. Forked bolts (flickering jagged ribbons, white core, skin-coloured halo) strike down along the zone at about 10 a second and flash the scene. | A bolt hits it exactly, with a flash, a scorch mark and an explosion. | Thunder cracks over a rumble |

Kaiju (Prism Beam), Jade Hydra (Triple Fire) and Rex (Tooth Quake) are unchanged.

### Implementation

- **`src/entities/VoxelArt.js` (new):** a voxel sculpting kit. `add(sdf, paint, tag)`, `carve(sdf)` and `paint(sdf, fn)` work on a grid in a part's local frame; SDF helpers cover rounded box, ellipsoid, capsule, hex prism with tip, and noise chipping. `mesh()` returns hide, glow and eye geometries: face-culled cubes with per-vertex AO and the slight per-cube jitter `Voxel.js` uses. `Voxel.js` (the Rex) is untouched.
- **`src/entities/Beast.js`:** the `dunegolem` and `geode` builds are rewritten as voxel sculpts per rigid part (torso, neck, head, jaw, limbs), with parts overlapping at the joints so nothing gaps. Voxel builds use a hide material without the scale normal map (like the Rex's `voxelMat`) and a vertex-coloured plate material. Each build gets an attack pose (Golem fist slam, Geode brace with the split flaring, Ramhead rear and stamp) and small motion touches (a dust puff where a fist lands, shell sway). The rig numbers and head positions stay near v49's fitted values, and the hidden Kaiju proxy keeps the hitboxes identical by construction. `ramhead` is unchanged apart from its pose, and Beast exposes anchors and geometry for the effects (`getBackWorld`, `ghostGeometry`).
- **`src/world/Attacks.js` (new):** the five effects behind one interface: `setSkin`, `start`, `update(dt, {el, len, amt, mouth, aim, speed})`, `hit(o)`, `hitBoss`, `tick` (the aftermath), `clear`. They are pooled and instanced, allocate nothing per frame and add **no new lights** (they reuse `beam.light` and `blastLight`, since adding a light would recompile every material). They are built and compiled with the monster's background prebuild, so neither loading nor picking a monster stalls.
- **`src/game/Game.js`:** in the breath block (around l.2655), monsters with `attack` hide the beam, sparks and scorch and drive their effect instead; the obstacle loop calls `fx.hit(o)`. `_explode(o, points, style)` gets a kill style that swaps the fireball for the attack's own (the points are the same). `_breath()` sets the per-attack flash and shake.
- **`src/entities/Monsters.js`:** set `attack`, `attackName`, `sound.breath` and the `note` text for the five monsters. **`src/game/Traits.js`:** update the Crystal Field and Scale Storm wording. **`src/game/Audio.js`:** add the `breath()` kinds `tornado`, `volley`, `stampede`, `swarm` and `thunder`, all through the existing buses. **`tools/audiocheck.mjs`:** add them to the worst-case mix.
- **Tools:** `closeup.mjs` gets `--boxes` (the proxy's hitboxes drawn over the shots), `--silhouette` and `--pose run|duck|jump|smash|breath`. A new `tools/attackshots.mjs` takes frame strips of an attack in 2D and 3D with time slowed.
- **Docs:** README (the Monsters and abilities tables, the project layout), a new `docs/ROADMAP.md` row R2 with results and the artifact version, and the memory file.

### Order of work (two shippable steps)

1. **Golem and Geode:** VoxelArt, both redesigns, the attack framework, Sand Tornado, Crystal Volley and their sounds. Then the gates, then publish.
2. **Stampede, Moon Swarm and Thunderstrike** with their sounds. Then the gates, then publish.

### Working alongside the Frostfall work

- All work happens in a separate git worktree (`../dragon-monsters`, branch `monsters-v2`, node_modules joined by a junction as before), so the folder where Frostfall is being built is never touched. Each step starts with `git fetch`; if `game-100x` has moved (Frostfall committed), my branch is rebased onto it first.
- **Before any publish:** merge onto the latest `game-100x` that includes Frostfall, rerun the gates on the merged code, and read the live artifact to confirm it holds nothing the merged source lacks. If Frostfall is still uncommitted at that point, or the live artifact has code the merge lacks, I stop and report instead of publishing, because publishing from either side alone would wipe the other's work for the whole organisation. The `game-100x` checkout in the main folder is never merged into, reset or stashed while it has someone else's uncommitted changes.

### Verification

- **Looks:** closeup turnarounds, silhouette and hitbox overlay, pose sheets, every look, three times of day, Very Low and High, compared before and after with the v49 renders. Judged against each brief: does it read in the 2D side view, is there a focal point, do the joints close.
- **Attacks:** attackshots strips in 2D and 3D on each level type (including night and a boss fight, where the effect must reach the boss). Each attack must read, hit what the beam would, and clean up after the run ends.
- **Gates:** `npm test` (missions, data, audio including the new sounds, hitbox parity, bot matrix with every level, both views and every monster at 0 deaths; rerun page-load timeouts with `--levels/--monsters/--seeds`), a score guard against the previous matrix of about ±1% (only visuals change), `--daily 7`, and `npm run test:perf` and `test:load` against the previous commit from a worktree (draw calls only while an attack runs, no new shader stalls). Matrices are not run while the other session is editing source.
- **Publish:** `npm run artifact`, then `get_artifact`, `list_files` and `publish_files` (slug `11387afd-…`, `shared_live: org`, `dist-single/artifact.html` as `index.html`; resend once if outside guests trigger a refusal). Then commit on `game-100x` and push, as for earlier parts.

### Skills search and limits

- **Searched:** community three.js skill packs ([majidmanzarpour/threejs-game-skills](https://github.com/majidmanzarpour/threejs-game-skills), [cloudai-x/threejs-skills](https://github.com/cloudai-x/threejs-skills)) and voxel-creature design articles ([Fugl's voxel creatures](https://www.gamedeveloper.com/art/art-design-deep-dive-the-gorgeous-voxel-creatures-of-i-fugl-i-), [80.lv on voxel pixel art](https://80.lv/articles/approaching-voxel-pixel-art)). Their useful parts are principles, and they are built into this plan: silhouette first; forms, then materials, then light, then effects; a 3-value palette and 5-beat timing for each effect; a distinct shape per effect; gradients and restraint in voxel colour. Their asset generators need Gemini or Tripo API keys and produce downloaded image and model files, which the game's rules forbid (everything procedural, no downloaded assets, the artifact scan), so nothing gets installed.
- **What I can't do here:** I can't watch the game in motion; I judge from stills and frame strips rendered in headless Chrome, so the owner has the final word on feel and timing in the live game. There is no concept-art generation either (and it wouldn't be allowed in the game), so the "concept sheet" is the written brief above plus in-engine renders. Nothing blocks the work.
