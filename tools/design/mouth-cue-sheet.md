# SHIFTER: mouth sound effects recording cue sheet

## How to record

**Files and naming**
- Save each take as `public/audio/kid/<name>.m4a`. For extra takes use `<name>_2.m4a` and `<name>_3.m4a`. The game picks one at random each time.
- Add every file to the `"kid"` list in `public/audio/manifest.json`, with the `.m4a` on the end (`"vroom.m4a", "vroom_2.m4a"`). An entry without an extension loads as `.mp3`.
- **Record at your natural pitch.** Every kid `.m4a` is pitched up 30% when it loads, with the length kept the same. That is what makes you sound like a kid. Tiny voices (eep, bwip) come out even squeakier, so don't strain for them.
- The game trims the silence and sets every volume itself, because it normalises each take. Perform with the energy the moment needs, but a whisper and a shout end up at the same loudness. Make whispers *sound* whispery.
- **Loops** (Length says *loop*): the game only ever uses the first take, so record one. Keep it steady with no build-up and no tail, and cut it at the end of a cycle so it loops without a bump.
- **Ordered takes** (`ding`, `countdown`, `lap`): the game plays these in a fixed order. Record them in the order shown and list them in the manifest in that order.
- **Short is good.** Toys share "one mouth", and a line holds it for up to 0.7 s. A take that runs long can block the next line, which then plays the robot synth instead. Try to hit the lengths in the table.
- To check a take's length, run the dev server, then `node tools/probe-audio.mjs audio/kid/<name>.m4a`.

**Mic and room**
- A phone voice memo or a USB mic is fine. Mono, 44.1 or 48 kHz, AAC `.m4a`.
- Keep the mic close, about a hand's width (10-15 cm), and a little off to one side so P, B and "pchoo" don't thump. A sock over the mic also works.
- Use a dead room: a wardrobe full of clothes, or under a duvet. Turn off fans, the fridge and the heater.
- Leave about half a second of silence before and after each take. Record one cue per file and trim tight: cut breaths, lip smacks and chair creaks that aren't part of the sound.
- No reverb, EQ or effects. For the big ones (KA-BOOM, RAWR, STRIIIKE), lean back from the mic instead of holding back, and don't clip.

**Session plan (record by voice type so your mouth stays warmed up)**
1. **Machines and motors**, about 20 min: lip trills, growls and whines. Warm up with a long "brrrrm".
2. **Sand, water and stuff**, about 25 min: cheek pops, tongue clicks, hisses and splashes. Keep water nearby, because pops and clicks need a wet mouth.
3. **Toy actions**, about 25 min: swoops, whistles, boings and booms.
4. **Character voices**, about 40 min. It's fine to jump around and do one character at a time (all the aliens, then Rexy, then the pirates and so on). The "Where it plays" column says who. Save the big shouts for last.
5. **Reactions and rewards**, about 20 min, in your own happy kid voice.

Record one more take than the table asks for and keep the best. Tick each ☐ as you go, and update the manifest at the end of each section.

