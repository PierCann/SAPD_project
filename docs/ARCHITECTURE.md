# Pattern Arena — Progettazione Architetturale Completa (MVP)

Documento di riferimento condiviso per lo sviluppo coordinato di **Frontend**, **Backend**, **Real-Time** e **Replay/Analytics** (Corso di *Software Architecture and Pattern Design*, Politecnico di Bari, A.A. 2026/2027).

---

## 1. Suddivisione Responsabilità del Team

| Area | Responsabile | Ambito Tecnico |
| :--- | :--- | :--- |
| **Backend & Core Domain** | Pierpaolo Cannone | Moduli NestJS, macchina a stati (`State`), `Observer`, `Command`, regole punteggio (`Strategy`, `Decorator`), Event Sourcing, CQRS e persistenza PostgreSQL. |
| **Frontend & Integrazione** | Andrea Cupertino | SPA React + Vite (interfacce Docente e Studente), client Socket.IO, gestione stanze, riconnessione e accessibilità UI; `Factory Method` delle sfide e assemblaggio dei componenti. |
| **Catalogo delle sfide** | Pietro Stipo | Domande sui pattern GoF, formato JSON e controllo automatico del catalogo. |

---

## 2. Stack Tecnologico Unificato

* **Linguaggio:** TypeScript (strict mode) condiviso tra frontend, backend e test per riutilizzare DTO, tipi dei comandi e payload degli eventi.
* **Frontend (`frontend/`):** React + Vite (Single Page Application).
* **Real-Time:** Socket.IO (stanze isolate per sessione, acknowledgment dei comandi, riconnessione automatica).
* **Backend (`backend/`):** Node.js (LTS) + NestJS (Monolite Modulare con Dependency Injection per Ports & Adapters).
* **Validazione & Sicurezza:** `class-validator` + `class-transformer`, JWT con ruoli (`TEACHER`, `STUDENT`), `argon2` per l'hashing delle password dei docenti.
* **Persistenza:** PostgreSQL (singola istanza con tabella `domain_events` append-only e tabelle di proiezione CQRS aggiornate nella stessa transazione).
* **Infrastruttura & Reverse Proxy:** Docker + Docker Compose (3 container: `nginx`, `backend`, `postgres`), Nginx (terminazione TLS/WSS, servizio file statici della SPA e proxy verso REST/Socket.IO).
* **Osservabilità & Testing:** Pino (log JSON strutturati con redazione automatica dei campi sensibili) e Jest + Supertest (unit, integrazione, concorrenza, replay deterministico).

---

## 3. Stili e Pattern Architetturali di Sistema

1. **Client-Server Autoritativo:** Il server è l'unica fonte di verità (*Single Source of Truth*) per fasi di gioco, timer e punteggi. I client inviano intenzioni (*Command*) e renderizzano lo stato confermato dal server.
2. **Monolite Modulare + Architettura Esagonale (Ports & Adapters):** Il dominio di gioco è isolato da trasporto (HTTP/Socket.IO) e database tramite interfacce esplicite (*Ports*).
3. **Event Sourcing con Stato Attivo in Memoria:** Le partite attive risiedono nella memoria del server per garantire latenze ridotte ($P95 \le 200\text{ ms}$ in validazione, $P95 \le 300\text{ ms}$ in notifica), mentre ogni evento validato viene persistito in ordine cronologico in `domain_events`.
4. **CQRS Logico:** Separazione nel codice tra percorso di scrittura (*Command Handlers* che emettono eventi) e percorso di lettura (*Query Handlers* su tabelle di proiezione aggiornate nella stessa transazione).
5. **Room-Based Pub/Sub:** Isolamento del traffico WebSocket per sessione e per ruolo tramite stanze Socket.IO dedicate (`session:{sessionId}` e `teacher:{sessionId}`).

---

## 4. Progettazione Frontend (`frontend/`)

### 4.1 Struttura delle Cartelle (`frontend/src/`)

