# Copy the developer's mouth-noise takes (Windows Sound Recorder, OneDrive) into public/audio/kid with the
# cue sheet's names, and list them in public/audio/manifest.json's kid pack.
# usage: python tools/import-takes.py "<Sound Recordings folder>" [--since 2026-11-30]
import json, os, re, shutil, sys, datetime

src = sys.argv[1]
since = sys.argv[sys.argv.index('--since') + 1] if '--since' in sys.argv else '2026-11-30'
cut = datetime.datetime.fromisoformat(since).timestamp()
dst = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio', 'kid')
man = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio', 'manifest.json')

# recorded file name (no .m4a) -> cue name; takes are numbered in this order (cue, cue_2, cue_3...)
RENAME = {
  'arrr1': 'arrr', 'arr2': 'arrr', 'aw': 'aww', 'bye1': 'byee', 'byee2': 'byee',
  'bleep1': 'bleep', 'bleep2': 'bleep', 'bleepcurious': 'bleep', 'bleepdefalated': 'bleep',
  'chomp1': 'chomp', 'chomp2': 'chomp', 'click1': 'click', 'click2': 'click', 'click3': 'click',
  'crash.big': 'crash', 'crash.small': 'crash', 'eep1': 'eep', 'eep2': 'eep', 'eep3': 'eep', 'eepcute': 'eep', 'eepcute2': 'eep',
  'fwip1': 'fwip', 'fwip2': 'fwip', 'hmm1': 'hmm', 'hmm2': 'hmm', 'hoorah2': 'hoorah', 'hothot2': 'hothot',
  'newtoy2': 'newtoy', 'nope2': 'nope', 'nope3': 'nope', 'ohno2': 'ohno', 'ohno3': 'ohno',
  'pchoo1': 'pchoo', 'pchoo2': 'pchoo', 'pchoo3': 'pchoo', 'roar1': 'roar', 'roar2': 'roar', 'snort2': 'snort',
  'splash1': 'splash', 'splash2': 'splash', 'splash3': 'splash', 'splash4': 'splash', 'wahwah2': 'wahwah',
  'whee': 'wheee', 'whee2': 'wheee', 'whoa1': 'whoa', 'whoa2': 'whoa', 'woo': 'wooo', 'yay2': 'yay', 'yay3': 'yay',
  # ordered takes: these play in a fixed order, so the order here matters
  'dinglow': 'ding', 'dingmid': 'ding', 'dinghigh': 'ding',
  'countdown_three': 'countdown', 'countdown_two': 'countdown', 'countdown_one': 'countdown', 'countdown_go': 'countdown',
  'lap_2': 'lap', 'lap_last': 'lap',
}
ORDER = ['dinglow', 'dingmid', 'dinghigh', 'countdown_three', 'countdown_two', 'countdown_one', 'countdown_go', 'lap_2', 'lap_last']
SKIP = {'threetwoonegoasoneline'}   # the countdown as one line: the four separate takes are used instead
# the machine noises recorded on Nov 20 are already in the game under their own names
TAKEN = {'engine', 'struggle', 'reverse', 'clunk', 'place', 'stall', 'win', 'shift', 'horn', 'tip'}

files = sorted(f for f in os.listdir(src) if f.lower().endswith('.m4a') and os.path.getmtime(os.path.join(src, f)) >= cut)
stems = [f[:-4] for f in files]
skipped = [s for s in stems if s in SKIP or s.startswith('Recording')]
stems = [s for s in stems if s not in skipped]
# ordered ones first in their set order, the rest alphabetical (so take numbering is stable)
stems.sort(key=lambda s: (ORDER.index(s) if s in ORDER else 99, s))
takes = {}
for s in stems:
  cue = RENAME.get(s, s)
  if cue in TAKEN: print('!! would overwrite an existing recording, skipped:', s); continue
  takes.setdefault(cue, []).append(s)

m = json.load(open(man, encoding='utf-8'))
kid = m['kid']
added = []
for cue, ss in sorted(takes.items()):
  for n, s in enumerate(ss):
    name = cue if n == 0 else f'{cue}_{n + 1}'
    shutil.copy2(os.path.join(src, s + '.m4a'), os.path.join(dst, name + '.m4a'))
    if name + '.m4a' not in kid: kid.append(name + '.m4a')
    added.append(name)
json.dump(m, open(man, 'w', encoding='utf-8'), indent=1)
print(len(takes), 'cues,', len(added), 'takes copied')
for cue, ss in sorted(takes.items()): print(f'  {cue}: {", ".join(ss)}')
print('not imported:', ', '.join(skipped))
