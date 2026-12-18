// Avviso mostrato in cima a ogni pagina finché il frontend usa dati finti.
// Da togliere quando le schermate leggeranno i dati dal backend
// (REST /api/sessions e Socket.IO, docs/ARCHITECTURE.md §6).
export function DemoDataBanner() {
  return (
    <aside className="demo-banner" aria-label="Avviso sui dati">
      <strong>Versione di prova.</strong> Tutti i dati mostrati sono statici e di esempio: squadre, codici e
      impostazioni non vengono salvati e nessuna partita parte davvero.
    </aside>
  );
}
