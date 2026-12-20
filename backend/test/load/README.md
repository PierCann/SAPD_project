# QA M7

Da backend/test/load con Docker Compose e Node 24, dopo npm ci in backend.
Usare solo il progetto isolato pattern-arena-m7. PostgreSQL è in tmpfs e perde
i dati allo stop. Il proxy usa la configurazione originale sulla porta 18080.
Non usare la sonda in produzione. Le variabili restano nella shell corrente
fino alla pulizia. Usare una shell dedicata.

```powershell
foreach ($key in 'QA_DB','QA_SECRET','QA_PASSWORD') {
  Set-Item "Env:$key" ([guid]::NewGuid().ToString('N'))
}
docker compose up -d --build
# Attendere che la risposta indichi database up
curl.exe http://127.0.0.1:18080/api/health
node sync.cjs
docker compose run --rm --no-deps k6
# Eseguire anche se k6 esce con 99 per soglie non rispettate
node audit.cjs
docker compose down
Remove-Item Env:QA_DB,Env:QA_SECRET,Env:QA_PASSWORD
```

Il setup crea un docente, una sessione e 49 squadre. Ogni esecuzione k6
crea una nuova sessione. I 50 VU includono il docente. Dopo 3 s il docente
avvia il primo di 5 round. Le squadre rispondono tutte all'apertura.
Il round termina al 49° aggiornamento. I contatori richiedono 255 ACK e
795 consegne, incluse le notifiche private. Errori e timeout sono per VU.

La sonda caricata solo nel processo QA aggiunge campi agli ACK e alle
notifiche. validation_ms misura dall'ingresso nel listener del gateway al
ritorno di Game.decide, inclusi validazione DTO, autorizzazione, FIFO e
letture, escluso append. queue_ms isola la sola attesa FIFO. ack_ms include
anche rete e commit. propagation_ms misura da emit alla ricezione del frame
k6 sullo stesso host Docker (orologio comune, risoluzione 1 ms). Il test
diretto esclude il proxy. sync.cjs attraversa Nginx con socket.io-client e
verifica una lobby dopo 66 s senza traffico applicativo. audit.cjs controlla
i log del backend QA senza stamparli.

Per il dettaglio dei tempi interni usare `docker compose logs backend | Select-String QA_TIMES`.
La sonda scrive una riga ogni 245 risposte, con coppie [media, P95] in ms.
Partire da un backend QA appena avviato per evitare campioni di run interrotte.
Il campo lock comprende il tempo tra ingresso e uscita dalla FIFO, esclusa
l'attesa. afterDecision va dal termine di Game.decide all'inizio dell'ACK
e include atomicWrite, ossia l'intera istruzione SQL con commit implicito.
I tempi delle query includono il round-trip del driver. Le misure sovrapposte
e i percentili non sono additivi.
