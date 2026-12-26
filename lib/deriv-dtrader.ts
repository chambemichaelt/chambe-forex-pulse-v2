export type DerivContractType =
  | 'HIGHER' | 'LOWER' | 'MULTUP' | 'MULTDOWN' | 'UPORDOWN'
  | 'EXPIRYRANGE' | 'ONETOUCH' | 'CALLE' | 'ASIAND' | 'EXPIRYRANGEE'
  | 'DIGITDIFF' | 'DIGITMATCH' | 'PUTE' | 'DIGITUNDER' | 'NOTOUCH'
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
  MULTUP: { label: 'Multipliers · Up', group: 'Multipliers', direction: 'up' },
  MULTDOWN: { label: 'Multipliers · Down', group: 'Multipliers', direction: 'down' },
  CALL: { label: 'Rise', group: 'Ups & Downs', direction: 'up' },
  PUT: { label: 'Fall', group: 'Ups & Downs', direction: 'down' },
  CALLE: { label: 'Rise (Allow equals)', group: 'Ups & Downs', direction: 'up' },
  PUTE: { label: 'Fall (Allow equals)', group: 'Ups & Downs', direction: 'down' },
  UPORDOWN: { label: 'Rise/Fall', group: 'Ups & Downs' },
  HIGHER: { label: 'Higher', group: 'Ups & Downs', direction: 'up' },
  LOWER: { label: 'Lower', group: 'Ups & Downs', direction: 'down' },
  ONETOUCH: { label: 'Touch', group: 'Highs & Lows' },
  NOTOUCH: { label: 'No Touch', group: 'Highs & Lows' },
  EXPIRYRANGE: { label: 'Ends Between', group: 'Highs & Lows' },
  EXPIRYRANGEE: { label: 'Ends Outside', group: 'Highs & Lows' },
  RANGE: { label: 'Stays Between', group: 'Highs & Lows' },
  EXPIRYMISS: { label: 'Goes Outside', group: 'Highs & Lows' },
  EXPIRYMISSE: { label: 'Does Not Go Outside', group: 'Highs & Lows' },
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

export function getDTraderContractGroups<T extends { contractType: string }>(contracts: T[]) {
  return DTRADER_GROUP_ORDER.map((group) => ({
    group,
    contracts: contracts.filter((item) => getDTraderContractPresentation(item.contractType).group === group),
  })).filter((item) => item.contracts.length > 0);
}

export function contractNeedsDuration(item?: DerivContractCatalogueItem | null): boolean {
  return Boolean(item?.minDuration || item?.maxDuration);
}

export function contractNeedsBarrier(item?: DerivContractCatalogueItem | null): boolean {
  return Number(item?.barriers ?? 0) > 0;
}
