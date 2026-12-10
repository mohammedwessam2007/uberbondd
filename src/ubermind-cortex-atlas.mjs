// The UberMind cortex atlas: which part of the brain each record lives in. Shared by the live
// WebGL cortex (public/noetic/cortex.html, via data/cortex.js), the rendered poster/video and the
// Obsidian hub notes, so every view places the same record in the same place.
//
// Placement is a navigation map chosen by theme (strategy works in the frontal lobe, crowd and
// opinion works in the temporal lobe, and so on). It is not a claim about neuroscience.

export const ATLAS_VERSION = 'ubermind-cortex-atlas-1';

export const AREAS = [
  { id: 'prefrontal', name: 'Prefrontal cortex', role: 'Ethics, will and self-command', color: '#ff6a5c' },
  { id: 'frontal', name: 'Frontal lobe', role: 'Strategy, war and statecraft', color: '#ff9b42' },
  { id: 'motor', name: 'Motor cortex', role: 'Rhetoric, persuasion and practice', color: '#ffd447' },
  { id: 'parietal', name: 'Parietal lobe', role: 'Economics, law and society', color: '#8fe36b' },
  { id: 'occipital', name: 'Occipital lobe', role: 'Perception and theory of knowledge', color: '#39d0c4' },
  { id: 'temporal', name: 'Temporal lobe', role: 'Crowds, opinion and character', color: '#4a90ff' },
  { id: 'cingulate', name: 'Limbic system', role: 'Sentiment, love and belief', color: '#ff5ccf' },
  { id: 'hippocampus', name: 'Hippocampus', role: 'Dreams, memory and the unconscious', color: '#b46bff' },
  { id: 'amygdala', name: 'Amygdala', role: 'Emotion, threat and power', color: '#ff3d6e' },
  { id: 'thalamus', name: 'Thalamus', role: 'Relay: modern research and the reader', color: '#f2f4ff' },
  { id: 'cerebellum', name: 'Cerebellum', role: 'Balance: Tao, Confucius, Proverbs, James', color: '#8a7dff' },
  { id: 'brainstem', name: 'Brainstem', role: 'Survival core: the constitution', color: '#bfe6ff' },
  { id: 'spine', name: 'Spinal cord', role: 'The 890 founder ideas', color: '#e8f4ff' }
];

const PG = (area, ids) => ids.map(n => [`W:PG${n}`, area]);
export const WORK_AREA = Object.fromEntries([
  ...PG('frontal', [1232, 10827, 2464, 17405, 132, 13549, 1946, 7142, 3207, 67799, 3351, 3352, 3353]), ['W:LAB', 'frontal'],
  ...PG('prefrontal', [3800, 5682, 5683, 8438, 11224, 46129, 60422, 2680, 871, 10661, 56075, 64576, 39827, 1998, 4363, 52319, 52881, 39955, 38145, 19322, 34580, 20585]),
  ...PG('motor', [16317, 10731, 16287, 5116, 1672, 1636, 5427]),
  ...PG('parietal', [3300, 833, 6762, 1497, 7370, 46333, 2449, 2373, 34901, 4341, 24253, 1228]),
  ...PG('occipital', [4280, 48433, 9662, 4705, 59, 51635, 38427, 40097, 40868, 1643]),
  ...PG('temporal', [41386, 445, 6456, 61364, 78634, 35877, 53453, 11634, 75145, 44138, 46633, 58242, 9105, 575, 3581, 3582, 3583, 2944, 18269, 10715, 10741]),
  ...PG('cingulate', [67363, 1600, 2808, 621, 3296]),
  ...PG('hippocampus', [66048, 65903, 15489, 67332]),
  ...PG('amygdala', [1227]),
  ...PG('cerebellum', [216, 59709, 2017, 3330, 8020, 8021, 205, 57628]),
  ...PG('brainstem', [57634, 1656]), ['W:V9', 'brainstem'],
  ['W:RES', 'thalamus'], ['W:READER', 'thalamus']
]);

// Records that are not passages: where they sit.
export const KIND_AREA = { card: 'frontal', idea: 'spine', greene: 'amygdala', eq: 'cingulate', o46: 'hippocampus' };
export const DEFAULT_AREA = 'parietal';
export const areaOfWork = id => WORK_AREA[id] || DEFAULT_AREA;

/** Spinal colour for a founder idea by its Ω group (brain.json region index 0-4), else founder white. */
export const IDEA_COLORS = ['#ffb86b', '#ff6a5c', '#8fe36b', '#39d0c4', '#b46bff'];
