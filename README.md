# Monitoraggio-piscine

Dosi piscina: app statica per calcolare le dosi di una piscina al sale. Nessuna build e nessuna dipendenza: tutti i percorsi sono relativi, quindi la cartella funziona sia alla radice di un repository sia in una sottocartella.

- `calc.js`: parametri iniziali e formule, per piscine a sale e a cloro
- `app.js`, `index.html`, `style.css`: interfaccia
- `procedure.js`: bozze iniziali delle procedure, poi modificabili dall'app
- `sw.js`, `manifest.json`: uso offline e installazione
- `tests.js`: test dei calcoli

**Test:** `node tests.js`, oppure apri `tests.html` nel browser.

**Pubblicazione:** su GitHub, Settings → Pages → Deploy from a branch → scegli il branch e la cartella `/ (root)`. Se aggiungi un file all'app, inseriscilo anche nell'elenco di `sw.js`. Chi ha già l'app vede «Nuova versione disponibile» e aggiorna con un tocco: non serve cambiare numeri di versione.

I dati restano nel `localStorage` del dispositivo: per spostarli usa Esporta / Importa.
