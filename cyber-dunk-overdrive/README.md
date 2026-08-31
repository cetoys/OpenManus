# CYBER DUNK: OVERDRIVE — Web Edition

A playable 3D arcade sports prototype for the browser. Basketball, gridiron and
kart racing collide in a neon arena: magnet-capture the orb, hit a launch ramp at
full boost, and put your rig through a floating magnetic hoop.

**Stack:** Vite · React 19 · TypeScript · Three.js (`@react-three/fiber`,
`@react-three/drei`) · Rapier physics (`@react-three/rapier`) · Zustand ·
Tailwind CSS v4 · Lucide icons · canvas-confetti.

---

## Running it

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with HMR |
| `npm run build` | Typecheck, then production bundle into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:e2e` | Browser acceptance suite (needs `npm run dev` running) |
| `npm run build:standalone` | Bundle the whole game into one self-contained HTML file |

No external assets are required — every mesh is procedural, so the game is
playable the moment the dev server is up.

### Playing it without a server

`npm run build:standalone` writes `dist-standalone/cyber-dunk-overdrive.html` —
the entire game (Three.js, Rapier and its WebAssembly, the stylesheet) inlined
into a single ~3.4 MB file you can open straight from disk or hand to someone
else. It also writes `artifact.html`, the same page as a body-only fragment for
hosts that supply their own document wrapper.

The physics engine needs WebAssembly, which some embedding sandboxes block via
CSP. Rather than showing a black screen, the page detects that up front and
explains what happened.

## Controls

| Key | Action |
| --- | --- |
| `W` / `↑` | Forward thruster (neon exhaust plume) |
| `S` / `↓` | Brake, then reverse |
| `A` `D` / `←` `→` | Steer; hold with `S` or at speed for a sharp drift |
| `Shift` | Boost — drains the gauge, which refills over time and at boost pads |
| `Space` | Jump / ramp hop |
| `E` or left click | Launch the ball at the hoop |
| `X` / `Ctrl` | Handbrake — breaks traction for a powerslide, spins on the spot |
| `W` + `S` | Burnout — throttle against held brakes, then release to launch |
| `F` | EMP shockwave — knocks back nearby rivals and strips the ball |

Keys are matched both by physical position and by the letter printed on them, so
WASD works on QWERTY, AZERTY, QWERTZ, Turkish-F and Dvorak alike.

On phones and tablets the game shows an on-screen analog stick for steering and
throttle, with boost, jump, launch and EMP buttons — without them a touch device
has no way to drive at all.

If the page is embedded and you haven't clicked it yet, the keyboard still
belongs to whatever you clicked last, so a prompt appears telling you to click
in. It disappears as soon as any input arrives.

## Scoring

| Play | Points |
| --- | --- |
| **Long-range shot** — ball drops through the ring | 3 |
| **Overdrive Dunk** — fly your rig through the ring carrying the ball | 6 |

A 90-second match, player + one ally against three rival cyborgs. A tackle at
speed forces a fumble and stuns the carrier for a second; a 10-second shot clock
stops anyone sitting on possession.

---

## Leaderboard

After a match you can post your run under a callsign. It shows on the end
screen and on the menu, so a friend sees what they are up against before they
drop in.

With no configuration it stores runs in the player's own browser and labels
them "your best runs". Point it at a Supabase project and the same UI becomes a
shared global board:

```bash
cp .env.example .env    # then fill in both values
```

Apply `supabase/migrations/0001_leaderboard.sql` to the project first. It
creates `cyberdunk_scores` with row-level security: anyone may read, anyone may
insert, nobody may update or delete. Because the game is login-free the anon key
ships in the client, so every plausibility rule is a CHECK constraint in the
database — score ranges, points being reachable as 3s and 6s, the total agreeing
with the dunk/shot breakdown, and the win flag agreeing with the scoreline.

## Handling

Steering authority tapers off as speed climbs, the way a real vehicle's does —
without that the rig turned as hard at 40 m/s as at 10 and could not be held
straight.

The default is deliberately planted, and all of the sliding lives behind the
**handbrake**, so a drift is something you ask for rather than something that
happens to you at speed. Holding `X` drops lateral grip to near zero, scrubs
forward speed, adds steering authority so the slide can be held and corrected,
and flicks the tail out in the direction you turn. Measured: a grip turn holds
about 1 degree of slip, the same corner on the handbrake reaches 75.

At a standstill the handbrake also unlocks near-full turn authority, which is
what lets the rig spin on the spot — about 3.9 rad/s, enough for donuts.

**Burnout** is throttle and brake together below walking pace: the brakes hold
the rig while the drive spins against them, and releasing the brake puts all of
it into the launch. It is detected from the keys directly, because the combined
throttle cancels to zero when both are held.

Scrubbing tyres leave glowing streaks and throw smoke. Both fade by dimming
under additive blending rather than by per-particle alpha, which a points
material cannot express — and it costs one colour write per instance instead of
a texture upload every frame.

The chase camera raycasts from the rig to its own position and pulls in when the
arena is in the way. Without that the boom pushed straight through a wall or
into a ramp whenever you drove near one, and the screen filled with the inside
of a solid.

## Finding your way

Two navigation aids, because an arena you launch yourself across is very easy to
get lost in: a **radar** in the corner showing the orb, both hoops and every rig
with your own heading as a wedge, and a **waypoint chevron** floating over your
rig that points at the orb when it is loose and at your hoop once you have it.
The end zones and goal lines are team-coloured so you always know which way you
are attacking.

## Graphics

Rigs are open-frame hover speeders carrying an articulated android pilot who
tucks lower under thrust and leans into drifts. The neon look comes from a bloom
pass over `toneMapped={false}` emissive trim, with reflections from hand-placed
lightformers rather than a downloaded HDRI.

Materials are MatCaps generated at runtime into a canvas — a MatCap bakes a
whole lighting and reflection setup into one lookup, which is what gives flat
low-poly panels a machined metal read. Generating them rather than downloading
keeps the game a single self-contained file and avoids shipping assets whose
licensing cannot be verified. The floor plating, ramp chevrons and particle
sprites are generated the same way.

Brightness comes from ambient and hemisphere light plus emissive surfaces, all
of which are nearly free. An earlier pass used a rig of dynamic point lights and
bought the same look at about a quarter of the frame budget.

The arena sits in a park — lawn, trees, lamp-lit paths, terraces and a distant
skyline — so it reads as a place rather than a lit slab in a void. All of it is
instanced and unlit, and its density drops on the cheap render path: measured,
the first version cost roughly two thirds of the frame budget, and none of it is
anything the player interacts with.

Bloom is a full-screen multi-pass effect and the most expensive thing in the
frame, so the game measures its own frame rate for a couple of seconds and drops
to a cheaper path if the machine can't hold ~24 FPS — which also switches
shadows off. The menu has a **Neon / Fast** toggle that overrides the automatic
choice and remembers it.

## How it fits together

```
src/
  components/
    Arena.tsx          Floor, barriers, curved corners, ramps, boost pads
    Hoop.tsx           Floating magnetic hoop (visual; scoring lives in GameLogic)
    Ball.tsx           Holographic orb: bounce physics, magnet capture, tether
    PlayerVehicle.tsx  Player rig — input, boost, EMP, chassis roll
    AIEnemy.tsx        Bot rig — SEEK_BALL / ATTACK_CARRIER / SCORE state machine
    VehicleModel.tsx   Procedural cyber-car geometry + exhaust
    GameLogic.tsx      Possession, tackles, shot clock, scoring, match clock
    CameraRig.tsx      Chase camera + screen shake
    Effects.tsx        Pooled particle bursts and EMP shockwave rings
    HUD.tsx            Scoreboard, boost/EMP meters, score feed, leaderboard
    Quality.tsx        Bloom/vignette pass + the frame-rate watchdog
    Radar.tsx          Top-down radar
    Surroundings.tsx   Park, terraces and skyline around the arena
    Waypoint.tsx       In-world chevron pointing at your objective
    AndroidRider.tsx   Procedural android pilot
    ModelSlot.tsx      Renders a configured .glb, or the procedural fallback
  game/
    constants.ts       All arena geometry and gameplay tuning
    runtime.ts         Per-frame mutable state (positions, possession, boost)
    vehicle.ts         Shared arcade driving model used by player and bots
    actions.ts         Shoot / fumble / EMP — one code path for each verb
    math.ts            Yaw helpers, damping, swept proximity
  lib/
    leaderboard.ts     Supabase REST client, with a localStorage fallback
    textures.ts        Runtime-generated MatCaps, floor plating, sprites
  store/gameStore.ts   Zustand: score, clock, feed, stats, match phase
