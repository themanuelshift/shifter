// The Dozer Guidebook: Grandpa's old operator's manual, kid-sized. Each page is a real dozing technique that the
// sand here rewards by about as much as a real site does (tools/realism.ts checks the numbers). Pages turn up
// as you play: when the game notices you could use one, or when you pull one off.

export type PageId = 'gears' | 'cut' | 'slot' | 'downhill' | 'short' | 'slopes' | 'float' | 'spread' | 'rocks';

export interface Page {
  id: PageId;
  icon: string;
  title: string;
  /** the one-line tip, shown when the page turns up */
  tip: string;
  /** why it works, on the page itself */
  why: string;
  /** how to do it here */
  how: string;
}

export const PAGES: Page[] = [
  { id: 'gears', icon: '⚙️', title: 'Low gear to push, high gear to come back',
    tip: 'Push in 1st, where the torque is. Shift up for the empty run back.',
    why: "A full blade needs all the engine's pull. Higher gears are quicker but weaker: shove a load in 3rd and it lugs, then stalls.",
    how: 'Q shifts down, E shifts up (LB / RB on a pad). Watch the LOAD bar.' },
  { id: 'cut', icon: '🔪', title: 'Cut to fill the blade',
    tip: 'Drop the blade to bite in and fill it, then carry the load.',
    why: 'Operators load, carry, spread. A blade held level just skims; cutting in fills it. Here that moves about 1.4 times the sand.',
    how: 'Hold Space (left mouse, RT) to cut. Let go and the blade floats at track level to carry.' },
  { id: 'slot', icon: '🛤️', title: 'Slot dozing',
    tip: 'Push down the same lane again: the ridges either side hold the spill in.',
    why: 'Sand rolls off the blade ends. In a slot it has nowhere to go but forward. Cat reckons up to 20% more per push; here it is about 10%.',
    how: 'Keep each push in the same track. Leave a ridge between lanes, and knock the ridges over at the end.' },
  { id: 'downhill', icon: '⬇️', title: 'Push downhill',
    tip: 'Pushing uphill is hard going. Push downhill when you can.',
    why: 'Going down, the slope helps the machine along and the load rolls ahead. Production charts give about 14% more on a 6% downgrade and 14% less going up it; it works out the same here.',
    how: 'Plan the job so loaded pushes run downhill and the empty trip comes back up.' },
  { id: 'short', icon: '📏', title: 'Keep pushes short',
    tip: 'Long pushes lose sand off the ends and time on the way back.',
    why: "Production falls steeply with push distance. Twice as far moves about 30% less sand a minute, and some of the load dribbles off as you go.",
    how: 'Cut close to where it has to go. For a long haul, bring a truck.' },
  { id: 'slopes', icon: '⛰️', title: 'Straight up and down, never across',
    tip: 'On a slope, drive straight up or down it. Across it, you tip.',
    why: 'Side-on, the high track lifts and over it goes. Real operators work up and down the fall line.',
    how: 'Turn to face up or down the slope before you move. Carry loads low.' },
  { id: 'float', icon: '🪶', title: 'Float over what you mustn\'t dig',
    tip: 'Near pipes, cables and lawns: let go of the blade and let it float.',
    why: 'A floating blade rides at track level and only shaves what sticks up. But if your tracks are down in a hole, the blade is too: don\'t cut a trench toward what you\'re protecting.',
    how: 'No button: the blade floats. Keep your tracks up on the finished level.' },
  { id: 'spread', icon: '🧈', title: 'Spread in lifts',
    tip: 'Lift the blade a touch while you push to lay the sand in a layer.',
    why: 'Fill goes on in thin layers, not one heap. A slightly raised blade leaves a layer behind as it goes, which is how you build a gentle ramp.',
    how: 'Hold Shift (right mouse, LT) while pushing a load. Each pass lays a layer.' },
  { id: 'rocks', icon: '🪨', title: 'Big rocks: 1st gear, dead centre',
    tip: 'Line big rocks up in the middle of the blade and push in 1st.',
    why: 'A heavy rock takes everything the engine has, and one riding near the blade end skates off sideways.',
    how: 'Square up behind it, drop to 1st, push slow and straight.' },
];

export const pageOf = (id: PageId) => PAGES.find(p => p.id === id)!;

/** pages only the grown-up jobs (?grown) can turn up: no toy scene has a buried service or a boulder */
export const GROWN_PAGES: PageId[] = ['float', 'rocks'];