**Status key (in the File name cell)**
- No mark: already hooked up. Record it, add it to the manifest, and it plays.
- ⚙: needs a small code hook before it plays (today it's synth or silent). Record it anyway and it will be ready when the hook lands.

## Short on time? Start here

These 19 are already hooked up: record one, add it to the manifest, and it plays in the game today (they're the toys' lines, marked without ⚙ in the tables below). About 20 minutes all told:

`roar` · `arrr` · `eep` · `boing` · `pchoo` · `kaboom` · `chomp` · `timber` · `beepboop` · `neeow` · `wooo` · `strike` · `shh` · `byee` · `hmm` · `hothot` · `lava` · `tide` · `bugle`

Everything marked ⚙ needs a little code hook first. Record those whenever you like; they'll start playing once the hooks are in.

---


## 1. Machines and motors
*Lip trills, growls, hydraulic whines. Your dozer and digger, plus every toy motor.*

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | ⚙ `vroom.m4a` | "vrrrrrOOM!": rev up from low and rumbly, then kick it on the OOM. Eager. | Your dozer or digger setting off from standstill (every scene, Free Play) | 0.6 s | 3 |
| ☐ | ⚙ `bite.m4a` | "chk!" / "hngh!": a tiny determined grunt-click, gritty | Dozer blade drops to cut (Space / left mouse) | 0.25 s | 2 |
| ☐ | ⚙ `scoop.m4a` | "chk-shhhk!" / "nyom!": a quick crunchy bite into sand | Digger bucket bites the sand (left mouse / RT) | 0.4 s | 3 |
| ☐ | ⚙ `dump.m4a` | "bluhhhh-pshhh": a pour that tumbles down in pitch, like a bucket tipped upside down | Digger bucket swings out and pours (right mouse / LT) | 0.8 s | 3 |
| ☐ | ⚙ `lift.m4a` | "fwip!" / "hup!": light, flicking upward | Dozer blade raised (Shift / right mouse) | 0.25 s | 2 |
| ☐ | ⚙ `swing.m4a` | "eeeeeerrrrrr": a whiny hydraulic hum through the nose, dead steady | Digger turning and reaching its arm while you aim (code turns it up with swing speed) | loop, 1.5-2 s | 1 |
| ☐ | ⚙ `full.m4a` | "Full!" / "nyum-nyum!": pleased, mid pitch, a happy tummy | Digger bucket full (gold reticle, "Bucket full") | 0.4 s | 2 |
| ☐ | ⚙ `carloop.m4a` | "nnnyeeeeeeee": a whiny little electric toy car, held high and steady (code bends the pitch with speed) | First Push toy car; Free Play slot car racing your track | loop, 2-3 s | 1 |
| ☐ | ⚙ `truckloop.m4a` | "brrrrm-brrrrm": a deeper, chuggier toy truck with lip flap (code speeds it up) | Don't Wake the Dragon monster truck racing at the ramp; Moving Day truck carrying the house | loop, 2-3 s | 1 |
| ☐ | ⚙ `ballroll.m4a` | "rrrrrrrrrr": low, hollow, steady throat rumble, a heavy ball rolling | Army Attack cannonballs rolling; Alien Bowling ball rolling down Sand Mountain | loop, 2-3 s | 1 |
| ☐ | ⚙ `swap.m4a` | "Switch!" / "My turn!": bright, bossy-happy | Tab / View swaps dozer and digger (Volcano, Free Play); taking the controls back from Watch the bot | 0.4 s | 2 |
| ☐ | ⚙ `swivel.m4a` | "rrk-rrk-rrk": a creaky ratchet through the teeth, short | Army Attack cannons turning onto their next target (6 a run) | 0.4 s | 2 |
| ☐ | ⚙ `jetengine.m4a` | "nnnnNNNNNN": buzzing lips with a teeth hiss on top, a held jet roar (code climbs the pitch) | Jet Runway ground roll down the runway | loop, 2-3 s | 1 |
| ☐ | ⚙ `skid.m4a` | "EEEEEERT!": tyres squealing high through the teeth, trailing off | Jet braking hard for your parked dozer; Free Play car braking into a bend | 0.5-0.8 s | 2 |
| ☐ | ⚙ `tipping.m4a` | "whoa-whoa-whoaaa!": wobbly, panic rising on each whoa | Your machine leaning on a steep face ("Tipping!"); MEGA MECH rocking on a lump before he falls | 0.8-1.1 s | 2 |
| ☐ | ⚙ `spoolup.m4a` | "wheeeeeeEEEEEE": a turbine spinning up through the teeth, rising in pitch and loudness all the way | Jet Runway, the moment you press G (jet trembles, pipe glows) | 1.1 s | 1 |
| ☐ | ⚙ `windup.m4a` | "zzt-zzt-zzt... ZZZIP!": ratchety pull-back, then let go | Don't Wake the Dragon: pull-back monster truck released at G | 1 s | 2 |
| ☐ | ⚙ `crank.m4a` | "eee-rr-rr-rr-rr": a ratchety crank climbing in pitch | Dollhouse Fire win, the fire-engine ladder swinging up; Float the Pirate Ship win, the Jolly Roger running up the mast | 1.2 s | 2 |

## 2. Sand, water and stuff
*Cheek pops, tongue clicks, hisses, splashes, crunches.*

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | ⚙ `bump.m4a` | "tok!" / "bonk!" / "doink!" / "thunk": a cartoon bump, cupped mouth or tongue clock, medium strength (code sets the loudness and drops the pitch for big hits). One of each word. | Every toy bump: cannonballs off your sticks and walls; the alien leader bonking your wall; trucks hitting a stick or your parked dozer (BONK!); bowling ball off a bumper; trucks and slot cars touching down after a hop; the alien's knock-knock-knock on the dollhouse door; the tan flag planted on your castle; the castle roof bouncing; Moving Day furniture tumbling out | 0.2-0.3 s | 4 |
| ☐ | ⚙ `splash.m4a` | "plish!" / "sploosh!": a small wet cheek pop with a short spray "shh", light | Sand pushed or dumped into the duck pond, the sea or your pirate channel; the tide front reaching new sand; waves lapping your sea-wall; tea-party dolls toppling into the flood; Moving Day dolls landing in the bath | 0.3-0.4 s | 4 |
| ☐ | ⚙ `click.m4a` | "tk!": the tiniest tongue click | Every menu button and toggle (scene cards, Start, Resume, Retry, Next, Menu, music, camera C, tool F, Q/E picking, pause, picking a car); Free Play slot car snapping back into its slot | 0.1 s | 3 |
| ☐ | ⚙ `pickup.m4a` | "shloop!" / "pop!": plucking something up out of the sand | Pulling a popsicle stick out; taking back a track piece; lifting a toy in Free Play | 0.3 s | 2 |
| ☐ | ⚙ `pop.m4a` | "pfff-POP! pshhhh": a finger-in-cheek party-popper pop, then a sparkly hiss | Every confetti burst (every win, MEGA MECH's rocket pods, the jet's loop top, treasure chests); the hydrant cap popping off (Dollhouse Fire start) | 0.4-0.6 s | 3 |
| ☐ | ⚙ `sea.m4a` | "shhhhhh... hhhhhh...": soft breathy waves washing in and out, sleepy (code swells it as the tide rises). One full in-and-out. | High Tide's 16 s run; pirate beach waves while you dig; the pirate tide rising up the beach | loop, 3-5 s | 1 |
| ☐ | ⚙ `bigsplash.m4a` | "KER-SPLOOOSH!": puffed cheeks bursting into a long wet spray. Deep, round, delighted. | Sea monster crashing down (High Tide start); the dollhouse lifting off on the flood; the pirate ship lifting off the sand; water balloons bursting on the castle (Siege, 6 a run); the monster truck landing in the river on the dragon; dolls cannonballing into the pool; water reaching the picnic or the kennel | 0.6-1 s | 4 |
| ☐ | ⚙ `glug.m4a` | "glug-glug-glug-shhh": throaty glugs into a trickly hiss | Duck pond pouring into your trench (Army Men); sea seeping into your pirate channel; the pool filling (Pool Party, Deep End); spare water going down the drain | 0.5-1.2 s | 3 |
| ☐ | ⚙ `sizzle.m4a` | "TSSSSSS!": sharp hiss through the teeth, loud then fading | Captain Sandy's toe in the lava; lava reaching the dino nest; lava hissing into the lake (steam); each fire going out in a puff of steam; the jet's smoke trails switching on | 0.4-1 s | 3 |
| ☐ | ⚙ `bloop.m4a` | "bloop!" / "blorp": a thick, gloopy lip pop, low-mid, quiet | Lava bubbles popping around Captain Sandy; lava running down the volcano; the dollhouse bobbing away on the flood | 0.25 s | 4 |
| ☐ | ⚙ `flump.m4a` | "fwumpf!": a soft, heavy, cushiony landing | Kids landing on the couch cushion and pillow, then in the toy box (Lava); Pirate Pete landing in the sand; the jet nosing into the sand; the house settling on its new plot; the alien leader at the bottom of each slide | 0.3-0.5 s | 3 |
| ☐ | ⚙ `hose.m4a` | "psssshhhhhhh": a steady hiss with a little wobble, like a thumb on the nozzle (code makes it louder for the hydrant) | Garden hose filling the pool (Pool Party, Deep End); the hydrant gushing (Dollhouse Fire) | loop, 2-3 s | 1 |
| ☐ | ⚙ `rumble.m4a` | "mmrrrrrrrr... blup": a low, ominous lip rumble (code takes it from a grumble to a full eruption) | Volcano grumbling while you build; the 12 s eruption; the lava rising through the floor (Lava) | loop, 2-3 s | 1 |
| ☐ | ⚙ `crackle.m4a` | "crk-crk-ffssh-crk": soft, irregular tongue clicks over a breathy hiss, quiet | Dollhouse Fire roof flames (fades as each one goes out) | loop, 2-3 s | 1 |
| ☐ | ⚙ `crash.m4a` | "KRRR-RUNCH! clatter-clatter": a crunchy crash with a rattle at the end. Make one take bigger and one smaller. | Your machine rolling over (OOPS!); MEGA MECH hitting the sand; the Moving Day house crashing onto its side; the monster truck crashing, flying out of the sandbox or landing on its roof; the slot car flying off the track | 0.7-1 s | 3 |
| ☐ | ⚙ `creak.m4a` | "eeeeerrrrk": a slow creaky door from the back of the throat | Dollhouse door swinging open (Aliens fail, High Tide fail); the Moving Day front door; the house leaning on a tippy road; the pirate ship righting herself; the toy box lid; Pete's plank bending | 0.6-0.8 s | 3 |
| ☐ | ⚙ `crack.m4a` | "pok!" / "crack!": a sharp tongue click | Volcano win, each dino egg cracking (3 in a row) | 0.2-0.3 s | 3 |
| ☐ | ⚙ `tiktik.m4a` | "tk-tk-tk-tk": tiny fast tongue taps. Record one quick and one longer rising run. | The crab scuttling (Float the Pirate Ship); dino eggs wiggling (Volcano); the red treasure-map line drawing itself (pirate fail) | 0.4-1 s | 2 |
| ☐ | ⚙ `splat.m4a` | "SPLAT! pfffsplurt": a wet, squishy raspberry burst | T-Rex Trap fail, the birthday cake bursting | 0.4 s | 2 |
| ☐ | ⚙ `pins.m4a` | "KRSSSH-clackety-clack!": one big crash, then a clatter | Alien Bowling, the ball ploughing through the ten pins | 1 s | 2 |
| ☐ | ⚙ `clatter.m4a` | "crash! tinkle-tinkle-clink": high china, with tongue clicks | High Tide fail, the tea table tipping over | 0.7 s | 1 |
| ☐ | ⚙ `clang.m4a` | "CLAAANG-ng-ng-ng": metallic, nasal, ringing out | Army Attack fail, a cannonball rolling into your parked dozer | 0.8 s | 1 |
| ☐ | ⚙ `piano.m4a` | "PLONK-a-donk!": a sung, clashing piano chord | Moving Day tip fail, the piano landing | 0.7 s | 1 |
| ☐ | ⚙ `slideoff.m4a` | "shhhhhh-woop": a smooth slide | Moving Day win, the house sliding off the truck onto the lawn | 0.8 s | 1 |

## 3. Toy actions
*Swoops, boings, whistles, booms.*

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | `boing.m4a` | "boi-oi-oing!": springy, jump from low to high and wobble down. **Keep it under 0.4 s**, because aliens come down the ramp 0.45 s apart. | Aliens boinging off the saucer ramp; an alien hopping over your parked dozer; the alien leader's first slide; Rexy landing in the pit; the castle roof popping off; MEGA MECH landing on your dozer; the jet bouncing nose-up. ⚙ Also later: the jet wobbling tail-up, Pete's plank wobbling, knocked pins' antennae. (Sandy's leap, BONK, CLANG and the gutter-ball laugh move to hiyah, bump, clang and heehee.) | 0.4 s | 3 |
| ☐ | ⚙ `hup.m4a` | "hup!" / "tup!": tiny, breathy, light, rising a little | Captain Sandy and pals hopping the stepping stones; Sandy hopping up your ramp; army men climbing over your digger; dolls scrambling onto the dollhouse roof and up your sea-wall; dolls hopping off the Moving Day roof | 0.15-0.3 s | 4 |
| ☐ | ⚙ `bwip.m4a` | "bwip!" / "bip!": a squeaky, springy, high lip pop | Aliens hopping across the sand (Alien Invasion); bowling aliens hopping back up to the saucer | 0.15 s | 4 |
| ☐ | `pchoo.m4a` | "PCHOO!": spitty lips, then a low "oo". Punchy toy cannon. Vary pitch and length between takes. | Army Attack cannons firing (6 a run). ⚙ Also later: the pirate ship's second salute cannon; volcano lava bombs flying out | 0.3-0.4 s | 4 |
| ☐ | ⚙ `stomp.m4a` | "BOOM!" / "STOMP!": a deep chest thump. Alternate left and right feet across takes. | Every Rexy footstep down the chalk line (about 14 a run); Rexy stamping at your parked digger; Mama T-rex and the triceratops running off with the eggs | 0.3 s | 4 |
| ☐ | ⚙ `march.m4a` | "hup, two, three, four! hup, two, three, four!": gruff, low drill rhythm, one full bar | Army Men marching to your moat, and marching home | loop, 2-3 s | 1 |
| ☐ | `wooo.m4a` | "woooo-OOO-ooo": spooky UFO theremin, breathy, wavering up then down | Alien Invasion saucer at G; the first alien floating up the beam. ⚙ Also later: the Alien Bowling saucer lifting off. (Its cheers and falls move to woohoo, whoa, tada and homesweet.) | 0.8-1 s | 2 |
| ☐ | ⚙ `fwip.m4a` | "fwoop!" / "zoop!": a quick, squeaky, rising slide whistle | Each alien zipping up into the saucer (both alien scenes); the red flag springing up (Jet fail); bowling pins popping back up | 0.2-0.5 s | 3 |
| ☐ | ⚙ `zoom.m4a` | "NYYEEEOOOWWW": a Doppler fly-by, loud as it passes, pitch dropping as it goes | The jet passing the crowd on each air-show lap (it circles for 45 s on the result screen); the saucer zipping off over the fence; Captain Sandy's ghost car passing you in Free Play | 0.8-1.5 s | 3 |
| ☐ | ⚙ `wheee.m4a` | "Wheeee!": high, gleeful, flying | Three dolls jumping into the pool (Pool Party, Deep End); the monster truck flying over the river | 0.5-1.2 s | 3 |
| ☐ | ⚙ `whistle.m4a` | "wheeeeeee-ooooo": a falling bomb whistle, high to low | Each water balloon arcing in (Siege, 6 a run); MEGA MECH dropping out of the sky | 0.9-1.2 s | 3 |
| ☐ | `kaboom.m4a` | "Ka-BOOOM!": a sharp "ka", then the biggest, spittiest, lowest BOOM you've got | Volcano erupting at G; the pirate ship's first cannon salute | 0.8-1.2 s | 2 |
| ☐ | `neeow.m4a` | "Nnnneeeeeeooow!": rising, then soaring away | Ace's jet lifting off (TAKE OFF!). (At G it moves to spoolup.) | 0.7-1.2 s | 2 |
| ☐ | ⚙ `boom.m4a` | "KA-THOOOOM! pshhh": the biggest, lowest landing, a cheek-puff boom with a sandy spray after | Rexy hitting the bottom of your pit; MEGA MECH's superhero touchdown | 0.8 s | 2 |
| ☐ | ⚙ `fwoosh.m4a` | "FWOOOOSH!": a big breathy whoosh that swells | The sea breaking through your wall (High Tide fail); the flames flaring back up (Fire, "still burning"); the pirate sail catching the wind | 0.7-1 s | 2 |
| ☐ | ⚙ `slip.m4a` | "hnnngh... wheeee-fwump": strain going up, slide whistle coming down | The alien leader scrambling up your wall and sliding back (twice); Captain Sandy sliding back down a too-steep ramp | 1-1.1 s | 2 |
| ☐ | ⚙ `ufohum.m4a` | "wub-wub-wub-wub": a low, steady saucer hum | The saucer hovering (Alien Bowling) and parked (Alien Invasion) | loop, 2 s | 1 |
| ☐ | ⚙ `beam.m4a` | "bzzzzwoooooo": a warbly sci-fi hum you can hold, mid-high | The tractor beam shining down (Alien Invasion win, Alien Bowling win) | 1.5-2 s | 1 |
| ☐ | ⚙ `hatch.m4a` | "psssshhh... k-CHUNK": an air hiss through the teeth, then a tongue clunk as the ramp lands | Alien Invasion start, the saucer ramp dropping | 0.8 s | 1 |
| ☐ | ⚙ `loopdeloop.m4a` | "neeeooww-WHEEEEE": up and over. The pitch climbs, dips over the top, then comes whooshing down. | Jet win, the loop-the-loop | 2.5 s | 1 |
| ☐ | ⚙ `barrelroll.m4a` | "brrr-wheeee-ee": a spinning, wobbly roll | Jet win, the barrel roll over the crowd | 1 s | 1 |
| ☐ | ⚙ `thwack.m4a` | "THWACK! wheee-ooo": a smack, then a tumbling whistle | Don't Wake the Dragon fail, his tail flicking the truck back | 1 s | 1 |

