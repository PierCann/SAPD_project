import { ChallengeData, ChallengeType } from '../../../shared/challenge-data';

export interface ChallengeFilter {
  tipo?: ChallengeType;
  difficolta?: number;
  pattern?: string;
}

export interface ChallengeCatalogPort {
  findById(id: string): ChallengeData | undefined;
  list(filtro?: ChallengeFilter): ChallengeData[];
}

export const CHALLENGE_CATALOG = Symbol('CHALLENGE_CATALOG');
