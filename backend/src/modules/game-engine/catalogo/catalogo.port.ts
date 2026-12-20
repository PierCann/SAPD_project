// Percorso nel repo: backend/src/modules/game-engine/catalogo/catalogo.port.ts
//
// Porta (interfaccia) del catalogo sfide. Il dominio conosce solo questa
// interfaccia, non sa se le sfide arrivano da un file JSON o da un database.

import { Sfida, TipoSfida } from '../../../shared/sfida';

export interface FiltroSfide {
  tipo?: TipoSfida;
  difficolta?: number;
  pattern?: string;
}

export interface CatalogoSfidePort {
  trovaPerId(id: string): Sfida | undefined;
  elenca(filtro?: FiltroSfide): Sfida[];
}

// Token per l'iniezione delle dipendenze in NestJS
export const CATALOGO_SFIDE = Symbol('CATALOGO_SFIDE');
