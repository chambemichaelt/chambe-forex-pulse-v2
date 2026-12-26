export type DerivContractType =
  | 'HIGHER' | 'LOWER' | 'MULTUP' | 'MULTDOWN' | 'UPORDOWN'
  | 'EXPIRYRANGE' | 'ONETOUCH' | 'CALLE' | 'ASIAND' | 'EXPIRYRANGEE'
  | 'DIGITDIFF' | 'DIGITMATCH' | 'DIGITOVER' | 'PUTE' | 'DIGITUNDER' | 'NOTOUCH'
  | 'CALL' | 'RANGE' | 'DIGITODD' | 'PUT' | 'ASIANU' | 'EXPIRYMISSE'
  | 'EXPIRYMISS' | 'DIGITEVEN' | 'TICKHIGH' | 'TICKLOW' | 'RESETCALL'
  | 'RESETPUT' | 'RUNHIGH' | 'RUNLOW' | 'ACCU' | 'VANILLALONGCALL'
  | 'VANILLALONGPUT' | 'TURBOSLONG' | 'TURBOSSHORT';

export type DerivContractCatalogueItem = {
  contractType: DerivContractType | string;
  category?: string;
  market?: string;
  submarket?: string;
  expiryType?: string;
  minDuration?: string | null;
  maxDuration?: string | null;
  barriers?: number | null;
};

export type DTraderContractGroup =
  | 'Multipliers'
  | 'Ups & Downs'
  | 'Highs & Lows'
  | 'Digits'
  | 'Vanillas'
  | 'Turbo'
  | 'Accumulators'
  | 'Other';

type ContractPresentation = { label: string; group: DTraderContractGroup; direction?: 'up' | 'down' };

const PRESENTATION: Record<string, ContractPresentation> = {
  MULTUP: { label: 'Multipliers', group: 'Multipliers', direction: 'up' },
  MULTDOWN: { label: 'Multipliers', group: 'Multipliers', direction: 'down' },
  CALL: { label: 'Rise', group: 'Ups & Downs', direction: 'up' },
  PUT: { label: 'Fall', group: 'Ups & Downs', direction: 'down' },
  CALLE: { label: 'Rise (Allow equals)', group: 'Ups & Downs', direction: 'up' },
  PUTE: { label: 'Fall (Allow equals)', group: 'Ups & Downs', direction: 'down' },
  HIGHER: { label: 'Higher', group: 'Ups & Downs', direction: 'up' },
  LOWER: { label: 'Lower', group: 'Ups & Downs', direction: 'down' },
  ONETOUCH: { label: 'Touch', group: 'Highs & Lows' },
  NOTOUCH: { label: 'No Touch', group: 'Highs & Lows' },
  EXPIRYRANGE: { label: 'Ends Between', group: 'Highs & Lows' },

  RANGE: { label: 'Stays Between', group: 'Highs & Lows' },
  UPORDOWN: { label: 'Goes Outside', group: 'Highs & Lows' },
  EXPIRYMISS: { label: 'Ends Outside', group: 'Highs & Lows' },

  DIGITMATCH: { label: 'Matches', group: 'Digits' },
  DIGITDIFF: { label: 'Differs', group: 'Digits' },
  DIGITEVEN: { label: 'Even', group: 'Digits' },
  DIGITODD: { label: 'Odd', group: 'Digits' },
  DIGITOVER: { label: 'Over', group: 'Digits' },
  DIGITUNDER: { label: 'Under', group: 'Digits' },
  VANILLALONGCALL: { label: 'Call', group: 'Vanillas', direction: 'up' },
  VANILLALONGPUT: { label: 'Put', group: 'Vanillas', direction: 'down' },
  TURBOSLONG: { label: 'Turbo Up', group: 'Turbo', direction: 'up' },
  TURBOSSHORT: { label: 'Turbo Down', group: 'Turbo', direction: 'down' },
  ACCU: { label: 'Accumulators', group: 'Accumulators' },
  ASIAND: { label: 'Asian Down', group: 'Other', direction: 'down' },
  ASIANU: { label: 'Asian Up', group: 'Other', direction: 'up' },
  TICKHIGH: { label: 'Highest Tick', group: 'Other' },
  TICKLOW: { label: 'Lowest Tick', group: 'Other' },
  RESETCALL: { label: 'Reset Call', group: 'Other', direction: 'up' },
  RESETPUT: { label: 'Reset Put', group: 'Other', direction: 'down' },
  RUNHIGH: { label: 'Run High', group: 'Other', direction: 'up' },
  RUNLOW: { label: 'Run Low', group: 'Other', direction: 'down' },
};

