# Clay Kart: Party Grand Prix

A Mario Kart-style racer in the claymation look of *Super Clay Isles*. Up to four people race
on one big screen (a smart TV, desktop or tablet) and steer with their phones, or you race
seven clay bots on your own. Five courses run from a gentle meadow circuit to a run down a
whole mountain and a fairy-tale fair in the clouds, with gliders, anti-gravity, boost rings and a
staff ghost to chase. Every kart,
racer, tree and cloud is sculpted in code from lumpy clay primitives that "boil" twelve times a
second like stop-motion. There are no model, texture or audio files: everything is generated,
and the music and sound are synthesized.

## Play

### Party race (big screen + phones)

```sh
npm start            # or: node server.js   (no install needed, Node 18+)
```

1. Open `http://localhost:8080` on the big screen (the computer running the server, or a
   smart TV / tablet browser pointed at the address the server prints).
2. Choose **Party Race**. A QR code and a four-letter room code appear.
3. Each player scans the QR code (or opens `pad.html` and types the code). Phones must be on
   the same Wi-Fi as the server.
4. On the phone: pick a racer, kart, wheels and paint (buy more with the coins in your own wallet), then
   tap **I'm ready!**. **Controls** (next to it) sets the steering (drag, tilt or arrow
   buttons), the steering feel (see **Smooth racing** below), auto-gas, haptics and full screen
   before the race (− opens the same settings mid-race). The first player is the race leader and can choose the course, laps,
   engine class, bots and items from their phone; the big screen has the same controls. A race
   only starts once every phone has tapped Ready: the big screen's lobby list gives each
   racer's seat a green READY or amber NOT READY badge (also shown under their name over their
   kart) and counts them up ("1 of 3 ready · Waiting for Bo and Cy"). Until everyone is ready
   the start buttons on the big screen and the leader's phone are greyed out (the same goes
   for **Next course** and **Race again** after a race).
   During the race the phone turns into a handheld console tinted in your player colour: the
   steering wheel on the left half, the A B X Y buttons on the right, and a little screen in
   the middle with your place, item, lap (or section), coins and key. It vibrates with what
   your kart feels (see **Haptics** below).
5. Anyone can pause with **+** on their phone. Every phone then shows the pause menu (who
   paused, **Keep racing**, the controller settings), and the race leader's phone also has
   **Restart the race** and **Quit to the lobby**, so nobody has to walk over to the big screen.

The server is a single dependency-free file (`server.js`): it serves the game and relays
messages between the big screen and the phones over WebSockets. A big screen that reloads gets
its room back. If a phone drops out mid-race, or its link goes quiet without saying so (flaky
Wi-Fi can leave a connection half-open), the big screen hands that kart to the autopilot after
1.5 s without input, so it isn't left steering into a wall, and gives it back the moment the
phone is heard again. The phone checks its link too: in a race it pings the big screen every
second, and when the answers stop for 4 s it rebuilds the link by itself (it allows 10 s while
the big screen builds a course). A phone that comes back keeps its seat, its kart and its
wallet, also while the results are up (and gets its result again).

Every race ends. It finishes when every human is home, but a racer who can't finish doesn't
hold everyone up: once the first human crosses the line, the rest get three quarters of the
winner's time (at least a minute), and no race runs past its time cap. A kart that is wedged
somewhere, its driver on the gas or reversing but getting nowhere for 8 s, is lifted back onto
the road by the rescue cloud (without the fall's coin penalty). Anything like that goes into
the **health log** (below).

**Online mode.** If the game is opened from a static web host (no `server.js`), Party Race
falls back to peer-to-peer WebRTC through the public PeerJS broker, so phones can join over the
internet. That needs an internet connection; on a local network `npm start` is the reliable
choice. To use your own PeerJS server instead of the public one, add
`?peer=your.host:9000/path` to the big screen's address (the QR code passes it on to the
phones). Tilt steering is only offered on https pages (browsers only allow motion sensors in a
secure context); drag steering works everywhere.

How the big screen knows which mode to use: `js/served.js` says `CLAYKART_SERVER = false`, and
`server.js` answers that one file with `true` instead. A sandboxed preview that can't use WebRTC
can also set `window.CLAYKART_EMBED = true` there; the lobby then says phones can't join and
only offers keyboard, gamepad and touch racers.

**Hosting on GitHub Pages.** In the repository's *Settings → Pages*, choose *Deploy from a
branch*, pick this branch and `/ (root)`, and save. The game is then served at
`https://<user>.github.io/<repo>/` and Party Race uses online mode, so phones can join from any
network. The empty `.nojekyll` file tells Pages to serve the files as they are.

