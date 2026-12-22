import { readFileSync } from 'fs';
import { join } from 'path';
import { ChallengeData } from '../../../shared/challenge-data';
import { ChallengeCatalogPort, ChallengeFilter } from './challenge-catalog.port';
import { validateCatalog } from './catalog-validator';

export class JsonCatalogAdapter implements ChallengeCatalogPort {
  private readonly sfide: ChallengeData[];
  private readonly perId: Map<string, ChallengeData>;

  constructor(percorsoFile: string = join(__dirname, 'sfide.json')) {
    const contenuto = readFileSync(percorsoFile, 'utf-8');
    this.sfide = validateCatalog(JSON.parse(contenuto));
    this.perId = new Map(this.sfide.map((s) => [s.id, s]));
  }

  findById(id: string): ChallengeData | undefined {
    return this.perId.get(id);
  }

  list(filtro: ChallengeFilter = {}): ChallengeData[] {
    return this.sfide.filter(
      (s) =>
        (filtro.tipo === undefined || s.tipo === filtro.tipo) &&
        (filtro.difficolta === undefined || s.difficolta === filtro.difficolta) &&
        (filtro.pattern === undefined || s.pattern === filtro.pattern),
    );
  }
}
