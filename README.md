# ShameBot

Bot Telegram per coinquilini: le faccende di casa vivono in un gruppo Telegram, il bot ricorda cosa va fatto
e tiene un registro di chi ha fatto cosa. La "vergogna" e' solo interna alla casa: nessuno fuori dal gruppo viene coinvolto.


## Come funziona

- **Una casa = un gruppo Telegram.** Aggiungi il bot al gruppo e scrivi `/start`: nasce la casa.
  Ogni persona che usa un comando nel gruppo entra tra i coinquilini.
- **Attivita' condivise.** Ognuna ha nome, frequenza e gravita' (`poco importante`, `medio`, `importante`).
  Chiunque nella casa puo' aggiungerle, modificarle, eliminarle e segnarle come fatte.
- **Periodi fissi.** La scadenza non riparte da quando si preme "Fatto": ogni frequenza ha finestre fisse a calendario
  (fuso della casa) e si deve fare entro la fine della finestra. *Ogni giorno* = la giornata; *ogni settimana* =
  lunedi'-domenica; *ogni N settimane* = blocchi fissi di N settimane; *ogni mese* (o *ogni N mesi*) = mese di calendario (marzo, aprile...);
  *2 volte a settimana* = lun-mer e gio-dom (3 volte = lun-mar, mer-gio, ven-dom); *2 / 3 volte al mese* = il mese
  diviso in 2 o 3; sotto il giorno = finestre di ore dalla mezzanotte. Farla presto o tardi nella finestra non sposta
  la prossima, e non si puo' chiudere in anticipo la finestra successiva ("già fatta per questo periodo · si riapre lun 16").
  Le scadenze vicine si leggono "entro oggi", "entro domani", "entro dopodomani"; quelle piu' lontane con la data ("entro dom 22").
  Se una finestra scade senza "Fatto" resta in ritardo finche' qualcuno non la fa; poi si deve comunque fare quella in corso.
  Un'attivita' nuova scade a fine della finestra in corso (o della successiva se ne resta meno di un terzo).
  Le scadenze create prima dei periodi fissi vengono spostate una volta sola alla fine del loro periodo
  (es. settimanale: la domenica); quelle gia' in ritardo si allineano al primo "Fatto".
  Le scadenze di prima di questo cambio restano com'erano fino al primo "Fatto".
  Una modifica non fa mai scattare un ritardo: se si cambia la frequenza si riparte dalla finestra in corso della
  nuova frequenza, accorciando mai oltre la vecchia scadenza, e chi era gia' in ritardo non riceve un secondo avviso.
