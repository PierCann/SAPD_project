import { plainToInstance } from 'class-transformer';
import { IsBoolean, IsInt, IsString, IsUUID, Length, Min, validateSync, ValidateIf } from 'class-validator';
import { DomainError } from '../../shared/domain';

class SessionDto {
  @IsUUID('4') sessionId!: string;
}
class StartDto extends SessionDto {
  @IsUUID('4') commandId!: string;
}
class EndDto extends StartDto {
  @IsInt() @Min(1) roundNumber!: number;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() final?: boolean;
}
class AnswerDto extends StartDto {
  @IsInt() @Min(1) roundNumber!: number;
  @IsString() @Length(1, 128) answerId!: string;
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
export type Ack = (result: { ok: true; commandId: string; lastSequenceNumber: number } |
  { ok: true; state: object } | { ok: false; error: string }) => void;

export function parseMessage(name: Message['name'], raw: unknown): Message {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new DomainError('INVALID_PAYLOAD', name);
  const dto = plainToInstance<SessionDto, object>(messages[name], raw);
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length) {
    throw new DomainError('INVALID_PAYLOAD', name);
  }
  dto.sessionId = dto.sessionId.toLowerCase();
  return { name, body: dto } as Message;
}
