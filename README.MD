# Pattern Arena

Serious game web, multiplayer e in tempo reale, sui design pattern GoF. Progetto del corso *Software Architecture and Pattern Design* (Politecnico di Bari, A.A. 2026/2027), gruppo 38.

Documentazione: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e [`docs/IDEE.md`](docs/IDEE.md).

> **Stato.** Si gioca una partita completa con dati veri: ingresso delle squadre, round, classifica, fine partita e replay. Le impostazioni del round sono visibili ma bloccate, perché il backend non le riceve ancora, e il round va chiuso dal docente.

## Come si gioca

1. Il docente entra da `/docente/accesso`, crea la partita e proietta il codice.
2. Le squadre aprono la pagina iniziale e inseriscono codice e nome. Dopo il primo round non può entrare nessun altro.
3. Il docente avvia e chiude i round. Per l'ultimo usa "Termina la partita" mentre il round è aperto.
4. `/classifica` è la classifica da proiettare, `/docente/replay` rivede la partita evento per evento.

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

4. **Docente di prova**: la registrazione non esiste. Scegliere email e password in `DEV_TEACHER_EMAIL` e `DEV_TEACHER_PASSWORD` nel proprio `.env`, poi, con il database acceso:

   ```bash
   cd backend && npm install && npm run db:migrate
   NODE_ENV=development npm run db:seed    # PowerShell: $env:NODE_ENV='development'; npm run db:seed
   ```

   Si accede da http://localhost:8080/docente/accesso.

Per fermare tutto: `docker compose down`. Per cancellare anche i dati del database: aggiungere `-v`.