- **Promemoria nel gruppo e in privato.** Il gruppo resta silenzioso durante la settimana: niente avvisi mattutini o serali ogni giorno, ma un unico **riepilogo di inizio weekend** (predefinito sabato alle 9:30, personalizzabile dalla scheda Messaggi). Per le attivita' in scadenza oggi ("scade oggi" / "tra 3h"), il bot scrive solo **in privato** a chi tocca con il pulsante `✅ Fatto`. Nel gruppo arrivano solo i ritardi (+ solleciti con insulti) e il riepilogo settimanale.
- **Abitudini settimanali (scheda Abitudini).** Dal portale ogni coinquilino sceglie su un calendario settimanale in quali giorni e fasce orarie (*Mattina* 8–13, *Pomeriggio* 13–18, *Sera* 18–24) preferisce svolgere le attivita'. All'inizio della fascia il bot invia un promemoria privato raggruppato con i pulsanti `✅ Fatto` (evitando il preavviso delle 9:00 se quel giorno hai gia' una fascia). Completare un'attivita' in tempo dentro la propria fascia assegna un **punto abitudine** (`⭐`), visibile nel grafico *Puntualita'* del *Bilancio* e nel riepilogo settimanale.
- **Tag.** Quando un messaggio riguarda una persona (a chi tocca, promemoria, insulti, riepiloghi, scambi di turno)
  il bot la tagga, cosi' le arriva la notifica anche senza @username.
- **Assegnazione.** Ogni attivita' puo' toccare a: *chiunque* (predefinito), *solo un utente*, *a turno*
  (passa al prossimo della lista a ogni "Fatto") oppure *personalizzato*: una lista di turni, ognuno con una persona
  e un periodo (un giorno specifico, entro una settimana, entro un mese). Il turno aperto con la scadenza piu' vicina
  decide a chi tocca e quando scade; finiti i turni l'attivita' torna a chiunque con la frequenza normale.
  Promemoria ed elenco nel gruppo mostrano a chi tocca. Si imposta dal portale.
- **Turni.** Per le attivita' *a turno* l'editor mostra l'ordine (il primo e' di turno ora): si riordina con ↑ ↓
  o con "Inverti ordine". Dal pulsante 🔄 sulla card un coinquilino chiede a un altro della rotazione di scambiarsi il
  turno; nel gruppo compaiono "✅ Accetto" / "❌ Rifiuto" (risponde solo chi l'ha ricevuta, anche dal portale).
  Se accetta, i due si invertono nella rotazione. Chi ha chiesto puo' annullare finche' non c'e' risposta.
  Se un'attivita' *a turno* resta scaduta oltre 1 giorno di grazia (e chi era di turno non e' fuori casa), il turno
  scorre silenziosamente al coinquilino successivo nella finestra corrente, lasciando una voce neutra nel registro
  senza penalita' extra. Se invece un altro coinquilino completa l'attivita' al posto di chi era assegnato, il turno
  successivo resta a chi doveva farla (nel Bilancio viene comunque riconosciuto l'aiuto).
- **Lista delle attivita' nel portale.** Una sola lista, raggruppata per scadenza (in ritardo, oggi, entro domenica, ...).
  *Fatto* e' sempre a portata di mano per le tue e per quelle di chiunque; toccando un'attivita' si apre il dettaglio con
  gravita', turni, *Fatto*, *Passa a…*, *Scambia turno*, *Modifica* ed *Elimina*. "Entro domenica" mostra le prime 3 (*Vedi tutte* per il resto).
- **Ordine delle attivita'.** Un interruttore in cima alla lista: *Tutte* (per scadenza) o *Prima le mie*
  (tue, poi di chiunque, poi degli altri, dentro ogni gruppo). La scelta resta salvata nel browser.
- **Passa a...** Dal dettaglio di un'attivita' che tocca a te, "🤝 Passa a…" chiede a un coinquilino (non fuori casa)
  di farla al posto tuo, solo per questa volta: nel gruppo compaiono "✅ Accetto" / "❌ Rifiuto" (risponde solo lui,
  anche dal portale). Se accetta tocca a lui fino al suo *Fatto*, poi si torna all'assegnazione normale (a turno il turno
  avanza come se l'avessi fatta tu). Se intanto l'assegnazione cambia, il passaggio decade.
- **Fuori casa.** Dal portale (scheda Membri) o con `/fuori` un coinquilino dice "🧳 Sono fuori casa"; nel gruppo compare la richiesta con il pulsante
  "✅ Confermo" / "❌ Non è vero" e serve l'ok di un **altro** coinquilino (dal gruppo o dal portale). Le attivita' che
  toccano a lui vanno in pausa **subito, dal momento della richiesta**: niente promemoria, avvisi o insulti (nemmeno nel
  riepilogo serale) mentre gli altri decidono. Se confermano la pausa vale dalla richiesta; se rifiutano (o lui annulla)
  il tempo riparte come se nulla fosse e gli avvisi arretrati arrivano al controllo successivo. Al rientro (lo segna lui o chiunque, dal portale o con `/rientro [nome]`) le
  attivita' scadute mentre era via vanno fatte entro la fine di quel giorno, le altre slittano di tutto il tempo in cui
  e' stato fuori. Le attivita' di "chiunque" vanno in pausa solo quando sono **tutti** fuori casa: dall'ultima partenza
  niente avvisi, e al primo rientro slittano (o vanno fatte in giornata) come le altre.
- **Insulti segreti.** Ogni coinquilino scrive dal portale (scheda Messaggi) i suoi insulti per attivita' poco importanti,
  medie e importanti: li vede solo lui. Quando un'attivita' scade, e al sollecito, il bot ne aggiunge uno a caso tra
  quelli scritti dagli **altri**, mai da chi lo riceve. Se nessuno ne ha scritti usa quelli predefiniti.
  `{nome}` diventa chi la doveva fare («ragazzi» se tocca a chiunque), `{attivita}` il nome dell'attivita'.
- **Promemoria weekend e riepilogo settimanale.** ☀️ *Riepilogo di inizio weekend* (predefinito sabato alle 9:30, attivo):
  cosa e' in ritardo, cosa scade nel weekend e fino a 3 attivita' aperte per portarsi avanti. Dalla scheda Messaggi del portale
  si accende, si sceglie giorno, ora e frase iniziale. Se non c'e' niente da segnalare, di default non parte; se sono tutti
  fuori casa non parte mai. In piu', 📊 *Riepilogo settimanale* (predefinito domenica alle 20:00, attivo) invia in chat
  una foto del grafico degli ultimi 7 giorni con il pulsante "Scopri di piu'" verso la scheda *Bilancio* del portale.
- **Registro.** Ogni attivita' fatta, creata, modificata o eliminata finisce nel log (`/log` o portale).
- **Login al portale.** "Accedi con Telegram" mostra un codice di 6 cifre (valido 10 minuti): lo si invia al bot in
  chat privata (da solo o con `/login 123456`, anche dal telefono) e il sito entra da solo. Il link diretto al bot
  conferma da solo solo se la chat non era gia' avviata, per questo serve il codice.
- **Centro di comando.** La pagina `/admin` (non linkata dal portale, serve lo stesso login) sposta in blocco la
  scadenza delle attivita' scelte di N giorni, avanti o indietro. Ogni spostamento finisce nel registro.
- **Avvisi sulle modifiche.** Quando si crea o modifica un'attivita' il bot puo' avvisare il gruppo
  (es. `✏️ Luca · Lavare il bagno` / `frequenza 1×/sett → 2×/sett`). I messaggi del bot sono volutamente brevi.
  Valore predefinito per casa con `/notifiche on|off`; per la singola azione c'e' la spunta nel portale
  o `| silenzioso` in fondo al comando.

## Comandi (nel gruppo)

| Comando | Cosa fa |
| --- | --- |
| `/start` | Attiva la casa per questo gruppo |
| `/attivita` | Le 5 attivita' piu' urgenti ("Mostra altre" per tutte) |
| `/fatto [n]` | Segna come fatta (senza numero mostra i pulsanti). Nessun messaggio nel gruppo: resta nel `/log` |
| `/stats [30\|tutto]` | Grafico a barre di chi ha fatto cosa e dei ritardi (ultimi 7 giorni, 30 giorni o da sempre) |
| `/nuova nome \| frequenza \| gravita'` | Es. `/nuova Pulire il bagno \| 2 volte a settimana \| importante` |
| `/modifica n \| nome \| frequenza \| gravita'` | `-` lascia invariato un campo |
| `/elimina n` | Elimina un'attivita' |
| `/log [n]` | Ultime attivita' svolte e modifiche |
| `/fuori` | Sei fuori casa: le tue attivita' vanno subito in pausa, un altro coinquilino conferma (o rifiuta) col pulsante |
| `/rientro [nome]` | Rientro (tuo o di un coinquilino): sposta le scadenze |
| `/notifiche on\|off` | Avvisi sulle modifiche |
| `/membri`, `/casa`, `/app`, `/help` | Info e aiuto |

Frequenze accettate: `3 giorni`, `1 settimana`, `12 ore`, `2 volte a settimana`, `3 volte al mese`.

Digitando `/` Telegram mostra il menu dei comandi (diverso in chat privata e nel gruppo); `/start` e `/help` nel gruppo
aggiungono i pulsanti rapidi Attività, Fatto e Log. Dopo ogni deploy che cambia i comandi apri `/setup` una volta.

`/attivita` mostra un elenco puntato compatto (nome · entro quando) con le 5 attivita' piu' vicine alla scadenza;
il pulsante "Mostra altre" apre l'elenco completo. I numeri di `/fatto`, `/modifica` e `/elimina` sono la posizione
nell'elenco, contando dall'alto.

## Portale web / Mini App

Pagina unica su `/`: accesso con Telegram (automatico dentro la Mini App, altrimenti tramite il bot).
In cima c'e' **Prossime scadenze**: le attivita' raggruppate per scadenza (In ritardo, Oggi, Entro domenica,
la settimana dopo, Entro fine mese, Piu' avanti, In pausa). Tutto cio' che sta nello stesso gruppo va fatto nella
stessa finestra, in qualsiasi ordine; la barretta mostra quanto del periodo e' gia' passato. Con "Prima le mie" le tue
stanno in cima a ogni gruppo. Le altre schede mostrano le **Abitudini** (calendario settimanale per scegliere giorni
e fasce orarie e ricevere promemoria privati), il **Bilancio** (grafico divergente ritardi/fatte per gravita' o puntualita' con
i punti abitudine `⭐`, dettaglio per attivita' e ritardi del periodo), **Membri** (coinquilini e *Fuori casa*), **Messaggi**
(riepilogo weekend, riepilogo settimanale, insulti segreti) e **Registro**. Si vedono solo le case di cui si fa parte.

## Attivita' preesistenti

Le 7 attivita' della versione precedente (umido, lavatrice, panni cucina/tappetino, pavimenti, superfici,
ordine, bagno) non hanno una casa: la **prima casa creata con `/start` le adotta** e i loro cicli ripartono da quel momento.

## Setup locale (Node, polling)

```bash
cp .env.example .env   # inserisci BOT_TOKEN
npm install
npm run dev
```

Le migrazioni in `migrations/` vengono applicate in automatico all'avvio sul file SQLite (`DATABASE_PATH`).

## Deploy automatico

Ogni push su `main` fa partire [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
test e build, poi `wrangler d1 migrations apply` e `wrangler deploy`. Servono due secret del repository:
`CLOUDFLARE_API_TOKEN` (token con permessi Workers Scripts:Edit e D1:Edit) e `CLOUDFLARE_ACCOUNT_ID`.
I secret del Worker (`BOT_TOKEN`, `WEBHOOK_SECRET`) restano su Cloudflare e non passano da GitHub.

## Deploy Cloudflare manuale (Workers + D1)

```bash
npm run cf:d1:migrate   # applica le migrazioni nuove
npm run cf:deploy
```

`BOT_PAUSED = "true"` in `wrangler.toml` tiene il bot spento (nessun messaggio, webhook ignorato):
impostalo a `"false"` quando vuoi attivarlo. Dopo il deploy apri `/setup` una volta per registrare i comandi.
Servono i secret `BOT_TOKEN` e `WEBHOOK_SECRET`.

## Test

```bash
npm test
npm run build
```

## Contribuire

Le modifiche arrivano tramite fork + Pull Request: vedi [CONTRIBUTING.md](CONTRIBUTING.md) (o la pagina `/contribuisci`
del portale). Regole e struttura per gli assistenti AI sono in [AGENTS.md](AGENTS.md). Anteprima del portale con dati
finti: `npm run preview`.

## Licenza

[MIT](LICENSE)
