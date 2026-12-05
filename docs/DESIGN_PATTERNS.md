# Design pattern di Pattern Arena

Questo documento elenca i design pattern GoF usati **nel codice** di Pattern Arena e spiega dove e come li usiamo. Serve come base per la consegna **"Design Pattern"** (domenica 13/12, ore 23:59) e come guida per scrivere le classi.

> I pattern descritti qui riguardano **come è costruita** la piattaforma. I pattern che sono **argomento delle domande del quiz** stanno nel catalogo delle sfide e non c'entrano con questo documento.

I diagrammi UML del PDF seguiranno il modello delle slide del corso (*Design Patterns: some examples*), sostituendo i nomi generici con le nostre classi. I nomi delle classi sono in inglese.

## Riepilogo

| Pattern | Categoria | Slide | Dove | Responsabile |
|---|---|---|---|---|
| **Factory Method** | creazionale | 3–4 | creazione delle sfide (`game-engine`) | Andrea |
| **Strategy** | comportamentale | 13–14 | regola di punteggio del round (`game-engine`) | Andrea |
| **Decorator** | strutturale | 9–10 | bonus sul punteggio (`game-engine`) | Andrea |
| **Observer** | comportamentale | 11–12 | notifiche degli eventi di partita (`game-engine`, `transport`, frontend) | Pierpaolo, Pietro |

I quattro pattern intervengono in momenti diversi dello stesso round:

1. il round inizia e **Factory Method** crea la sfida;
2. una squadra risponde e **Strategy** calcola i punti base;
3. **Decorator** aggiunge gli eventuali bonus;
4. **Observer** avvisa classifica, studenti e docente.

---

## 1. Factory Method: creazione delle sfide

**Problema.** I round possono essere di tipi diversi: riconoscere il pattern in un frammento di codice, trovare l'errore, individuare il ruolo di una classe. Ogni tipo si costruisce in modo diverso a partire dal catalogo JSON. Il motore di gioco non deve conoscere tutte le classi concrete.

**Dove.** Modulo `game-engine`, all'avvio di ogni round (schermata 2, *Round dello studente*). Il tipo di sfida lo sceglie il docente nella lobby.

**Come.**

| Ruolo (slide 4) | Classe |
|---|---|
| IProduct | `Challenge` |
| ConcreteProduct | `RecognizePatternChallenge`, `FindBugChallenge`, `ClassRoleChallenge` |
| AbstractFactory | `ChallengeFactory`, con `createChallenge(question): Challenge` |
| ConcreteFactory | `RecognizePatternFactory`, `FindBugFactory`, `ClassRoleFactory` |

```ts
const factory = factories[question.type];            // es. RecognizePatternFactory
const challenge: Challenge = factory.createChallenge(question);
```

**Perché.** Per aggiungere un nuovo tipo di sfida bastano una nuova `ConcreteFactory` e una nuova `Challenge`, senza modificare il motore (principio Open/Closed).

---

## 2. Strategy: regola di punteggio

**Problema.** Il docente sceglie come assegnare i punti. Ogni regola è un algoritmo diverso: senza Strategy la classe del round conterrebbe una catena di `if/else` su tutte le regole.

**Dove.** Modulo `game-engine`, quando arriva una risposta. La regola si sceglie nella lobby (schermata 1) e il risultato si vede nella classifica (schermata 3).

**Come.**

| Ruolo (slide 14) | Classe |
|---|---|
| Context | `Round`, con `setStrategy(...)` e `score(answer, seconds)` |
| IStrategy | `ScoringStrategy`, con `calculate(answer, seconds): number` |
| ConcreteStrategy | `ExactScoring`, `PartialScoring`, `SpeedBonusScoring` |

| Strategia | Regola |
|---|---|
| `ExactScoring` | 100 punti se la risposta è corretta, 0 altrimenti |
| `PartialScoring` | punti in proporzione alle risposte corrette scelte (domande con più risposte valide) |
| `SpeedBonusScoring` | 100 punti più un bonus in base ai secondi rimasti |

