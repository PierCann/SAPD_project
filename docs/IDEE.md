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
