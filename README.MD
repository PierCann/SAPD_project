# Pattern Arena

Serious game web, multiplayer e in tempo reale, sui design pattern GoF. Progetto del corso *Software Architecture and Pattern Design* (Politecnico di Bari, A.A. 2026/2027), gruppo 38.

Documentazione: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e [`docs/IDEE.md`](docs/IDEE.md).

> **Dati di esempio.** Per il momento il frontend mostra solo dati statici di esempio: codice partita, squadre e impostazioni della lobby sono finti (`frontend/src/state/mockLobby.ts`) e non vengono salvati. Lo segnala anche l'avviso in cima a ogni pagina. Il backend gestisce già partite, round e domande del catalogo (REST e Socket.IO, `docs/ARCHITECTURE.md` §6), ma le schermate non sono ancora collegate.

## Struttura

```text
├── docker-compose.yml   # postgres, backend, nginx
├── .env.example         # variabili d'ambiente da copiare in .env
├── backend/             # NestJS + Socket.IO (Dockerfile incluso)
├── frontend/            # React + Vite (Dockerfile: build servita da nginx)
├── nginx/nginx.conf     # "/" -> SPA, "/api" e "/socket.io" -> backend
└── docs/
```

## Avvio

Requisito: [Docker Desktop](https://www.docker.com/products/docker-desktop/).

1. Copiare le variabili d'ambiente e, se serve, cambiarne i valori:

   ```bash
   cp .env.example .env
   ```

2. **Applicazione completa**: avviare tutti i container, poi aprire http://localhost:8080

   ```bash
   docker compose up -d --build
   ```

3. **Sviluppo**: avviare solo il database, poi backend e frontend in locale (la prima volta, `npm install` in entrambe le cartelle):

   ```bash
   docker compose up -d postgres
   cd backend && npm run start:dev    # http://localhost:3000/api
   cd frontend && npm run dev         # http://localhost:5173
   ```

   In sviluppo Vite inoltra `/api` e `/socket.io` al backend sulla porta 3000, come fa nginx in Docker.

Per fermare tutto: `docker compose down`. Per cancellare anche i dati del database: aggiungere `-v`.
