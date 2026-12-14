// Levels of automation of decision and action selection, after
// Parasuraman, Sheridan & Wickens (2000); "the computer" is read as "the AI".
// Single source for level texts and band colours (design.md §6.1).

export const LEVELS = [
  { level: 1, label: 'Manual, no AI assistance', meaning: 'The AI offers no assistance: the human takes all decisions and actions.' },
  { level: 2, label: 'AI offers all alternatives', meaning: 'The AI offers a complete set of decision/action alternatives.' },
  { level: 3, label: 'AI narrows to a few options', meaning: 'The AI narrows the selection down to a few.' },
  { level: 4, label: 'AI suggests one option', meaning: 'The AI suggests one alternative.' },
  { level: 5, label: 'AI acts if the human approves', meaning: 'The AI executes its suggestion if the human approves.' },
  { level: 6, label: 'AI acts unless the human vetoes in time', meaning: 'The AI allows the human a restricted time to veto before automatic execution.' },
  { level: 7, label: 'AI acts, then always informs', meaning: 'The AI executes automatically, then necessarily informs the human.' },
  { level: 8, label: 'AI acts, informs only if asked', meaning: 'The AI executes automatically and informs the human only if asked.' },
  { level: 9, label: 'AI acts, informs only if it decides to', meaning: 'The AI executes automatically and informs the human only if it decides to.' },
  { level: 10, label: 'AI fully autonomous', meaning: 'The AI decides everything and acts autonomously, ignoring the human.' }
];

export const BANDS = [
  { id: 'manual', name: 'Manual', range: '1', levels: [1], description: 'The human does it.',
    fill: '#4b5563', text: '#ffffff', tint: '#f3f4f6', tintBorder: '#c9cdd4', tintText: '#374151' },
  { id: 'support', name: 'Decision support', range: '2–4', levels: [2, 3, 4], description: 'The human decides.',
    fill: '#1d4ed8', text: '#ffffff', tint: '#eff4ff', tintBorder: '#bfd0f5', tintText: '#1e3a8a' },
  { id: 'shared', name: 'Shared', range: '5–6', levels: [5, 6], description: 'The human approves or vetoes.',
    fill: '#fdba74', text: '#111827', tint: '#fff7ed', tintBorder: '#fed7aa', tintText: '#9a3412' },
  { id: 'automated', name: 'Automated', range: '7–9', levels: [7, 8, 9], description: 'The human is informed.',
    fill: '#c2410c', text: '#ffffff', tint: '#ffedd5', tintBorder: '#fb923c', tintText: '#7c2d12' },
  { id: 'autonomous', name: 'Autonomous', range: '10', levels: [10], description: 'The AI acts alone.',
    fill: '#7f1d1d', text: '#ffffff', tint: '#fef2f2', tintBorder: '#f2c4c4', tintText: '#7f1d1d' }
];

export const AI_LANE_COLORS = { fill: '#f5f3ff', stroke: '#7c3aed' };

export const isValidLevel = (n) => Number.isInteger(n) && n >= 1 && n <= 10;

export const bandOf = (level) => BANDS.find((b) => b.levels.includes(level));

export const levelInfo = (level) => LEVELS[level - 1];

export const annotationText = (level) => `Automation L${level}: ${LEVELS[level - 1].label}`;
