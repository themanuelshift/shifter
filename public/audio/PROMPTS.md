# Sound prompts (ElevenLabs text-to-sound-effects)

One generation per file. Durations in seconds; `loop` = seamless loop. Regenerate any clip with the same prompt (or tweak it) and save it over the file.

## kid — Sandbox
Mostly **the developer's own mouth noises** (`*.m4a`), pitch-shifted +30% at load (WSOLA stretch + resample, timing unchanged) so they read younger:
engine ("moving forward"), struggle (pushing hard), reverse ("backup"), clunk ("running into something"), place ("planting stick"), stall ("stallout"), win ("crowd goes wild"), shift ("shift"), horn ("horn"), tip ("dumping noise").
The engine plays as one voice: the whole take straight through, crossfading only at the loop seam and when switching to/from "struggle".

Sand is real sand (ElevenLabs sound effects):
| file | dur | prompt |
|---|---|---|
| slide | 1.4 | Dry play sand sliding and trickling down a small sandpile in a backyard sandbox, close up, soft hiss |
| slide_2 | 1.2 | Handful of fine dry sand poured and sliding off a toy shovel in a sandbox, close up |
| plop | 0.9 | A toy bucket of dry play sand dumped onto a sandpile, soft whump and pour |

No TTS remains in the kid pack.

### kid — the toys' lines (toy scenes call `sound.say(line)`)
**For the developer to record** with your own mouth, like the machine noises: save each as `public/audio/kid/<line>.m4a` and add `"<line>.m4a"` to the `kid` list in manifest.json (a second take is `<line>_2.m4a`). They get the same +30% pitch shift, and play on the kid's voice bus (one mouth at a time, fairly important: priority 5). Until a line is recorded, a little synth voice (a few pitched syllables, audio.ts `SAY`) does it.
| line | say it like | who says it |
|---|---|---|
| roar | "RAWWRR!" (big, growly) | the dragon waking up, Rexy, Mama T-rex |
| arrr | "Arrrr!" (pirate) | Captain Sandbeard, Pirate Pete |
| lava | "The floor is LAVA!" | Captain Sandy, at the start of The Floor Is Lava |
| hothot | "Hot hot hot!" (hopping on one foot) | Captain Sandy, toe in the lava |
| wooo | "Woooo-ooo" (spooky UFO) | the flying saucer landing and zipping off |
| eep | "Eep!" (tiny and squeaky) | the aliens, the bowling-pin aliens, the baby dinos |
| boing | "Boi-oi-oing!" | aliens' springy antennae, the jet bouncing |
| chomp | "CHOMP!" | Rexy eating the birthday cake |
| timber | "Tim-berrrr!" | MEGA MECH falling over |
| beepboop | "Beep boop!" (robot) | MEGA MECH's countdown |
| kaboom | "Ka-BOOM!" | the volcano erupting |
| neeow | "Nnneeeeow!" (jet engine) | Ace's jet taking off |
| byee | "Byeee!" (waving) | the dolls floating off in the dollhouse |
| tide | "Here comes the tide!" | the sea coming in (pirate ship, high tide) |
| bugle | "Da-da-da-DAA!" (a bugle call) | the tan army marching |
| pchoo | "Pchoo!" | a toy cannon firing |
| strike | "STRIIIKE!" | Alien Bowling |
| shh | "Shhhh…" | don't wake the dragon |

(Scrapped along the way: a sound-effects-model kid pack, and TTS engine takes — neither could make a convincing engine noise.)

## small — Backyard (compact rental gear)
| file | dur | prompt |
|---|---|---|
| engine | 4, loop | Compact mini excavator small diesel engine running steadily at medium revs, close mic, mechanical, seamless loop |
| shift | 0.6 | Small construction machine hydraulic control lever clunk and click |
| clunk | 0.6 | Small steel loader bucket bumping into a wooden garden edge, dull thunk |
| stall | 1.4 | Small diesel engine sputtering, coughing and stalling out |
| plop | 0.8 | A bucket of garden soil dumped onto the ground, soft thud and trickle |
| horn | 0.8 | Small electric horn on compact equipment, two short beeps |
| slide | 1.2 | Loose garden soil sliding and trickling down a small slope |
| tip | 1.2 | Small hydraulic tipper bed of a mini dumper raising, hydraulic whine and creak |
| place | 0.7 | Heavy wooden railway sleeper dropped onto garden dirt, solid thud |
| reverse | 0.5 | Single short high pitched chirp of a small machine reversing beeper |

## big — Job Site (heavy iron)
| file | dur | prompt |
|---|---|---|
| engine | 4, loop | Large diesel bulldozer engine running under load, deep rumbling exhaust and turbo whine, heavy machinery, seamless loop |
| shift | 0.8 | Heavy construction machine transmission gear shift clunk followed by a short air brake hiss |
| clunk | 0.7 | Heavy steel bulldozer blade hitting a concrete barrier, deep metallic thud |
| stall | 1.6 | Big diesel engine bogging down, coughing and stalling, turbo winding down |
| plop | 1.0 | Excavator bucket dumping a load of dirt and gravel, heavy rumble and pour |
| horn | 1.2 | Loud air horn of a heavy mining dump truck, two short blasts |
| slide | 1.2 | Large pile of dirt and gravel sliding down a slope, low rumble |
| tip | 1.4 | Hydraulic dump truck bed raising, strong hydraulic whine and steel creak |
| place | 0.8 | Concrete jersey barrier block set down onto gravel, very heavy thud |
| reverse | 0.6 | Single beep of a heavy construction vehicle backup alarm |

`win` for small/big is the synthesized chime (no recording).

## wagon — any tier, while you're pulling the cart (no engine, gears or beeper)
| file | dur | prompt |
|---|---|---|
| engine (wheels) | 4, loop | Metal garden cart with rubber wheels being pulled across a lawn and dirt, wheels rumbling, steel tub rattling and squeaking axle, steady, seamless loop |
| clunk | 0.8 | Empty steel garden cart bumping into a wooden edge, hollow metallic clank and rattle |
| tip | 1.5 | Tipping a metal garden cart tub over, hinge creak and steel scrape as soil slides out |
| horn | 0.8 | Classic bicycle bell, two quick rings |
| load | 0.8 | Shovel load of soil landing in an empty steel cart tub, metallic thud and gritty pour |