```text
frontend/src/
├── api/               # Client HTTP (REST) per login docente, creazione stanza e fetch replay
├── socket/            # Singleton Socket.IO, gestione ACK comandi, reconnect & state sync
├── state/             # Store/Context per sessione attiva, ruolo, classifica e sequenceNumber
├── pages/             # Le 4 viste principali dell'applicazione
│   ├── TeacherLobbyPage.tsx
│   ├── StudentRoundPage.tsx
│   ├── LiveLeaderboardPage.tsx
│   └── ReplayDebriefPage.tsx
├── components/        # Componenti UI riutilizzabili (CodeViewer, CountdownTimer, ChoiceCard, ReplayControls)
├── types/             # Contratti condivisi con il backend (Comandi, Eventi, Proiezioni)
└── App.tsx            # Routing basato su ruolo (TEACHER / STUDENT) e fase partita
```

### 4.2 Le 4 Schermate Principali e Flussi UI

1. **Lobby del Docente (`TeacherLobbyPage`):**
   * Mostra il codice stanza in evidenza, l'elenco aggiornato in tempo reale delle squadre connesse e la configurazione dei round (tipologia sfida GoF e strategia di punteggio).
   * Permette al docente di avviare la partita (`StartRoundCommand`).
2. **Round dello Studente (`StudentRoundPage`):**
   * Visualizza testo della domanda, snippet di codice con syntax highlighting, opzioni di risposta e barra del timer sincronizzata con il timestamp di scadenza inviato dal server.
   * Generazione lato client di un `commandId` (UUID v4) all'invio della risposta (`SubmitPatternAnswer`), con disabilitazione immediata dei controlli dopo l'ACK del server per prevenire doppi invii.
   * **Accessibilità (NFR-19, NFR-20):** Tutte le opzioni di risposta sono selezionabili da tastiera (`Tab` / `Enter` / tasti `1-4`) e i feedback (corretto/errato/scaduto) combinano icone e testo esplicito oltre al colore.
3. **Classifica in Tempo Reale (`LiveLeaderboardPage`):**
   * Vista condivisa a fine round (e pannello live per il docente) che mostra punteggi aggiornati, delta punti dell'ultimo round e posizione delle squadre.
4. **Console di Replay e Debriefing (`ReplayDebriefPage`):**
   * Interfaccia tipo player multimediale riservata al docente (`Play/Pause`, `Avanti`, `Indietro`, barra di avanzamento con salto diretto al round $n$) per ripercorrere le scelte delle squadre e discutere le motivazioni progettuali in aula.

### 4.3 Gestione Riconnessione Client-Side (QA-03)

* Il client memorizza l'ultimo `lastSequenceNumber` ricevuto dal server.
* In caso di caduta temporanea della rete, Socket.IO riconnette automaticamente il socket e invia l'evento `session:sync` con `{ sessionId, lastSequenceNumber }`.
* Il client applica in sequenza gli eventi mancanti restituiti dal server (oppure sostituisce lo stato locale con lo snapshot corrente), ripristinando la schermata entro 5 secondi.

---

## 5. Progettazione Backend (`backend/`)

### 5.1 Struttura dei Moduli NestJS (`backend/src/`)

```text
backend/src/
├── modules/
│   ├── sessions/          # Autenticazione docente (argon2 + JWT), ingresso squadre e token sessione
│   ├── game-engine/       # Dominio puro: Game, State, Observer, Factory Method, Strategy/Decorator, Timer
│   ├── event-store/       # Porte e Adattatori: EventStorePort, PostgresEventStoreAdapter, GameMemento
│   ├── replay-analytics/  # Proiezioni CQRS, ReplayIterator e calcolo metriche di apprendimento
│   └── transport/         # Adattatori di ingresso: Gateway Socket.IO (Room Pub/Sub) e Controller REST
├── shared/                # Tipi condivisi: Comandi, Eventi di dominio, DTO, Eccezioni di dominio
└── main.ts                # Bootstrap NestJS, Pino logger e ValidationPipe globale
```

