# Rigori e Punizioni

Gioco di calcio 3D nel browser: rigori e punizioni con difficoltà progressiva. Funziona su telefono e computer, senza installazione.

**Gioca:** https://notael-lab.github.io/rigori-e-punizioni/

## Come si tira

Fai uno swipe dalla palla verso la porta.

- **Mira:** la palla va dove finisce lo swipe.
- **Potenza:** più veloce è il gesto, più forte è il tiro. Oltre il 60% circa si perde precisione.
- **Effetto:** uno swipe curvo dà il giro, utile per aggirare la barriera.
- **Rasoterra:** chiudi lo swipe ai piedi della porta. Passa sotto la barriera quando salta.

## Modalità

- **Carriera:** 12 livelli da 5 tiri, da "Il campetto" a "Leggenda".
- **Rigori** e **Punizioni:** serie infinite, tre errori e si chiude. Ogni gol alza la difficoltà.

Crescono riflessi, velocità e intuito del portiere, distanza, angolo, uomini in barriera, salto e vento. Progressi e record restano nel browser.

## Sviluppo

Nessuna build: sono file statici.

```sh
npm start   # http://localhost:8000
npm run stamp  # dopo ogni modifica: aggiorna le versioni dei file in index.html
npm test    # fisica, regole e curva di difficoltà
```

| File | Contenuto |
| --- | --- |
| `js/physics.js` | traiettorie, barriera, portiere, esito del tiro |
| `js/levels.js` | livelli e parametri di difficoltà |
| `js/world.js` | regia 3D, telecamera, animazioni |
| `js/figure.js` | corpo dei calciatori: superfici, scheletro, cinematica |
| `js/motion.js`, `js/motion-data.js` | motion capture: rincorsa, calcio, salto, attesa |
| `js/net.js` | rete simulata a maglie e sua reazione sulla palla |
| `js/keeper.js` | portiere: passi, tuffo, caduta fisica |
| `js/stadium.js` | prato, porta, pubblico, luci |
| `js/main.js` | schermate e punteggio |

## Movimenti

I dati usati provengono da mocap.cs.cmu.edu. Il database è stato creato con il finanziamento NSF EIA-0196217. Le clip si rigenerano con `tools/extract_motion.py`.

## Licenze di terzi

three.js (MIT, `vendor/three-LICENSE.txt`), Bowlby One e Archivo Narrow (SIL OFL, `fonts/LICENSE.txt`). Sponsor e nomi sono inventati.
