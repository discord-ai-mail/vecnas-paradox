export type PongalVariant = 'suriya' | 'maatu' | 'thiruvalluvar' | 'ulavar' | 'kaanum';

export type SeasonId =
  | 'christmas'
  | 'new_year'
  | 'suriya_pongal'
  | 'maatu_pongal'
  | 'thiruvalluvar_pongal'
  | 'ulavar_thirunaal'
  | 'kaanum_pongal'
  | 'hawkins';

export interface SeasonConfig {
  id: SeasonId;
  label: string;
  tamilLabel?: string;
  greeting: string;
  shortGreeting: string;
  actionLabel: string;
  celebrateEmote: string;
  revealYear: string;
  pongalVariant?: PongalVariant;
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

export const PONGAL_SEASON_IDS: SeasonId[] = [
  'suriya_pongal',
  'maatu_pongal',
  'thiruvalluvar_pongal',
  'ulavar_thirunaal',
  'kaanum_pongal',
];

export function isPongalSeason(id: SeasonId): boolean {
  return PONGAL_SEASON_IDS.includes(id);
}

/**
 * True during New Year (Jan 1 – Jan 10) AND after Jan 13 during Pongal main days
 * so the New Year 2027 visual effect follows seamlessly alongside Pongal.
 */
export function hasNewYearEffectFollow(date: Date = new Date()): boolean {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  return month === 1 && ((day >= 1 && day <= 10) || (day >= 14 && day <= 18));
}

/**
 * Strictly automatic calendar-based seasonal detection:
 * - Dec 15 – Dec 31 (through 23:59:59): Christmas
 * - Jan 1 00:00:00 – Jan 10 23:59:59 (accurately 01-01-2027 00:00): New Year 2027
 * - Jan 14 – Jan 18 (after Jan 13): Main Tamil Pongal days
 *   (Suriya Pongal, Maatu Pongal, Thiruvalluvar Pongal, Ulavar Thirunaal, Kaanum Pongal)
 * - Otherwise: Hawkins Night
 */
export function detectCurrentSeason(date: Date = new Date()): SeasonId {
  const month = date.getMonth() + 1; // 1-12
  const day = date.getDate(); // 1-31

  // Christmas season runs strictly through Dec 31 23:59:59
  if (month === 12 && day >= 15) return 'christmas';

  // New Year 2027 begins accurately at 01-01-2027 00:00:00 through 10-01-2027 23:59:59
  if (month === 1 && day >= 1 && day <= 10) return 'new_year';

  // Main Tamil Pongal days after Jan 13
  if (month === 1 && day === 14) return 'suriya_pongal';
  if (month === 1 && day === 15) return 'maatu_pongal';
  if (month === 1 && day === 16) return 'thiruvalluvar_pongal';
  if (month === 1 && day === 17) return 'ulavar_thirunaal';
  if (month === 1 && day === 18) return 'kaanum_pongal';

  return 'hawkins';
}

/**
 * Returns the automatic seasonal sequence for the given date.
 * - After Jan 13 (Jan 14 – Jan 18): starts on today's exact Tamil Pongal day and
 *   automatically follows with New Year 2027 sequentially alongside all 5 main Pongal days.
 * - On all other dates: returns the single automatic season for that date.
 */
export function getAutoSeasonSequence(date: Date = new Date()): SeasonId[] {
  const todaySeason = detectCurrentSeason(date);

  if (isPongalSeason(todaySeason)) {
    const startIdx = PONGAL_SEASON_IDS.indexOf(todaySeason);
    const rotated = [
      ...PONGAL_SEASON_IDS.slice(startIdx),
      ...PONGAL_SEASON_IDS.slice(0, startIdx),
    ];
    // Carry the New Year 2027 effect sequentially alongside all 5 main Pongal days
    return [
      rotated[0],
      'new_year',
      rotated[1],
      rotated[2],
      'new_year',
      rotated[3],
      rotated[4],
    ];
  }

  return [todaySeason];
}

export const SEASON_CONFIGS: Record<SeasonId, SeasonConfig> = {
  christmas: {
    id: 'christmas',
    label: 'Christmas',
    greeting: 'Merry Christmas',
    shortGreeting: 'Winter Frost',
    actionLabel: 'Snow Flurry',
    celebrateEmote: 'Merry Christmas!',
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
    label: 'New Year 2027',
    greeting: 'Happy New Year 2027',
    shortGreeting: '2027 Reveal',
    actionLabel: 'Launch 2027',
    celebrateEmote: 'Happy New Year 2027!',
    revealYear: '2027',
    bgGradient:
      'radial-gradient(ellipse at 40% 22%, rgba(49, 46, 129, 0.72) 0%, rgba(15, 23, 42, 0.91) 56%, rgba(4, 6, 14, 0.97) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(253, 224, 71, 0.18) 0%, rgba(99, 102, 241, 0.12) 40%, rgba(4, 6, 14, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(251, 191, 36, 0.26), inset 0 0 32px rgba(125, 211, 252, 0.3)',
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
  suriya_pongal: {
    id: 'suriya_pongal',
    label: 'Suriya Pongal',
    tamilLabel: 'சூரிய பொங்கல்',
    greeting: 'Happy Suriya Pongal',
    shortGreeting: 'Pongalo Pongal',
    actionLabel: 'Boil Pongal',
    celebrateEmote: 'Pongalo Pongal!',
    revealYear: '2027',
    pongalVariant: 'suriya',
    bgGradient:
      'radial-gradient(ellipse at 34% 28%, rgba(217, 119, 6, 0.62) 0%, rgba(120, 53, 15, 0.85) 54%, rgba(20, 10, 8, 0.96) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(253, 224, 71, 0.2) 0%, rgba(234, 88, 12, 0.1) 38%, rgba(18, 9, 10, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(251, 191, 36, 0.32), inset 0 0 28px rgba(253, 224, 71, 0.38)',
    accent: '#FBBF24',
    secondary: '#4ADE80',
    buntingColors: ['#4ADE80', '#FBBF24', '#FB923C', '#F43F5E'],
    mtnLeftTop: 'rgba(253,224,71,0.38)',
    mtnLeftBottom: 'rgba(120,53,15,0.74)',
    mtnRightTop: 'rgba(69,26,3,0.82)',
    mtnRightBottom: 'rgba(28,12,8,0.96)',
    groundTop: 'rgba(254,243,199,0.4)',
    groundBevel: '#FBBF24',
    particleKind: 'petals',
    particleColors: ['#FDE047', '#FBBF24', '#FB923C', '#4ADE80', '#F43F5E'],
    hasFrostWeb: false,
    hasFireworks: false,
    hasPongalPot: true,
    hasFairyLights: false,
    hasChristmasTree: false,
    hasThoranam: true,
    hasYearReveal: false,
  },
  maatu_pongal: {
    id: 'maatu_pongal',
    label: 'Maatu Pongal',
    tamilLabel: 'மாட்டுப் பொங்கல்',
    greeting: 'Happy Maatu Pongal',
    shortGreeting: 'Sacred Bull Day',
    actionLabel: 'Ring Bull Bells',
    celebrateEmote: 'Maatu Pongal Vazhthukkal!',
    revealYear: '2027',
    pongalVariant: 'maatu',
    bgGradient:
      'radial-gradient(ellipse at 34% 26%, rgba(190, 52, 42, 0.62) 0%, rgba(124, 45, 18, 0.85) 54%, rgba(20, 8, 10, 0.96) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(251, 146, 60, 0.2) 0%, rgba(225, 29, 72, 0.09) 38%, rgba(20, 8, 10, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(251, 146, 60, 0.3), inset 0 0 28px rgba(253, 224, 71, 0.34)',
    accent: '#FB923C',
    secondary: '#FDE047',
    buntingColors: ['#F43F5E', '#FDE047', '#FB923C', '#4ADE80'],
    mtnLeftTop: 'rgba(251,146,60,0.36)',
    mtnLeftBottom: 'rgba(124,45,18,0.78)',
    mtnRightTop: 'rgba(76,20,14,0.86)',
    mtnRightBottom: 'rgba(26,10,8,0.96)',
    groundTop: 'rgba(254,215,170,0.36)',
    groundBevel: '#FB923C',
    particleKind: 'petals',
    particleColors: ['#FB923C', '#F43F5E', '#FDE047', '#FBBF24', '#FFF7ED'],
    hasFrostWeb: false,
    hasFireworks: false,
    hasPongalPot: true,
    hasFairyLights: false,
    hasChristmasTree: false,
    hasThoranam: true,
    hasYearReveal: false,
  },
  thiruvalluvar_pongal: {
    id: 'thiruvalluvar_pongal',
    label: 'Thiruvalluvar Pongal',
    tamilLabel: 'திருவள்ளுவர் தினம்',
    greeting: 'Thiruvalluvar Day',
    shortGreeting: 'Thirukkural Glow',
    actionLabel: 'Light Lamp',
    celebrateEmote: 'Thirukkural Wisdom!',
    revealYear: '2027',
    pongalVariant: 'thiruvalluvar',
    bgGradient:
      'radial-gradient(ellipse at 36% 24%, rgba(180, 114, 24, 0.58) 0%, rgba(69, 39, 14, 0.88) 56%, rgba(16, 11, 8, 0.97) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(254, 243, 199, 0.18) 0%, rgba(217, 119, 6, 0.1) 40%, rgba(16, 11, 8, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(252, 211, 77, 0.28), inset 0 0 28px rgba(254, 243, 199, 0.34)',
    accent: '#FCD34D',
    secondary: '#FEF3C7',
    buntingColors: ['#FCD34D', '#FEF3C7', '#F59E0B', '#FB923C'],
    mtnLeftTop: 'rgba(254,243,199,0.3)',
    mtnLeftBottom: 'rgba(92,51,18,0.8)',
    mtnRightTop: 'rgba(56,31,12,0.88)',
    mtnRightBottom: 'rgba(20,12,7,0.97)',
    groundTop: 'rgba(254,243,199,0.34)',
    groundBevel: '#FCD34D',
    particleKind: 'petals',
    particleColors: ['#FEF3C7', '#FCD34D', '#F59E0B', '#FBBF24', '#FDE68A'],
    hasFrostWeb: false,
    hasFireworks: false,
    hasPongalPot: true,
    hasFairyLights: false,
    hasChristmasTree: false,
    hasThoranam: true,
    hasYearReveal: false,
  },
  ulavar_thirunaal: {
    id: 'ulavar_thirunaal',
    label: 'Ulavar Thirunaal',
    tamilLabel: 'உழவர் திருநாள்',
    greeting: 'Happy Ulavar Thirunaal',
    shortGreeting: 'Farmers’ Harvest',
    actionLabel: 'Harvest Blessings',
    celebrateEmote: 'Ulavar Thirunaal Vazhthukkal!',
    revealYear: '2027',
    pongalVariant: 'ulavar',
    bgGradient:
      'radial-gradient(ellipse at 34% 26%, rgba(22, 128, 72, 0.6) 0%, rgba(20, 83, 45, 0.84) 52%, rgba(12, 20, 12, 0.96) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(74, 222, 128, 0.16) 0%, rgba(251, 191, 36, 0.12) 40%, rgba(12, 20, 12, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(74, 222, 128, 0.24), inset 0 0 28px rgba(251, 191, 36, 0.34)',
    accent: '#4ADE80',
    secondary: '#FDE047',
    buntingColors: ['#4ADE80', '#FDE047', '#FBBF24', '#86EFAC'],
    mtnLeftTop: 'rgba(134,239,172,0.34)',
    mtnLeftBottom: 'rgba(20,83,45,0.78)',
    mtnRightTop: 'rgba(16,60,34,0.86)',
    mtnRightBottom: 'rgba(10,24,14,0.96)',
    groundTop: 'rgba(220,252,231,0.34)',
    groundBevel: '#4ADE80',
    particleKind: 'petals',
    particleColors: ['#4ADE80', '#FDE047', '#FBBF24', '#86EFAC', '#FEF08A'],
    hasFrostWeb: false,
    hasFireworks: false,
    hasPongalPot: true,
    hasFairyLights: false,
    hasChristmasTree: false,
    hasThoranam: true,
    hasYearReveal: false,
  },
  kaanum_pongal: {
    id: 'kaanum_pongal',
    label: 'Kaanum Pongal',
    tamilLabel: 'காணும் பொங்கல்',
    greeting: 'Happy Kaanum Pongal',
    shortGreeting: 'Festive Reunion',
    actionLabel: 'Light Lanterns',
    celebrateEmote: 'Kaanum Pongal Joy!',
    revealYear: '2027',
    pongalVariant: 'kaanum',
    bgGradient:
      'radial-gradient(ellipse at 36% 24%, rgba(217, 70, 92, 0.56) 0%, rgba(124, 45, 58, 0.82) 54%, rgba(22, 10, 14, 0.96) 100%)',
    dashboardGlow:
      'radial-gradient(ellipse at 50% 0%, rgba(251, 113, 133, 0.18) 0%, rgba(251, 191, 36, 0.12) 40%, rgba(22, 10, 14, 0) 74%)',
    rimShadow:
      'inset 0 0 115px rgba(251, 113, 133, 0.26), inset 0 0 28px rgba(253, 224, 71, 0.34)',
    accent: '#FB7185',
    secondary: '#FDE047',
    buntingColors: ['#FB7185', '#FDE047', '#FB923C', '#4ADE80'],
    mtnLeftTop: 'rgba(253,164,175,0.34)',
    mtnLeftBottom: 'rgba(136,19,55,0.74)',
    mtnRightTop: 'rgba(76,18,34,0.84)',
    mtnRightBottom: 'rgba(24,10,16,0.96)',
    groundTop: 'rgba(255,228,230,0.36)',
    groundBevel: '#FB7185',
    particleKind: 'petals',
    particleColors: ['#FB7185', '#FDE047', '#FB923C', '#F472B6', '#FBBF24'],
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
    actionLabel: 'Spark',
    celebrateEmote: 'Hawkins Forever!',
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
