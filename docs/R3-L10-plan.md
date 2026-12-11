# Plan: smooth Dune Golem and Geode, then two new maps

## Context

The owner played v52 and liked it ("It is great, really"), with two requests:

1. **"I just don't like the geode and sand to be pixelated."** R2 rebuilt the Dune Golem ("sand") and Geode in cubes, in the Pixel Rex's style. The owner likes the designs but not the cubes. The Rex stays in cubes; only these two change.
2. **"Add more maps."** There are five worlds now (Desert, Night City, Volcano, Thornwood, Frostfall). Thornwood and Frostfall were each added in three steps: world, creatures, boss.

Owner rules that apply (CLAUDE.md and memory): work on `game-100x`; make the changes and verify them without clarifying questions; things a player sees come first; every publish goes to the same artifact URL and is recorded in `docs/ROADMAP.md`, so the other laptop can resume; tests run one at a time with 2 workers at below-normal priority (the owner's laptop hit 100% CPU); no subagent fan-outs.

## Steps (each one built, tested, published and recorded on its own)

| Row | What a player sees | Publish |
| --- | --- | --- |
| **R3** | Dune Golem and Geode as smooth, sculpted monsters (same designs, no cubes); the Sand Tornado throws rock chunks and the Crystal Volley fires faceted crystals instead of cubes | v53 |
| **L7** | **Saltwind Harbor** (level 6): a world and its creatures together | v54 |
| **L8** | **The Tidewarden**, the Harbor's boss | v55 |
| **L9** | **Lantern Hollow** (level 7): a world and its creatures together | v56 |
| **L10** | **The Lanternmaw**, the Hollow's boss | v57 |

Each new world ships with its creatures in one step (two steps per world instead of three), so a world arrives complete. The order puts the owner's correction first.

---

## R3: smooth Golem and Geode

**Approach:** keep R2's designs (silhouettes, palettes, focal points, rig numbers, attack poses) and change only how they are meshed. Today a `Sculpt` fills grid cells from signed-distance shapes and `mesh()` emits cubes. Instead, mesh the same shape operations as a smooth surface, and redo the few details that depended on the grid.

**`src/entities/VoxelArt.js` → `src/entities/SculptArt.js`.** Keep the shape library (`box`, `ball`, `capsule`, `crystal`, `line`, `union`, `inter`, `minus`, `thicken`, `skin`, `rough`, `move`, `mixHex`) and add a smooth-union `blend(a, b, k)`. Replace the voxel `Sculpt` with a smooth one that has the same API:

- **Recording:** `add(shape, paint, tag)`, `carve(shape)` and `recolor(shape, paint, tag)` are recorded as an ordered op list (`set()` per cell goes away).
- **Meshing:** `mesh({ cell })` runs narrow-band **surface nets** per output:
  - A coarse pass at 4× the cell size finds where the surface is; the field is evaluated finely only near it.
  - Per op, the work is culled by the shape's bounding box.
  - Vertices sit at the averaged edge crossings; normals come from the field gradient.
- **Field composition, in op order:**
  - The hide is the union of hide adds, minus carves.
  - Glow-tagged `add`s (the Golem's light core, the crystal floor) become **separate closed solids** drawn with `plateMat`, as now. Light still shows through the seams between blocks.
- **Painted glow** (veins, glyphs, the agate floor): `recolor(..., 'glow')` writes a per-vertex `glow` weight on the hide mesh instead of a separate mesh, which avoids z-fighting. Sculpted builds patch `hideMat` in `onBeforeCompile` to add `glowColor × intensity × glow × vColor` to the emissive term. Its uniforms are shared with `plateMat`, so `setGlow`, `setRage` and `setSkin` keep driving them.
- **Crystals:** `crystal()` gains a `facets()` builder: a flat-shaded hexagonal prism with a pointed tip, coloured by the same value ramp (`crystalPaint`). Crystals are emitted as explicit geometry so they keep crisp facets.
- **Eyes:** meshed at half the cell size.
- **Colour and AO:** vertex colours come from the paint of the last op that contains the vertex; the existing paint functions take `(x, y, z, d, h)` and carry over unchanged. Ambient occlusion is sampled from the field along the normal (5 taps) and multiplied into the hide's colours. Seams and crevices go dark; this replaces the voxel corner AO.
- **Budgets:**
  - Cell size: std 0.03, Very High (`hd`) 0.02.
  - About 45k triangles or fewer per monster at std (the Kaiju is 23k std, 79k HD).
  - Build time 250 ms or less per monster on this laptop. If it runs over, cache the geometry per variant and detail.

**`src/entities/Beast.js`:**
- The `voxel: true` flag becomes `sculpt: true`, and `_finishVoxels` becomes `_finishSculpts`, still attaching hide/glow/eye per rigid part.
- `voxelFaces` becomes `sculptTris`; update its reader in `tools/closeup.mjs:73` too.
- Sculpted hides get a light stone grain: a procedural normal perturbation in `onBeforeCompile`. No texture; the scale normal map smears on stone.
- `setGlow` no longer needs the voxel cap.

**Re-author the cube-scale details:**

- **Dune Golem:**
  - Sandstone blocks become crisp rounded boxes (radius 0.02–0.04) with noise-chipped edges and 0.03–0.05 seams over the amber core.
  - Strata become colour bands plus shallow carved horizontal grooves for relief.
  - Chest and shoulder veins become carved grooves with painted glow.
  - The saguaro on the back becomes capsules with arms and a flower (replacing the `T.set` cells).
  - The heart-stone diamond keeps its glow behind it, and the eye slits stay under the brow.
- **Geode:**
  - The dome keeps its banded grooves; retune their widths from the voxel size.
  - The split's layers (grey rock, blue agate, white rind) are coloured by depth below the dome's surface (`dome.d`), not by the crack's depth.
  - The crown, the tail club and the horn become faceted crystals.
  - Neck and leg rings become colour bands with slight grooves.

**Attacks (`src/world/Attacks.js`):**
- The Tornado's instanced unit cubes become instanced, flat-shaded rock chunks (a jittered dodecahedron, varied scale).
- The Volley's `shardGeometry()` becomes the faceted crystal builder.
- Rename the `voxel-glow` program keys.
- Delete the voxel `Sculpt` once nothing uses it. The Rex uses `Voxel.js` and is untouched.

**Review loop, as in R2, judged against the R2 briefs:** use `tools/closeup.mjs` with:
- views `side,front,head,back,game`;
- `--pose run|duck|jump|smash|breath`, `--boxes 1` and `--silhouette 1`;
- every look (Dune, Red Rock, Desert Glass; Amethyst, Citrine, Ice Quartz);
- day times 0.25 / 0.58 / 0.7;
- quality Very Low, High and Very High.

Compare side by side with the v52 cube renders and with v49 (`0d321a2`, the "potato lumps" the owner disliked). Pass bar:
- the silhouette reads at 2D play size;
- the focal points read (face mask and heart-stone; the crystal crown);
- no gaps at the joints;
- the face fills the Kaiju head box.

`tools/attackshots.mjs` strips for the tornado and volley, in 2D and 3D.

**Docs:** README monster table and layout; ROADMAP row R3; a note in `docs/R2-monsters.md`.

---

## New-level plumbing (the same for L7 and L9; from the Frostfall commit `4f3d72a`)

- **`src/game/Stages.js`:** stage entries, plus a `LEVELS` entry with `id`, `name`, `short`, `stars`, `field` (`l6`/`l7`), `biome`, `pace`, `tight`, `time`, `breath`, `bossCharge`, `rageCrystals`, `bossMove`, `since`, `bosses`, `stages` and `blurb`. `since` is the publish day + 3 (today, 2026-12-11, is day 20798), so the Daily starts it from that day.
- **`src/world/<World>.js` (new, modelled on `Frost.js`):** obstacle models, creature models, scenery builders, `update(time)`.
- **`src/entities/Obstacles.js`:**
  - pools, spawn functions and the world hook (`this.harbor`/`this.hollow`);
  - `TABLES` rows per stage;
  - membership in `RESPONSE`, `SMASH`, `TALL`, `SILENT`, `CHARGERS`, `FLYERS`, `AIRBORNE` and `COLLAPSE`.
- **`src/game/Game.js`:**
  - import and construct the world;
  - `_prewarm` samples (it warns on an unwarmed pool);
  - `_debris` and `_wreckColor` colours (kept in step);
  - footstep dust, colour grade and gunship livery per level;
  - the terrain uniform ease and the world's `update`.
- **`src/world/Environment.js`:** a biome weight in `setBiome` with its sky uniform, light, fog, exposure and cloud adjustments.
- **`src/world/Terrain.js`:** a ground-paint uniform, with JS `heightAt` kept in parity if the height changes.
- **`src/world/Scenery.js`:** `kind` layers and the `setBiome` hide rules.
- **Smaller additions:** set pieces in `Patterns.js`; missions in `Missions.js`; ambience in `Audio.js` (the `spec`/`want` mix).
- **Level card layout:** seven level cards in `HUD.buildLevels` and `style.css`. `.levels` goes to `repeat(4)`, giving two rows; phones keep 4 compact columns. Screenshot at 1280×720, 844×390 and 390×844 against the max-height media queries.
- **Data and input:**
  - `BOARD_FIELDS` in `Leaderboard.js`: new fields written only with `update()`;
  - `bestL6`/`bestL7` in `Progress.js`;
  - Digit/Numpad 6 and 7 in `Input.js`.
- **Tools:** default levels in `tools/botmatrix.mjs`; per-field write checks in `tools/datatest.mjs` (pattern of the `l5` check); a perf scene per world in `tools/perf.mjs`.
- **Docs:** the `claude:search` meta in `index.html`, README, ROADMAP.

Boss plumbing (from `52b7749`):
- `src/entities/<Boss>.js` extends `BossBase`, a ground boss placed like the Dreadnought or Ironhorn.
- `Game.js`: the `bosses` map, feats, a `PHASE2` entry and a first-fight tip.
- The level's `bosses: [id, 'gunship']`.
- A Boss Rush fight appended in `Modes.js`.
- A trophy in `Achievements.js` and a mission "Down the …".

Every new threat reuses a rule the autopilot already handles, so the 0-death gate stays meaningful.

## L7: Saltwind Harbor (level 6, `l6`, ★★)

An old cargo port in late-afternoon gold (time about 0.40):
- a low warm sun over a teal sea on the far side, with sun glitter and foam at the quay wall;
- concrete quay slabs with rust stains and a yellow safety line;
- timber piers;
- red and white cargo cranes;
- stacked containers in faded rust, teal, mustard and navy;
- moored ships and a lighthouse on the breakwater, readable as a skyline in 2D.

Terrain: flat quay near the track (like the city's flattening), dropping to an animated, low-roughness sea beyond.

Stages: DOCKSIDE, CONTAINER YARD, HARBOR SHOWDOWN. Pace about 1.15, tight 1.

| Threat | Rule (existing) |
| --- | --- |
| crate stack, bollard with coiled rope, single container | jump (smash 10 / 0 / 25) |
| container stack | tall: smash 45, collapses like a building |
| pier gap (water below) | crevasse rule: jump, silent |
| forklift | charger (like the jeep) |
| crane hook load | the vinepod rule: lowered to duck height, or the cable snaps and it drops (jump) |
| giant crabs | charger: jump, smash 15 |
| gulls | flyer at the three heights, smash 20 |
| gunboat shells offshore | the existing `artillery` flow (marker, lands, jump) |

Set pieces: Container Wall, Crane Line, Crab Scuttle. Missions: "Smash 3 container stacks in one run"; "Score 4,000 in one Harbor run".

## L8: The Tidewarden

A colossal hermit crab wearing a wrecked lighthouse as its shell: barnacled claws, eyes on stalks, and the lighthouse lamp still burning. Attacks, all on the Dreadnought's rules:

- **barnacle volleys:** missile rules, L/M heights, smash to bat them back;
- **the lamp's beam:** the beam rule; it swings the lighthouse down, shows the aim-line, then holds the beam at head height (duck and hold);
- **a claw sweep:** the ram rule; smash to parry, it recoils and takes a hit.

Phase 2: PINCER (two sweeps). HP 6 + cycle, since it has a parry move. Target: median fight 21–25 s in the matrix (measured by fight turn, as in this session). Boss Rush gets an eighth fight.

## L9: Lantern Hollow (level 7, `l7`, ★★★)

A hollow of giant bioluminescent mushrooms at midnight (time about 0.72):
- caps in cyan, magenta and lime with glowing gills;
- moss rings glowing on dark violet ground and a pale moonlit stone trail;
- a big low moon over a starry sky;
- drifting spores and fireflies, and mist in the hollow.

Terrain: an emissive speckle and ring paint, like the lava veins.

Stages: GLOWCAP TRAIL, SPORE THICKET, MOONLIT SHOWDOWN. Pace about 1.24, tight 2.

| Threat | Rule (existing) |
| --- | --- |
| puffballs (burst in spores), fallen logs with shelf fungus | jump (smash 10 / 20) |
| giant mushrooms | tall: smash 35, topples like a tree |
| glowing spore pools | bog rule: jump, silent |
| glow toads | charger (they hop), smash 15 |
| spore drifters (jellyfish-like floaters) | flyer at the three heights, smash 20 |
| falling spore pods | the icicle/meteor flow: marker, drop, spores to jump |

Set pieces: Fairy Ring, Toad Chorus, Spore Storm. Missions: "Smash 3 giant mushrooms"; "Score 4,500 in one Hollow run".

## L10: The Lanternmaw

A colossal toad with a glowing anglerfish lure on a stalk, a mossy back sprouting glowing mushrooms, and luminous spots. Attacks:

- **spore volleys:** missile rules, reflectable;
- **a tongue lash:** the ram rule; smash to parry;
- **spore bombs lobbed onto the trail:** the gunship's mine flow, like the Serpent's icefall.

Phase 2: SPORE STORM (two bombs). HP 6 + cycle; the same fight-time target. Boss Rush gets a ninth fight; check that its final fights stay reasonable.

---

## Verification (every step)

All of it runs one step at a time, `--workers 2`, with node at BelowNormal priority (`run-one.ps1` pattern from this session; read `$p.Handle` so the exit code survives).

1. **`npm test`:** missions, data (including `l6`/`l7` writes that touch only their own field), audio, hitbox parity, HD parity, and the full bot matrix at 0 deaths. The matrix is 160 runs, then 192 with the Harbor, then 224 with the Hollow.
2. **More bot runs:**
   - `node tools/botmatrix.mjs --modes tour,rush --loops 1`;
   - `node tools/botmatrix.mjs --daily 7 --loops 3`;
   - boss fight times by turn for each new boss.
3. **Score guard:** only on matched runs made under the same load, or repeated matched jobs on both builds. This session showed a single run varies 10–15%.
4. **Perf:**
   - `npm run test:perf` on the new world's scene and `desert-noon-3d`/`desert-night-2d`, back to back against the previous commit in a scratch worktree (unlink the `node_modules` junction before removing it);
   - p95 16.7 ms or less.
   - For R3: `desert-tornado-3d` plus triangle counts and monster build time.
5. **Load and size:**
   - `npm run test:load` against the previous build. If the new worlds add more than about 10% to the first load, build world assets lazily on first entry, prebuilt on the title screen like monsters.
   - `npm run artifact`: the scan passes and gzip stays within 400 KB (341.6 KB now; about 370 KB is expected after all five steps).
6. **Look:**
   - R3: closeup and attackshots as above.
   - Worlds: `tools/cdp.mjs` screenshots of each stage in 2D and 3D, the title cards at three sizes, and the boss in each attack.
7. **Publish:**
   - `git fetch`, then read the artifact and confirm the live version is the previous one;
   - publish `dist-single/artifact.html` to https://claude.ai/artifact/38LU4dJei24uvhwcSq25td without `capabilities`;
   - record the version in the ROADMAP row, commit and push `game-100x`.
