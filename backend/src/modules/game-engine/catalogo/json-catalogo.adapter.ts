// Percorso nel repo: backend/src/modules/game-engine/catalogo/json-catalogo.adapter.ts
//
// Adapter che implementa la porta leggendo le sfide dal file sfide.json.
// Il file viene letto e validato UNA volta sola, all'avvio.

import { readFileSync } from 'fs';
import { join } from 'path';
import { Sfida } from '../../../shared/sfida';
import { CatalogoSfidePort, FiltroSfide } from './catalogo.port';
import { validaCatalogo } from './validatore-sfide';

export class JsonCatalogoAdapter implements CatalogoSfidePort {
  private readonly sfide: Sfida[];
  private readonly perId: Map<string, Sfida>;

  constructor(percorsoFile: string = join(__dirname, 'sfide.json')) {
    const contenuto = readFileSync(percorsoFile, 'utf-8');
    this.sfide = validaCatalogo(JSON.parse(contenuto));
    this.perId = new Map(this.sfide.map((s) => [s.id, s]));
  }

  trovaPerId(id: string): Sfida | undefined {
    return this.perId.get(id);
  }

  elenca(filtro: FiltroSfide = {}): Sfida[] {
    return this.sfide.filter(
      (s) =>
        (filtro.tipo === undefined || s.tipo === filtro.tipo) &&
        (filtro.difficolta === undefined || s.difficolta === filtro.difficolta) &&
        (filtro.pattern === undefined || s.pattern === filtro.pattern),
    );
  }
}
