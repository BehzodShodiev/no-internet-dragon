# No Internet Dragon

A realistic take on the classic offline runner. A giant crystal-backed lizard runs, jumps, ducks and smashes its way through seven levels (a desert army outpost, a city at night, a volcano fortress, an old jungle, a snowy mountain pass, a cargo harbour by the sea and a hollow of glowing mushrooms at midnight), each ending in a boss fight. The main mode is the **Wild Run**: three hearts, a power in every world, and you pick the way. You can switch between the classic side-scrolling **2D** view and a third-person **3D** view at any moment, even mid-run. New players start in 2D; a few seconds into each of their first three runs a hint at the bottom offers 3D (V, or the 3D button), until they have switched once.

The game generates the creatures, textures, terrain, sky and sound in code. The portrait sheet is rendered from those models during development. All assets ship with the game for offline play.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command | Output |
| --- | --- |
| `npm run build` | `dist/`: static site with a service worker, so after one visit it also works with no connection |
| `npm run build:single` | `dist-single/index.html`: one self-contained file (about 380 KB gzipped) you can double-click with no server and no internet |
| `npm run preview` | serves `dist/` locally |

The game needs a browser with WebGL 2 (any current Chrome, Edge, Firefox or Safari).

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Jump (hold for higher; as Moth Queen, keep holding to glide) | `Space` / `↑` / `W` | tap, or the ↑ button |
| Smash | `→` / `D` / `E` | claw button |
| Duck / fast-fall | `↓` / `S` | swipe down, or the ↓ button |
| Breath attack (when the meter is full) | `F` / `X` / `Shift` | flame button |
| Kaiju Rage (when the rage meter is full) | `R` / `G` | rage button (appears when ready) |
| Switch 2D / 3D | `V` / `C` | 2D/3D toggle (top left) |
| Pause menu (resume, restart, settings, quit to title) | `P` / `Esc` (the game also pauses when its window loses focus) | pause button |
| Settings (audio, graphics and accessibility) | title gear or Pause → Settings | title gear or Pause → Settings |
| Back to the title (game over) | `Esc` | Main menu button |
| Mute | `M` | speaker button |
| Graphics quality | `Q` | Settings → Graphics |
| Company leaderboard | `L` | trophy button |
| Take a card (Wild Run) | `1`–`3`, or `←` `→` and `Enter` (jump never picks) | tap the card |
| Start a classic run (title / game over) | open Classic runs, then `1`–`7` | level cards / buttons |
| Pick a skin (title / game over) | `K` | colour swatches |
| Monsters and skins | `B` | Monster button on the title screen or inside Run details |

**The Wild Run** (`src/game/WildRun.js` holds the rules, `Game.js` applies them) is what Play starts.

- **Route.** About 15 seconds in you choose 1 of 3 powers; about 30 seconds in comes the first boss; after every boss you choose the next world from three cards, each a world and a power. Harder worlds pay more: ×1, ×1.5 and ×2 points by their stars. Every world is faster than the last, and the first ones leave more room between obstacles. A player's first three runs start in the Desert, later ones in any one- or two-star world.
- **Hearts.** Three. A hit costs a heart and the combo, breaks what you hit and leaves 1.6 seconds of safety. Beat a boss and all your hearts come back, until seven worlds are behind you. In a player's first ten runs, a heart lost to something to smash or duck brings its prompt back at the next one like it.
- **Powers.** 16: the seven monster abilities, which any monster can take here (Wing Flap, Skull Bash, Sonic Dive, Crystal Burst, Crystal Field, Scale Storm, Sandform), Magnet, Turbo, Glass Cannon, Deep Breath, Short Fuse, Long Rage, Iron Combo, Giant Slayer and Daredevil. Ten are there from the start and Kaiju Levels 2 to 7 each add one. Each is a shard circling the monster and an icon under the score.
- **Nothing is random after the seed.** The cards come from their own seeded stream, so a seed deals the same cards for the same choices, and rewards are always shown before you pick.
- **Boards.** This week's (starts again on Monday, 00:00 UTC) and all time's.

**A newcomer's first run.** Until the first run is done the title shows only Play and the monster. The first four obstacles are then coached (jump, crystals, duck, smash): time slows and a big prompt says what to press, and the first boss brings the prompt to fire.

**Classic runs.** The seven levels, World Tour and Boss Rush are folded away under Classic runs on the title: one hit ends them, and their rules, boards and records are what they always were. A level's card starts it. Open Monsters to view your character from all sides, select a skin or expand an attack name for its controls. On smaller screens, tap Missions to expand the list. After a run, open Run details for the score breakdown, leaderboard and level shortcuts.

**Graphics.** Auto adapts resolution to the GPU. The settings for bloom and dynamic shadows can turn effects off within the active preset. Low and Very Low skip bloom and Very Low also skips dynamic shadows. Dust and sparks, film grain and camera shake can each be switched off. Reduce motion also stops the showroom orbit, weather particles and boss camera movement. These preferences stay on the device.

**Kaiju Bootcamp.** A guided stretch on the Desert, from Settings (Play Bootcamp): a cactus, a pair, a pterodactyl to duck, a high one to run under, a watchtower to smash, a crystal arc and a cluster to burn with a full breath, one at a time. As each comes close, time slows and a big prompt says what to press, until you do it (or 3 seconds pass). A mistake doesn't end the run: the obstacle breaks with "Again!" and comes back once. Then "BOOTCAMP COMPLETE" and the real level starts from zero: nothing scored, collected or smashed in Bootcamp counts or is posted (`src/game/Bootcamp.js`).

**The week** (`src/game/Week.js` holds the rules; everything starts again on Monday, 00:00 UTC). On the title and after every run:

- **The Colossus**: one giant boss a week that all colleagues wear down together. Everything you smash or burn takes 1 off its health and every hit on a boss 5. At 25, 50, 75 and 100% everyone who took part gets the same reward (40, 60, 80 and 120 crystals), also if they only come back the week after. Its health is last week's damage and 15% more. In the third world of a Wild Run it comes in person: for 30 seconds every hit on it counts five times, then it retreats.
- **The week card**: a stamp for every day you play, and 20, 30, 50 and 100 crystals at 1, 2, 3 and 5 days. A missed day costs nothing.
- **Flags** (`src/entities/Flags.js`): a flag with a colleague's name stands where their best Wild Run of the week ended; at most 8 in a run.
- **Since your last visit**: who passed you on the week's board, and how far the Colossus came.