```ts
const round = new Round(new SpeedBonusScoring());
round.score(answer, 8);
```

**Perché.** Le regole sono intercambiabili a runtime, ognuna si testa da sola e una regola nuova si aggiunge con una sola classe.

---

## 3. Decorator: bonus sul punteggio

**Problema.** Sopra la regola base il docente può attivare dei bonus. Creare una sottoclasse per ogni combinazione di regola e bonus porterebbe a un'esplosione di classi.

**Dove.** Modulo `game-engine`, insieme a Strategy. I bonus si attivano nella lobby (schermata 1).

**Come.**

| Ruolo (slide 10) | Classe |
|---|---|
| IComponent | `ScoringStrategy`, la stessa interfaccia di Strategy |
| ConcreteComponent | `ExactScoring`, `PartialScoring`, `SpeedBonusScoring` |
| ComponentDecorator (astratta) | `ScoringDecorator`, che contiene una `ScoringStrategy` |
| ComponentDecoratorImpl | `StreakBonusDecorator`, `FirstCorrectBonusDecorator` |

| Decoratore | Bonus |
|---|---|
| `StreakBonusDecorator` | +50 punti dalla terza risposta corretta consecutiva |
| `FirstCorrectBonusDecorator` | +30 punti alla prima squadra che risponde correttamente nel round |

```ts
const scoring = new FirstCorrectBonusDecorator(
                  new StreakBonusDecorator(
                    new SpeedBonusScoring()));
const round = new Round(scoring);
```

Ogni decoratore chiama prima lo strato interno e poi aggiunge il proprio bonus.

**Collaborazione con Strategy.** I decoratori implementano `ScoringStrategy`, quindi `Round` li usa senza accorgersi della differenza. Strategy sceglie **quale** regola usare; Decorator **aggiunge** bonus sopra la regola scelta.

**Perché.** I bonus si combinano liberamente a runtime e ogni classe resta piccola, con un solo compito.

---

## 4. Observer: notifiche degli eventi di partita

**Problema.** Quando nella partita succede qualcosa, più parti del sistema devono reagire: la classifica, i browser dei giocatori, il pannello del docente. Se `Game` le chiamasse una per una, ogni nuova reazione richiederebbe di modificarla.

**Dove.**
- **Backend**: `Game` (modulo `game-engine`) annuncia gli eventi; gli observer stanno in `game-engine` e `transport`.
- **Frontend**: il client Socket.IO notifica ai componenti React iscritti (classifica, timer, schermata del round).
- Coinvolge tutte e quattro le schermate.

**Come (backend).**

| Ruolo (slide 12) | Classe |
|---|---|
| IObservable | `GameSubject`, con `addObserver`, `removeObserver`, `notifyAll` |
| ConcreteObservable | `Game` |
| IObserver | `GameObserver`, con `notify(event)` |
| ConcreteObserver | `LeaderboardObserver`, `WebSocketObserver`, `TeacherPanelObserver` |

| Observer | Reazione |
|---|---|
| `LeaderboardObserver` | aggiorna punteggi e posizioni delle squadre |
| `WebSocketObserver` | inoltra l'evento ai browser della stanza Socket.IO |
| `TeacherPanelObserver` | aggiorna il contatore delle risposte ricevute, solo per il docente |

Gli observer ricevono **eventi tipizzati** invece di un generico `update()`: `TeamJoinedEvent`, `RoundStartedEvent`, `AnswerAcceptedEvent`, `RoundEndedEvent`, `GameFinishedEvent`.

```ts
game.addObserver(new LeaderboardObserver());
game.addObserver(new WebSocketObserver());
game.notifyAll(new AnswerAcceptedEvent(teamId, points));
```

**Perché.** `Game` non conosce chi reagisce agli eventi. Una nuova reazione, come le learning analytics, si aggiunge con un nuovo observer senza toccare `Game`.

**Da non confondere** con il Pub/Sub per stanza già presentato nella consegna architetturale: quello riguarda il trasporto dei messaggi in rete, Observer riguarda le classi dentro l'applicazione.