**Vincolo Esagonale:** `game-engine` e `replay-analytics` non importano librerie infrastrutturali (`@nestjs/websockets`, `socket.io`, `pg`).

### 5.2 Pipeline Atomica di Esecuzione Comandi

Ogni comando modificante segue 5 passaggi ordinati:

1. **Auth & Schema:** Il gateway verifica JWT, ruolo (`TEACHER` vs `STUDENT`), appartenenza alla sessione e valida il payload con `class-validator`.
2. **Serializzazione & Stato:** I comandi della stessa `sessionId` vengono eseguiti sequenzialmente; `Game` delega la validazione allo `State` attivo.
3. **Transazione PostgreSQL:** Inserimento degli eventi immutabili in `domain_events` (con vincoli `UNIQUE(session_id, sequence_number)` e `UNIQUE(command_id)`) e aggiornamento delle tabelle di proiezione nella **stessa transazione**.
4. **Aggiornamento in Memoria:** Solo dopo il commit SQL viene aggiornato lo stato in memoria dell'aggregato `Game`.
5. **ACK & Broadcast:** Il server invia l'ACK al mittente e gli `Observer` pubblicano gli aggiornamenti nelle Room Socket.IO pertinenti.

---

## 6. Contratti di Comunicazione (REST & Socket.IO)

### 6.1 Endpoint REST (Autenticazione, Setup, Replay)

| Metodo | Endpoint | Ruolo | Descrizione |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Docente | Autenticazione con credenziali (`argon2`) e rilascio JWT `TEACHER`. |
| `POST` | `/api/sessions` | Docente | Crea una nuova sessione di gioco e genera il codice stanza. |
| `POST` | `/api/sessions/:code/join` | Studente | Registra una squadra nella lobby e rilascia token JWT `STUDENT`. |
| `GET` | `/api/sessions/:id/state` | Tutti | Restituisce lo stato sintetico corrente della sessione (fallback/sync). |
| `GET` | `/api/sessions/:id/replay` | Docente | Restituisce stream eventi, snapshot di round e statistiche per il debriefing. |

### 6.2 Eventi Socket.IO (Client $\leftrightarrow$ Server)

* **Stanze Socket.IO:**
  * `session:{sessionId}`: iscritti tutti i partecipanti della partita (docente + squadre).
  * `teacher:{sessionId}`: iscritto esclusivamente il docente (riceve metriche live, es. quante squadre hanno già risposto prima della fine del timer).

* **Comandi Client $\rightarrow$ Server (con `commandId` e callback ACK):**
  * `command:start_round` *(solo `TEACHER`)* $\rightarrow$ Avvia il round successivo. Impostazioni facoltative: `challengeType`, `scoringRule`, `streakBonus`, `firstCorrectBonus`.
  * `command:end_round` *(solo `TEACHER`)* $\rightarrow$ Chiude anticipatamente il round in corso; allo scadere del tempo lo chiude il server.
  * `command:submit_answer` *(solo `STUDENT`)* $\rightarrow$ Payload: `{ commandId, sessionId, roundNumber, answerId }` se la domanda ha una sola risposta giusta, `answerIds` (elenco) al posto di `answerId` se ne ha più di una. Mai entrambi.
  * `session:sync` *(tutti)* $\rightarrow$ Payload: `{ sessionId, lastSequenceNumber }` per riallineamento post-riconnessione.