**Inviting colleagues** (`src/game/Share.js`). The game never sends anything; it puts words on the clipboard:
- **Challenge a colleague**, after a Wild Run: copies "I scored 12,340 in No Internet Dragon. Beat it:" and the game's link ending in `#beat-12340`. Whoever opens that link sees the score on the title and as the score to beat during a Wild Run, until they beat it.
- **Copy last week's results**, a button on the title that only the owner sees: the top three of last week's board, how the Colossus ended, and which one is here now.

**World Tour and Boss Rush** (`src/game/Modes.js`, under Classic runs, each with its own board tab). **World Tour** now covers all seven worlds in order. Each ends with a signature fight (gunship, Dreadnought, wild Storm Wing, Ironhorn, Aurora Serpent, Tidewarden and Lanternmaw). The tour loops faster after Lantern Hollow. Existing Tour records stay on the same board. The world changes in a flash of dust during the Crystal Rush after each boss, and the pace, rules and bosses become that world's. **Boss Rush** is every boss back to back (Desert gunship, Dreadnought, City gunship, Inferno gunship, wild Storm Wing, the Ironhorn, the Aurora Serpent, Tidewarden and Lanternmaw, then round again, each tougher than the last), each in its own world, with the Crystal Rush between them and the breath full for every fight; a boss downed in under a minute earns a time bonus of 20 points a second left (times the multiplier).

**Daily Challenge.** The DAILY card on the title plays today's challenge: one Wild Run a day that is the same for the whole company (days change at 00:00 UTC). The day picks the world it starts in, a featured monster (locked ones too, for that day) and the power everyone begins with; the seed deals everyone the same cards, with all 16 powers open whatever your Kaiju Level. As many attempts as you like; the best counts on the **Daily** tab of the leaderboard, which only shows today's scores, and not on the Wild Run's. Going back to the menu returns to your own monster. Playing on 7 days earns the Daily Habit trophy (`src/game/Daily.js`).

**Trophies.** The Monsters panel lists 39 trophies (`src/game/Achievements.js`): every monster's unlock goal, lifetime goals (200 and 1,000 smashes, 2,000 crystals, 100 close calls, 10 Rages, 20 bosses, 25 and 100 runs, 7 Dailies, 25 missions, Kaiju Level 10) and one-run feats (return a shell to its tank, down a boss with its own missile, parry the Dreadnought, down the Dreadnought, down the wild Storm Wing, reach ×5, 10 close calls, 5 PERFECT smashes, clear loop 1 without the breath, reach loop 3, 10,000 in a Desert run, 15,000 in a City or Volcano run, finish Bootcamp, reach the 4th and the 8th world of a Wild Run, reach the 3rd without losing a heart, take 6 powers in one). The game-over screen names the trophies just earned and the closest one still to get. Earned trophies are saved as `a:<id>` in the player's progress, which older versions keep, and none depends on leaderboard rank.

**Missions, Kaiju XP and mastery looks** (`src/game/Missions.js`). Three missions at a time, such as "Smash 3 tanks in one run", "Reach a ×4 combo on Night City" or "Burn 4 things with one breath", shown on the title (beside the card on wide screens, folded into the card on short ones) with a swap button for one swap a day. 79 missions in three tiers (100, 200 and 350 XP): harder tiers are offered from Kaiju Levels 2 and 5, and a monster's own missions only once it is unlocked. "In one run" missions count within a run; the others carry over. A finished mission pays out when the run ends and a new one takes its place; the game-over screen shows the XP bar filling, the missions finished and any look unlocked. Every run also earns 1 XP per 10 distance points and 30 for every boss beaten; a Wild Run adds 20 for every world reached. **Kaiju Level** follows XP (200 XP to level 2, then 100 more per level), every level gives 100 crystals, and levels 2 to 7 each add a power to the Wild Run's cards. The XP earned as a monster is its **mastery**, and mastery unlocks looks: Jade Hydra **Ember** and **Tide**, Moth Queen **Tiger Moth** and **Night Moth**, Storm Wing **Aurora Wing** and **Violet Storm**, Rex **Pixel Night** and **Ember Rex** (at 1,500 and 4,000 XP as that monster), and the Kaiju's **Aurora** and **Pearl** skins at Kaiju Levels 10 and 20. Earned looks show a gold star on their swatch until earned, are never sold, and keep their monster's build and score factor (checked when the game loads). The mission slots belong to the device; XP, mastery and the count of missions done are lifetime stats that follow you through your leaderboard row. Stats merge by the larger value, so playing on two devices at the same time keeps only the larger total.

**Pause, game over and unlocks.** The pause menu resumes, restarts the run, opens the settings or quits to the title (restart and quit end the run as a death would: the score so far still counts). The game-over screen counts the score up and breaks it down (distance, smashes, close calls, crystals, burned, bosses), shows the progress toward the next monster, and celebrates a new best. A newly unlocked monster gets a full-screen reveal with its card, its attack and ability, and **Play now** (pick it and run) or **Later**.

The rules follow the classic offline runner. The speed ramps up over about two minutes. Pterodactyls appear after 250 points of distance at three heights: jump the low ones, duck the middle ones, run under the high ones. Army stages add **artillery strikes** (a red marker on the sand, then a shell lands there and leaves a crater to jump) and **gunner helicopters** that hover high and fire one shell (duck or jump it, or smash it back). Once per Desert Outpost run a **sandstorm** blows through (looks only), and an oasis sometimes drifts past in the dunes. Every 100 points of distance beeps, and the high score is saved. The monster's breath attack is the core addition: every run starts with the meter mostly full, it fills as you run (70 points of distance for a full charge), and when it's full it clears everything in front of you for bonus points. Pressing it early shows how far along the charge is. (Distance points are the score before the combo multiplier described below.)

The two views play differently. In 2D you see about 20 units of track ahead, like the classic game. The 3D camera sees six times further, so 3D makes up for it: the world runs 20% faster and speeds up 1.5× quicker, obstacles come in tighter sequences, and pterodactyls arrive from 120 points and three times as often. The breath charges at the same rate in both views. Switching views mid-run eases between the two rule sets, and since points come from distance, 3D scores faster.

## Kaiju Rampage

On top of the classic rules, each run has goals, a power-up and set pieces:

