# Pattern Arena

Serious game web, multiplayer e in tempo reale, sui design pattern GoF. Progetto del corso *Software Architecture and Pattern Design* (Politecnico di Bari, A.A. 2026/2027), gruppo 38.

Documentazione: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e [`docs/IDEE.md`](docs/IDEE.md).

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

3. **Sviluppo**: avviare solo il database, poi backend e frontend in locale con `npm run start:dev` / `npm run dev`:

   ```bash
   docker compose up -d postgres
   ```

> Finché `backend/` e `frontend/` non contengono il codice, la build del punto 2 fallisce: per ora usare il punto 3.

Per fermare tutto: `docker compose down`. Per cancellare anche i dati del database: aggiungere `-v`.
