interface Props {
  position: number;
  length: number;
  playing: boolean;
  rounds: { roundNumber: number; position: number }[];
  currentRound: number;
  onSeek: (position: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onTogglePlay: () => void;
}

export function ReplayControls({
  position, length, playing, rounds, currentRound, onSeek, onPrevious, onNext, onTogglePlay,
}: Props) {
  return (
    <div className="player">
      <input type="range" min={0} max={length} value={position} aria-label="Punto della partita"
        aria-valuetext={`Evento ${position} di ${length}`} onChange={e => onSeek(Number(e.target.value))} />
      <div className="player__row">
        <button type="button" className="lobby__secondary" aria-disabled={position === 0} onClick={onPrevious}>Indietro</button>
        <button type="button" className="ts-button player__play" onClick={onTogglePlay}>
          {playing ? 'Pausa' : position === length ? 'Rivedi' : 'Riproduci'}
        </button>
        <button type="button" className="lobby__secondary" aria-disabled={position === length} onClick={onNext}>Avanti</button>
        <span className="player__position">Evento {position} di {length}</span>
      </div>
      {rounds.length > 0 && (
        <div className="player__rounds" role="group" aria-label="Vai al round">
          {rounds.map(round => (
            <button key={round.roundNumber} type="button" className="lobby__secondary"
              aria-pressed={round.roundNumber === currentRound} onClick={() => onSeek(round.position)}>
              Round {round.roundNumber}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
