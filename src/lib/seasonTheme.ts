export type SeasonId = 'christmas' | 'new_year' | 'pongal' | 'hawkins';
export type SeasonMode = 'auto' | SeasonId;

export interface SeasonConfig {
  id: SeasonId;
  label: string;
  greeting: string;
  shortGreeting: string;
  revealYear: string;
  bgGradient: string;
  dashboardGlow: string;
  rimShadow: string;
  accent: string;
  secondary: string;
  buntingColors: string[];
  mtnLeftTop: string;
  mtnLeftBottom: string;
  mtnRightTop: string;
  mtnRightBottom: string;
  groundTop: string;
  groundBevel: string;
  particleKind: 'snow' | 'confetti' | 'petals' | 'fireflies';
  particleColors: string[];
  hasFrostWeb: boolean;
  hasFireworks: boolean;
  hasPongalPot: boolean;
  hasFairyLights: boolean;
  hasChristmasTree: boolean;
  hasThoranam: boolean;
  hasYearReveal: boolean;
}

export const SEASON_IDS: SeasonId[] = ['christmas', 'new_year', 'pongal', 'hawkins'];
const STORAGE_KEY = 'vecna_season_mode_v1';

export function detectCurrentSeason(date: Date = new Date()): SeasonId {
  const month = date.getMonth() + 1; // 1-12
  const day = date.getDate(); // 1-31

  // Christmas season: Dec 15 - Dec 29
  if (month === 12 && day >= 15 && day <= 29) return 'christmas';
  // New Year celebration: Dec 30 - Jan 6
  if ((month === 12 && day >= 30) || (month === 1 && day <= 6)) return 'new_year';
  // Pongal harvest festival: Jan 12 - Jan 18
  if (month === 1 && day >= 12 && day <= 18) return 'pongal';

  return 'hawkins';
}

