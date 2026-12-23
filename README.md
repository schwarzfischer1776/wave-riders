# Wave Riders

**[Play Wave Riders in your browser](https://schwarzfischer1776.github.io/wave-riders/)** · [Start on High Seas](https://schwarzfischer1776.github.io/wave-riders/#high-seas)

Surf a curling wave on **Coast** or race a speedboat along a wall of water on **High Seas**. Wave Riders is an endless, single-player 3D game for keyboard and touch. Each track scores distance and rewards the line you take. Your best scores stay in your browser. If storage is blocked or full, new records last until you reload or close the page.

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

### Choose a look

Pick **Classic** or **Realistic** below the tracks, or press the up and down arrows on the title screen. The controls, rules and scoring are the same in both.

**Classic** is the painted sunset. **Realistic** draws the ride in daylight with a rendered sky, green cliffs, translucent water, and foam and spray that react to your board. On Coast it also breaks a different wave: a smooth wall about 10 m high at the default swell, with a lip that throws clear of the face. You ride the wave you see, so each look has its own personal best on Coast. High Seas keeps the same waves and the same record.

Both looks share your settings except for the chase camera, which each one remembers separately. You can also switch under **Coast settings → Visuals**. Mid-ride, that saves your score and starts a new ride.

Realistic needs a faster graphics chip. The first start takes a moment while the game prepares the scenery. If a ride can’t hold 60 frames a second, the game lowers the resolution. Safari in Low Power Mode never draws more than 30, so there it keeps the full resolution as long as it holds those. If your browser can’t run Realistic, the game goes back to Classic.

### Coast

**Coast** starts in the middle of the course with one heart by default. Choose three hearts or **100% health** under **Coast settings → Athlete** before you launch. Head right to find the first barrel or ride the swells closer to the beach. Choose **Start ride** or press **Enter** to get ready. The board glides slowly forward until you steer, press **Up** or **W**, jump, or tap the water. Distance, points, collisions and the barrel chase begin with your first input. **R** takes you back to the center for another glide.

Hold **Up** or **W** to tuck and follow the narrow turquoise strip for top speed. Start switching edges before each bend. The arrows beside **Fast line** point back to the strip when you drift away. The strip remains visible between barrels.

The lip curls over the fast line. Ride inside the barrel for extra points, but watch the whitewater chasing you from behind. **Break · 23 m behind** shows the gap to the foam. When **Tuck ↑** appears, accelerate to outrun the break or steer left into clear water. Foam slows the board and weakens the speed boost. If the break catches you, you wipe out and lose a heart or 20–40% health.

The beach is on your left. Long, curved swells travel toward it and taper at the ends, leaving room to cross to the next face. Skim past other surfers to extend a close-pass streak. A jump with enough clearance can save you from a collision.

### Coast settings

Choose **Settings** with Coast selected, press **G** while surfing, or open **Coast settings** from Pause. **G** also works during a wipeout and after the run ends. Choose **Save for next ride** to keep your result on screen, then press **R** to retry with the new settings.

Use **Athlete** for the rider, board and collisions, **Terrain** for the course and water, **Wave mix** for individual wave sizes, **Visuals** for replay recording and effects, and **Camera** to frame the action. With a tab selected, use the left and right arrows to switch tabs or **Home** and **End** to jump to the first and last. On a slider, the arrows make single-step adjustments.

Switch tabs freely while editing. **Apply settings** saves all five tabs in your browser. Mid-ride, **Apply & resume** continues your run. Your saved settings carry over when the game updates. To try the current defaults on all five tabs, choose **Reset defaults** and apply. Close the panel or press **Escape** to discard edits.

#### Athlete

| Setting | Default | Range | Effect |
| --- | --- | --- | --- |
| Max steering angle | 69° | 5–85° | Furthest you can steer on water to either side of straight ahead with Shift or Lean |
| Without Shift (water) | 41.3% | 0–100% | Share of the maximum water steering angle available without Shift. At 0% hold Shift to steer. At 100% both ranges are equal. |
| Steering response | 10% | 1–120% | How quickly the board rolls onto an edge and how strongly it turns under pressure |
| Squat turn boost | +17% | Off or +1–50% | Increases how quickly you switch edges on water as you squat. The slider sets the boost at full bend. |
| Shift boost | 200% | 0–200% | Scales the extra board lean when carving or setting the landing edge. At 0% both use the same lean. Air rotation has its own setting. |
| Drift | 132% | 0–150% | How long sideways momentum carries you when you release or countersteer |
| Top speed | 425 km/h | 60–540 km/h | Caps the surfer’s speed and scales acceleration toward the limit |
| Glide in turns | On | Off or on | Halves the speed loss from drag while steering on water without accelerating or braking. Turn it off for the original handling. |
| Charge jump | On | Off or on | Hold Space or Jump to squat. Release to push down against the water. Turn this off to restore the instant jump. |
| Tap height | 0.8 m | 0.05–0.8 m | Height of a quick hop on flat water |
| Full jump height | 2.1 m | 0.8–4 m | Height at full charge on flat water |
| Charge time | 0.3 s | 0.2–2 s | Time needed to reach full power. You can hold it until the right moment. |
| Early release | 180 ms | Off or 5–350 ms | How early you can release Space or Jump and still push off at touchdown. Choose 65 ms for the previous timing. |
| Max air rotation | 64° | 0–90° | How far the nose can turn to either side of the flight path when you hold Shift or Lean. |
| Without Shift (air) | 43% | 0–100% | Share of the maximum air rotation available without Shift. The two sliders are independent and both are called Without Lean on touchscreens. |
| Rotation speed | 120% | 10–300% | How quickly the board rotates and changes direction in the air |
| Squat air boost | +17% | Off or +1–50% | Speeds up the twist toward your chosen angle in flight. You can set this independently of the water boost. |
| Air steering | 600% | 0–600% | Scales the sideways force and extra aerodynamic drag from twisting the board. At 0% you can still set up a landing |
| Dive boost | 475% | 0–600% | Adds 0–6 g of downward acceleration while diving. The panel shows the total in m/s² |
| Rider + board mass | 200 kg | 35–200 kg | Heavier riders sit deeper and need more force to turn. Gravity in flight stays the same. |
| Bump absorption | 10% | 0–100% | Higher values let the rider bend their knees to absorb small bumps and stay in contact over minor crests |
| Squat damping | 70% | Off or 5–100% | Adds cushioning while holding Space or Jump. A deeper squat absorbs more of each bump and landing. |
| Body hits only | On | Off or on | Board grazes are harmless. Turn this off under **Collisions** to restore the original board clashes. See [Collisions on Coast](#collisions-on-coast). |
| Arm loss on contact | On | Off or on | An arm touching the other surfer’s board or body comes off, even below the shoulder limit. Arm-to-arm brushes keep their usual rules. |
| Shoulder limit | 30 g | 5–200 g | Local load each shoulder can withstand before separating |
| Hip limit | 72 g | 5–200 g | Local load each hip can withstand before separating |
| 100% health | Off | Off or on | Start with 100 health points. Harder hits take more. At zero the run ends. Changing modes after launch takes effect on the next ride. |
| Starting hearts | 1 | 1 or 3 | Available with 100% health off. One heart ends the run on the first wipeout. Choose three for extra lives. After launch, changes apply to your next ride. |

#### Terrain

| Setting | Default | Range | Effect |
| --- | --- | --- | --- |
| Course width | 176 m | 20–500 m | Sets the nominal width from beach edge to the moving face and widens the barrel |
| Along-course wavelength | 105 m | 40–200 m | Stretches the bends and barrel sections along the coast |
| Barrel speed | 10% | 0–100% | Sets the speed of the chasing foam as a percentage of your chosen top speed, in 5% steps. Set to 0% to turn off the chase |
| Other surfers | 105% | 0–200% | Sets traffic density. Choose 0% to clear the course immediately and practice solo |
| Mean crest spacing | 86 m | 8–300 m | Sets the average shoreward gap between large crests when their Wave count is 100% |
| Wave amplitude | 2.5 m | 0–10 m | Sets the base amplitude in 0.1 m steps. Scales the swells and barrel |
| Crest sharpness | 35% | 0–200% | Varies the shape of the swell and the curl from rounded to pointed |
| Surface roughness | 125% | 0–300% | Adjusts short chop independently of swell amplitude and crest spacing |
| Water pushback | 105% | 0–200% | Changes how strongly displaced water turns and slows the board. At 0% the rails lose their steering force |
| Board submersion | 90% | 0–600% | Scales additional compression in turns, troughs and landings. At 0% the board still banks and displaces water under its own weight |
| Simulated particles | 575% | 25–600% | Sets how many water particles interact with the board. The default is 3,312. Lower this setting if the game runs slowly |

For flat water, set **Wave amplitude** and **Surface roughness** to zero. At zero amplitude you can still add short ripples with roughness. Older saves with amplitudes above 10 m load at 10 m. The faces you encounter can vary in height as different swells overlap.

#### Wave mix

Select **Wave mix** or choose **Tune small, medium & large waves** under **Terrain**. The live preview shows each size in isolation, including the wave profile, approximate crest spacing and angle seen from above. The three size columns below show the defaults. **Reset this size** restores just that group.

| Setting | Small | Medium | Large | Range | Effect |
| --- | --- | --- | --- | --- | --- |
| Wave count | 140% | 100% | 110% | 0–250% | Higher counts bring the crests closer together. Set to 0% to turn this size off |
| Angle to shore | 32° | 3° | 3° | −60° to 60° | At 0° the fronts follow the coast. Positive angles slant toward the beach ahead. Negative angles reverse the slant |
| Face width | 110% | 50% | 70% | 25–175% | Changes how much of each gap the raised face occupies while keeping the crests in place |
| Wave height | 110% | 100% | 95% | 0–250% | Scales this size’s contribution to the combined swell |
| Crest length | 100% | 100% | 110% | 25–300% | Sets how far a ridge extends along the coast before fading |
| Travel speed | 100% | 100% | 90% | 0–300% | Changes how fast this set travels toward shore. Set to 0% to stop its motion |
| Peak sharpness | 100% | 100% | 105% | 0–200% | Adjusts this size’s crest shape relative to Crest sharpness on Terrain |

With **Mean crest spacing** set to 86 m, large waves at the default 110% count average about 78 m apart. Raise **Wave count** to 220% to halve that gap to about 39 m. Individual gaps still vary. To isolate the recurring barrel, turn off all three sizes and set roughness to zero while keeping amplitude at 2.5 m.

#### Visuals

Choose **Tune hit shot & slow motion** to adjust the timing and try a sample hit. Turn off both **Follow hit rider** and **Impact camera** to keep your usual view and speed. You can still record the strike for later. To change replay recording for High Seas, select Coast and open **Settings → Visuals** before switching tracks.

| Setting | Default | Range | Effect |
| --- | --- | --- | --- |
| Look | Classic | Classic or Realistic | [Choose a look](#choose-a-look) without returning to the title screen. |
| Wipeout replay | On | Off or on | Keep the latest impact for [replay](#replays) on either track. Turning this off clears the current clip. |
| Follow hit rider | On | Off or on | Briefly widen the chase view to show you and the other surfer together in slow motion. Takes priority over Impact camera. |
| Impact camera | On | Off or on | When Follow hit rider is off, slow the action briefly and pull back the chase camera. In first person you keep your own view. |
| Show jump meter | On | Off or on | Show the charge and water contact while you squat. Turn it off to judge depth from the rider’s stance. |
| Camera shake | On | Off or on | Adds a small vibration over chop and during hard carves. Turn it off to keep just the natural motion of the ride |
| Leg tremor | On | Off or on | Makes the knees shake under sustained load while both feet stay on the deck |
| Squat vibration | On | Off or on | Sends a small shudder through your body during a hard carve or landing while squatting. Turn Camera shake off to keep the first-person view steady while your hands and knee move. |
| Vibration strength | 220% | 0–300% | Adjusts movement in 5% steps. At 200%, your rider moves twice as far as at 100%. Steering and impact forces stay the same. |
| Vibration starts at | 1.9 g | 0–10 g | Sets the leg load where vibration begins, in 0.1 g steps. At a full squat it reaches the selected strength 3.3 g later, or 5.2 g at the default setting. Below 1 g you can feel it on flat water. |
| Cartoon gore | On | Off or on | Show stylized blood, limb separation and organs. Turn this off for intact falls and water spray, including when you revisit an existing clip. Damage stays the same either way. |
| Visible particles | 600% | 0–600% | Adjusts nose foam, spray, first-person droplets and spindrift independently of water physics. |
| POV face spray | 130% | 0–300% | Adjusts how much spray reaches your face in 5% steps. **Off** hides the mist and beads while keeping the spray around the board and the underwater view. |
| Droplet lifetime | Off | 0–5 s | Sets how long beads linger in first person, in 0.1 s steps. **Off** leaves the flying mist without drops sticking to your view. |

Set **Visible particles** to 0% to disable both face spray controls. Raise it again to restore your saved values. **Droplet lifetime** is also disabled while **POV face spray** is off.

#### Camera

Press **G** and choose **Camera**. **Chase** follows your board, **Hit shot** shows a collision with another surfer, **Replay** sets the opening angle for recorded impacts, and **POV** controls first-person transitions. Each view has its own reset button. These settings apply to Coast.

Under **Hit shot → Motion**, press **Play shot** to try the same landing with different settings. The speed readout follows the action as it slows and recovers. The example runs separately from your ride, score and recorded replay. **Framing** holds the angle, elevation, distance and zoom controls. Drag the still preview to orbit or scroll over it to zoom.

| Motion setting | Default | Range | Effect |
| --- | --- | --- | --- |
| Slow motion duration | 1.3 s | 0–2 s | Maximum time in slow motion. Choose 0 to keep the camera move at normal speed. |
| Playback speed | 80% | 10–100% | Speed at the slowest point of the shot. At 100% the ride stays at normal speed. |
| Ease in | 0.32 s | 0.06–0.5 s | Time to move from chase view into the hit shot. |
| Ease out | 0.42 s | 0.1–0.9 s | Time to return to chase or first person. |
| Camera movement | 100% | 0–100% | How far the camera automatically follows the other rider. At 0% your framing settings still apply. |

Speed returns to normal by the time the camera settles. If the riders separate quickly, the camera starts back sooner. A long camera move can finish at normal speed.

Under **POV**, try **Play hit** and **Play fall** before applying changes. Both switches start on.

- **Stay in POV on hits** keeps your eyes on the board and widens the view slightly when **Follow hit rider** is on. With this switch off, the view moves back to show both riders. **Zoom out time** sets how long the transition takes, from 0.12 to 0.64 seconds, with a default of 0.48 seconds.
- **Stay in POV on wipeouts** keeps the camera with your head through the plunge and recovery or results. Turn it off to see a wipeout from behind.
- **Head rotation on falls** controls how far the view turns with your head. At the default 100% a hard hit can turn the view completely upside down. Reduce it for gentler rolls or choose 0% for a steady horizon. The view settles as the head stops spinning. POV replay preserves the turns recorded during the fall.

The table gives the default followed by the available range. Chase and Hit shot angles are relative to the usual camera position. Adjust **Distance** to move the camera closer or farther away. **Zoom** changes how much of the scene fits in the frame. Extreme close-ups can pull back to keep the rider in view, and a passing wave can lift the camera.

| Control | Chase | Hit shot | Replay |
| --- | --- | --- | --- |
| Horizontal angle | 0° (−90° to 90°) | −1° (−90° to 90°) | 15° (−180° to 180°) |
| Elevation | −9° (−15° to 55°) | −9° (−15° to 55°) | 6° (−5° to 85°) |
| Distance | 114% (55–175%) | 127% (55–175%) | — |
| Zoom | 114% (65–160%) | 115% (65–160%) | 100% (65–160%) |

In Realistic the chase view starts at −7° elevation, 165% distance and 100% zoom, so the whole wave fits in the picture.

### Carving, flight and landing

Hold left or right to roll the board onto its inside edge, called the rail. The more rail you sink, the harder the water pushes back. Hold Shift (Lean on touchscreens) to dig in deeper and use the full steering range. The default water limit is 28.5° normally and 69° with Shift. Release Shift mid-turn to ease back into the normal range.

In **Athlete → Turning & speed**, set **Without Shift** to choose your normal share of the steering angle. Choose 100% to make the full steering range available without Shift. Yellow shows the normal range and violet shows the extra range with Shift. **Shift boost** controls how deeply the board leans into the water. **Board lean** shows the target roll (27.5° normally and 47° with Shift by default).

With **Glide in turns** on, release **Up** or **W** while steering to carry more speed across a face. Slopes, whitewater, braking, straight-line coasting and airborne steering still work as usual.

Hold **Space** or **Jump** while steering to change direction faster. The default boost is +8.5% halfway into a squat and +17% at full bend. The jump meter shows **Carve** on water and **Twist** in flight. Tune **Squat turn boost** under **Turning & speed** and **Squat air boost** under **In the air**. Both work with or without Shift and leave your maximum angles unchanged. Set either to **Off** to try the same turn without assistance.

You can catch air without pressing Jump. Approach a crest at speed and the board will leave the water as the face drops away. A fast diagonal carve across the swells gives you more lift than riding along them. Grip fades as the rails and fins leave the water. A level board clears flat water at about 20 cm. A low tail or tilted rail can stay in contact for longer.

Both a natural launch and a deliberate jump start at the board’s current depth. A sinking board carries downward motion into the launch. A rebounding board carries upward motion. The board must rise through the remaining water before airtime begins. If the water catches up first, you continue surfing without a landing bonus.

Steer in the air to twist your torso and point the nose toward your landing. By default, you can turn about 27.5° normally and 64° with **Shift** or **Lean**. Set **Without Shift** under **Athlete → In the air** to change the normal rotation range. For example, 50% with a 60° maximum gives you 30° normally and 60° with Shift. Release it to ease back, or steer the other way before touchdown. Your takeoff direction carries through the jump. The air angle is measured from your direction of travel, so even at the steering limit you can still twist the board. In first person the view compresses very large angles to keep the nose visible. Air resistance bends the flight path slightly, especially at high speed. As the fins and rail catch, water pressure turns you much harder. A hard landing pushes the deck deeper and throws a wider fan of spray.

For a clear comparison, set **Other surfers** to 0% and try the same turn at 85 kg and the default 200 kg. Increase **Board submersion** to exaggerate the dip under load. Press **C** for first person. The view goes underwater when the rider’s eyes cross the moving waterline.

Water runs along the edges of the board in thin streaks that break into the wake. Watch the lower rail throw more spray in a turn. When the front lifts clear, the spray there stops even if the fins are still skimming. You can see this in first person and replay. Set **Visuals → Visible particles** to 0% to hide the nose foam and spray.

In first person, build up speed and hold **Shift** or **Lean** as you carve hard across the wave. Higher speed, a deeper rail and greater g-force in the turn each send more spray toward your face. By default, mist flies past and the lens stays clear. Increase **Visuals → Droplet lifetime** to leave beads of water on the lens. **POV** replay uses the spray settings recorded during the ride.

A fresh press of **Up**, **W** or **Tuck** briefly loads the board. Time it just before a crest to absorb a small rise. Holding the button keeps your speed up, and the pressure fades as you settle into your crouch. Tap **Space** or **Jump** for a quick hop. Hold to squat, then release to launch. On flat water, a tap gives you about 0.8 m of lift and a full 0.3-second charge gives you 2.1 m.

Watch the rider’s hips and knees. They drop progressively as you hold Space, even in a full tuck, a hard turn or midair. On release, the legs extend and drive the board down. A quick tap reaches about 4.5 cm and a full squat reaches about 24.5 cm. The game samples nine points under the board, so a low rail can still push against the wave when the rest of the board is clear.

Hold Space or Jump through touchdown to cushion the landing, then release to spring back up. With **Athlete → Jump & board → Squat damping** at its default 70%, a full squat absorbs 45.5% of the landing jolt and adds 14 cm of leg travel over small dips. **Bump absorption** still works when you stand up. Releasing early spends the squat on the push, so you only get the extra cushioning if you hold through contact.

In first person, watch the front knee rise, the hands draw in and the board come closer. Keep holding Space through a successful strike or a board kick to stay crouched and keep charging. Release when you want to jump. A wipeout cancels the charge.

The optional meter shows **Jump** for full contact, **Skim** for partial lift and **Squat** when there’s no push available. At 10 cm above flat water, a full squat can deliver about half the usual upward impulse. If you’re falling fast, that might only slow your descent.

To **jump again on landing**, hold Space or Jump in the air and release as the board touches down. That squat can push off immediately, even after a short hop. Under **Athlete → Jump & board**, set **Early release** in 5 ms steps. At the default 180 ms, releasing a tenth of a second early still gives you the full available push. Releasing closer to the 180 ms limit gives less lift. A hard landing can absorb a weak push. Set the slider to **Off** to require contact before release.

In midair your back leg extends, the tail drops and the board slides back under your feet, then comes forward again. A longer hold makes the kick more visible. The animation lasts about 0.37 seconds and stays the same at every **Early release** setting. You only get lift when the board can push against water. A new press after landing still has the usual recovery time. Pausing cancels a held or unfinished push.

**Dive in midair** with a fresh press of **Up**, **W** or **Tuck**. If you held it over the crest, release and press again. The default 475% boost adds 4.75 g, bringing total downward acceleration to 56.41 m/s². At 600% the total is 68.67 m/s². Release to return to 9.81 m/s². Set boost to 0% to disable diving.

The **gauge** at the lower right shows the load the rider feels. Its dot moves toward the loaded side in turns. Free fall reads 0 g, and a default dive reads 4.75 g. The dial keeps tracking acceleration as you strike the water.

Watch the rail and your feet as you cut across a wave. A loaded turn or hard landing presses them deeper into the water. As the load eases, buoyancy lifts the board again. The sharper crests unload the board briefly and the troughs compress it. Whitewater takes away some of that grip. When you switch sides, the old edge has to come out of the water before the other one bites. Start the change early to catch the slide. Brake to shorten the glide.

### Collisions on Coast

**Body hits only** is on by default under **G → Athlete → Collisions**. During a pass, another surfer can knock you off if their board hits your body or your torsos collide. The game checks the raised nose, tail and tilted rails throughout the encounter. Your board can reach another surfer while you’re still more than a metre apart.

- **The boards graze.** You keep riding with no damage or interruption to a charged jump. A tail can still catch a shin a moment later.
- **You land on their board.** A downward strike with your board’s underside can kick their board out from under them. They tumble into the water intact. You feel the recoil and keep surfing.
- **A board clips an arm.** Both surfers keep riding, but the struck surfer loses the arm by default. A later hit in the same pass can still cause a wipeout.
- **Arm loss on contact** starts on for both riders. A hand, forearm or upper arm touching the other rider’s board, head, torso, hips or legs costs that arm. Turn it off to let the **Shoulder limit** decide whether a board strike takes an arm.
- **Your board catches the rider’s leg, torso or head.** The edge knocks the rider away. You stay on the board and feel the recoil. Its direction and strength depend on your relative motion, the angle of contact and how much mass takes the hit.
- **Their board catches you.** A cut through your leg, torso or head ends the run immediately, even at full health.
- **Your torsos collide.** You wipe out. A torso collision at **75 g or more** ends the run in either health mode.
- **Your arms touch.** Each shoulder takes its own load. A light brush lets both riders carry on. If the load exceeds the **Shoulder limit**, either or both riders can lose an arm and keep surfing.
- **You clear the rider.** A clean jump carries you past without a collision. Watch the tail as you land.

An arm injury alone costs no heart. In **100% health** mode, losing an arm normally costs 25–50 points. An isolated arm hit against a board or body always leaves you at least 1 HP. With **Cartoon gore** on, the injury produces a splash at the point of contact. Your injured shoulder keeps bleeding as you surf until you fully recover. The bleeding costs no additional health.

Turn **Body hits only** off to restore the original clashes. In that mode, even board-to-board contact can cause a wipeout and cost a heart or health points.

When your board knocks another surfer off, **Follow hit rider** briefly slows the action. In chase view, the camera pulls back to keep both riders in sight. In first person, the view widens slightly by default. Adjust the timing under **Camera → Hit shot** or the first-person transition under **Camera → POV**. If another board ends your ride, the on-screen message identifies the leg, torso or head hit.

During a fall the rider and board carry their momentum into the water. The impact panel shows the initial hit and the peak load at each shoulder and hip. Bars track current load against the selected limits. An × marks a separation. These are arcade values.

Your falling body and loose limbs can still hit another surfer. A graze nudges them aside. A hard hit can knock them off their board, even after the results appear. These collisions leave your score, hearts and health alone.

A fast water entry throws spray in the direction of travel and leaves a patch of foam on the moving wave. The effect also appears in replay and works with **Cartoon gore** off. **Visible particles** controls airborne spray. At 0% the foam remains. With **Cartoon gore** on, a joint that breaks on water entry also produces a splash of blood and a stain at the surface, even if the wave initially knocked you over without injury.

With **Cartoon gore** on, a hard impact stains the rider and board. Blood spreads through the water and lingers around the body on the results screen. After a fatal hit, the game keeps measuring the forces on the body. A hard landing or another collision can break more joints. Severe torso injuries can release a stylized heart, liver and intestines that tumble and float before sinking. Turn off **Cartoon gore** under **Visuals** to keep the rider intact and hide these effects.

By default the first wipeout ends the run. With three starting hearts, you recover automatically while you have hearts left. With **100% health**, the bar under the score shows how much you have left. A glancing fall costs 4–18 points and a direct clash costs 15–95. The damage carries over when you get back on the board. A fatal hit or reaching zero ends the run immediately. The results fade in 3.25 seconds after impact while the scene keeps moving. Press **R** to retry or **T** to return to track selection.

### High Seas

**High Seas** puts you at the wheel of a racing boat. The long, steep waves approach at an angle and taper at each end. Steer along the face and match its bend as you go. After 30 m the wall ride counter shows how far you have travelled along that wave. A jump or collision ends the count. Your longest wall ride appears on the results screen.

Hold the throttle down a falling face. Release as the sea lifts the bow toward a crest, then press again in the air to bring the boat down. Aim for a downslope to preserve momentum. You can earn extra points for a crest launch, airtime and clean landings. The nearby speedboats are traffic. The large cargo ships beyond the riding area show the scale of the swells.

High Seas always starts with three hearts. Each boat collision costs one heart and gives you a brief recovery period. Losing your last heart ends the run.

### Replays

On either track, press **V** after an impact, choose **Replay last impact** from Pause or select **Watch replay** on the results screen. You can review a board strike even if you stayed on your feet. The live ride stops while you watch. Press **V** or **Escape** to return to Pause or your results.

Playback starts just before the main impact and holds briefly there. A marker shows where the contact occurred. On Coast, the caption names the parts that met and shows the impact load. For a board kick, the reading is the load on the loose board. An arm injury shows the shoulder load. If the break caught you, the replay shows the wave hitting your legs. On High Seas, the marker estimates the midpoint between the hulls.

When a board graze leads to a hit, the same clip shows both moments. A separate turquoise marker identifies the harmless graze. Orange marks show later collisions and joint failures. Use **N** to cycle through events and **I** to return to the main impact.

| Replay action | Controls |
| --- | --- |
| Play or pause | **Space**, **P** or the play button |
| Inspect the main impact | **I** or **Impact** |
| Inspect the next graze, collision or joint failure | **N** or **Next event** |
| Step one recorded frame | Left or right arrow, or the frame buttons |
| Seek | Drag the timeline, or use **Home** and **End** to reach either end |
| Change speed | Choose ⅛×, ¼× (default), ½× or 1× |
| Change angle | Press **C** to cycle through **Side**, **Chase**, **Overhead**, **Reverse** and, on Coast, **POV** |
| Move the camera | Drag to orbit or look around in POV. Scroll to zoom. Select POV again to look straight ahead. |
| Hide or show the controls | Tap or click the scene, or press **H** |

The POV replay follows the player, even when the other rider falls. If you were in first person with the matching **Stay in POV** switch on, the replay opens in POV. Use a side or overhead angle to inspect a contact below your field of view.

The game keeps one sequence in memory. It includes up to 3.5 seconds before contact and 1.65 seconds afterward, extended to 3.5 seconds after a fatal Coast hit as the scene plays out. The same clip includes any later joint failures and collisions during that window. A final boat collision ends at contact. A new riding impact replaces the clip. Restarting, returning to track selection, reloading the page or turning off **Wipeout replay** clears it.

### Controls

| Action | Keyboard |
| --- | --- |
| Start ride | Enter |
| Steer | Left and right arrows or A and D |
| Full steering range on Coast / carve harder on High Seas | Shift while steering |
| Tuck or drive, press again in the air to dive | Up arrow or W |
| Brake | Down arrow or S |
| Jump on Coast | Tap Space to hop, or hold and release for a higher jump. Squat in the air and release on landing to rebound. |
| Jump on High Seas | Press Space |
| Switch first-person and chase view | C |
| Pause and resume | P or Escape |
| Replay the latest impact or leave replay | V |
| Restart or retry | R |
| Return to track selection | T |
| Change the look on the title screen | Up and down arrows |
| Controls | H |
| Coast settings | G |
| Sound | M |
| Full screen where supported | F |

On touchscreens use the left pad for steering and the right pad for lean, brake, jump and throttle. The camera, pause and sound controls sit at the top. On a keyboard, use the left and right arrows to change tracks before starting. During a ride, use Tab to focus a toolbar button and Enter to activate it. Space still jumps. Press H from Pause to review the controls, then Escape to return to Pause.

## Tests

Run the simulation, replay and personal best tests from the project root with Node.js 22.12 or later.

```sh
node test.mjs
```

## Where to tune the game

- `dist/settings.js` defines Coast ranges, defaults and wave parameters. `dist/preview.js` draws the Wave mix preview using the same crest profile as the game.
- `dist/contact.js` checks the swept board and rider against other surfers and estimates the location, direction and magnitude of an impact.
- `dist/arm.js` resolves the other surfer’s shoulder injury and updates their visible arms. `dist/bleeding.js` uses recorded shoulder positions to draw the continuing spray in live play and replay.
- `dist/ragdoll.js` advances the board and eleven body segments at 240 Hz. It resolves impulses against the selected joint limits and simulates gravity, drag and buoyancy. On a board strike, the falling surfer and the player exchange momentum over the same 75 ms contact interval. `dist/breakaway.js` and `dist/impact.js` draw the fall, droplets and splashes.
- `dist/water.js` defines swells, the moving barrel, the fast line, foam and offshore wave height. Pure scalar functions here are also used to build the GLSL surface. Keep their names and floating-point literals intact.
- `dist/parcels.js` simulates the local water under the board and returns the reaction from each contact.
- `dist/ride.js` integrates the resulting acceleration, speed and immersion, samples the water, handles jumps and landings, spawns traffic and scores near misses. Positions are in meters and speeds in meters per second.
- `dist/ocean.js` draws the water, folding lip, whitecaps and sky. `dist/render.js` handles cameras, scene lighting, adaptive pixel density, wakes and spray. `dist/bow.js` samples the forward hull and draws the split foam and droplets in chase, POV and replay. `dist/splash.js` draws water entries from the same time-stamped events during a ride and in replay.
- `dist/models.js`, `dist/pov.js` and `dist/scenery.js` build the riders, vehicles, cockpit, coastline, birds and ships.
- `dist/tumble.js` tracks head rotation during a fall. The simulation samples it for both live POV and replay.
- `dist/lens.js` draws face spray, lingering droplets and the wash at the waterline in first person and POV replay.
- `dist/replay.js` keeps a short history of the ride and reconstructs the recorded scene without advancing the live simulation. `dist/review.js` handles playback, frame stepping and camera controls.
- `dist/follow.js` controls the slow-motion camera after a strike. `dist/stains.js` draws blood on the moving rider and board. `dist/organs.js` builds the small meshes released by torso injuries.
- `dist/hd.js` builds the Realistic look and draws its frame. `dist/hd-common.js` holds the light, haze and shader functions that all its parts share. `dist/hd-post.js` exposes and grades the finished picture. Start with its `tune` values for brightness, bloom, contrast and motion blur.
- `dist/hd-ocean.js` draws the sea and the thrown lip as one surface. `dist/hd-fluid.js` simulates the foam and small waves on it, `dist/hd-breaker.js` renders the white water where the lip lands, and `dist/hd-spray.js` moves the drops and mist.
- `dist/hd-land.js` erodes the cliffs. `dist/hd-terrain.js`, `dist/hd-shore.js`, `dist/hd-forest.js` and `dist/hd-life.js` draw the coast, surf line, trees, gulls and ships. `dist/hd-sky.js` renders the clouds and the light they cast.
- `dist/hd-craft.js` draws realistic surfers and boats over the poses of the Classic models. `dist/hd-figure.js`, `dist/hd-gear.js`, `dist/hd-boat.js` and `dist/hd-props.js` hold their shapes, `dist/hd-skin.js` and `dist/hd-gore.js` their surfaces. `dist/hd-sculpt.js` has the tools that model bodies and folds of cloth. `dist/hd-fleet.js` draws the boats and the helm on High Seas, and `dist/hd-leash.js` moves the leash.
- `dist/main.js` handles input, preferences and menus. `dist/pace.js` keeps Realistic at an even frame rate on fast screens. `dist/records.js` stores personal bests for each track. `dist/sound.js` synthesizes the surf, wind, engine and cues in Web Audio.

Coast models the swell as a continuous surface. A patch of water particles moves through the board’s path. The default 575% setting uses 3,312 particles, compared with 576 at 100%. Increasing resolution divides the same area among more particles so the total water mass stays consistent. Nine samples under the hull and one at each of the three fin tips track the moving water. The banked underside and fins displace particles where they still touch. The opposite impulse turns the board, slows it and helps support its weight. The combined mass of the rider and board defaults to 200 kg. It affects draft, inertia, and the response to landing. A damped buoyancy model brings the board back up after a carve. The bright flecks of foam follow the disturbed particles. Airborne spray is a separate visual effect. The takeoff calculation samples the moving water ahead of and behind the board. When following the wave would require the surface to pull the rider down, the board carries its approach velocity into free flight under gravity. The board can yaw relative to that velocity. Aerodynamic drag depends on the square of the speed and how far the board has turned. The game softens very steep launches at arcade speeds and rounds the course boundaries. These approximations keep the interaction local and fast. Local records are specific to the browser and the page origin, so the standalone edition and hosted edition can have different scores.

Realistic changes the shape of the Coast wave, and the board rides that shape. The wave isn’t solved as a fluid. Its profile is fixed and moves down the course, and the lip follows the path of a free fall. Around you, the foam and small waves on its surface are simulated on the graphics chip. Drops fall with gravity and air drag, and light is absorbed along its way through the wave. The cliffs come from an erosion model that runs once when the look loads. The clouds and the shore break follow fixed patterns, and the coast repeats every 4 km.

## License and credits

Wave Riders is available under the [MIT License](LICENSE). The controls draw inspiration from [Fall Line](https://schwarzfischer1776.github.io/play-fall-line/). [ART.md](ART.md) documents the title illustrations and lettering.

Bundled third-party files retain their own licenses.

- Three.js r160 uses the [MIT License](dist/three-LICENSE.txt).
- Anton, Inter and JetBrains Mono use the [SIL Open Font License 1.1](dist/fonts-LICENSE.txt).
