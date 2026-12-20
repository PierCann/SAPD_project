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

export const CATALOGO_SFIDE = Symbol('CATALOGO_SFIDE');
