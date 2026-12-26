import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { ApiError } from '../api/http';
import { newId } from '../newId';
import { checkRoom } from '../api/sessions';
import type {
  AnswerProgressEvent, CommandAck, RoomState, RoundEndedEvent, RoundStartedEvent, SessionFinishedEvent,
  TeamJoinedEvent,
} from '../types/session';

export type Connection = 'connecting' | 'online' | 'offline';
export type AccessProblem = 'expired' | 'room-unavailable';

type CommandName = 'command:start_round' | 'command:end_round' | 'command:submit_answer';

const ACK_TIMEOUT_MS = 5000;
const RETRY_MS = 3000;

/**
 * Collega il docente o una squadra alla partita. A ogni connessione chiede lo stato completo con session:sync,
 * poi applica gli eventi, che il server manda in ordine sullo stesso canale.
 */
export function useRoom(token: string, sessionId: string, onAccessProblem: (problem: AccessProblem) => void) {
  const [state, setState] = useState<RoomState | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const socketRef = useRef<Socket | null>(null);
  const onAccessProblemRef = useRef(onAccessProblem);
  useEffect(() => {
    onAccessProblemRef.current = onAccessProblem;
  });

  useEffect(() => {
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const socket = io({ auth: { token, sessionId } });
    socketRef.current = socket;

    const update = (change: (current: RoomState) => RoomState) =>
      setState(current => current && change(current));

    function reconnectLater() {
      clearTimeout(retry);
      retry = setTimeout(() => {
        if (!closed) socket.connect();
      }, RETRY_MS);
    }

    socket.on('connect', async () => {
      try {
        const reply = (await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('session:sync', {
          sessionId, lastSequenceNumber: 0,
        })) as { ok: true; state: RoomState } | { ok: false; error: string };
        if (closed) return;
        if (!reply.ok) throw new Error(reply.error);
        setState(reply.state);
        setConnection('online');
      } catch (error) {
        if (closed || !socket.connected) return;
        console.error('Sincronizzazione non riuscita', error);
        setConnection('offline');
        socket.disconnect();
        reconnectLater();
      }
    });

    socket.on('disconnect', reason => {
      if (closed) return;
      setConnection('offline');
      // Il server chiude il canale quando l'accesso scade: qui la libreria non riprova da sola.
      if (reason === 'io server disconnect') reconnectLater();
    });

    socket.on('connect_error', async error => {
      if (closed) return;
      setConnection('offline');
      if (error.message !== 'UNAUTHORIZED') {
        if (!socket.active) reconnectLater();
        return;
      }
      // Il canale dice solo UNAUTHORIZED: la chiamata REST distingue accesso scaduto e partita sparita.
      try {
        await checkRoom(token, sessionId);
      } catch (cause) {
        if (closed) return;
        if (cause instanceof ApiError && cause.status === 401) return onAccessProblemRef.current('expired');
        if (cause instanceof ApiError && [403, 404].includes(cause.status)) {
          return onAccessProblemRef.current('room-unavailable');
        }
      }
      if (!closed) reconnectLater();
    });

    socket.on('event:team_joined', ({ teamId, teamName, lastSequenceNumber }: TeamJoinedEvent) =>
      update(current => current.teams.some(team => team.teamId === teamId) ? current : {
        ...current, lastSequenceNumber, teams: [...current.teams, { teamId, teamName }],
      }));
    socket.on('event:round_started', (event: RoundStartedEvent) =>
      update(current => ({
        ...current, phase: 'ACTIVE', currentRoundNumber: event.roundNumber, expiresAt: event.expiresAt,
        lastSequenceNumber: event.lastSequenceNumber, challengeType: event.challengeType,
        answerMode: event.answerMode,
        question: event.question, snippet: event.snippet, options: event.options,
        scoringRule: event.scoringRule, streakBonus: event.streakBonus, firstCorrectBonus: event.firstCorrectBonus,
        answerId: undefined, answerIds: undefined, explanation: undefined, leaderboard: undefined, answered: false,
        progress: { received: 0, total: current.teams.length },
      })));
    socket.on('event:answer_progress', ({ received, total, roundNumber }: AnswerProgressEvent) =>
      update(current => current.currentRoundNumber === roundNumber
        ? { ...current, progress: { received, total } } : current));
    socket.on('event:round_ended', ({
      lastSequenceNumber, answerId, answerIds, explanation, leaderboard,
    }: RoundEndedEvent) =>
      update(current => ({
        ...current, phase: 'ROUND_ENDED', expiresAt: null, lastSequenceNumber,
        answerId, answerIds, explanation, leaderboard,
      })));
    socket.on('event:session_finished', ({ lastSequenceNumber }: SessionFinishedEvent) =>
      update(current => ({ ...current, phase: 'SESSION_FINISHED', expiresAt: null, lastSequenceNumber })));

    return () => {
      closed = true;
      clearTimeout(retry);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, sessionId]);

  /**
   * Invia un comando; restituisce null se è riuscito, altrimenti il codice di errore.
   * Ripetere lo stesso commandId è sicuro: il server esegue il comando una volta sola.
   */
  const send = useCallback(async (name: CommandName, body: object = {}, commandId = newId()) => {
    const socket = socketRef.current;
    if (!socket?.connected) return 'OFFLINE';
    try {
      const ack = (await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(name, {
        sessionId, commandId, ...body,
      })) as CommandAck;
      return ack.ok ? null : ack.error;
    } catch {
      return 'NO_REPLY';
    }
  }, [sessionId]);

  return { state, connection, send };
}
