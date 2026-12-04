# Idee: design pattern in Pattern Arena

Proposte di design pattern (GoF) da usare nel codice di Pattern Arena. Servono anche per la consegna **"Design Pattern"**, in scadenza **domenica 13/12 alle 23:59**. Quella consegna chiede un PDF con il diagramma di ogni pattern usato nella piattaforma, come funziona e a cosa serve nell'applicazione.

> Questi sono pattern **di progettazione**, a livello di classi. Sono diversi dai pattern **architetturali** già consegnati (Event Sourcing, CQRS, esagonale, Pub/Sub), che descrivono il sistema nel suo insieme.

Le schermate citate sono quelle principali del gioco:

1. **Lobby del docente**: codice partita e squadre in attesa.
2. **Round dello studente**: domanda, codice, risposte e timer.
3. **Classifica in tempo reale**.
4. **Replay** per il debriefing in aula.

---

## Idea 1: la partita che cambia fase e avvisa tutti

*Schermate 1 → 2 → 3*

La partita attraversa sempre le stesse fasi: **lobby** (si aspettano le squadre), **round in corso**, **fine round** (si mostrano le risposte giuste) e **partita conclusa**. Il comportamento cambia in base alla fase. Ad esempio, una risposta inviata durante la lobby va rifiutata.

- **State**: ogni fase è una classe a sé (`LobbyState`, `RoundAttivoState`, …), che sa cosa è permesso in quel momento. La `Partita` delega alla fase corrente, così si evitano decine di `if (fase === ...)` sparsi nel codice.
- **Observer**: quando succede qualcosa, come una nuova risposta o un round finito, la partita lo annuncia. Chi è "iscritto" reagisce da solo: la classifica si aggiorna, gli schermi degli studenti cambiano, il docente vede i progressi.

Esempio pratico: scade il timer, la partita passa a "fine round" e lo annuncia. La classifica si aggiorna su tutti i dispositivi.

## Idea 2: tanti tipi di domanda, tanti modi di dare punti

*Schermata 2*

Le domande non sono tutte uguali. Alcune chiedono "quale pattern è questo codice?", altre "che ruolo ha questa classe?" o "trova l'errore". Anche il punteggio può funzionare in modi diversi: tutto o niente, punti parziali se ci sono più risposte valide, bonus per chi risponde prima.

- **Factory Method**: il docente sceglie il tipo di domanda e una "fabbrica" (`SfidaFactory`) crea l'oggetto giusto. Il resto del gioco non deve conoscere tutti i tipi.
- **Strategy**: il calcolo del punteggio è un pezzo sostituibile (`PunteggioEsatto`, `PunteggioParziale`, `BonusVelocita`). Il docente sceglie la regola e il motore la applica senza modifiche.

Il vantaggio è che aggiungere un nuovo tipo di domanda o di punteggio richiede **una sola classe nuova**, senza toccare il resto.

## Idea 3: ogni mossa viene registrata e si può rivedere

*Schermata 4*

Ogni azione dei giocatori ("entro nella stanza", "rispondo Observer") viene salvata come un evento con data e ora. A fine partita il docente la rivede come un video, avanti e indietro.

- **Command**: ogni azione è un oggetto (`RispondiCommand`, `EntraNellaStanzaCommand`) che sa controllarsi ("posso farlo adesso?") ed eseguirsi. Una volta eseguita, diventa l'evento salvato.
- **Iterator**: il replay scorre gli eventi uno alla volta con *avanti*, *indietro* e *vai al punto n*, come i pulsanti di un lettore video.
- **Adapter**: il gioco salva gli eventi tramite un'interfaccia generica (`EventStore`), senza sapere che sotto c'è PostgreSQL. Nei test si sostituisce con una versione in memoria, più veloce.

---

## Come si dividerebbero

| Idea | Parte del gioco | Chi |
|---|---|---|
| 1 · State + Observer | Partita e aggiornamenti in tempo reale | Pierpaolo (backend) con Pietro (WebSocket) |
| 2 · Factory Method + Strategy | Domande e punteggi | da decidere |
| 3 · Command + Iterator + Adapter | Mosse salvate e replay | Andrea, con Pierpaolo per Command |

In tutto sono 7 pattern. Se vi sembrano troppi per il 13/12 si possono ridurre. Il minimo sensato è uno per idea: **Observer**, **Strategy** e **Command**.

Commenti e proposte alternative sono benvenuti: aggiungeteli qui sotto.

---

## Commenti e miglioramenti alle proposte (Pierpaolo)