- **Smash.** A jaws-first lunge that breaks most things just ahead of the snout: cacti, tanks, helicopters, cars, watchtowers, fuel tanks and buildings, each for points and combo, with a freeze-frame and flying debris. Boulders and steel anti-tank "hedgehogs" are too solid (they clang), so jump those. Watchtowers, fuel tanks and buildings are too tall to jump, so smash them or burn them with the breath. The jaws stay dangerous for 0.45 s and reach 3 units ahead, so the timing is forgiving, but a smash that hits nothing has a longer cooldown, so mashing the key is a gamble. Smash a shell or missile just before it hits and it flies back: a reflected shell destroys the tank that fired it, and a reflected missile damages the gunship. Timing pays: a bite pressed at the last instant (the target within 1.2 units of the jaws) is **PERFECT** (double points, +2 combo, a heavier freeze-frame), smashes within 1.5 s of each other make a DOUBLE or TRIPLE SMASH, and biting a flyer out of the air is a SKY BITE; together they never pay more than double. Every smash also adds a little Kaiju Rage.
- **Radiation crystals and combos.** Crystals are laid along the arc of a full jump over obstacles, in lines you collect just by running, and in high trios that are worth an extra jump if there's room. Every crystal, every obstacle cleared and every close call adds to a combo chain. The multiplier rises to ×2 at 10, ×3 at 30, ×4 at 60 and ×5 at 100, and applies to every point you earn. Let a crystal slip past and the chain resets, with two exceptions: crystals arcing over something you smash or burn fly to you instead, and skipping a high bonus trio costs nothing. Every obstacle the breath burns adds to the chain too (three or more in one breath is a MULTI-BURN). A jump pressed up to 0.12 s before landing still happens the moment you land.
- **Close calls.** Clearing an obstacle by less than about a third of a unit pops "CLOSE!" for bonus points and extra combo. Ducking under a flyer only counts if you ducked at the last moment (within 0.25 s).
- **Kaiju Rage.** 40 crystals fill the rage meter (smashes help a little), and then it waits for you: press `R` (or the rage button on touch screens) when you want it, in a packed stretch or against the gunship. For 7 seconds the dragon grows by a third, its crystals burn red, the world speeds up 15%, nearby crystals fly to it, anything it touches explodes for points, and shells and missiles that touch it are batted straight back.
## Levels

The seven worlds. A Wild Run passes through them in the order you choose, in shorter stretches; as classic runs they are under Classic runs on the title screen or in Run details on the game-over screen. There, each level has three stages and loops through them, shorter and tighter every time round, with the speed cap rising 10% per loop (up to four times), so long runs never plateau. Every loop also brings new threats (helicopters and then tanks in the Desert run, tanks in City Rampage, more meteors in the Ashlands, more pillars in the Inferno), and in 3D some traffic, tanks and flyers swing in from the side before locking onto the track. Each level has its own leaderboard.

| Level | Stages | Character |
| --- | --- | --- |
| **1 · Desert Outpost** ★ | Desert run → Army outpost → Gunship | The classic pace, with a day/night cycle. Cacti, pterodactyls, tanks, attack helicopters, watchtowers, fuel tanks, steel hedgehogs. |
| **2 · Night City** ★★ | City rampage → City siege → the Dreadnought (from loop 2 it takes turns with the City gunship) | 12% faster, always at blue hour. A road with street lamps and pools of light, a lit skyline, cars with headlights, buildings to flatten, then the army in the streets. |
| **3 · Volcano Fortress** ★★★ | Ashlands → Inferno fortress → Inferno gunship | 25% faster, under an ember sky. Ash with glowing lava veins, lava pools to jump, meteors that mark their landing spot and leave a burning crater, basalt pillars to smash, then the army again. |
| **4 · Thornwood** ★★ | Jungle run → Deep thicket → Canopy showdown: the Ironhorn (from loop 2 it takes turns with the gunship) | 18% faster, in the morning mist of an old jungle (no army: the forest itself is in the way). Giant trees with buttress roots and hanging vines, too tall to jump (smash or burn them and they topple off the track), bog pools ringed with reeds to jump, **thorn pods** rolling at you (too spiny to smash: jump), bright **seed pods** lowered on vines to head height (duck or smash; on some the vine snaps and the pod drops onto the trail: jump), **giant dragonflies** that dart up and down far off and settle at one height more than a second before they reach you, mossy rocks, rolling boulders and pterodactyls. Set pieces: Bog Steps, The Grove (a tree each side of a bog) and, from loop 2, Thorn Tumble. Forested table mountains behind a wall of rainforest giants. Joins the Daily rotation on 2026-12-12. |
| **5 · Frostfall** ★★★ | Frozen pass → Glacier ridge → Summit showdown: the Aurora Serpent (from loop 2 it takes turns with the gunship) | 22% faster, a mountain pass in the snow at dusk under the northern lights (curtains of green and violet over the peaks). Ice spikes to jump (or smash to shatter), crevasses with snow lips and ice shards to jump, frozen pines too tall to jump (smash them and they topple off the track, shedding snow), **snowballs** rolling at you (jump, or smash them to powder), **icicles** that mark a spot on the snow, drop straight onto it and leave shards to jump, and slate-grey **frost owls** gliding in at the flyer heights. Set pieces: Crevasse Field, Icefall and Pine Gate. Snow peaks and pines all round. Joins the Daily rotation on 2026-12-14. |
| **6 · Saltwind Harbor** ★★ | Dockside → Container yard → Harbor showdown: the Tidewarden (from loop 2 it takes turns with the gunship) | 15% faster, an old cargo port in the late-afternoon sun: the sea beyond the quay wall (tugs, cargo ships, a lighthouse on its islet), red gantry cranes on their rails behind the track, container yards and warehouses on the near side. Crate stacks to jump, container stacks too tall to jump (smash them), gaps in the pier with water below, forklifts and giant crabs coming at you faster than the ground, crates swinging from the cranes (duck, or jump when the cable snaps), gulls at the three flyer heights, and gunboats shelling the quay from the water (the artillery marker). Set pieces: Broken Pier, Crab Scuttle, Container Wall, Crane Line. Its board is `l6`; the Daily plays it from 2026-12-15 |
| **7 · Lantern Hollow** ★★★ | Glowcap trail → Spore thicket → Moonlit showdown: the Lanternmaw (from loop 2 it takes turns with the gunship) | 24% faster, a hollow of giant bioluminescent mushrooms at midnight: caps in cyan, magenta, lime and violet with glowing gills, mounds of moss with small glowing caps, dead trees black against the moonlit mist, fairy rings of glowing fungus in the moss and a pale trail of moonlit stones. What stands on the trail has a moonlit rim so it reads in the dark. Puffball clusters and mossy logs to jump, giant mushrooms too tall to jump (smash them: they topple), glowing spore pools, glow toads hopping at you faster than the ground, spore drifters (jellyfish-like) at the three flyer heights, and spore pods dropping onto a marker and bursting into spores to jump. Set pieces: Fairy Ring, Toad Chorus, Giants' Gate, Spore Storm. Its board is `l7`; the Daily plays it from 2026-12-16 |