## 4. Character voices
*One character at a time is fine. The Where column says who.*

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | `eep.m4a` | "Eep!": tiny, squeaky, very high, sharp. Make one take extra cute for the baby dinos. **Keep it under 0.3 s**, because the eggs hatch 0.25 s apart. | Aliens hopping in through the dollhouse door; the alien leader's second slide; Rexy teetering on the pit edge; the sea getting into the dolls' garden; baby dinos hatching (x3); bowling pins ducking and the first pin knocked; Ace popping out of the jet; dolls hanging on as the house rocks. (The army, puppy, falling house and captain's facepalm move to hup, arf, whoa and arrrno.) | 0.2-0.3 s | 4 |
| ☐ | ⚙ `bleep.m4a` | "bleep-bloop! meep-meep!": quick, high, sing-song alien chatter. One gleeful take, one curious, one deflated "bloop...". | The dollhouse door opening for the aliens; aliens inside with the windows flashing; the saucer lifting off to fetch them; the saucer pilot mumbling while you build; the bowling aliens ("Meep meep! Can't knock us over!") | 0.5-1 s | 3 |
| ☐ | ⚙ `hiyah.m4a` | "Hi-YAAAH!": a rising superhero leap shout | Captain Sandy leaping over the lava gaps | 0.6 s | 3 |
| ☐ | ⚙ `whoa.m4a` | "Whoooaaaa!": falling, pitch dropping, arms flailing | Rexy toppling into your pit; Pirate Pete jumping off the plank; the Moving Day house sliding off sideways; Siege soldiers falling over in the water (6 a run) | 0.6-0.8 s | 2 |
| ☐ | ⚙ `totoybox.m4a` | "To the toy box!": heroic hero voice, chest out | Captain Sandy pointing at the toy box while you build (Lava) | 0.9 s | 2 |
| ☐ | ⚙ `snore.m4a` | "hrrrrnnnk... pshoooo": one full in-snore and a whistly out-breath, about 3.7 s to match his breathing (code makes it bigger when he rolls over) | The dragon asleep in the river (all through Don't Wake the Dragon) | loop, 3.7 s | 1 |
| ☐ | `roar.m4a` | "RAWWWRRR!": big and growly, from the chest, a full 1.2 s to fill the pose. One proud happy take, one angry just-woken take. | Rexy at G; Rexy roaring at your parked digger; Mama T-rex (Volcano win); the dragon waking up (Dragon fail) | 1.2 s | 2 |
| ☐ | `beepboop.m4a` | "Beep boop!": a flat, clipped, nasal robot. **Under 0.5 s.** | MEGA MECH's countdown "3...", his first rocket pod. ⚙ Also later: Watch the bot starting. (The aliens move to bleep.) | 0.4-0.5 s | 2 |
| ☐ | `hmm.m4a` | "Hmmmm? Huh?": puzzled, rising at the end. One squeaky alien take, one gruff army take. | Aliens scratching their heads at your wall; the tan army staring at your moat. ⚙ Also later: Free Play "Clear the sandbox?". *(Plays a generic synth "ooh!" until you record it.)* | 0.5-0.8 s | 2 |
| ☐ | `byee.m4a` | "Byeee!": waving, sing-song, rising | Aliens leaving in the saucer; dolls waving from the floating dollhouse; the tan army giving up with white flags (Army Attack). ⚙ Also later: Moving Day dolls waving at their old house | 0.6-0.7 s | 2 |
| ☐ | `arrr.m4a` | "Arrrr!" / "Arrr-har-har-har!": gravelly, rolling R. Both takes need to work as a cheer and as a laugh. | Captain Sandbeard cheering when she floats; Pirate Pete laughing at Sandy | 0.8-1.2 s | 2 |
| ☐ | `hothot.m4a` | "Hot-hot-hot! Ow-ow-OW!": high, panicky, in a hopping rhythm | Sandy's toe in the lava; the dinos grabbing the eggs (Volcano fail); Dollhouse Fire "still burning" | 1-1.5 s | 2 |
| ☐ | `tide.m4a` | "Here comes the TIIIDE!": a dramatic announcer swell, with a breathy whoosh at the end | High Tide at G; Float the Pirate Ship at G | 1.2 s | 1 |
| ☐ | `lava.m4a` | "The floor is LAAA-VA!": shouted playground panic | The Floor Is Lava at G | 1.2 s | 1 |
| ☐ | `bugle.m4a` | "Da-da-da-DAAA!": a bright, brassy bugle through buzzing lips | Army Men at G; the tan flag going up on your castle. ⚙ Also later: Army Attack at G | 1 s | 2 |
| ☐ | `chomp.m4a` | "Hrrrr... CHOMP!": a short wind-up inhale, then a huge snapping bite | Rexy chomping the birthday cake | 0.7 s | 2 |
| ☐ | `timber.m4a` | "Tim-BERRRRR!": lumberjack, the rolled R falling | MEGA MECH going over | 1 s | 1 |
| ☐ | `strike.m4a` | "STRIIIIKE!": a huge sports announcer | Alien Bowling STRIKE! | 0.8-1.2 s | 1 |
| ☐ | `shh.m4a` | "Shhhhhh!": whispered, finger on lips | Don't Wake the Dragon, the truck landing safely past him | 0.8-1 s | 1 |
| ☐ | ⚙ `hoorah.m4a` | "Hoo-RAH! Hoo-RAH!": a gruff soldier cheer, a few voices. One gloating take, one happy take. | The tan army bouncing on your captured castle (Army Men fail); Siege soldiers all dry (win) | 0.8-1 s | 2 |
| ☐ | ⚙ `heehee.m4a` | "Hee-hee-hee! Nyah nyah!": a squeaky alien laugh | Alien Bowling gutter ball / wrong way, the pins bouncing and laughing | 1.1 s | 2 |
| ☐ | ⚙ `snort.m4a` | "pff! pff!" / "hrrrmph": angry nose snorts, or a lazy low snort | The dragon puffing smoke from his nose (x3, Dragon fail); Rexy snorting while you build | 0.3-0.6 s | 3 |
| ☐ | ⚙ `nomnom.m4a` | "Nom nom nom, mmmm!": happy, low, smacking lips | Rexy chewing the cake (T-Rex Trap fail) | 1.2 s | 2 |
| ☐ | ⚙ `rexystuck.m4a` | "Rrrr! Hnnngh! Rrrrgh!": grumpy, struggling, a bit whiny | Rexy wedged in your pit, arms waving (T-Rex Trap win) | 2 s | 2 |
| ☐ | ⚙ `seamonster.m4a` | "BLAAARGH-gurgle-gurgle!": a gargly, wet-throat roar, silly rather than scary | High Tide start, the sea monster rearing up | 1 s | 2 |
| ☐ | ⚙ `oof.m4a` | "Wheee... OOF!": the oof squashed flat | Ace landing after ejecting (Jet fail); Pirate Pete landing in the sand | 0.5-0.9 s | 2 |
| ☐ | ⚙ `arrrno.m4a` | "Arrr, NO! Me ship!" / "Oh, barnacles!": a grumpy pirate | Pete shaking his head at Sandy's flag (Board the Pirate Ship win); Captain Sandbeard facepalming when she's stuck (pirate fail) | 1 s | 2 |
| ☐ | ⚙ `squawk.m4a` | "SQUAWK! Rawk-rawk!": shrill, scratchy parrot | The parrot flapping on the yardarm at both verdicts (Float the Pirate Ship) | 0.6-1 s | 2 |
| ☐ | ⚙ `cantswim.m4a` | "Aww, NUTS! We can't swim!": gruff, frustrated, stompy | The sergeant at your moat (Army Men win) | 1.2 s | 1 |
| ☐ | ⚙ `retreat.m4a` | "About... FACE! Re-TREAT!": a loud, barked order | The army's about-turn home (Army Men win; today it's the horn) | 1 s | 1 |
| ☐ | ⚙ `incoming.m4a` | "Incoming! Water balloons!": an urgent, clipped toy soldier | Sandcastle Siege at G | 1.2 s | 1 |
| ☐ | ⚙ `firesout.m4a` | "Fire's out!": a proud firefighter, chest out | Water reaching the dollhouse (Dollhouse Fire) | 0.8 s | 1 |
| ☐ | ⚙ `soggy.m4a` | "Ewww! Soggy sandwiches!": a disgusted tiny doll | The picnic or tea party getting soaked (Pool Party, Deep End fail) | 1.3 s | 1 |
| ☐ | ⚙ `homesweet.m4a` | "Home sweet hoooome!": sing-song | Moving Day win, dolls clapping by the door | 1.5 s | 1 |
| ☐ | ⚙ `arf.m4a` | "Arf! Arf!" / "Yip-yip!": a yappy little puppy | The puppy wagging by its kennel; leaping onto the kennel roof when the water comes (Dollhouse Fire) | 0.6 s | 3 |
| ☐ | ⚙ `dogshake.m4a` | "brrrrrrr-RUFF!": a side-to-side lip flutter, then one grumpy bark | The puppy shaking itself dry on the kennel roof | 0.9 s | 1 |
| ☐ | ⚙ `huzzah.m4a` | "(huzzah!)": whispered, so you don't wake him | The knight hopping and waving his sword (Dragon win) | 0.7 s | 1 |
| ☐ | ⚙ `chatter.m4a` | "eek! b-b-b-b-b": teeth chattering, scared | The knight hiding behind his shield (Dragon fail) | 1 s | 1 |
| ☐ | ⚙ `dizzy.m4a` | "ooooh, my heeead...", or tweet-tweet birdies | Ace wobbling under dizzy stars (Jet fail) | 1.2 s | 1 |
| ☐ | ⚙ `bzzt.m4a` | "bzzt... bzzt... bzzzzzt... boop": a broken robot | MEGA MECH face down, visor flickering (Mech Drop fail) | 1 s | 1 |
| ☐ | ⚙ `quack.m4a` | "Quack!" / "Squeee!": a nasal rubber duck | The rubber duck bobbing on the pond (Army Men) and riding the tide (High Tide); your dozer nudging it out of the way | 0.3-0.5 s | 2 |
| ☐ | ⚙ `help.m4a` | "Help! Heeelp!": tiny, high, dramatic | Dolls waving from the upstairs windows (Dollhouse Fire) | 1 s | 2 |
| ☐ | ⚙ `ahoy.m4a` | "Arrr! Nobody boards me ship!": gruff, puffed-up | Pirate Pete waving his cutlass while you build (Board the Pirate Ship) | 1.5 s | 2 |
| ☐ | ⚙ `teaparty.m4a` | "Mmm, more tea?" / "La-di-da!": posh, high | The dolls' tea party while you build (High Tide) | 1 s | 2 |
| ☐ | ⚙ `burble.m4a` | "blub-blub-blubba": a happy, low, gurgly hum | The sea monster bobbing and grinning while you build (High Tide) | 0.8 s | 1 |

## 5. Reactions and rewards
*Your own happy kid voice, plus the little toy crowds.*

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | ⚙ `letssee.m4a` | "Let's seeeee!": excited, drawn out, rising | Every toy run, when you press G / Let's see! | 0.8 s | 3 |
| ☐ | ⚙ `aww.m4a` | "Awwwww...": disappointed, falling | Every toy run that fails (replacing the stall raspberry); the crowd when MEGA MECH topples or the jet nose-dives | 0.8-1 s | 3 |
| ☐ | ⚙ `yay.m4a` | "Yaaay!" / "Hooray!": small, high, squeaky toy voices. Layer 2-3 on one take for a little crowd. | The little toys cheering: Sandy's pals in the toy box; green army men on your castle; dolls on your sea-wall; party dolls round the cake (and bouncing for cake while you build); the pool party; the mech crowd; the jet crowd; the castle guards; Captain Sandbeard | 0.8-1.2 s | 3 |
| ☐ | ⚙ `woohoo.m4a` | "Woo-HOO!": triumphant, bright, punchy | Sandy's fist pump in the toy box; dolls setting off up your sea-wall; dolls leaning out after the fire; the castle party; MEGA MECH's second rocket pod; the jet at the top of the loop (today all of these say the spooky wooo) | 0.7-1 s | 3 |
| ☐ | ⚙ `readygo.m4a` | "Ready... GO!": a punchy GO | Start on every scene's briefing card (GO! banner) | 0.8 s | 2 |
| ☐ | ⚙ `backtowork.m4a` | "Okay, back to work!": brisk and cheerful | G again (or driving off) picks the toy up mid-run | 0.8 s | 2 |
| ☐ | ⚙ `nope.m4a` | "Nuh-uh!" / "Uh-uh!": two quick notes going down, sing-song scolding | Can't lay that track piece; stick blocked or on the race track; a Free Play toy can't go there; Sandy's pals shaking their heads at the lava edge; party dolls shaking their heads at Rexy; G on a Free Play track that doesn't join up | 0.3-0.6 s | 3 |
| ☐ | ⚙ `nice.m4a` | "Nice!": warm and approving | A coaching step ticking off (first scenes) | 0.4 s | 3 |
| ☐ | ⚙ `ding.m4a` | "Ding!", sung. **Ordered:** `ding` low, `ding_2` middle, `ding_3` high. | The JOB DONE stars, one at a time (1-2-3); a MEGA MECH footprint turning green; a Free Play bend flag turning green; the glint in the sky (Mech Drop); Moving Day windows lighting up | 0.3 s | 3 |
| ☐ | ⚙ `ohno.m4a` | "Ohhh nooo!": droopy, falling, dramatic. One high doll take, one gruff army take, one princess "Oh no, my castle!". | Dolls in the windows as the aliens get in; green army men when the tan flag goes up; party dolls after CHOMP; the princess when a cannonball crosses the line; lava reaching the nest | 0.9-1 s | 3 |
| ☐ | ⚙ `tada.m4a` | "Ta-daaaa!": fanfare voice, arms up | A new chapter opening; Open every chapter; the Free Play track joining up; Sandy planting the flag on the pirate ship; MEGA MECH's superhero pose | 0.9-1 s | 2 |
| ☐ | ⚙ `newtoy.m4a` | "Ooooh! A new toy!": a delighted gasp | Something new on the Toy Shelf (result card) | 1 s | 2 |
| ☐ | ⚙ `wahwah.m4a` | "wah-wah-wahhh-waaaahh": a sad trombone through buzzing lips, falling | The tan army's barrels drooping (Army Attack win); Pete's skull flag sliding down (Board the Pirate Ship win); the sea monster pouting and sinking (High Tide win) | 1.2-1.5 s | 2 |
| ☐ | ⚙ `countdown.m4a` | **Ordered:** "Three!", "Two!", "One!", "GO!" (`countdown`, `_2`, `_3`, `_4`), with the GO loud and high | Free Play race start | 0.5 s each | 4 |
| ☐ | ⚙ `lap.m4a` | **Ordered:** "Lap two!", then "Last lap!" (`lap`, `lap_2`). Announcer. | Free Play LAP 2 / LAST LAP banners | 0.8 s | 2 |
| ☐ | ⚙ `righted.m4a` | "Hup! There ya go.": gentle and helpful | The kid's hand setting your rolled machine back on its tracks | 0.8 s | 2 |
| ☐ | ⚙ `buried.m4a` | "Uh-oh! Help!": quick and worried | Sand sliding down onto your machine ("move!") | 0.6 s | 2 |
| ☐ | ⚙ `swamped.m4a` | "Bluhh... I'm stuck!": muffled and deflated | Buried completely (SWAMPED!) | 1 s | 1 |
| ☐ | ⚙ `ooh.m4a` | "Ooooh!": an impressed little gasp | A Dozer Guidebook page found; a patch earned (mid-scene toast, result card) | 0.6 s | 2 |
| ☐ | ⚙ `halfway.m4a` | "Halfway!" / "Ooh, nearly!": encouraging | A goal zone reaching about half (bystanders' thumbs up) | 0.5 s | 2 |
| ☐ | ⚙ `rainbow.m4a` | "ting-a-ling-a-liiiing!": sung, sparkly, magical | The rainbow fading in over your sea-wall (High Tide win) | 1 s | 1 |
| ☐ | ⚙ `kaching.m4a` | "Ka-CHING! ching-ching-ching": a cash register, then tinkly coins, high in the nose | The treasure chest bursting open (Float the Pirate Ship win, Board the Pirate Ship win) | 1.2 s | 1 |
| ☐ | ⚙ `allgone.m4a` | "Fwoomp! All gone!" | Free Play, pressing R twice to flatten the sandbox | 1 s | 1 |

---

## Already recorded (re-do only if you want)
These play today. If you redo one, save over the file, and add `_2`/`_3` takes to the manifest for variety.

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | `engine.m4a` | "brrrrrrrrm": a steady mid-pitch lip trill, one long even breath, no rev-up, no fade | Dozer and digger driving, every scene (pitch follows the revs) | loop, 3-5 s | 1 |
| ☐ | `struggle.m4a` | "nnnngghh-rrrrrr": strained, gritted teeth, higher and tighter than engine | Dozer shoving a big load or into a wall. ⚙ Also later: toy wheels spinning (Moving Day too steep, First Push car bogging, Free Play car stuck on a hill) | loop, 3-4 s | 1 |
| ☐ | `reverse.m4a` | "beep... beep... beep...": flat, even, robotic, cut to loop cleanly | Any machine backing up | loop, 1.5-2 s | 1 |
| ☐ | `shift.m4a` | "nyeow!" / "k-chunk!": a quick, bright upward swoop | Gear change Q/E. Until the hooks land, also every UI toggle and the Tab swap (moving to click and swap). ⚙ Also later: the jet's wheels folding up | 0.3-0.5 s | 3 |
| ☐ | `clunk.m4a` | "bonk!" / "oof!": short, low, a bit comic | Your machine bumping a wall, the frame or another machine. Until hooked, also the rollover, SWAMPED and not-allowed (moving to crash, swamped, nope). ⚙ Also later: the firefighters shutting the hydrant | 0.3 s | 3 |
| ☐ | `place.m4a` | "dunk!" / "thup!": a satisfying low plant | Planting a stick, laying a track piece, setting a Free Play toy down, the bot planting. Until hooked, also "Nice!" and Open every chapter (moving to nice and tada) | 0.3 s | 3 |
| ☐ | `stall.m4a` | "pfffbbbt... putt... putt": a deflating raspberry trailing off | The dozer stalling. Until hooked, also every toy fail (moving to aww) | 0.8-1.2 s | 2 |
| ☐ | `horn.m4a` | "beep beep!": two bright toy-car honks. A cheekier "BEEP BEEEP!" take suits the jet's angry toots. | Every toy run start (G); the jet honking at your parked dozer; cheer beats (pool verdict, fire and volcano wins, Moving Day home, High Tide confetti). The army about-turn moves to retreat. | 0.5 s | 3 |
| ☐ | `win.m4a` | "Yaaaaay!": crowd-goes-wild, arms up, big and rising. Takes are random, so every take must be a full cheer. | JOB DONE on every scene, a won Free Play race, a finished bot run | 1.5-2.5 s | 3 |
| ☐ | `tip.m4a` | "wheeee-bluuurp": a falling-out swoop | The digger dropping a rock, trucks tipping (grown-up levels). ⚙ Also later: the Moving Day truck bed tipping up | 0.6-1 s | 2 |

**Optional: replace the real sand with your mouth.** To swap, put the `.m4a` in place of the old entries in the manifest.

| ✓ | File name | Say it like | Where it plays | Length | Takes |
|---|---|---|---|---|---|
| ☐ | `slide.m4a` | "shhhhhhhh": a soft, breathy, even hiss through the teeth, with no consonant at the start | The sand bed: sand slumping, the blade cutting, the digger working. In the manifest, replace `"slide", "slide_2"` with `"slide.m4a"`. | loop, 2-3 s | 1 |
| ☐ | `plop.m4a` | "pfflump!": a soft cheek pop | Digger bucket dumping onto the sand (pickups too, until pickup is hooked). Replace `"plop"` with `"plop.m4a"`. | 0.3-0.5 s | 3 |

(rock and grind aren't worth redoing. In the toy box, rock only plays for toy bumps and the rollover, which move to bump and crash, and grind never plays.)

---

**Totals: 132 cues, 269 takes. 19 drop in now (38 takes); 113 need hooks (231 takes).** On top of that, 10 optional re-dos and 2 optional sand swaps.

## Hooks for the coder

**Plumbing to do first (this unblocks most of the ⚙ cues)**
1. Most new cues can use route A: `sfx.say('<name>')` in main.ts or `this.c.sound.say('<name>')` in a toy. Add a silent `SAY` entry (`() => {}`) for each new name, or it plays the generic "ooh!" until it's recorded.
2. `splash(size)` (audio.ts:404) → kid `splash`, or `bigsplash` when size ≥ ~0.5, when recorded; otherwise the synth. pool.ts:218 should play `sizzle` for lava and `bigsplash` for water. Add the missing sound at the dolls' jump-in (pool.ts:190).
3. `hit(energy)` (main.ts:221) → a new kid `bump` key instead of rock. Keep the energy-to-loudness and pitch mapping and the 70 ms throttle. Machine rock hits stay on rock.
4. A toy loop channel, `sound.loop(name, level)`, shaped like grind() and zeroed every frame. This also fixes the sticky roll() (the jet never calls roll(0), jet.ts:423). It carries sea, hose, rumble, crackle, snore, march, ufohum, carloop, truckloop, ballroll and jetengine. `swing` is the same shape in main.ts, gained by |slewV| (kid hydraulics are muted at audio.ts:212).
5. A non-voice one-shot path (overlapping allowed, like rockHit) for fast repeats, so they don't fight the one-mouth bus or fall back to synth: hup, bwip, bump, stomp, crack, bloop, fwip, click, tiktik, ding, splash.
6. Ordered (not random) takes for `ding` (stars 1/2/3, revealed one at a time), `countdown` (3, 2, 1, GO) and `lap`.
7. Start-of-run clash: once lines are recorded, every say() on the same frame as go() drops the horn (invade.ts:322-323, lava.ts:220-221, tide.ts:242-243, stomp.ts:228-229, float.ts:308, pool.ts:164/516). Delay the line a beat or drop those go() calls, and play `letssee` before toy.start(). While you're in there:
   - The jet's second toot is dropped (jet.ts:432).
   - `timber` only fires in a 0.05 s window (land.ts:380).

**One-word renames at existing say() calls**
- wooo → woohoo: lava.ts:297, tide.ts:287, pool.ts:901, cannon.ts:429, land.ts:358, jet.ts:442
- wooo → whoa: stomp.ts:250, climb.ts:448. eep → whoa: delivery.ts:427
- wooo → tada: climb.ts:425. wooo → homesweet: delivery.ts:405
- eep → hup: invade.ts:382 (army). eep → arf: pool.ts:910. eep → arrrno: float.ts:333
- boing → hiyah: lava.ts:262 (every Sandy leap, not just the first). boing → clang: cannon.ts:344. boing → heehee: truck.ts:436. Drop boing at truck.ts:341 and :384, because bump covers BONK.
- beepboop → bleep: invade.ts:439, :463, :516
- neeow → spoolup: jet.ts:350
- go() → say('retreat'): invade.ts:574

**Existing sounds at new moments**
- wooo → truck.ts:934
- pchoo → float.ts:400 (i = 1) and pool.ts:542 (one every ~0.4 s)
- boing → jet.ts:509, climb.ts:457, truck.ts:902/907
- bugle → cannon.ts:300
- byee → delivery.ts:189
- beepboop → main.ts:937 (watchBot)
- swap → main.ts:964 (stopPilot)
- hmm → main.ts:1512 (clear armed)
- struggle → delivery.ts:338, truck.ts:388, race.ts:859
- tip → delivery.ts:380
- clunk → pool.ts:850
- shift → jet.ts:616

**New cues: name → where it fires**

Machines and motors:
- vroom → audio.ts:186 when kidQuiet flips off (rate-limit about 1 s)
- bite / lift → main.ts:1553 cutEdge / raiseEdge (dozer)
- scoop → rising edge of excavator.digging (excavator.ts:155)
- dump → rising edge of excavator.dumping (excavator.ts:162; replaces the 15% plop at main.ts:1306)
- full → excavator.meter crossing 1 (main.ts:1692)
- swap → main.ts:1538-1541
- tipping → main.ts:1726 (edge), land.ts:363
- carloop → truck.ts:404 (car), race.ts:865
- truckloop → truck.ts:404 (monster truck), delivery.ts:325
- ballroll → cannon.ts:385, truck.ts:404 (bowling)
- jetengine → jet.ts:423
- spoolup → jet.ts:350
- skid → jet.ts:415, race.ts:817
- swivel → cannon.ts:352
- windup → truck.ts:276
- crank → pool.ts:899, float.ts:379

Sand, water and stuff:
- bump → hit()
- splash / bigsplash → splash(), plus pool.ts:190 and siege.ts:72
- click → main.ts:1522, 1549-1552, 1557-1558, 1577-1578, 824, 1267, 1270, 1274, 795, 821-823, 1051-1053, music.ts:566 and race.ts:925. Call ensureAudio() first.
- pickup → main.ts:1619, 1564, 1602
- pop → each fx.confetti (invade.ts:544/575, lava.ts:295, tide.ts:420, stomp.ts:285, float.ts:383, cannon.ts:428, land.ts:357, jet.ts:442, pool.ts:200/901, climb.ts:425, delivery.ts:405, siege.ts:92) and pool.ts:854
- sea → tide.ts:249, float.ts:291/317
- glug → invade.ts:251 (fill grows), float.ts:296, pool.ts:173-178, pool drain wetShare
- sizzle → lava.ts:339, pool.ts:218 (lava), pool.ts:545, pool.ts:870, jet.ts:621
- bloop → lava.ts:375, volcano lava flow, tide.ts:365
- flump → lava.ts:275, lava.ts:296, climb.ts:455, jet.ts:502, delivery.ts:390, walk.ts:196 (slip end)
- hose → pool.ts:177, pool.ts:849
- rumble → pool.ts:494, pool.ts:532, lava.ts:230
- crackle → pool.ts:810-828
- crash → main.ts:1312, land.ts:381, delivery.ts:442, truck.ts:299/442, race.ts:909
- creak → invade.ts:440, tide.ts:381, delivery.ts:327/392/421, float.ts:358, lava.ts:287, climb.ts:437
- crack → pool.ts:586
- tiktik → float.ts:255, pool.ts:498/555/585, float.ts:281
- splat → stomp.ts:348
- pins → truck.ts:874 (first knock only)
- clatter → tide.ts:343
- clang → cannon.ts:344
- piano → delivery.ts:430 (stuff[3])
- slideoff → delivery.ts:383

Toy actions:
- hup → walk.ts:190 hop landed, sparse (lava.ts:272, climb.ts:378), invade.ts:382 (army), tide.ts:390/411, delivery.ts:395
- bwip → invade.ts:387 (leader only), truck.ts:908
- stomp → stomp.ts:319, :291, pool.ts:617
- march → invade.ts:354, :568
- fwip → invade.ts:527-536, truck.ts:914, jet.ts:677, truck.ts:847
- zoom → jet.ts:601 (once a lap), invade.ts:540, race.ts:868
- wheee → pool.ts:183, truck.ts:404 (airborne)
- whistle → siege.ts:75, land.ts:333
- boom → stomp.ts:266, land.ts:310
- fwoosh → tide.ts:264, pool.ts:920, float.ts:412
- slip → walk.ts:196 (invade.ts:492), climb.ts:384
- ufohum → truck.ts:855/934, invade.ts:251
- beam → invade.ts:522, truck.ts:932
- hatch → invade.ts:344
- loopdeloop → jet.ts:588
- barrelroll → jet.ts:600
- thwack → truck.ts:292

Characters:
- bleep → invade.ts:439/463/516, invade.ts:251 idle (now and then), truck.ts:850
- hiyah → lava.ts:262
- totoybox → lava.ts:174
- snore → truck.ts:632-677 (louder at :657)
- hoorah → invade.ts:475, siege.ts:92
- heehee → truck.ts:436
- snort → truck.ts:647, stomp.ts:216
- nomnom → stomp.ts:335
- rexystuck → stomp.ts:270
- seamonster → tide.ts:305
- oof → jet.ts:528, climb.ts:455
- arrrno → climb.ts:435, float.ts:333
- squawk → float.ts:358/363
- cantswim → invade.ts:560
- retreat → invade.ts:574
- incoming → siege.ts:57
- firesout → pool.ts:226
- soggy → pool.ts:180
- homesweet → delivery.ts:405
- arf → pool.ts:827 (now and then), pool.ts:910
- dogshake → pool.ts:914
- huzzah → truck.ts:722
- chatter → truck.ts:725
- dizzy → jet.ts:536
- bzzt → land.ts:378
- quack → invade.ts:268, tide.ts:189-198/315
- help → pool.ts:826
- ahoy → climb.ts:283
- teaparty → tide.ts:201
- burble → tide.ts:177

Reactions and rewards:
- letssee → main.ts:886
- aww → main.ts:924-929 (instead of stall), land.ts:386, jet.ts:506
- yay → lava.ts:293, invade.ts:578, tide.ts:415, stomp.ts:208/283/324, pool.ts:200, land.ts:314, jet.ts:443/450, cannon.ts:459
- readygo → main.ts:800
- backtowork → main.ts:896
- nope → main.ts:1561, 1606, 1620, 1601-1602, lava.ts:281, stomp.ts:296, race.ts:762
- nice → main.ts:623
- ding → main.ts:1039 (staggered stars), land.ts:220 (red to green), race.ts:642, land.ts:324, delivery.ts:393
- ohno → invade.ts:462/479, stomp.ts:350, cannon.ts:318/325, pool.ts:218 (lava)
- tada → main.ts:1033-1036 (chapterOpen grew), main.ts:1264, main.ts:1560 (tk.closed), land.ts:347
- newtoy → main.ts:1016
- wahwah → cannon.ts:465, climb.ts:427, tide.ts:409
- countdown → race.ts:797
- lap → race.ts:854
- righted → main.ts:1107
- buried → main.ts:1727 (edge)
- swamped → main.ts:1059
- ooh → main.ts:628, 1657, 1043
- halfway → main.ts:865
- rainbow → tide.ts:410
- kaching → float.ts:380, climb.ts:428
- allgone → main.ts:1513

No files were edited. The sheet is based on D:\Shifter\public\audio\manifest.json, D:\Shifter\public\audio\PROMPTS.md, D:\Shifter\src\audio.ts (the say()/SAY table and the voice bus), D:\Shifter\src\toys\index.ts and the say() call sites in D:\Shifter\src\toys\*.ts.