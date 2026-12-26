import { CHALLENGE_TYPES, OPTION_IDS, type ChallengeType } from '../../shared/challenge-data';
import type { Selection } from '../game-engine/challenge';
import { rules, type Settings } from '../game-engine/scoring';
import { plainToInstance } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsString, IsUUID, Length, Min,
  validateSync, ValidateIf,
} from 'class-validator';
import { DomainError } from '../../shared/domain';

class SessionDto {
  @IsUUID('4') sessionId!: string;
}
class WriteDto extends SessionDto {
  @IsUUID('4') commandId!: string;
}
class StartDto extends WriteDto {
  @ValidateIf((_, v) => v !== undefined) @IsIn(CHALLENGE_TYPES) challengeType?: ChallengeType;
  @ValidateIf((_, v) => v !== undefined) @IsIn(rules) scoringRule?: Settings['scoringRule'];
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() streakBonus?: boolean;
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() firstCorrectBonus?: boolean;
}
class EndDto extends WriteDto {
  @IsInt() @Min(1) roundNumber!: number;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() final?: boolean;
}
class AnswerDto extends WriteDto {
  @IsInt() @Min(1) roundNumber!: number;
  // SINGLE questions use answerId, MULTIPLE ones answerIds: never both.
  @ValidateIf(body => body.answerId !== undefined || body.answerIds === undefined)
  @IsString() @Length(1, 128) answerId?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(OPTION_IDS.length) @ArrayUnique() @IsString({ each: true })
  answerIds?: string[];
}
// Sorted, so that a retry matches whatever the selection order.
export function selectionOf({ answerId, answerIds }: { answerId?: string; answerIds?: readonly string[] }): Selection {
  return answerIds ? [...answerIds].sort() : answerId!;
}
class SyncDto extends SessionDto {
  @IsInt() @Min(0) lastSequenceNumber!: number;
}

export const messages = {
  'command:start_round': StartDto,
  'command:end_round': EndDto,
  'command:submit_answer': AnswerDto,
  'session:sync': SyncDto,
};
export type Message = { [K in keyof typeof messages]: { name: K; body: InstanceType<typeof messages[K]> } }[keyof typeof messages];
export type Ack = (result: { ok: true; commandId?: string; lastSequenceNumber: number } |
  { ok: true; state: object } | { ok: false; error: string }) => void;

export function parseMessage(name: Message['name'], raw: unknown): Message {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new DomainError('INVALID_PAYLOAD', name);
  const dto = plainToInstance<SessionDto, object>(messages[name], raw);
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length) {
    throw new DomainError('INVALID_PAYLOAD', name);
  }
  if (dto instanceof AnswerDto && dto.answerId !== undefined && dto.answerIds !== undefined) {
    throw new DomainError('INVALID_PAYLOAD', name);
  }
  dto.sessionId = dto.sessionId.toLowerCase();
  return { name, body: dto } as Message;
}