Some tanks fire a shell first; a tank only fires when the track between it and the dragon is clear, and the shell comes with an on-screen JUMP or DUCK marker. The **gunship** hovers ahead and fires missile volleys at jump or duck height, each flagged 0.9 s before launch. The beam tilts up to meet it, and a hit never stops it firing: it retaliates sooner instead. Breath hits and reflected missiles each take one hit point (4 on the first gunship, one more on the City and Volcano and for every gunship downed), and it's worth 500 × your multiplier. The first gunship ends the first loop; after that one returns every 14,000 points (a toast tells you the next score), wherever you are in the loop. Harder levels also tighten the gaps, arm more tanks, and make you earn your power: the breath charges at 85% speed in the City and 72% on the Volcano, and during gunship fights it charges slower still on every level (75%, 65% and 60%), and Kaiju Rage needs 55 and 70 crystals instead of 40.

**Gunship 2.0.** Every gunship missile (or mine) you dodge adds 8% breath, a chin-gun round a third of that, so good dodging brings the next beam sooner. At half health the gunship goes to **PHASE 2** with a move of its own on each level, every other attack and never mixed with missiles, and the drums speed up: the Desert gunship fires its long mixed volleys from the first fight on (**FULL BARRAGE**), the City gunship fires a **CHIN GUN** burst at head height (one DUCK warning, four rounds 0.14 s apart: hold the duck through it; the rounds can be batted back), and the Inferno gunship drops **MINES** that fall from it onto the track well ahead and leave craters to jump (two from loop 2, a jump apart; nothing else is aimed until the last crater has passed).