Ottima impostazione: collegare i pattern GoF direttamente alle 4 schermate rende i diagrammi UML molto chiari per la consegna del 13/12. Propongo qualche raffinamento tecnico sulle tre idee per evitare sovrapposizioni con i pattern architetturali già consegnati:

### 1. Idea 1 (`State` + `Observer`) — Gestione timer e payload eventi
* **Timer delegato allo `State`:** Quando scade il timer del round, il task schedulato sul server invoca semplicemente `partita.terminaRound()`. Sarà `RoundAttivoState` a gestire la transizione verso `FineRoundState` e a ignorare eventuali risposte arrivate fuori tempo massimo, evitando logica di controllo dentro gli `Observer`.
* **Eventi tipizzati per gli `Observer`:** Invece di un generico `update()`, conviene notificare oggetti evento specifici (`RoundIniziatoEvent`, `RispostaAccettataEvent`, `FineRoundEvent`). In questo modo `WebSocketObserver` (Pietro) e `ClassificaObserver` reagiscono solo agli eventi di loro competenza senza accedere allo stato interno di `Partita`.

### 2. Idea 2 (`Factory Method` + `Strategy`) — Estendibilità punteggi
* **Eventuale `Decorator` sui punteggi:** `Strategy` funziona benissimo per la regola base del round (`PunteggioEsatto`, `PunteggioParziale`, `BonusVelocita`). Se vogliamo aggiungere modificatori dinamici (es. bonus *streak* per risposte consecutive o malus per un aiuto usato), possiamo avvolgere la strategia scelta con un **Decorator** (`StreakBonusDecorator`) invece di creare sottoclassi combinatorie.

### 3. Idea 3 (`Command` + `Iterator` + `Adapter`) — Chiarimento su `Adapter` e proposta `Memento`
* **Distinzione tra `Adapter` GoF e Architettura Esagonale:** Definire un'interfaccia `EventStore` con implementazione PostgreSQL e In-Memory rientra già nel pattern architetturale *Port & Adapters* (o *Repository*) consegnato in precedenza. Per evitare contestazioni nel PDF dei pattern GoF, abbiamo due opzioni:
  1. **Circoscrivere l'`Adapter` GoF:** usarlo specificamente per adattare l'API di una libreria esterna (es. il client del broker Pub/Sub o il driver raw del database) all'interfaccia interna del dominio.
  2. **Sostituire `Adapter` con `Memento` (`PartitaMemento`):** salvando uno snapshot immutabile dello stato della partita a ogni fine round, `ReplayIterator.seek(n)` (Schermata 4) può saltare direttamente a un round preciso senza dover ricalcolare tutti gli eventi da zero.
* **Catena unica `Command → State → EventStore`:** I `Command` (`EntraNellaStanzaCommand`, `RispondiCommand`) fungono da unico ingresso dal layer WebSocket/HTTP: eseguono l'azione su `Partita` (validata dallo `State` corrente) e producono l'evento da salvare nello store.

### Proposta per la consegna del 13/12
Confermerei il nucleo completo (**State, Observer, Strategy, Command, Iterator**) aggiungendo **Factory Method** e uno tra **Memento** o **Adapter** (circoscritto al driver/broker esterno), fissando fin da subito i nomi esatti delle classi così da allineare codice backend e diagrammi UML.

---

## Dove salvare le domande (Andrea)

`ARCHITECTURE.md` non dice dove stanno le domande: PostgreSQL contiene solo `domain_events`, `round_snapshots` e le proiezioni. Propongo, **per ora**, di tenere il catalogo delle sfide in **file JSON dentro il repository**:

```text
backend/src/modules/game-engine/catalogo/
├── riconosci-pattern.json
├── trova-errore.json
└── ruolo-classe.json
```

Ogni domanda contiene `id`, `versione`, `tipo`, testo, snippet di codice, opzioni, risposte corrette (anche più di una) e spiegazione del pattern. All'avvio il backend carica i file e la `SfidaFactory` crea la sfida giusta in base al `tipo`.

**Perché JSON e non una tabella PostgreSQL**
- Le domande si scrivono e si correggono facilmente e sono versionate con git.
- Non servono endpoint REST né pagine per crearle e modificarle: non sono previsti nell'architettura e non portano punti per il 13/12.
- Se più avanti vogliamo che il docente le modifichi dall'app, basta caricare il contenuto dei JSON in una tabella, senza toccare il resto del codice.

**Attenzione per il replay (NFR-08):** l'evento `RoundIniziato` salvato in `domain_events` deve contenere una **copia della domanda**, o almeno `id` e `versione`. Così, se il file JSON viene corretto dopo la partita, il replay mostra comunque la domanda vista in classe.