export function loadSeasonMode(): SeasonMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'auto' || raw === 'christmas' || raw === 'new_year' || raw === 'pongal' || raw === 'hawkins') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function saveSeasonMode(mode: SeasonMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export const SEASON_CONFIGS: Record<SeasonId, SeasonConfig> = {
  christmas: {
    id: 'christmas',
    label: 'Christmas',
    greeting: 'Merry Christmas',
    shortGreeting: 'Winter Frost',
    revealYear: '2027',
    bgGradient:
      'radial-gradient(ellipse at 36% 24%, rgba(28, 66, 106, 0.76) 0%, rgba(9, 24, 44, 0.9) 54%, rgba(4, 10, 18, 0.97) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(125, 211, 252, 0.22) 0%, rgba(56, 189, 248, 0.08) 38%, rgba(4, 10, 20, 0) 72%)',
    rimShadow:
      'inset 0 0 115px rgba(125, 211, 252, 0.34), inset 0 0 34px rgba(186, 230, 253, 0.54)',
    accent: '#7DD3FC',
    secondary: '#FDE68A',
    buntingColors: ['#F87171', '#4ADE80', '#FDE047', '#7DD3FC'],
    mtnLeftTop: 'rgba(186,230,253,0.38)',
    mtnLeftBottom: 'rgba(12,34,57,0.84)',
    mtnRightTop: 'rgba(15,41,66,0.88)',
    mtnRightBottom: 'rgba(6,18,32,0.96)',
    groundTop: 'rgba(224,242,254,0.52)',
    groundBevel: '#BAE6FD',
    particleKind: 'snow',
    particleColors: ['#FFFFFF', '#F0F9FF', '#BAE6FD', '#E0F2FE'],
    hasFrostWeb: true,
    hasFireworks: false,
    hasPongalPot: false,
    hasFairyLights: true,
    hasChristmasTree: true,
    hasThoranam: false,
    hasYearReveal: false,
  },
  new_year: {
    id: 'new_year',
    label: 'New Year',
    greeting: 'Happy New Year 2027',
    shortGreeting: '2027 Eve',
    revealYear: '2027',
    bgGradient:
      'radial-gradient(ellipse at 40% 22%, rgba(49, 46, 129, 0.7) 0%, rgba(15, 23, 42, 0.91) 56%, rgba(4, 6, 14, 0.97) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(253, 224, 71, 0.16) 0%, rgba(99, 102, 241, 0.12) 40%, rgba(4, 6, 14, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(251, 191, 36, 0.24), inset 0 0 32px rgba(125, 211, 252, 0.3)',
    accent: '#FDE047',
    secondary: '#38BDF8',
    buntingColors: ['#FDE047', '#38BDF8', '#FB7185', '#C084FC'],
    mtnLeftTop: 'rgba(253,224,71,0.24)',
    mtnLeftBottom: 'rgba(23,21,59,0.88)',
    mtnRightTop: 'rgba(15,23,42,0.92)',
    mtnRightBottom: 'rgba(5,7,18,0.97)',
    groundTop: 'rgba(199,210,254,0.34)',
    groundBevel: '#FDE047',
    particleKind: 'confetti',
    particleColors: ['#FDE047', '#38BDF8', '#FB7185', '#C084FC', '#F8FAFC', '#34D399'],
    hasFrostWeb: false,
    hasFireworks: true,
    hasPongalPot: false,
    hasFairyLights: true,
    hasChristmasTree: false,
    hasThoranam: false,
    hasYearReveal: true,
  },
  pongal: {
    id: 'pongal',
    label: 'Pongal',
    greeting: 'Happy Pongal',
    shortGreeting: 'Pongalo Pongal',
    revealYear: '2027',
    bgGradient:
      'radial-gradient(ellipse at 34% 28%, rgba(194, 88, 12, 0.6) 0%, rgba(67, 20, 7, 0.85) 55%, rgba(18, 9, 10, 0.96) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(251, 191, 36, 0.18) 0%, rgba(234, 88, 12, 0.09) 38%, rgba(18, 9, 10, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(251, 191, 36, 0.3), inset 0 0 28px rgba(253, 224, 71, 0.36)',
    accent: '#FBBF24',
    secondary: '#4ADE80',
    buntingColors: ['#4ADE80', '#FBBF24', '#FB923C', '#F43F5E'],
    mtnLeftTop: 'rgba(253,224,71,0.36)',
    mtnLeftBottom: 'rgba(120,53,15,0.72)',
    mtnRightTop: 'rgba(69,26,3,0.82)',
    mtnRightBottom: 'rgba(28,12,8,0.96)',
    groundTop: 'rgba(254,243,199,0.38)',
    groundBevel: '#FBBF24',
    particleKind: 'petals',
    particleColors: ['#FBBF24', '#FB923C', '#FDE047', '#4ADE80', '#F43F5E'],
    hasFrostWeb: false,
    hasFireworks: false,
    hasPongalPot: true,
    hasFairyLights: false,
    hasChristmasTree: false,
    hasThoranam: true,
    hasYearReveal: false,
  },
  hawkins: {
    id: 'hawkins',
    label: 'Hawkins',
    greeting: 'Hawkins Night',
    shortGreeting: 'Hawkins',
    revealYear: '2027',
    bgGradient:
      'radial-gradient(ellipse at 36% 24%, rgba(15, 38, 62, 0.72) 0%, rgba(10, 16, 26, 0.92) 56%, rgba(5, 5, 8, 0.97) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(0, 240, 255, 0.08) 0%, rgba(10, 16, 26, 0.06) 42%, rgba(5, 5, 8, 0) 76%)',
    rimShadow:
      'inset 0 0 110px rgba(0, 240, 255, 0.14), inset 0 0 28px rgba(231, 29, 54, 0.18)',
    accent: '#00F0FF',
    secondary: '#F59E0B',
    buntingColors: ['#00F0FF', '#FDE68A', '#FB7185', '#4ADE80'],
    mtnLeftTop: 'rgba(56,189,248,0.2)',
    mtnLeftBottom: 'rgba(10,16,26,0.9)',
    mtnRightTop: 'rgba(15,23,42,0.92)',
    mtnRightBottom: 'rgba(5,5,8,0.98)',
    groundTop: 'rgba(148,163,184,0.28)',
    groundBevel: '#38BDF8',
    particleKind: 'fireflies',
    particleColors: ['#FDE68A', '#00F0FF', '#BAE6FD'],
    hasFrostWeb: false,
    hasFireworks: false,
    hasPongalPot: false,
    hasFairyLights: true,
    hasChristmasTree: false,
    hasThoranam: false,
    hasYearReveal: false,
  },
};
