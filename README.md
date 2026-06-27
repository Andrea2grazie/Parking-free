# Parcheggio Libero

Webapp mobile per segnalare parcheggi liberi su una mappa. Un utente crea un marker, un altro utente può indicare che il posto non è più libero.

## Funzioni incluse

- Mappa Leaflet/OpenStreetMap
- Pulsante “Segnala parcheggio libero”
- Marker verde per posto libero
- Marker arancione quando la segnalazione è vecchia
- Marker grigio quando è occupato
- Scadenza automatica lato app dopo 15 minuti
- Disattivazione consentita solo entro una distanza impostata, di default 120 metri
- Predisposizione Supabase Realtime
- Modalità demo locale se Supabase non è configurato
- Installabile come PWA basilare

## Come attivarla con Supabase

1. Crea un progetto Supabase.
2. Apri SQL Editor e incolla il contenuto di `schema_supabase.sql`.
3. Vai su Project Settings > API e copia:
   - Project URL
   - anon public key
4. Apri `config.js` e sostituisci:
   - `INCOLLA_QUI_SUPABASE_URL`
   - `INCOLLA_QUI_SUPABASE_ANON_KEY`
5. Carica i file su GitHub Pages o altro hosting statico.
6. Per aggiornamenti in tempo reale, abilita Realtime sulla tabella `public.parcheggi`.

## Sicurezza

Questa è una versione prototipo pubblica: chiunque apra il link può creare o disattivare segnalazioni. Per una versione più robusta conviene aggiungere login, limite anti-spam e controllo lato server della distanza.
