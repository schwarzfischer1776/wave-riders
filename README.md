# Wave Riders

**[Play Wave Riders in your browser](https://schwarzfischer1776.github.io/wave-riders/)** · [Start on High Seas](https://schwarzfischer1776.github.io/wave-riders/#high-seas)

Surf a curling wave on **Coast** or race a speedboat along a wall of water on **High Seas**. Wave Riders is an endless, single-player 3D game for keyboard and touch. Each track scores distance and rewards the line you take. Your best scores stay in your browser.

![A rider gliding down the middle of Coast with a breaking wave to the right](docs/coast.jpg)

## Play locally

Run the commands below from the project root. You need a browser with WebGL enabled. The game includes all its assets and runs offline without a package install.

### Standalone file

With Node.js 22.12 or later, build a single HTML file and open it in Google Chrome on macOS.

```sh
node offline.mjs "Wave Riders.html"
open -a 'Google Chrome' 'Wave Riders.html'
```

On other platforms, open **Wave Riders.html** directly in Chrome. You can copy that file to another computer. It includes the game, artwork, fonts and license notices.

### Local development server

To play the source files directly, serve `dist` with Python 3.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Visit [the local game](http://127.0.0.1:8080/) or [open High Seas directly](http://127.0.0.1:8080/#high-seas). On macOS you can also launch Chrome from a second terminal.

```sh
open -a 'Google Chrome' 'http://127.0.0.1:8080/'
```

Refresh the page after editing a source file. Press **Ctrl+C** in the server terminal to stop it.

## How to play

### Coast

**Coast** starts in the middle of the course with one heart. Head right to find the first barrel or ride the swells closer to the beach. Choose **Start ride** or press **Enter** to get ready. The board glides slowly forward until you steer, press **Up** or **W**, jump, or tap the water. Distance, points, collisions and the barrel chase begin with your first input. **R** takes you back to the center for another glide. You can choose three hearts in **Coast settings**.

Hold **Up** or **W** to tuck and follow the narrow turquoise strip for top speed. Start switching edges before each bend. The arrows beside **Fast line** point back to the strip when you drift away. The strip remains visible between barrels.

The lip curls over the fast line. Ride inside the barrel for extra points, but watch the whitewater chasing you from behind. **Break · 23 m behind** shows the gap to the foam. When **Tuck ↑** appears, accelerate to outrun the break or steer left into clear water. Foam slows the board and weakens the speed boost. If the break catches you, you wipe out and lose a heart.

The beach is on your left. Long, curved swells travel toward it and taper at the ends, leaving room to cross to the next face. Skim past other surfers to extend a close-pass streak. A jump with enough clearance can save you from a collision.

### Coast settings

Choose **Settings** with Coast selected, press **G** while surfing, or open **Coast settings** from Pause. **G** also works during a wipeout and after you lose your last heart. Choose **Save for next ride** to keep your result on screen, then press **R** to retry with the new settings. **Ride** controls the board, course and overall sea conditions. **Wave mix** lets you tune small, medium and large waves separately.

Switch tabs freely while editing. **Apply settings** saves both tabs in your browser. Mid-ride, **Apply & resume** continues your run. **Reset defaults** restores both tabs before you apply. Close the panel to discard edits. With a tab selected, use the left and right arrows to switch tabs. On a slider, the same keys make single-step adjustments.

#### Ride

| Setting | Default | Range | Effect |
| --- | --- | --- | --- |
| Max steering angle | 35° | 5–85° | Furthest you can turn to either side of straight ahead |
| Steering response | 20% | 1–120% | How quickly the board rolls onto an edge and how strongly it turns under pressure |
| Drift | 95% | 0–150% | How long sideways momentum carries you when you release or countersteer |
| Top speed | 300 km/h | 60–540 km/h | Caps the surfer’s speed and scales acceleration toward the limit |
| Rider + board mass | 85 kg | 35–200 kg | Heavier riders sit deeper and need more force to turn. Gravity in flight stays the same. |
| Other surfers | 100% | 0–200% | Sets traffic density. Choose 0% to clear the course immediately and practice solo |
| Starting hearts | 1 | 1 or 3 | Changing this during a ride also sets your current heart count |
| Course width | 56 m | 20–500 m | Sets the nominal width from beach edge to the moving face and widens the barrel |
| Along-course wavelength | 105 m | 40–200 m | Stretches the bends and barrel sections along the coast |
| Mean crest spacing | 36 m | 8–300 m | Sets the average shoreward gap between large crests at the default wave count |
| Wave amplitude | 2.5 m | 0–10 m | Sets the base amplitude in 0.1 m steps. Scales the swells and barrel |
| Crest sharpness | 100% | 0–200% | Varies the shape of the swell and the curl from rounded to pointed |
| Surface roughness | 100% | 0–300% | Adjusts short chop independently of swell amplitude and crest spacing |
| Barrel speed | 50% | 0–100% | Sets the speed of the chasing foam as a percentage of your chosen top speed, in 5% steps. Set to 0% to turn off the chase |
| Water pushback | 100% | 0–200% | Changes how strongly displaced water turns and slows the board. At 0% the rails lose their steering force |
| Board submersion | 100% | 0–600% | Scales additional compression in turns, troughs and landings. At 0% the board still banks and displaces water under its own weight |
| Bump absorption | 45% | 0–100% | Higher values let the rider bend their knees to absorb small bumps and stay in contact over minor crests |
| Simulated particles | 100% | 25–600% | Adjusts the number of water particles that interact with the board from 144 to 3,456 |
| Visible particles | 100% | 0–600% | Adjusts spray, including droplets in first person, and spindrift independently of water physics |
| Camera shake | On | Off or on | Adds a small vibration over chop and during hard carves. Turn it off to keep just the natural motion of the ride |
| Leg tremor | On | Off or on | Makes the knees shake under sustained load while both feet stay on the deck |
| Max air rotation | 35° | 0–90° | Limits how far the nose can turn to either side of the flight path. Hold Shift or Lean for the full range |
| Rotation speed | 100% | 10–300% | How quickly the board rotates and changes direction in the air |
| Air steering | 100% | 0–600% | Scales the sideways force and extra aerodynamic drag from twisting the board. At 0% you can still set up a landing |
| Dive boost | 100% | 0–600% | Adds 0–6 g of downward acceleration while diving. The panel shows the total in m/s² |
| Shoulder limit | 56 g | 5–200 g | Local load each shoulder can withstand before separating |
| Hip limit | 72 g | 5–200 g | Local load each hip can withstand before separating |

For flat water, set **Wave amplitude** and **Surface roughness** to zero. At zero amplitude you can still add short ripples with roughness. Older saves with amplitudes above 10 m load at 10 m. The faces you encounter can vary in height as different swells overlap.

#### Wave mix

Select **Wave mix** or **Tune small, medium & large waves**. The live preview shows each size in isolation, including the wave profile, approximate crest spacing and angle seen from above. Each size has seven controls. **Reset this size** restores just that group.

| Setting | Default | Range | Effect |
| --- | --- | --- | --- |
| Wave count | 100% | 0–250% | Higher counts bring the crests closer together. Set to 0% to turn this size off |
| Angle to shore | 9° | −60° to 60° | At 0° the fronts follow the coast. Positive angles slant toward the beach ahead. Negative angles reverse the slant |
| Face width | 100% | 25–175% | Changes how much of each gap the raised face occupies while keeping the crests in place |
| Wave height | 100% | 0–250% | Scales this size’s contribution to the combined swell |
| Crest length | 100% | 25–300% | Sets how far a ridge extends along the coast before fading |
| Travel speed | 100% | 0–300% | Changes how fast this set travels toward shore. Set to 0% to stop its motion |
| Peak sharpness | 100% | 0–200% | Adjusts this size’s crest shape relative to the overall sharpness on Ride |

Try doubling **Wave count** for large waves. At the default 36 m spacing, their average gap falls to about 18 m. Individual gaps still vary. To isolate the recurring barrel, turn off all three sizes and set roughness to zero while keeping amplitude at 2.5 m.

### Carving, flight and landing

Hold left or right to roll the board onto its inside edge, called the rail. The more rail you sink, the harder the water pushes back. Hold Shift (Lean on touchscreens) to dig in deeper and carve a tighter arc at the cost of speed. Both turns reach the same maximum angle.

You can catch air without pressing Jump. Approach a crest at speed and the board will leave the water as the face drops away. A fast diagonal carve across the swells gives you more lift than riding along them. Grip fades as the rails and fins leave the water. A level board clears flat water at about 20 cm. A low tail or tilted rail can stay in contact for longer.

Both a natural launch and a deliberate jump start at the board’s current depth. A sinking board carries downward motion into the launch. A rebounding board carries upward motion. The board must rise through the remaining water before airtime begins. If the water catches up first, you continue surfing without a landing bonus.

Steer in the air to twist your torso and point the nose toward your landing. Hold **Shift** for a deeper lean and a bigger twist. You can reverse the twist before touchdown. The air angle is measured from your direction of travel, so even at the steering limit you can still twist the board. In first person the view compresses very large angles to keep the nose visible. Air resistance bends the flight path slightly, especially at high speed. As the fins and rail catch, water pressure turns you much harder. A hard landing pushes the deck deeper and throws a wider fan of spray.

For a clear comparison, set **Other surfers** to 0% and try the same turn at 85 kg and 150 kg. Increase **Board submersion** to exaggerate the dip under load. Press **C** for first person. The view goes underwater when the rider’s eyes cross the moving waterline. **Visible particles** controls how much spray reaches the view. Reduce it first if the frame rate drops.

A fresh press of **Up**, **W** or **Tuck** briefly loads the board. Time it just before a crest to absorb a small rise. Holding the button keeps your speed up, and the pressure fades as you settle into your crouch. **Space** or **Jump** still lets you hop deliberately.

**Dive in midair** with a fresh press of **Up**, **W** or **Tuck**. If you held it over the crest, release and press again. At the default 100% boost, holding the button doubles downward acceleration to 19.62 m/s². At 600% the total is 68.67 m/s². Release to return to 9.81 m/s². Set boost to 0% to disable diving.

The **gauge** at the lower right shows the load the rider feels. Its dot moves toward the loaded side in turns. Free fall reads 0 g, and a default dive reads 1 g. The dial keeps tracking acceleration as you strike the water.

Watch the rail and your feet as you cut across a wave. A loaded turn or hard landing presses them deeper into the water. As the load eases, buoyancy lifts the board again. The sharper crests unload the board briefly and the troughs compress it. Whitewater takes away some of that grip. When you switch sides, the old edge has to come out of the water before the other one bites. Start the change early to catch the slide. Brake to shorten the glide.

### Collisions on Coast

What touches first determines the outcome.

- If your board strikes another surfer’s body first, the cut is confined to the part it hits. You keep riding. A board-to-board clash follows the usual collision rules and can knock you off.
- A glancing hit can send you tumbling. You lose speed and your close-pass streak but keep your hearts. A direct hit normally costs one heart.
- If an isolated arm impact breaks a shoulder joint, you can keep riding without that arm until the next full respawn. A body-first impact of **75 g or more** ends the run regardless of remaining hearts.

During a fall the rider and board carry their momentum into the water. The impact panel shows the initial hit and the peak load at each shoulder and hip. Bars track current load against the selected limits. An × marks a separation. These are arcade values. Stylized blood appears only where a separation occurs and lingers longer in the water after a fatal hit.

With hearts left, you recover automatically in your chosen view. At zero hearts the results fade in 3.25 seconds after impact while the scene keeps moving. Press **R** to retry or **T** to return to track selection.

### High Seas

**High Seas** puts you at the wheel of a racing boat. The long, steep waves approach at an angle and taper at each end. Steer along the face and match its bend as you go. After 30 m the wall ride counter shows how far you have travelled along that wave. A jump or collision ends the count. Your longest wall ride appears on the results screen.

Hold the throttle down a falling face. Release as the sea lifts the bow toward a crest, then press again in the air to bring the boat down. Aim for a downslope to preserve momentum. You can earn extra points for a crest launch, airtime and clean landings. The nearby speedboats are traffic. The large cargo ships beyond the riding area show the scale of the swells.

High Seas always starts with three hearts. Each boat collision costs one heart and gives you a brief recovery period. Losing your last heart ends the run.

### Controls

| Action | Keyboard |
| --- | --- |
| Start ride | Enter |
| Steer | Left and right arrows or A and D |
| Lean deeper on Coast / carve harder on High Seas | Shift while steering |
| Tuck or drive, press again in the air to dive | Up arrow or W |
| Brake | Down arrow or S |
| Jump | Space |
| Switch first-person and chase view | C |
| Pause and resume | P or Escape |
| Restart or retry | R |
| Return to track selection | T |
| Controls | H |
| Coast settings | G |
| Sound | M |
| Full screen where supported | F |

On touchscreens use the left pad for steering and the right pad for lean, brake, jump and throttle. The camera, pause and sound controls sit at the top. On a keyboard, use the left and right arrows to change tracks before starting.

## Tests

Run the simulation tests from the project root with Node.js 22.12 or later.

```sh
node test.mjs
```

## Where to tune the game

- `dist/settings.js` defines Coast ranges, defaults and wave parameters. `dist/preview.js` draws the Wave mix preview using the same crest profile as the game.
- `dist/contact.js` checks the swept board and rider against other surfers and estimates the location, direction and magnitude of an impact.
- `dist/ragdoll.js` advances the board and eleven body segments at 240 Hz. It resolves impulses against the selected joint limits and simulates gravity, drag and buoyancy. `dist/breakaway.js` and `dist/impact.js` draw the fall, droplets and splashes.
- `dist/water.js` defines swells, the moving barrel, the fast line, foam and offshore wave height. Pure scalar functions here are also used to build the GLSL surface. Keep their names and floating-point literals intact.
- `dist/parcels.js` simulates the local water under the board and returns the reaction from each contact.
- `dist/ride.js` integrates the resulting acceleration, speed and immersion, samples the water, handles jumps and landings, spawns traffic and scores near misses. Positions are in meters and speeds in meters per second.
- `dist/ocean.js` draws the water, folding lip, whitecaps and sky. `dist/render.js` handles cameras, scene lighting, adaptive pixel density, wakes and spray.
- `dist/models.js`, `dist/pov.js` and `dist/scenery.js` build the riders, vehicles, cockpit, coastline, birds and ships.
- `dist/lens.js` adds the wash, droplets and bubbles at the first-person waterline.
- `dist/main.js` handles input, persistence and menus. `dist/sound.js` synthesizes the surf, wind, engine and cues in Web Audio.

Coast models the swell as a continuous surface. A patch of 576 water particles at 100% moves through the board’s path. Increasing resolution divides the same area among more particles so the total water mass stays consistent. Nine samples under the hull and one at each of the three fin tips track the moving water. The banked underside and fins displace particles where they still touch. The opposite impulse turns the board, slows it and helps support its weight. The combined mass of the rider and board defaults to 85 kg. It affects draft, inertia, and the response to landing. A damped buoyancy model brings the board back up after a carve. The bright flecks of foam follow the disturbed particles. Airborne spray is a separate visual effect. The takeoff calculation samples the moving water ahead of and behind the board. When following the wave would require the surface to pull the rider down, the board carries its approach velocity into free flight under gravity. The board can yaw relative to that velocity. Aerodynamic drag depends on the square of the speed and how far the board has turned. The game softens very steep launches at arcade speeds and rounds the course boundaries. These approximations keep the interaction local and fast. Local records are specific to the browser and the page origin, so the standalone edition and hosted edition can have different scores.

## License and credits

Wave Riders is available under the [MIT License](LICENSE). The controls draw inspiration from [Fall Line](https://schwarzfischer1776.github.io/play-fall-line/). [ART.md](ART.md) documents the title illustrations and lettering.

Bundled third-party files retain their own licenses.

- Three.js r160 uses the [MIT License](dist/three-LICENSE.txt).
- Anton, Inter and JetBrains Mono use the [SIL Open Font License 1.1](dist/fonts-LICENSE.txt).
