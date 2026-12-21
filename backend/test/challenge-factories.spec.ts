import { JsonCatalogoAdapter } from '../src/modules/game-engine/catalogo/json-catalogo.adapter';
import {
  challengeFactories, ClassRoleChallenge, FindBugChallenge, RecognizePatternChallenge,
} from '../src/modules/game-engine/challenge-factories';
import { RoundSource } from '../src/modules/transport/round-source';

const catalog = new JsonCatalogoAdapter();
const questions = catalog.elenca();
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
    const { challenge } = source.get(question.id);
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
    expect(Object.keys(source.get(id).question).sort()).toEqual(['challengeType', 'options', 'question', 'snippet']);
  }
  expect(() => source.get('missing')).toThrow('Challenge missing from catalog');
});
