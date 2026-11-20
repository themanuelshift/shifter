# Sound prompts (ElevenLabs text-to-sound-effects)

One generation per file. Durations in seconds; `loop` = seamless loop. Regenerate any clip with the same prompt (or tweak it) and save it over the file.

## kid — Sandbox (two voices doing the noises; the game picks a take at random)
Text-to-speech, model `eleven_v3`, stability 0.3 (engine 0.5). `<event>.mp3` = **Teddy Twinkle – Cute Cartoon Boy** (`XjGYkUkzth8BPs29fmcV`); `<event>_2.mp3` = **Jessica – Playful, Bright, Warm** (`cgSgspJ2msm6clMCkdW9`). Silence is trimmed at load. Engine loops are played as overlapping crossfaded grains from the clip's steady section (found automatically) and pitched with the revs.

| event | Teddy line | Jessica line |
|---|---|---|
| engine | [excited] Brrrr…rrrm (≈190 r's) — model `eleven_multilingual_v2`, stability 0.75, speed 0.7 → a ~16 s steady take | — |
| shift | [excited] Nyeeeeeeow! | [playful] Nyeeeeeeow! |
| clunk | Bonk! | [playful] Bonk! |
| stall | Pfffffbbbbbbbt... [sighs] uh oh. | Pfffffbbbbbbbt... [laughs] uh oh! |
| plop | [whispers] Pssshhh. | [whispers] Pssshhh. |
| horn | [excited] Beep beep! | [playful] Beep beep! |
| slide | [whispers] Shhhhhhhhhhhh. | [whispers] Shhhhhhhhhhhh. |
| win | [excited] Yaaaaaay! We did it! | [excited] Yaaaaaay! You did it! |
| tip | [excited] Wheeeeeeee! | [playful] Wheeeeeeee! |
| place | Dunk! | [playful] Dunk! |
| reverse | Beep. | Beep. |

(The first kid pack, made with the sound-effects model, was scrapped: it couldn't do a kid making truck noises.)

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