```

**Why two kinds of state.** Score, clock and the feed live in Zustand and change
rarely. Positions, possession and boost change 60 times a second and live in
`game/runtime.ts` as plain mutable objects — routing them through React would
re-render the HUD every frame. The boost and EMP meters are written straight to
the DOM from a `requestAnimationFrame` loop for the same reason.

**Why the rigs are spheres.** Each vehicle is a single ball collider with
rotation locked to yaw. A sphere rolls over ramp lips and wall seams instead of
catching an edge, and locked pitch/roll means a rig can never flip or wedge
itself under the arena. Body roll and pitch are faked on the mesh, so it still
reads as a car. Contact friction is near zero — grip and drag are modelled in
`stepVehicle`, because real friction acts in continuous time and would overpower
a controller that only runs once per rendered frame.

**Why proximity is swept.** Capture and tackle checks measure the closest
approach across the whole frame's motion, not the distance at one instant. A
boosting rig covers metres between frames and would otherwise pass clean through
a 2.5m capture window.

**Ramp and hoop are tuned together.** A rig leaves the ramp crest still
climbing, so the ring sits at the height where that rising arc passes through it
— reliably from roughly 24 m/s up to full boost, and not at all below that, which
is what makes a dunk feel earned. `HOOP.y` and the `RAMP` block in
`game/constants.ts` are a matched pair; changing one without the other will
break dunking. Shots take the other route: an exact ballistic solve with a
minimum lob time, so the ball always arrives *descending* and drops through.

## Swapping in real 3D models

Every visual ships as procedural geometry. To replace one, drop a `.glb` into
`public/models/` and point the matching entry in `src/lib/assets.ts` at it:

```ts
export const ASSET_MANIFEST: Record<AssetKey, AssetEntry> = {
  playerVehicle: entry({ url: '/models/player-rig.glb', scale: 1.2 }),
  // ...
}
```

`<ModelSlot>` loads it inside a Suspense + error boundary and silently falls back
to the placeholder if the file is missing or malformed, so a bad asset can never
take a match down. Slots: `playerVehicle`, `allyVehicle`, `rivalVehicle`, `ball`,
`hoop`, `boostPad`.

## Tuning

Everything gameplay-facing is in `src/game/constants.ts` — arena dimensions,
vehicle acceleration and grip, boost economy, EMP radius and cooldown, tackle
thresholds, match length and point values. In dev builds `window.__CYBERDUNK__`
exposes `{ runtime, setCarrier, useGameStore }` for poking at a live match from
the console; it is stripped from production builds.