* **Notifiche Server $\rightarrow$ Client (Pub/Sub):**
  * `event:team_joined` $\rightarrow$ Notifica l'ingresso di una nuova squadra in lobby.
  * `event:round_started` $\rightarrow$ Invia tipo di sfida, `answerMode` (`SINGLE` o `MULTIPLE`), domanda, snippet di codice, opzioni e `expiresAt` (timestamp server: 30 secondi, 45 per le domande `MULTIPLE`). Non include id né pattern della sfida: svelerebbero la risposta.
  * `event:answer_progress` *(solo room `teacher:{sessionId}`)* $\rightarrow$ Aggiorna in tempo reale il contatore risposte ricevute.
  * `event:round_ended` $\rightarrow$ Invia le soluzioni corrette (`answerId` o `answerIds`), spiegazione del pattern GoF e classifica aggiornata.
  * `event:session_finished` $\rightarrow$ Chiude la partita e mostra il podio finale.

---

## 7. Mappatura Design Pattern GoF (Consegna 13/12)

| Pattern GoF | Lato | Ruolo in Pattern Arena | Classi / Componenti Principali |
| :--- | :--- | :--- | :--- |
| **State** | Backend (+ UI mapping) | Gestisce le transizioni di fase della partita e le azioni lecite; lato frontend guida il routing delle schermate | `Game`, `GameState`, `LobbyState`, `ActiveRoundState`, `RoundEndedState`, `SessionFinishedState` |
| **Observer** | Backend + Frontend | Disaccoppia le transizioni di dominio dall'invio WebSocket e dall'aggiornamento classifica/UI | `Game` (`GameSubject`), `GameObserver`, `SessionRoomObserver`, `TeacherRoomObserver` |
| **Command** | Backend + Frontend | Incapsula ogni intenzione utente con `commandId` univoco per validazione, idempotenza e storico | `GameCommand`, `StartRoundCommand`, `SubmitAnswerCommand`, `EndRoundCommand` |
| **Factory Method** | Backend | Istanzia le diverse tipologie di sfide GoF senza accoppiare il motore di gioco | `ChallengeFactory`, `RecognizePatternFactory`, `FindBugFactory`, `ClassRoleFactory` |
| **Strategy (+ Decorator)** | Backend | Rende intercambiabile la formula di punteggio e componibili eventuali bonus/malus | `ScoringStrategy` (`ExactScoring`, `PartialScoring`, `SpeedBonusScoring`), `StreakBonusDecorator`, `FirstCorrectBonusDecorator` |
| **Iterator** | Backend + Frontend | Permette al docente di navigare avanti, indietro o per salto nello stream del replay | `ReplayIterator` (`next()`, `previous()`, `hasNext()`, `seek(seq)`) |
| **Memento / Adapter** | Backend | `Memento`: snapshot a ogni fine round per `seek()` veloce nel replay. `Adapter`: incapsula driver `pg` dietro `EventStorePort` | `GameMemento`, `SnapshotCaretaker`, `PostgresEventStoreAdapter` |

---

## 8. Infrastruttura Docker e Requisiti Non Funzionali

### Topologia Docker Compose

* **`nginx`:** Unico punto di ingresso esposto; serve la build statica React (`frontend/dist`) e inoltra `/api/*` e `/socket.io/*` al container `backend`.
* **`backend`:** Servizio NestJS + Socket.IO; gestisce sessioni attive in memoria e comunica con PostgreSQL.
* **`postgres`:** Database relazionale persistente con volume Docker dedicato per `domain_events`, `round_snapshots` e proiezioni.

### Obiettivi di Qualità Verificabili (NFR / QA)

* **Latenza (NFR-01, NFR-02):** Validazione comando lato server $P95 \le 200\text{ ms}$; propagazione aggiornamento ai client $P95 \le 300\text{ ms}$ fino a 50 utenti simultanei. Sono obiettivi di progetto, non ancora misurati con un test di carico.
* **Coerenza e Idempotenza (NFR-03, NFR-04):** Nessun punteggio duplicato in caso di invii concorrenti o ritrasmissioni dello stesso `commandId`.
* **Resilienza (NFR-06):** Riallineamento completo dello stato del client entro $5\text{ s}$ dalla riconnessione.
* **Determinismo Replay (NFR-08, NFR-10):** La riesecuzione degli eventi salvati produce lo stesso identico stato finale registrato durante la partita live.