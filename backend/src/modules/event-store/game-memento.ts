export type Json = null | boolean | number | string | readonly Json[] | JsonObject;
export type JsonObject = { readonly [key: string]: Json };

function freeze(value: Json): void {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
}

export class GameMemento {
  readonly state: JsonObject;

  constructor(
    readonly sessionId: string,
    readonly roundNumber: number,
    readonly sequenceNumber: number,
    state: JsonObject,
  ) {
    this.state = structuredClone(state);
    freeze(this.state);
    Object.freeze(this);
  }
}