export const DTRADER_GROUP_ORDER: DTraderContractGroup[] = [
  'Multipliers', 'Ups & Downs', 'Highs & Lows', 'Digits', 'Vanillas', 'Turbo', 'Accumulators', 'Other',
];

export function getDTraderContractPresentation(contractType: string): ContractPresentation {
  return PRESENTATION[contractType] ?? { label: contractType, group: 'Other' };
}

export type DTraderContractFamily = { label: string; group: DTraderContractGroup; contractTypes: string[]; choices: Array<{ contractType: string; label: string }> };
const FAMILY_DEFINITIONS: DTraderContractFamily[] = [
  { label: 'Multipliers', group: 'Multipliers', contractTypes: ['MULTUP','MULTDOWN'], choices: [{ contractType: 'MULTUP', label: 'Up' }, { contractType: 'MULTDOWN', label: 'Down' }] },
  { label: 'Rise/Fall', group: 'Ups & Downs', contractTypes: ['CALL','PUT','CALLE','PUTE'], choices: [{ contractType: 'CALL', label: 'Rise' }, { contractType: 'PUT', label: 'Fall' }] },
  { label: 'Higher/Lower', group: 'Ups & Downs', contractTypes: ['HIGHER','LOWER'], choices: [{ contractType: 'HIGHER', label: 'Higher' }, { contractType: 'LOWER', label: 'Lower' }] },
  { label: 'Touch/No Touch', group: 'Highs & Lows', contractTypes: ['ONETOUCH','NOTOUCH'], choices: [{ contractType: 'ONETOUCH', label: 'Touch' }, { contractType: 'NOTOUCH', label: 'No Touch' }] },
  { label: 'Ends Between/Outside', group: 'Highs & Lows', contractTypes: ['EXPIRYRANGE','EXPIRYMISS'], choices: [{ contractType: 'EXPIRYRANGE', label: 'Ends Between' }, { contractType: 'EXPIRYMISS', label: 'Ends Outside' }] },
  { label: 'Stays Between/Goes Outside', group: 'Highs & Lows', contractTypes: ['RANGE','UPORDOWN'], choices: [{ contractType: 'RANGE', label: 'Stays Between' }, { contractType: 'UPORDOWN', label: 'Goes Outside' }] },
  { label: 'Matches/Differs', group: 'Digits', contractTypes: ['DIGITMATCH','DIGITDIFF'], choices: [{ contractType: 'DIGITMATCH', label: 'Matches' }, { contractType: 'DIGITDIFF', label: 'Differs' }] },
  { label: 'Even/Odd', group: 'Digits', contractTypes: ['DIGITEVEN','DIGITODD'], choices: [{ contractType: 'DIGITEVEN', label: 'Even' }, { contractType: 'DIGITODD', label: 'Odd' }] },
  { label: 'Over/Under', group: 'Digits', contractTypes: ['DIGITOVER','DIGITUNDER'], choices: [{ contractType: 'DIGITOVER', label: 'Over' }, { contractType: 'DIGITUNDER', label: 'Under' }] },
  { label: 'Call/Put', group: 'Vanillas', contractTypes: ['VANILLALONGCALL','VANILLALONGPUT'], choices: [{ contractType: 'VANILLALONGCALL', label: 'Call' }, { contractType: 'VANILLALONGPUT', label: 'Put' }] },
  { label: 'Turbo Up/Down', group: 'Turbo', contractTypes: ['TURBOSLONG','TURBOSSHORT'], choices: [{ contractType: 'TURBOSLONG', label: 'Up' }, { contractType: 'TURBOSSHORT', label: 'Down' }] },
  { label: 'Asian Up/Down', group: 'Other', contractTypes: ['ASIANU','ASIAND'], choices: [{ contractType: 'ASIANU', label: 'Up' }, { contractType: 'ASIAND', label: 'Down' }] },
  { label: 'Reset Call/Put', group: 'Other', contractTypes: ['RESETCALL','RESETPUT'], choices: [{ contractType: 'RESETCALL', label: 'Call' }, { contractType: 'RESETPUT', label: 'Put' }] },
  { label: 'Run High/Low', group: 'Other', contractTypes: ['RUNHIGH','RUNLOW'], choices: [{ contractType: 'RUNHIGH', label: 'High' }, { contractType: 'RUNLOW', label: 'Low' }] },
  { label: 'Tick High/Low', group: 'Other', contractTypes: ['TICKHIGH','TICKLOW'], choices: [{ contractType: 'TICKHIGH', label: 'High' }, { contractType: 'TICKLOW', label: 'Low' }] },
  { label: 'Accumulators', group: 'Accumulators', contractTypes: ['ACCU'], choices: [{ contractType: 'ACCU', label: 'Accumulators' }] },
];