### Solo or same-screen

Choose **Quick Race** to race against bots. **+ Keyboard player** adds a second racer on the
same keyboard, gamepads join by pressing **A** in the lobby, and a tablet can use the on-screen
touch pad. Opening `index.html` straight from disk works for solo and same-screen play.
Switch **Bots** off when racing alone and you race the **Staff Ghost** instead.

### Controls

| Action | Keyboard (solo) | Two on one keyboard | Gamepad | Phone |
| --- | --- | --- | --- | --- |
| Steer | ← → or A D | A D / ← → | Left stick, d-pad | Drag the wheel (or tilt, or ◀ ▶ buttons) |
| Gas | ↑ or W | W / ↑ | A or RT | Automatic (switch it off and Y is the gas) |
| Brake / reverse | ↓ or S | S / ↓ | B or LT | B |
| Hop & drift (hold) | Space, Shift or Z | Left Shift / Right Shift or / | RB or LB | A |
| Use item | X, E or Q | Q / . | X | X |
| Throw backwards / look back | hold C or R | R / , | Y | Y, or swipe down on X |
| Pause | Esc or P | | Start | + opens the pause menu (− the controller settings) |
| Edit Panel | Tab or ` | | | |
| Mute / fullscreen | M / F | | | |

Menus work with a mouse, touch, arrow keys + Enter (TV remotes) or a gamepad's d-pad.

### Haptics

The phones feel the race. Every frame the big screen works out what each phone's kart is going
through (`js/haptics.js`) and streams it over: one-shot jolts with a strength, and one
continuous rumble. The phone plays them on its vibration motor (`js/buzz.js`).

- **Hits**: a wall hit by its impact speed, bumping another kart (both phones), bumpers, cows
  and poles, a locked gate, shells and bombs (a crash), bananas, penguins and skiers (a slippery
  wobble), being squashed by a stomper, falling off and the rescue cloud.
- **The road**: kerbs buzz once per red-and-white stripe at your speed, off-road gravel rumbles
  coarse and irregular, wooden planks rattle faster the faster you go, cobbles, dirt, snow and
  water each have their own texture, moguls and ramp bases kick the wheels, and landings thud
  by how far you fell. Glassy ice, smooth tarmac, anti-gravity hover and the air are quiet, so
  you feel when the grip goes.
- **Driving**: braking judders (harder the faster you go, gone once you have stopped), drifting
  scrubs, mini-turbo sparks tick blue, orange and purple, boosts surge and roar, a star beats,
  and a spin-out wobbles until you recover. On the grid you feel the engine rev: rough when it
  floods, smooth in the rocket-start window.
- **Around you**: a stomper slamming down or a bomb going off next to you, the countdown,
  checkpoints, laps and the finish. Key presses click, and the drag wheel clicks through its
  centre and knocks at full lock.

A vibration motor has no volume knob, so strength becomes pulse length and a rumble becomes a
train of pulses whose duty cycle is its amplitude. **Haptics** (Off, Light, Strong) is in the
controller settings (the **Controls** button in the phone's lobby, or − during a race).
Android phones get all of it. iPhones don't let web pages drive the vibration motor; the controller falls back to the tap that Safari's switch control
makes, so an iPhone feels single taps for key presses and the bigger moments where iOS allows
it, but no rumble.

### Smooth racing

Missing a corner should be your own doing, so the picture, the wheel and the link between them
are kept even:

- **No stalls mid-race.** Before a race is shown, the big screen compiles every shader and
  uploads every mesh of the course, the karts, the hazards and the effects (also the ones first
  seen mid-race: a thrown shell, a bomb's blast). Without that, each was compiled the first time
  it came into view, and the picture froze for a frame or more every time. Building a course
  takes a little longer for it; the phones wait (up to 30 s) until the big screen says go.
- **Even motion at any screen rate.** The race moves in fixed steps of 1/60 s; each frame draws
  the karts where they are in between two steps (`Smooth` in `js/view.js`). A 50 Hz TV, a 120 or
  144 Hz monitor, or a screen that drops a frame now and then no longer shows the karts
  juddering against the camera.
- **The frame rate comes first.** With **Keep the frame rate up** on (Edit Panel, on by
  default) the big screen watches for frames that miss the screen's refresh. When there are
  many, it lowers the 3D resolution in steps down to 72%, then switches the real-time shadows
  off, then goes on down to 50%. It only gives quality back while nobody is steering (the title
  screen's race, a race's intro and countdown), and it remembers what the screen settled on for
  the next visit. A screen that is no quicker with everything taken away (a TV fed 30 pictures a
  second) gets everything back. The 3D view is also never drawn with more pixels than 2560 x
  1440 (times the Edit Panel's render resolution): on a 4K or retina screen that halves the
  graphics card's work, and the HUD keeps the screen's full sharpness.
- **A wheel that answers at once.** The phone sends its steering the moment the finger moves
  (it used to go out up to twenty times a second), and buttons the moment they are pressed.
- **A gentle middle.** The wheel's travel is shaped so that a small movement is a small
  correction, while full lock is still full lock. **Steering feel** in the controller settings
  picks how: **Soft** (a long wheel, very gentle around the middle), **Normal** (the default) or
  **Direct** (a short wheel that answers straight through, as it used to). Tilt steering is
  shaped the same way and eased against the sensor's trembling; a gamepad's stick and the big
  screen's own touch pad get the gentle middle too.

The Edit Panel's readout shows the frame rate, what the automatic quality has settled on, and
how long each phone's link takes there and back. If the picture still trails the wheel, check
the TV's **game mode**: without it many TVs hold every picture back for a tenth of a second.

## What's in it

**Six courses**, each with a key-locked hidden route (the first four run from easiest to hardest;
Fable Fair and Big Blue Dive, the newest, are appended and are rated 3 and 4 of 4). The lobby cards
show each course's difficulty (one to four pips), laps or sections, whether you've found its
secret route, and its staff time once the course has one.

| Course | Race | World | Hidden route |
| --- | --- | --- | --- |
| Puffball Circuit | laps · easy (779 per lap) | Floating clay meadow: banked corners, windmills and balloons, giant mushrooms, a bridge over the clouds, a jump ramp, Mudlets on the road and Moo Meadow farm, where cows wander by the road and moles pop out of the dirt beside a red barn | **Hollow Log Shortcut** through the infield |
| Sherbet Slopes | laps · medium (997 per lap) | A pastel sherbet-ice mountain: a banked switchback climb past giant ice-cream scoops, the summit by the ice castle, the first glider leap over a crevasse, a ski jump, a frozen lake full of sliding penguins and a rink with skaters | **Crystal Cave**, an icy tunnel with falling icicles |
| Magma Keep | laps · hard (1167 per lap) | King Mudlet's castle over a lava sea: the stomper hall inside the keep, boulders rolling across the rampart, fireballs leaping over a narrow lava bridge past a lava fall, fire bars, the **Tower Twist** (an anti-gravity hairpin around the great spire), lava geysers before the lava-pit jump and a fire-breathing King Mudlet statue | **Rainbow Bridge** arching over the lava lake |
| Mount Wobble | point-to-point, 3 sections · hardest (a 4.1 km run) | One run from the summit to the valley. **Summit Drop**: jump out of a cargo plane onto the ice shelf, sweepers, a snowball gully, a cliff ledge, an anti-gravity spiral with bumpers and falling icicles in the ice cave, then a glider leap over the crevasse. **Wobble Dam**: across the top of the dam, then an anti-gravity water chute that doubles back down the canyon at its foot past the spillway waterfalls, a fork through the pine woods (the Woodcutter Trail has moles and boost pads) and a log bridge. **Ski Run**: slalom gates, skiers and a moving ski lift, then the bobsleigh run (a narrow ice channel of steeply banked curves, from the wooden start house past cheering grandstands to the finish arch), moguls and a giant anti-gravity ski jump that launches the gliders through boost rings to the log-cabin finish | **Frozen Falls** beside the reservoir |
| Fable Fair | 3 different laps along one road · hard (a 3.6 km run) | A fairy-tale theme park in the clouds (original art and music, inspired by the fairy-tale forests and rides of Dutch parks), raced as one run in three laps that each have their own world, song and title card. **Lap 1, the Fairy-Tale Forest**: a dusk-lit enchanted wood of mossy trees, glowing toadstools and lantern posts; a gingerbread cottage beside a slalom of **candy pads** (a small boost each), a **talking tree** that chatters before it drops acorns on marked spots by the key, a **giant clog** the road runs through, the **sleeping castle** on its hill in the middle of the hairpin, and briar hedges across the chicanes that block half the road at a time. **Lap 2, the Desert Mirage**: a bazaar of striped stalls under a palace and a domed temple, then three rides: **Splash Canyon** (a river between sandstone cliffs, with water jets on the walls that gurgle for a second and then shove you sideways, all on one steady beat), the **Dune Dasher** rollercoaster (a wooden track on trestles whose hills and dips throw a fast kart into the air) and the **Flying Dutchman** (up the gangway and along a ghost ship's deck, off the bow and down a water chute into a pool with a huge splash). **Lap 3, the Dream Skyway**, the longest lap (about 1.6 km): a night flight through an elf realm, in the scenes of a dark ride (original elves, trolls, castles and music; the idea comes from the fairy-tale dark rides of Dutch parks). **Lantern Castles**: a bay of castles floating on islands under a sky of stars, ringed planets, constellations and shooting stars, with strings of paper lanterns across the road. Then a **castle gate hall** of banners, chandeliers and elf guards, into the **Elf Wood**: a glowing hedge-lined cobble path through giant dream trees, where elves dance in a ring round a glowing toadstool, toadstool houses light the way and **bouncy toadstools** knock you about. The **Moonflower Garden** has flower arches, a fountain and **falling stars** that hang high, tremble and drop on marked spots (they drop again on the **Star Stairs**, the climb up through the clouds). The **Star Tunnel** is a dome of nebulae and stars with gold boost rings; the anti-gravity **Stardust Spiral** winds round the sleeping Moon (in its nightcap) past star bumpers; a glider leap carries you over the **Milky Way** through more boost rings; after a castle courtyard comes **Troll Hollow**: trolls sit, sleep and wave by the road, one watches from a stone bridge over it, and more **pop out of their mounds** with a rumble (marked by a shaking mound first). The road then swoops down in an S to the Elf King's castle and the finish. Stardust pads (gold stars on violet) give a boost in every scene, and little moons roll across the home straight | **Rabbit Hole**, an earthen tunnel under the castle's hill (the key hangs by the talking tree) |
| Big Blue Dive | point-to-point, 4 sections · hardest (a 3.6 km run) | From a sunny beach down to the bottom of the sea and back up, in one run of four sections that each have their own look, song (one tune for the whole run: calypso, a faster sea shanty, a muffled underwater dream, then dark and tense) and title card. **Sunny Beach**: palms, beach huts, sandcastles, a lifeguard tower and a lighthouse; **crabs** scuttle sideways across the road, **soft sand** holds you back, the **dark wet sand** by the waterline boosts you and **beach balls** bounce across the volleyball court. A long pier ends in a ramp out over the sea. **Ocean Surface**: a buoy-lined lane on the open sea that rides the swell like a jet ski; **rolling waves** come through (hop off a crest for a trick boost), buoys and sea rocks stand in the lane, **dolphins** leap over it and **whirlpools** drag you towards their eye. A giant curling wave throws you into the dive: a splash, a rush of bubbles, and the light turns blue. **Coral Reef**: under water everything floats (hops hang, falls are slow); coral, anemones, sunbeams, **fish schools** that sweep across the road and hide it, **jellyfish** that bob up (drive under) and sink (they sting), **bubble columns** that lift you, and the first loop, through a hollow coral arch. **Deep Sea**: a glass tunnel with sharks, mantas and a whale outside; then the dark seabed, darker the deeper it goes, lit by glowing creatures and your own headlight: narrow **trenches** (fall in and you are set back a little), an **anglerfish** whose lure lights a false road off the edge, **octopus tentacles** that rear and wobble before they swipe, timed **steam vents**, a sunken **pirate ship** whose cannons fizz and then fire slow cannonballs across the deck, **electric eels** that light up half the floor before they jolt it, and a giant **double loop** through a whale's ribcage. Then the **Leviathan** wakes behind you (the camera glances back as it rises, and a meter shows how close its jaws are) and chases you to a current that shoots you up and out of the sea to the finish | One per section: **Sandcastle Keep** on the beach (a key on the wet sand among the crabs opens it), **Smugglers' Cave** behind a sea stack, the **Bubble Shelf** over a crack in the reef (only the bubbles can lift you up to it, and a second key waits up there), and **Kelp Crevice** in the deep, past a sunken treasure chest (that second key opens it) |

**Point-to-point runs.** Mount Wobble is raced once, top to bottom, through checkpoint arches
that split it into sections. The HUD and the phones count sections instead of laps, and every
section has its own song: when the human racer furthest down the mountain passes an arch, the
music changes on the next beat (no final-lap speed-up here). The race starts with the whole
field dropping out of a cargo plane on gliders.

**Big Blue Dive** is a point-to-point run in four sections (like Mount Wobble, the HUD counts
sections). Its look follows the water, not the sections: the sky, fog and light turn blue as
you go under (the music sinks under water with it), lighter blue in the glass tunnel and black in
the deep, where every kart switches on a headlight, and back to sunshine as you burst out at the
end. Its two **loops** carry a kart round upside down (the camera turns over with it), and they
hold a kart that lets go of the gas at half speed, so nobody hangs upside down.

**Courses whose laps differ.** Fable Fair is a point-to-point run like Mount Wobble (the lobby
card says "Point-to-point · 3 laps"): one continuous road from the start to a finish line far
away, split into three laps (`lapMode`: the HUD, the phones and the results say Lap 1/3, 2/3 and
3/3, and the results list each lap's time). Every lap is its own world: the land, scenery, road
surface, walls, lamps, sky, fog, light and falling motes change at the lap line (each camera
blends over a second, so a split screen can show two laps at once), each lap has its own song,
and a title card with the lap's name comes up as you cross the line.

**Course features.** Glide ramps unfold a glider that flies the same arc at any speed, so the
jump suits every engine class; steer it gently through the air. On glowing blue anti-gravity
road the wheels fold flat and bumping another kart (or a bumper) sends both of you off with a
**spin boost**. Golden **boost rings** hang over the big jumps. Water streams carry you along
like a conveyor, shallows slow you down, moguls throw fast karts into the air, corners are
banked, and some roads fork into two routes of similar length.

**Moving hazards**: wandering Mudlets, stompers, fire bars and snowmen, plus rolling snowballs,
boulders and little moons, sliding penguins, skiing critters, cows, moles that pop out of the
ground, water and lava geysers, leaping fireballs, anti-gravity bumpers, falling icicles, slalom
poles, Fable Fair's thorn hedges, water jets, talking tree, bouncy toadstools, falling
stars and the trolls that pop out of their mounds, and Big Blue Dive's crabs, beach balls, buoys,
dolphins, whirlpools, fish schools, jellyfish, octopus tentacles, steam vents, ship's cannons,
electric eels and the Leviathan. The sneaky ones give themselves away first (a
shaking mound, a bubbling geyser, a trembling icicle or star, a jet that gurgles for a second, a
tree that talks and marks where its acorns will land, a ring of foam where a dolphin will come
down, a tentacle that rears and wobbles, a fizzing fuse, a stripe of light along the floor before
an eel's jolt), and star power bowls the critters and snowballs over.

**The grid.** A race started from the lobby lines the humans up at the back, behind the bots,
like a Grand Prix. Go straight on from the results (**Race again** or **Next course**) and the
same bots come back and everyone lines up in the order they finished the last race: the winner
on pole, last place at the back. Anyone who joined in between starts behind them. **Restart**
lines the race up just as it was.

**Staff ghost.** Race alone with bots off and a translucent Staff Ghost drives the course at
full pace (it touches nothing and takes no place). Courses can set a staff time per engine
class; the results say whether you beat it (or the ghost).

**Keys and hidden routes.** A golden key floats somewhere risky on every course (over a jump,
at the edge of a lava bridge, out on the ice). Carry it into the locked gate and the door
sinks into the ground for a few seconds: a shortcut with coins, item boxes and boost pads.
Anyone right behind you can slip through too. Finding a route the first time adds 15 coins to
the finder's wallet, and bots hunt for keys as well.

**Racing.** Hop-drifts charge blue, orange and purple sparks for mini-turbos, rocket starts
(hit the gas as the **1** appears), trick boosts off ramps, boost pads, off-road and mud,
slippery ice, coins that raise your top speed (up to 10), kart-to-kart bumping by weight, a
cloud that fishes you back when you fall, wrong-way warnings, laps (or sections), positions
and a podium.

**Items** from rainbow **?** boxes, weighted by position so the back of the pack gets the good
stuff: mushroom, triple mushroom, banana, green shell (bounces off walls), red shell (homes in
on the racer ahead), clay bomb, star and coin pouch.

**Bots** follow their own racing lines, take the inside of bends, drift for mini-turbos, dodge
hazards (moving ones too, by predicting where they'll be), pick a side at forks, steer their
gliders through the rings, use items with a little cunning, take hidden routes when they have a
key, and rubber-band gently around the human racers.

**Split screen** for two to four people (side by side or stacked for two players), each with
their own camera, HUD, item slot and position, plus a shared minimap.

**Garage & store.** Eight racers (Pepper, Dumpling, Shelly, Sprout, Puff, Thornbun, Flapper,
King Mudlet), six kart bodies, four wheel sets and eleven paints (including shimmering Gold Leaf
and Rainbow).
Each part changes speed, acceleration, weight, handling, traction and mini-turbo; the stat bars
preview the difference before you buy. Every racer has a wallet of their own: the coins they
collect in a race plus a placing bonus go into it, and they buy parts from it for their own kart
(what one racer buys is theirs, not everyone's). Wallets are saved in the big screen's browser:
a phone gets its wallet back whenever it rejoins (it is kept by the phone's id), and a keyboard,
gamepad or touch racer keeps the wallet of the seat they joined with.

## Edit Panel

Press **Tab** (or the **Edit Panel** button). Every gameplay value is a slider that applies on the
next frame and is remembered in the browser: top speed, acceleration, steering, grip, off-road,
wall bounce and bumping; drift turn rate, spark times and mini-turbo strengths; boost, mushroom,
pad, trick and rocket-start boosts; gravity and ramp launch; the glider (gravity, sink, steering,
launch and landing dive), boost rings, anti-gravity spin boosts, water currents and how fast the
moving hazards move; ice grip; item box respawn, roulette, catch-up luck, shell speed and
homing, spin-out times, bomb blast, star power; bot pace, cornering, rubber-banding, item use,
aggression, key hunting and the staff ghost; the chase camera (including how far it leans on
banked roads, and boost speed lines); and the clay look itself (stop-motion rate, wobble, rim
shading, squash and stretch, grain, vignette, haze, particles, real-time shadows, glow, scenery
draw distance and render resolution, with automatic quality for slow screens: see **Smooth
racing**).

It also has feel presets (Drift King, 200cc Rush, Ice Rink, Moon Clay, Item Frenzy, Chill Bots),
a live readout (FPS, resolution, the automatic quality, each phone's link time, speed, surface,
drift charge, boost, place, lap or section, road position), playtest tools (give any item, hand out keys, open every gate, star power, max
coins, skip a lap (on a point-to-point run: skip to the next checkpoint), finish the race, +100
garage coins, unlock every part, autopilot), the health log (only in developer mode, a switch
at the bottom of the panel) and JSON copy/paste for sharing tweaks.

## Health log

The big screen keeps an eye on everything that can stop someone from finishing a race
(`js/monitor.js`) and logs it:

| Entry | What happened |
| --- | --- |
| `input-stall` | the big screen heard nothing from a phone for 1.5 s: the autopilot drives until it is back (`input-back`) |
| `disconnect` / `reconnect` | a phone dropped out mid-race, and came back |
| `phone-relink` | a phone got no answer to its pings and rebuilt its link |
| `stuck` | a kart was wedged for 8 s and the rescue cloud lifted it out |
| `race-timeout` | the race ended without everyone home (the finish window or the time cap) |
| `nan` | a kart's position went bad and it was put back on the road |
| `exception` / `phone-error` | a script error on the big screen or on a phone |
| `hitches` | the big screen stuttered (frames over 250 ms) a lot in one race |
| `race-start`, `race-end`, `race-quit`, `race-restart` | each race, with a summary: frame rate, the worst input gap per phone, who finished, and the problems |

Problems pop up on the big screen as a message. The log itself is only shown in **developer
mode**, a switch in the Edit Panel (below the playtest tools; off by default and remembered in
the browser). With it on, a **⚠** badge appears in the top bar and opens the log in the Edit
Panel (**Download log** saves it as JSON, **Clear log** empties it), and the results screen says
how many problems the race put into it. The log is kept either way, so it is complete when you
switch developer mode on, and the server's file (below) is not affected. Entries
about a kart carry a snapshot of it (position on the course, speed, controls, autopilot) and of
its phone's link (seconds since its last input, round trip, and what the controller last said
it was doing: seconds since the last touch, steering, buttons held, any menu open, data stuck in
its send queue), which tells a dead link from a phone nobody was touching from a kart that was
stuck. The last 400 entries are kept in the big screen's browser. With the party server running,
the problems and the summaries of races that had any (or ended early) are also appended to
`logs/health.jsonl` next to `server.js`, one JSON object per line (it rolls over to
`health.1.jsonl` at 5 MB; `LOG_DIR=/some/folder npm start` puts it elsewhere), and printed in
the server's terminal. The checks run four times a second over the human karts only, and the
log touches storage and the network only when something is logged, so it costs no frame rate.

## Project layout

```
index.html          big screen: menus, HUD canvas, touch pad, Edit Panel
pad.html            phone controller
server.js           zero-dependency static server + WebSocket room relay
js/served.js        "is the party server here?" flag (rewritten by server.js)
css/style.css       big-screen look (shared with Super Clay Isles)
css/pad.css         phone controller look (the handheld console)
vendor/             three.js r159, qrcode-generator, PeerJS (all MIT)
js/config.js        every tweakable parameter (drives the Edit Panel), presets, engine classes
js/parts.js         racers, karts, wheels, paints, stats and prices
js/tracks.js        the course format (documented), road styles and colour themes
js/courses/*.js     one file per course, pure data (also raced by the Node tests)
js/scenery/*.js     course-specific 3D landmark builders (Fable Fair has one per lap, plus its
                    road, wall, lamp and decor looks, its hazard models, and for the dream lap the
                    elves, trolls, castles, gate hall and star tunnel; Big Blue Dive has its
                    looks, the beach and sea, the reef and deep, and its sea creatures)
js/loop.js          loops: the rail a kart rides round upside down (pure)
js/track.js         turtle-built roads (circuits or point-to-point runs with sections), banking,
                    anti-gravity, branches and forks, zones, rings, spatial queries (pure)
js/kart.js          kart physics: grip, drifting, mini-turbos, air, gliders, anti-gravity,
                    currents, walls, falls (pure)
js/items.js         item boxes, shells, bananas, bombs, coins, keys, gates, boost rings, hazards (pure)
js/ai.js            bot drivers (pure)
js/race.js          grid (carried over from the last race's finish), countdown, laps or sections,
                    positions, bumping, rubber-banding, the cargo-plane intro, staff ghosts (pure)
js/haptics.js       what each phone's racer feels: jolts and the continuous rumble (pure)
js/clay3d.js        clay materials (boil, rim shading, fingerprints), lumpy geometry kit, and the
                    quality switch the frame-rate governor flips
js/world3d.js       builds a course in 3D: terrain, roads, walls, water and lava, scenery
js/sky3d.js         lights and sun shadows, sky, clouds and distant backdrops
js/kart3d.js        clay karts and drivers (gliders, hover wheels)
js/fx3d.js          particles, item boxes, coins, keys, shells, rings, hazards, rescue clouds
js/view.js          split-screen cameras and the race HUD, drawing between simulation steps, and
                    the warm-up that readies every shader and mesh before a race
js/scenes3d.js      the clay showroom behind the lobby, garage and podium
js/party.js         player slots, phones, every racer's wallet (coins and parts)
js/net.js           local WebSocket and online WebRTC transports
js/screens.js       menu screens
js/icons.js         2D clay icons (items, racers, parts) for the HUD and the phone
js/clay.js          2D claymation drawing toolkit (from Super Clay Isles)
js/audio.js         synthesized music (a song per world, one per Mount Wobble section, Fable
                    Fair lap and Big Blue Dive section, plus its chase: waltz bars, quarter-tone
                    notes, music-box, oud, ney, steel pan and other instrument voices, darbuka
                    drums, a low-pass for music heard under water), sound effects, engine hum,
                    glider wind and the cargo plane's drone
js/input.js         keyboard, gamepad and touch input, menu navigation
js/editpanel.js     Edit Panel
js/monitor.js       race health monitor: the input watchdog's log, stuck and bad-number checks,
                    notifications, the health log (browser and server)
js/main.js          app flow, race sounds and section music, the fixed-timestep loop, and the
                    frame-rate governor (automatic resolution and shadows)
js/pad.js           phone controller logic (the wheel's steering feel, input sent as it changes)
js/buzz.js          the phone's haptics engine (vibration patterns, iPhone taps)
tests/sim.js        headless race and mechanics tests (Node)
tests/load.js       loads the pure simulation scripts into Node
tests/e2e.mjs       the party flow in Chromium with emulated phones
tests/shots.mjs     screenshot harness for courses and menus
logs/               the party server's health log (created when needed, not in git)
```

Courses are written as turtle walks (`{ s: 80 }` straight, `{ r: 90, rad: 30 }` right turn,
with elevation, width, banking, anti-gravity, road style and wall flags), closed automatically
(or left open for a point-to-point run), and decorated with placements along them
(`{ seg: 7, t: 0.3, d: -4 }` = segment 7, 30% along, 4 units left of centre). `js/tracks.js`
documents every field.

## Tests

```sh
npm test             # both suites
npm run test:sim     # headless races on every course (Node only)
npm run test:e2e     # big screen + two phones in Chromium (needs Playwright)
```

- `tests/sim.js` (about a minute) loads the real track, kart, item, bot and race code in Node and
  runs full eight-bot races on every course: everyone must finish, nobody may get stuck or keep
  falling off, bots must drift and use items, a key must open each hidden route (and no
  keyless kart may pass a locked gate), and each ramp must clear its chasm. On the
  point-to-point run the sections must come in order, every bot must glide both chasms and
  fly through the rings, and some must take each side of the fork. Mechanics checks cover the
  glider, boost rings, anti-gravity spin boosts, currents, banking, the road-end barriers,
  moguls, rescue spots, the cargo-plane intro, the staff ghost and every hazard kind. Fable Fair
  gets its own: the coaster's crests must throw a kart up briefly and the Flying Dutchman's
  plunge must end in one big splash (at 100, 150 and 200cc, with nobody falling off), thorn
  hedges and acorn spots must leave room to drive through, a troll in its mound must reach
  further than a mole, a toadstool must bounce a kart like a bumper and a falling star must
  drop on a kart under it, the Dream Skyway must be the longest lap and the road must never
  come within 40 units of itself, the Rabbit Hole must meet the road level, bots must steer
  round hedges and on past the tunnel's mouth, no bot may be held up for long on any course,
  and every song must be well-formed (Desert Mirage must play the Puffball Circuit tune). Big Blue
  Dive gets its own too: every bot must drive round both loops, and a kart must be carried round
  each one upside down (even crawling in with the gas off) and out onto the road beyond; a hop
  must float about twice as long under water; the swell must lift and lower the ocean lane and a
  hop off a wave crest earn a trick boost; soft sand must slow a kart and wet sand boost it; the
  bubbles must carry a kart onto the Bubble Shelf, and the shelf must be quicker than the road;
  each sea hazard must hit a kart, with its warning long enough to read (a tentacle wobbles for
  over a second before it swipes, a fuse fizzes for over a second, an eel jolts only its half of
  the road and a hop clears it); a fall into a trench must set you back on the road behind; the
  Leviathan must never catch a kart at full throttle but catch one that stops; and the current
  must leap you out of the sea. Then the haptics: brake judder, quiet tarmac and ice against off-road, kerbs and planks, moguls, wall
  hits by impact, bumps on both phones, the revving engine, nearby stompers, and a vibration
  pattern on the phone for every jolt the big screen can send. And every race ends: the finish
  window after the first human is home, the time cap with nobody home, and the rescue cloud
  for a wedged kart (but not for one nobody is driving). The steering curve is checked too:
  it rises all the way, is gentler than the wheel everywhere short of full lock, and full lock
  stays full lock.
- `tests/e2e.mjs` starts the server, opens the big screen and two emulated phones, joins the
  room from the QR link, customises and buys parts, checks that nobody can start a race until
  every phone is ready (in the lobby and on the results screen), readies up, starts from the
  leader's phone,
  steers with phone input, checks split screen, finishes the race and checks the results, the
  coin bank, the garage and the Edit Panel. For smooth racing it checks that frames are drawn
  between two simulation steps (and the real state is back afterwards), that no shader is
  compiled after the race has started, that the frame-rate governor takes resolution first and
  shadows second, gives nothing back while somebody steers and leaves a 50 Hz screen alone,
  that a small drag of the wheel steers gently (more with the Direct feel), and that a slow
  drag reaches the big screen in small steps as the finger moves. Then it picks Mount Wobble from the leader's phone
  (all six courses listed, laps disabled), starts the run and checks the phone's HUD counts
  the sections and the music follows them. It does the same on Fable Fair, where the sections
  are laps: each has its own song and title card, and the last says FINAL LAP. On Big Blue Dive
  it follows all four sections the same way, drives the double loop (the camera must turn upside
  down with the kart) and wakes the Leviathan (a warning card, and the chase song cuts in). On the phone it also checks the Y button throws the
  item backwards, key presses click, a wall hit jolts and braking judders the vibration motor,
  and Haptics Off keeps it still. For when things go wrong it pauses from a phone that isn't
  the leader (every phone shows the pause menu, only the leader's has Restart and Quit) and
  carries on, restarts and quits from the leader's phone (Race again must line everyone up in
  the order they finished, and a restart just as the race did), stalls one phone's link without a
  word (the big screen must hand its kart to the autopilot, say so and log it, and the phone
  must rebuild its link and take the kart back), reconnects a phone while the results are up
  (same seat, its result again), and checks the health log: it stays hidden until developer
  mode is switched on (and hides again when it is switched off), then script errors from a
  phone and the big screen, race summaries, the ⚠ badge opening the log, the copy in the browser
  and the server's `logs/health.jsonl` (written to a scratch folder during the test).
- `tests/shots.mjs` photographs a course for eyeballing scenery, hazards and effects:

  ```sh
  node tests/shots.mjs --track mount --at 100,600,1200 --out /tmp/shots    # spots along the road
  node tests/shots.mjs --track meadow --at log:0.5 --gas --wait 2000        # a branch, driving
  node tests/shots.mjs --track mount --intro --out /tmp/shots               # the cargo-plane drop
  node tests/shots.mjs --title --lobby --out /tmp/shots                     # menus
  ```

  Other options: `--players 2..4` (split screen), `--bots 0`, `--d` (lateral offset),
  `--speed`, `--perf` (draw calls and triangles per shot), `--params '{"shadows":false}'`
  (Edit Panel values) and `--eval "js"` (run in the page once the race has started).
