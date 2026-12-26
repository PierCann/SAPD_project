import { JsonCatalogAdapter } from '../src/modules/game-engine/catalogo/json-catalog.adapter';
import {
  challengeFactories, ClassRoleChallenge, FindBugChallenge, RecognizePatternChallenge,
} from '../src/modules/game-engine/challenge-factories';
import { validateCatalog } from '../src/modules/game-engine/catalogo/catalog-validator';
import { toPublicChallenge } from '../src/shared/challenge-data';
import { RoundSource } from '../src/modules/transport/round-source';

const catalog = new JsonCatalogAdapter();
const questions = catalog.list();
const source = new RoundSource(catalog);

it('creates the product matching each question type', () => {
  const products = {
    RICONOSCI_PATTERN: RecognizePatternChallenge, TROVA_ERRORE: FindBugChallenge, RUOLO_CLASSE: ClassRoleChallenge,
  };
  expect(new Set(questions.map(q => q.tipo)).size).toBe(3);
  for (const question of questions) {
    const challenge = challengeFactories[question.tipo].createChallenge(question);
    expect(challenge).toBeInstanceOf(products[question.tipo]);
    expect(challenge).toMatchObject({ id: question.id, version: question.versione });
  }
});

it('accepts only the correct option and rejects unknown ones', () => {
  for (const question of questions) {
    const { challenge, durationMs } = source.get(question.id);
    if (question.answerMode === 'MULTIPLE') {
      const { length } = question.risposteCorretteIds;
      expect(challenge.evaluate(question.risposteCorretteIds)).toEqual({ correct: length, total: length });
      expect(challenge.evaluate(question.risposteCorretteIds.slice(1))).toEqual({ correct: length - 1, total: length });
      expect(() => challenge.evaluate(question.risposteCorretteIds[0])).toThrow('Expected a list of options');
      expect(durationMs).toBe(45000);
      continue;
    }
    expect(durationMs).toBe(30000);
    expect(() => challenge.evaluate([question.rispostaCorrettaId])).toThrow('Expected a single option');
    for (const { id } of question.opzioni) {
      expect(challenge.evaluate(id)).toEqual({ correct: id === question.rispostaCorrettaId ? 1 : 0, total: 1 });
    }
    expect(() => challenge.evaluate('Z')).toThrow('Unknown option');
  }
});

it('uses every question once, then never repeats the last one', () => {
  const played: string[] = [];
  for (let i = 0; i < questions.length; i++) played.push(source.pick(played).challenge.id);
  expect(new Set(played).size).toBe(questions.length);
  for (let i = 0; i < 50; i++) expect(source.pick(played).challenge.id).not.toBe(played.at(-1));
});

it('publishes only fields that do not reveal the answer', () => {
  for (const { id } of questions) {
    expect(Object.keys(source.get(id).question).sort()).toEqual(['answerMode', 'challengeType', 'options', 'question', 'snippet']);
  }
  for (const question of questions) {
    expect(Object.keys(toPublicChallenge(question)).join()).not.toMatch(/corrett|spiegazione/i);
  }
  expect(() => source.get('missing')).toThrow('Challenge missing from catalog');
});

it('validates single and multiple solutions as mutually exclusive', () => {
  const single = questions.find(q => q.answerMode === undefined)!;
  const multiple = questions.find(q => q.answerMode === 'MULTIPLE')!;
  expect(validateCatalog([single, { ...single, id: 'x', answerMode: 'SINGLE' }, multiple])).toHaveLength(3);
  for (const bad of [
    { ...single, answerMode: 'OTHER' }, { ...single, risposteCorretteIds: ['A', 'B'] },
    { ...multiple, rispostaCorrettaId: 'A' }, { ...multiple, answerMode: undefined },
    ...[undefined, 'AB', [], ['A'], ['A', 'A'], ['A', 'Z'], ['A', 'B', 'C', 'D']]
      .map(risposteCorretteIds => ({ ...multiple, risposteCorretteIds })),
  ]) expect(() => validateCatalog([bad])).toThrow('Catalogo sfide non valido');
});