**The Dreadnought** (Night City's boss; from loop 2 it takes turns with the City gunship). An original armoured land battleship on two tracks that reverses up the road ahead of you: a ram blade in hazard stripes, a turret with a long cannon and two missile racks, a sensor mast with a red eye and a laser in its nose. One attack at a time, each flagged in advance: **missile volleys** (jump or duck, smash to bat them back), a **cannon shot** into the road that sends a **shockwave** rolling at you (JUMP marker as the cannon pitches down), a **laser** at head height (DUCK marker and a pulsing aiming line for 0.9 s, then the beam sweeps out of the nose and holds: be down and stay down), and the **ram** (an amber SMASH marker for 1 s, then it charges with the blade: smash it as it arrives to **PARRY!** for a hit point and a knock-back; Kaiju Rage shrugs it off the same way). Breath, batted-back missiles and parries all hurt it; it has 7 hit points on the first fight (one more for every boss downed) and is worth 500 × your multiplier. Phase 2 at half health: shockwaves come in pairs, a jump apart, and it rests less between attacks.

**The wild Storm Wing** (the Volcano Fortress's second boss, taking turns with the Inferno Gunship; `entities/StormBoss.js`). A wild Storm Wing, larger and storm-dark with violet lightning in its wing veins, sweeps down out of the clouds and circles over the track. One attack at a time, each flagged: **lightning bolts** from its beak (jump or duck, smash to bat them back), a **sonic boom** slammed into the ground that rolls at you (jump; in pairs in phase 2, announced as DOUBLE BOOM), and a **dive** (SMASH marker, then it swoops onto the track and charges: smash it as it arrives to **PARRY!**). Same hit points and reward as the Dreadnought. Downing it earns the Storm Breaker trophy.

**The Ironhorn** (Thornwood's boss, taking turns with the gunship; `entities/Ironhorn.js`). An original giant horned beetle with a glossy green-black shell and a bronze sheen, a long forked horn and a shorter one on its thorax, that scuttles backwards up the trail on six legs. One attack at a time, each flagged: **thorn volleys** flicked from its horn (jump or duck, smash to bat them back), a **stomp** (its wing cases lift, amber wings buzz, it rises and slams down, sending a shockwave along the trail: jump; in pairs in phase 2, announced as DOUBLE STOMP), and a **horn charge** (SMASH marker, then it charges: smash it as it arrives to **PARRY!**). Same hit points and reward as the Dreadnought; it rolls onto its back when it falls. Downing it earns the Hornbreaker trophy.

**The Aurora Serpent** (Frostfall's boss, taking turns with the gunship; `entities/AuroraSerpent.js`). An original sky serpent that rides the northern lights: a long body of icy blue scales trailing behind its head in slow S-curves, fins that glow from green into violet, a horned head with a pale mane and white eyes. One attack at a time, each flagged: **ice bolts** from its jaws (jump or duck, smash to bat them back), **frost breath** (its head comes down to the track and it breathes a beam at head height: DUCK and hold it until the beam ends), and an **icefall** (it flicks icicles onto the trail ahead that leave shards to jump; in pairs in phase 2, announced as ICEFALL). Downing it earns the Lights Out trophy.

**The Tidewarden** (Saltwind Harbor's boss, taking turns with the gunship; `entities/Tidewarden.js`). An original colossal hermit crab that has made a wrecked lighthouse its shell: it carries the red-and-white tower over its back like a gun, the lamp room forward and up and still burning, barnacles crusting its great claws. A ground boss that backs up the quay ahead of you. One attack at a time, each flagged: **barnacle volleys** flicked from its big claw (jump or duck, smash to bat them back), **the lamp's beam** (it swings the lighthouse down until the lamp is at head height, an aim-line shows, then a beam of light sweeps down the quay: DUCK and hold it until it ends; twice in phase 2, DOUBLE BEAM), and a **claw charge** down the quay (SMASH it as it arrives to parry: it takes a hit and recoils). Downing it earns the Shell Shock trophy.

**The Lanternmaw** (Lantern Hollow's boss, taking turns with the gunship; `entities/Lanternmaw.js`). An original colossal toad that hunts by the light of a glowing lure on a stalk over its head, like an anglerfish: a mossy back sprouting glowing mushrooms, luminous spots, amber eyes, a mouth as wide as its body. A ground boss that squats on the trail ahead of you. One attack at a time, each flagged: **spore volleys** spat from its mouth (jump or duck, smash to bat them back), a **lunge** down the trail, mouth open and tongue out (SMASH it as it arrives to parry: it takes a hit and recoils), and **spore bombs** lobbed from its lure onto the trail ahead, which burst into spores to jump (in pairs in phase 2, announced as SPORE BARRAGE). Downing it earns the Snuffed Out trophy.

**Rhythm and set pieces.** Runs have a tempo instead of one random obstacle at a time: a warm-up, waves, a short breather with one long gap and a long line of crystals, and a peak where the gaps run tight. The last ten seconds before every gunship are always a peak. Waves and peaks can open with a **set piece**, a short authored sequence announced with a banner: a cactus staircase (one, two, then three cacti) in the Desert; a checkpoint (hedgehog, watchtower, hedgehog) and a tank convoy at the Army outpost; a **traffic jam** (two or three cars piled nose to tail, too long to jump: one smash takes the lot) and a block buster (three buildings in a row: in the Siege, and in the Rampage from its second loop) in the City; a meteor shower and lava hopscotch in the Ashlands; the fortress gate (pillar, hedgehog, pillar) in the Inferno. The first wave of every run opens with one. Set pieces never squeeze a gap below the normal minimum, contain no flyers and their tanks don't fire. When a gunship falls, a four-second **Crystal Rush** follows: a river of crystals and nothing to dodge, then the next stage.

**Seeing at night.** After dark (and in the volcano's dusk) the monster's glowing crystals throw a soft forward light that picks out what's coming. Pterodactyls are painted in warm rust and cream with a glowing rim around their silhouettes (helicopters get a subtler one), cars carry head and tail lights, steel hedgehogs have a hazard-yellow beam and a blinking red beacon, the city's street lights and warm ambient keep the road readable, and the volcano's lava veins stay well clear of the paler ash path the dragon runs on.

The autopilot used for testing (full jumps, fixed reflexes, no fast-fall, smashing only what can't be jumped) survives every level in both views, so every pattern can be cleared. It does so with every monster; as Moth Queen it also glides whenever nothing is due before it would land.

## Skins

Twelve free looks (plus six in the crystal shop and two earned at Kaiju Levels 10 and 20), picked with the swatches on the title or game-over screen. Each recolours the hide, the back crystals and their glow, the eyes and the prism beam, and has its own build: the hitbox (and the body) is narrower or wider along x only, never taller or shorter. A slimmer build is easier to thread between obstacles, so score scales with the build.

| Skin | Look | Hitbox width / score |
| --- | --- | --- |
| Classic | charcoal hide, mint crystals, mint beam | 100% |
| Retro | grey-green hide, white crystals, white-blue beam | 95% |
| Jungle | green hide, magenta crystals, orange-red beam | 100% |
| Neon | dark hide, hot-pink crystals, pink beam | 108% |
| Magma | molten cracks glowing across the hide, red beam | 110% |
| Rust | red-brown hide, violet glow between the scales, purple beam | 88% |
| Steel | silver armour, cyan core, red eyes | 112% |

The other five free looks (Frost, Toxic, Abyss, Golden, Obsidian), the six shop skins and the two earned ones (Aurora, Pearl) are in `src/entities/Skins.js`. The other monsters' mastery looks are in `src/entities/Monsters.js`.

## Monsters

**Crystal shop.** Crystals you collect are also money: the swatches with a small gem are shop skins (six for the Kaiju, three for the Rex, 300–1,600 crystals). Click one to try it on, then **Buy**; your balance (lifetime crystals minus what you've spent) sits beside the swatches. Shop skins are cosmetic only: they play and score exactly like the default look, and every skin that was free stays free. Prices are fixed and shown up front (no random rewards). Purchases are kept with your progress (`Progress.spent`, `Progress.owned`) and follow you to other devices through your leaderboard row. A skin you only tried on never starts a run.

**Music switch.** The ♪ button (or `N`) turns the music off on its own; sound effects stay.

Everyone starts with the **Kaiju** (a giant lizard with crystals growing from its back, with its skins) and the **Rex**; new players begin as the Pixel Rex. Other monsters are locked and earned by playing. Goals count across all your runs, on any level, and the **Monsters** panel shows each goal with a progress bar. Lifetime stats and unlocks are kept in the browser and mirrored into your leaderboard row, so they follow you to other devices. The artifact's owner can preview a locked monster from the panel.

| Monster | How to unlock | Notes |
| --- | --- | --- |
| Kaiju | from the start | crystal clusters along its back that twinkle as the breath charges; its **Prism Beam** is a twisting six-sided crystal beam that throws off shards. Twelve free skins, six in the shop |
| **Jade Hydra** | down 5 bosses in total | three horned heads (staggered so all three read in 2D), jade hide and wings, a ridge of spines, **Triple Fire** (green fire from every mouth); wide build: hitbox 115%, score ×1.15 |
| **Moth Queen** | collect 500 crystals in total | a giant moon moth (pale jade wings with violet crescent marks, long lilac tails on the hind wings, a white-and-lilac furry body) that skims the ground on her legs while her wings beat. Keep holding jump after the top of a jump to glide (a slower fall), let go to drop. Glowing crescents, a high cry, and the **Moon Swarm**: a ribbon of hundreds of small glowing moths pours from her wings and engulfs what is ahead. Hitbox 100%; gliding is an edge, so score ×0.9 |
| **Storm Wing** | down your first boss | a giant storm pterosaur: slate-blue hide, a long beak and a swept crest with a glowing edge, a tail vane, two bird legs and one pair of membrane wings whose veins glow like lightning (`StormWing.js`, built on the Moth Queen's flying body, so the same hitboxes). Its attack is the **Thunderstrike**: it screeches, a dark cloud gathers over the track ahead and forked bolts strike down along it, one on everything in the way. Hitbox 100%, score ×1.0 |
| **Rex** | from the start (new players begin with it) | a tyrant lizard with a huge head, tiny arms and no plates. Two skins: **Pixel** (the default: the model rebuilt from cubes by `Voxel.js`) and **Classic** (smooth, olive with tiger stripes). Its attack is the **Tooth Quake**: instead of a beam, a wave of giant teeth erupts from the ground ahead of it (cube teeth for Pixel, sculpted fangs for Classic, `world/Teeth.js`) and skewers what is in the way. It hits exactly what the beam would, so scores compare fairly. Both skins share the Kaiju's skeleton and play identically |
| **Ramhead** | smash 300 things in total | a four-legged, ram-like charger (its own body since v48): a barrel body with a shoulder hump and a shaggy ruff, a wedge of a skull with a dome of bone and a Roman nose, two massive ridged horns curling round its cheeks, cloven hooves, and bone knobs down its spine that glow. Its smash is a headbutt. Its attack is the **Stampede**: it rears and stamps, and a herd of rams made of amber light (its own body, glowing) gallops out down the track and butts everything in the way into the air. Hitbox 100%; its longer reach is an edge, so score ×0.95 |
| **Dune Golem** | score 8,000 in one Desert run (your best counts, from this browser or the board) | an ancient desert guardian built from sandstone blocks, sculpted smooth (`SculptArt.js`): a gorilla's build with a stepped hump of stone over the shoulders, long arms on huge block fists that it walks on, short legs, a carved face mask sunk between its shoulder blocks with a jutting muzzle and a glowing eye slit. Amber light glows in a molten core between its blocks, in its joints, in veins across its chest and a glyph on each shoulder, and a small saguaro flowers on its back. Its attack is the **Sand Tornado**: its fists slam the ground and a twisting funnel of sand, lit amber inside, races down the track, tears up what it reaches and whirls the wreckage round in chunks of rock, leaving dust devils behind it (in 2D it stays on screen, about 12 units ahead). Hitbox 100%; its safety net is an edge, so score ×0.85 |
| **Geode** | unleash Kaiju Rage 15 times in total | a plain grey boulder of a beast, sculpted smooth (`SculptArt.js`), until you see the split along its back: a domed shell in armoured bands, cracked open along the spine with a geode's layers (grey rock, a blue agate band, a white rind) and a crown of big faceted amethyst crystals; a short armoured neck under the shell's hood, a heavy wedge head with a hooked beak, glowing eyes and a crystal horn, stout banded legs with pale toenails, and a tail club that is a cracked geode too. It hunkers under its shell to duck. Its attack is the **Crystal Volley**: crystals fire from the split in high arcs down the track, trailing glitter, impale what they hit and stick in the ground before they shatter. Hitbox 100%; its extra crystals are an edge, so score ×0.9 |

**Signature abilities** (`src/game/Traits.js`, on the buttons you already use; all optional, and the hitbox heights never change):

| Monster | Ability | How |
| --- | --- | --- |
| Kaiju | **Crystal Burst** | hold duck and press breath with the meter at least half full (a full meter always fires the beam): everything close by shatters, rocks and shells included; costs half a charge |
| Jade Hydra | **Wing Flap** | press jump again in mid-air for a second jump (high enough for fuel tanks and pillars, and for high flyers, so mind them); his Triple Fire takes 2 hit points off a gunship. His score factor is ×1.0 since v33 (was ×1.15: the flap makes up for the wide build) |
| Moth Queen | **Scale Storm** | her Moon Swarm lasts 1.6 s and sweeps up every crystal it touches (on top of the glide) |
| Storm Wing | **Sonic Dive** | in mid-air hold duck to plunge (gravity ×4.2); the boom on landing shatters smashable things just ahead (not tall ones) |
| Dune Golem | **Sandform** | the first hit in each stage turns it into a cloud of sand instead of ending the run, and it re-forms a moment later; for 1.3 s obstacles pass through it (nothing breaks, nothing scores, no close calls) and the combo is lost. Never in Bootcamp; the bot matrix counts a save as a death (`SAND` in `Traits.js`) |
| Geode | **Crystal Field** | everything its beam burns leaves two bonus crystals where it stood (skipping them never breaks the combo), and its Kaiju Rage pulls crystals in from 18 units instead of 9 (`FIELD` in `Traits.js`) |
| Ramhead | **Skull Bash** | its headbutt also breaks rocks and steel barriers (15 points each), reaches 35% farther and recovers after a miss in 0.25 s instead of 0.38 s (`BASH` in `Traits.js`) |

The autopilot never uses the active ones (it jumps only from the ground and breathes only at a full meter), so the bot matrix still checks the plain game. A one-time tip teaches each.

Every monster has the Kaiju's hitbox heights (running, ducking and in the air), so size never makes anything easier or harder to clear; only the width varies.

**Balance** (2026-12-10, roster part 5): the bot matrix's points per game second for each monster, before its score factor, against the Kaiju: Jade Hydra +2.1%, Storm Wing −3.1%, Rex −0.2%, Ramhead −0.1%, Dune Golem −2.7%, Geode +1.6%, Moth Queen −6.6%. The factors (Moth Queen ×0.9, Ramhead ×0.95, Dune Golem ×0.85, Geode ×0.9) only price each monster's edge, which the bot doesn't use. The Moth Queen used to score a third less: a glide carried her above the crystal arcs, breaking her combo. Crystals now drift up to her while she glides, and pulled crystals (Rage, MAGNET) home in on the monster in the air instead of at the ground. More are planned; see `docs/ROADMAP.md`.

Names are original: the roster and skins avoid film-franchise names (internal ids such as `ghidorah` and `mothra` stay, because players' saved progress and leaderboard rows store them).

## Company leaderboard

When the game is opened as a shared claude.ai artifact, it shows a live leaderboard of everyone in the organization: top five on wide title screens, your rank and nearby players in Run details, the full top 50 behind the trophy button, and a "next to beat" chip during a run that cheers when you overtake a colleague.

- Players are identified by their claude.ai account. Each row stores only the player's opaque id and their best score on each level (`wk` and `wild` for the Wild Run, `best` for the Desert, which predates levels, then `l2` to `l7`, `daily`, `tour` and `rush`), and their lifetime stats and unlocks (`progress`); names and photos are looked up when the board is drawn, so nobody types a name and nobody can post as someone else.
- Each player can write only their own row. The artifact's owner can remove any row.
- Posting needs **Contributor** access to the artifact (set in its Share menu). The platform never lets view-only users write, so viewers see the board but their runs aren't posted; the game says so on the title screen, on the game-over screen and in a toast.
- Scores are reported by the player's own browser, so a determined player could fake one; the owner can delete it.
- Opened anywhere else (the dev server, `dist/`, the single-file build), the board stays hidden and the high score is kept locally as before.

## What's in it

- **Dragon.** A procedural skinned mesh with 18 bones. The body, tail and neck are swept along a spine curve. Legs use analytic 2-bone inverse kinematics, so the feet plant on the sand at any speed. The scale texture is Voronoi-based (normal, roughness and AO maps). The Kaiju's back crystals (`entities/BackCrystals.js`) are faceted shard clusters lit from inside; each cluster twinkles on its own as the breath charges.
- **World.** Dunes come from a periodic heightfield displaced on the GPU and snapped to its grid, so they never shimmer while scrolling. Cacti are ribbed saguaros. There are eroded boulders, striped mesas, dry brush and footprints in the sand. All scenery is instanced and tiles endlessly with no per-frame updates.
- **Lighting.** A physically based (Preetham) sky drives image-based lighting, and fog is computed from the same scattering model so the horizon blends cleanly. Procedural clouds drift across the sky, lit by the sun (pink at sunset, ash over the volcano), and clear nights show the Milky Way and the odd shooting star. A day/night cycle follows your score: clear noon, golden hour, dusk, then a moonlit night with stars. Each world has its own colour grade. Shadows are soft, and in 3D they reach well down the track. Ambient occlusion is baked into the models' vertex colours at load (`gfx/ao.js`: rays through a grid of the model's own surface and down to the ground under it), so tanks, towers, cacti, rocks, buildings and cars darken in their corners and where they stand; it belongs to each model, so it stays right as they scroll past. Soft contact patches sit under the monster and everything on the track (`world/ContactShadows.js`), which keeps things planted even on Very Low, where there is no shadow map.
- **Explosions.** A fireball that burns from white-hot through orange into a rising puff of smoke, a shockwave ring racing over the ground, a flash of light on everything nearby and a scorch mark left in the sand. Smashed obstacles break into tumbling rubble.
- **Post-processing.** MSAA (FXAA on Low), bloom, filmic tone mapping, colour grading, vignette, film grain, subtle chromatic aberration, and heat haze along the horizon. A guard pass stops any stray NaN/Inf pixel from blacking out the frame.
- **Military.** Tanks, attack helicopters and the tandem-rotor gunship are modelled in code from rounded boxes and swept hulls, with spinning rotors, recoiling barrels, muzzle flashes, searchlights at night, and shell and missile trails.
- **Music.** An original score, generated live: a 16th-note sequencer plays a theme per world (a desert mode, a minor synth theme for the city, a heavy Phrygian one for the volcano) plus title and game-over moods. Six layers (pad, bass, drums, arpeggio, brass, lead) fade in with the action: the melody plays from the start of every run, arpeggios join in the army stages, brass for the gunship and Kaiju Rage. Stingers mark game over, a new best, a gunship down and an unlock.
- **Audio.** Everything is synthesized with WebAudio and mixed on separate effect, music, interface and ambience buses into a compressor, a limiter and a soft clipper (an offline render test checks that nothing clips). Each world has its own reverb and ambience: desert wind, city hum and traffic, volcanic rumble and crackling lava. Every monster has its own voice and attack sound: the Kaiju's roar and prism beam, the Hydra's three staggered roars and crackling triple fire, the Moth Queen's high trill and the whir of her swarm, the Rex's tooth quake, Ramhead's drumroll of hooves, the Dune Golem's fist slam and howling tornado, Geode's ringing crystals, the Storm Wing's thunder. Roars and explosions duck the music. Pterodactyls screech as they come in, meteors whistle down, missiles whoosh off the gunship, windows shatter, and the menus tick and click. The sound stops while paused or in a background tab.

## Performance

- Quality presets are Very Low (75% resolution, no shadows, bloom or smoothing, for weak laptops and old phones), Low, Medium, High and Very High. **Very High** (manual only: Auto never picks it) renders 1.5× supersampled (up to 3×, the drawing buffer capped at 9 MP but never below High), with 4096 shadows reaching twice as far ahead in 3D, a 640-segment terrain, 16× texture filtering and the detailed Kaiju, Jade Hydra and Moth Queen (`Dragon` with `detail = 'hd'`, `HD_VARIANTS`; `new Moth('hd')`: finer wings and textures, fluffier fur, faceted eyes, spiny jointed legs, denser antennae; muscled body, hands, carved heads with lidded slit-pupil eyes, curved teeth and claws; the Kaiju with more and finer back crystals, the Hydra with three carved heads, ridged horns, spines on its back and side necks, and billowing veined wings with claws; same skeleton, so identical hitboxes). The model swaps only between runs. **Auto** (the default) starts at Medium on every device (and never climbs above it) and adjusts render resolution first. It only steps down when the GPU is what is slow (it times the GPU where the browser allows), so a 30 fps cap, a 50 Hz display or a busy CPU leave quality alone; a preset change waits for the end of the run, and with steady headroom it climbs back up.
- No freezes from the page: the HUD's meters scale on their own compositor layers and their glows pulse by opacity, so Chrome never repaints them every frame or compiles drawing pipelines for them mid-run (that froze boss fights and the Moth Queen's swarm for 340-560 ms until v58). The other glows, the pop-ups, banners and cards run once under the loading screen (`HUD.warm`), so their shaders are ready too. `npm run test:perf -- --raster` reports any page-raster stall.
- The shadow pass's programs compile with the scene, and the saved monster is built before that compile, so neither the first frame nor the title compiles anything; the baked shading is spread over frames within its budget; the terrain, the moon and the Moth Queen's and Storm Wing's painted textures come from the browser's cache on repeat visits.
- Every shader, the post-processing ones included, compiles during loading against the target it really draws into, and the other monsters you can pick are built and compiled in the background while the title is idle, so neither a run nor picking a monster stalls.
- Only the scene is multisampled: bloom and the final pass (tone mapping and grade merged into one draw) work on plain half-float targets. The sky lighting re-bakes into the same targets every time, so it allocates nothing and never invalidates materials.
- Background props use lighter meshes than the obstacles you run into (the far saguaros alone were 1.3 million triangles per pass). Obstacles, including their meshes, are pooled and restyled; scenery is instanced; particles reuse fixed buffers; the main loop allocates nothing; the HUD only touches the page when a value changes; in-run buttons skip the frosted-glass blur; paused and menu screens redraw less often.
- Procedural textures are cached in the browser after the first visit (keyed to the generator code), so repeat visits reach the title in about 1.2 s instead of 3.7 s.
- Measured in headless Chrome on an Intel iGPU at 1280×720 on High (`npm run test:perf`): GPU time per frame 2.7–3.6 ms across the Desert, City, Volcano gunship and 2D night scenes (down from 4.3–6.1 ms), under 1 million triangles a frame (down from up to 3.7 million), no frames over 50 ms. With the GPU running flat out a frame costs 2.4–2.7 ms. Sky and fireball noise is read from one baked texture rather than computed, which keeps those shaders quick to compile and draw.

## Testing

Every part of the game's development ends with the same gates (see `tools/README.md`):

- `npm test`: the mission rules (a scripted list of events through `src/game/Missions.js`), the Wild Run's rules (and the same in the page: choices, hearts, worlds), leaderboard and save safety against a mock store with injected failures, hitbox parity (every monster keeps the Kaiju's hitbox heights), and the bot matrix, where the autopilot plays every level in 2D and 3D with every monster on fixed seeds in fast simulation to loop 4 and must not die once, then Wild Runs with every monster to the 8th world without losing a heart.
- `npm run test:clumsy`: the same autopilot with human mistakes, tuned to score what real players scored, plays Wild Runs: how far do ordinary people get?
- `npm run test:perf`: reference scenes with frame-time percentiles, GPU time, draw calls and triangles, compared with the baseline in `docs/perf/`.
- URL switches: `?seed=N` replays a run's obstacle sequence and gunship volleys, `?sim=N` runs N fixed simulation steps per frame (it never posts or saves), `?perf` shows a performance overlay, `?debug` turns off collisions.

## Project layout

```
src/
  main.js                 entry: font, WebGL check, service worker
  game/Game.js            state machine, physics, scoring, combos, rage, boss flow, main loop
  game/WildRun.js         the Wild Run's rules: worlds, hearts, the 16 powers, the cards
  game/Week.js            the week's rules: the Colossus, the week card, flags, news
  game/Share.js           the challenge link and last week's results, as words to copy
  game/Modes.js           the modes: Wild Run, World Tour, Boss Rush
  game/Stages.js          the seven levels and their stage loops
  game/Patterns.js        pacing director (tempo phases, crescendo) and each stage's set pieces
  game/Leaderboard.js     company leaderboard on the artifact's shared store
  game/CameraRig.js       2D ⇄ 3D camera blend, title orbit, shake
  game/Renderer.js        renderer, post-processing chain, quality, dynamic resolution
  game/Input.js           keyboard / pointer / touch buttons
  game/Audio.js           synthesized sound effects, the mix (buses, limiter, reverb), ambience and voices
  game/Music.js           the procedural score: themes, layers by intensity, stingers
  game/HUD.js             DOM overlay: meters, combo, banners, pop-ups, warnings, boards
  entities/Dragon.js      the skinned dragon + IK + hitboxes from bone positions
  entities/Beast.js       four-legged monsters (Ramhead, Dune Golem, Geode): a rig of rigid parts with IK legs; hitboxes from a hidden Kaiju rig, so they match exactly
  entities/SculptArt.js   sculpting: shapes added, carved and repainted per rigid part, meshed smooth (surface nets, field normals and ambient occlusion, painted glow, faceted crystals) for the Dune Golem and Geode
  entities/DragonHD.js    curved spikes (teeth, claws, the Hydra's horns and spines), noise
  entities/BackCrystals.js the Kaiju's back crystals (faceted shard clusters)
  world/Shards.js         crystal shards thrown off by the prism beam
  world/Attacks.js        the monsters' own attacks in place of the beam: sand tornado, crystal volley, stampede, moon swarm, thunderstrike
  entities/Obstacles.js   cacti, boulders, flyers, tanks, projectiles, spawner, crystal patterns
  entities/Military.js    tank, helicopter, watchtower, fuel tank, hedgehog, shell and missile models
  entities/BossBase.js    what every boss shares: state machine, hit points, phase 2, the attack queue and warnings
  entities/Boss.js        the gunship boss (Gunship extends BossBase)
  entities/Dreadnought.js Night City's ground boss: a land battleship with a ram blade, cannon, missile racks and a nose laser
  entities/StormBoss.js  the Volcano's second boss: a wild Storm Wing (bolts, sonic booms, a dive to parry)
  entities/Flags.js      flags with names where colleagues' best runs of the week ended
  entities/Skins.js       the Kaiju's twelve skins and the Rex's two looks, with their builds
  entities/Voxel.js       voxeliser: rebuilds a skinned model from cubes (the Rex's Pixel look)
  entities/Monsters.js    the monster roster and unlock goals
  entities/Moth.js        Moth Queen: painted fan-shaped wings, IK legs, same interface as the dragon
  game/Progress.js        lifetime stats and unlocks (saved on tab hide too, merged across tabs)
  game/PerfMonitor.js     ?perf overlay: frame times, CPU/GPU time, draw calls, triangles
  entities/Crystals.js    instanced radiation crystals
  world/City.js           city biome: skyline, road, buildings and cars, procedural lit windows
  world/Volcano.js        volcano biome: smoking volcanoes, lava, meteors, basalt pillars
  world/Frost.js          Frostfall: ice spikes, crevasses and frozen pines on the track, pines and snow peaks around it
  world/Harbor.js         Saltwind Harbor: crates, container stacks, pier gaps, forklifts, crane loads, crabs and gulls; cranes, yards, ships and a lighthouse for Scenery; the quay deck and sea wall, and the sea
  world/Hollow.js         Lantern Hollow: puffballs, logs, giant mushrooms, spore pools, glow toads, spore drifters and spore pods; glowing mushrooms, moss mounds and dead trees for Scenery
  world/Jungle.js         Thornwood: giant trees and bog pools on the track, canopy trees, shrubs and ferns around it
  world/Debris.js         instanced rubble from smashed obstacles
  world/Blasts.js         explosions: fireball and smoke, shockwave ring, scorch marks
  world/Terrain.js        GPU-displaced scrolling desert
  world/Environment.js    sky (clouds, Milky Way, shooting stars), sun/moon, fog, IBL, day/night
  world/Scenery.js        instanced, endlessly tiling decor
  world/Particles.js      dust/spark particles, breath beam, footprints
  gfx/                    noise, procedural textures, sweep/blob geometry helpers
public/                   service worker, manifest, icon
```

Add `?debug` to the URL to turn off collisions (useful for sightseeing). The roadmap for making the game 100x better is in `docs/ROADMAP.md` and `docs/PROGRAM.md`.