export function getDTraderContractFamilies<T extends { contractType: string }>(contracts: T[]) {
  const available = new Set(contracts.map((item) => item.contractType));
  const families = FAMILY_DEFINITIONS.map((family) => {
    let choices = family.choices.filter((choice) => available.has(choice.contractType));
    if (family.label === 'Rise/Fall') {
      if (!available.has('CALL') && available.has('CALLE')) choices = [...choices, { contractType: 'CALLE', label: 'Rise' }];
      if (!available.has('PUT') && available.has('PUTE')) choices = [...choices, { contractType: 'PUTE', label: 'Fall' }];
    }
    return { ...family, choices };
  }).filter((family) => family.choices.length > 0);
  const known = new Set(FAMILY_DEFINITIONS.flatMap((family) => family.contractTypes));
  const other = contracts.filter((item) => !known.has(item.contractType)).map((item) => ({ label: getDTraderContractPresentation(item.contractType).label, group: 'Other' as const, contractTypes: [item.contractType], choices: [{ contractType: item.contractType, label: getDTraderContractPresentation(item.contractType).label }] }));
  return [...families, ...other];
}

export function getDTraderFamilyForContract(contractType: string): DTraderContractFamily {
  return FAMILY_DEFINITIONS.find((family) => family.contractTypes.includes(contractType)) ?? { label: getDTraderContractPresentation(contractType).label, group: 'Other', contractTypes: [contractType], choices: [{ contractType, label: getDTraderContractPresentation(contractType).label }] };
}

export function getDTraderContractGroups<T extends { contractType: string }>(contracts: T[]) {
  return DTRADER_GROUP_ORDER.map((group) => ({
    group,
    contracts: contracts.filter((item) => getDTraderContractPresentation(item.contractType).group === group),
  })).filter((item) => item.contracts.length > 0);
}



export function contractNeedsDuration(item?: DerivContractCatalogueItem | null): boolean {
  if (!item) return false;
  if (['MULTUP', 'MULTDOWN', 'ACCU'].includes(item.contractType) || item.expiryType === 'endtime') return false;
  const hasPositiveDuration = (value?: string | null) => {
    const match = value?.trim().match(/^(\\d+)([smhdt])$/i);
    return Boolean(match && Number(match[1]) > 0);
  };
  return hasPositiveDuration(item.minDuration) || hasPositiveDuration(item.maxDuration);
}

export function contractNeedsBarrier(item?: DerivContractCatalogueItem | null): boolean {
  if (!item || ['ACCU', 'TURBOSLONG', 'TURBOSSHORT'].includes(item.contractType)) return false;
  return Number(item.barriers ?? 0) > 0;
}
