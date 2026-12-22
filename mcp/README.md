# Plannie MCP: agenti plní plány klientů

MCP server, přes který AI agent (Claude Code, Claude Desktop nebo jiný MCP klient) čte plány klientů v Plannie
a přidává do nich příspěvky, popisky, události a komentáře. Zapisuje do stejné databáze (Firestore) jako appka,
takže cokoli agent vytvoří, se hned objeví v kalendáři, úplně stejně jako ručně přidaný příspěvek.

## Jak se agent chová (pojistky)

| Pravidlo | Proč |
|---|---|
| Nové příspěvky vznikají jako **Koncept** | Klient je nevidí, dokud je nezkontroluješ a nepošleš. Agent je pošle klientovi jen na výslovný pokyn. |
| **Nic nejde smazat** | Agent nemůže omylem vymazat plán. Mazání se dělá ručně v Plannie. |
| Obsah **schválených / plánovaných / publikovaných** příspěvků je zamčený | Klient schválil konkrétní verzi. Agent je může jen přesunout v čase. |
| Opakované volání nevytvoří duplikát | Stejný titulek ve stejný čas u stejného klienta se přeskočí. |
| Dávka se zapíše celá, nebo vůbec | Když je jeden z 10 příspěvků chybný, nezapíše se žádný a agent dostane přesnou chybu. |
| Příspěvky od agenta mají pole `createdVia: "mcp"` | Vždycky dohledáš, co vytvořil agent. |

## Instalace (jednou)

1. **Klíč k databázi:** Firebase konzole → projekt Plannie → ⚙️ Nastavení projektu → *Servisní účty* →
   **Vygenerovat nový soukromý klíč**. Stáhne se JSON soubor; ulož ho mimo repozitář, např. `~/.plannie/service-account.json`.
   > ⚠️ Klíč má plný přístup k databázi. Nikomu ho neposílej a necommituj. Když unikne, smaž ho ve stejné sekci
   > konzole a vygeneruj nový.
2. **Sestavení** (potřebuješ Node 20+):
   ```bash
   cd mcp
   npm install
   npm run build
   ```

## Napojení na agenta

**Claude Code** (funguje pak v jakékoli složce):

```bash
claude mcp add plannie --scope user -e PLANNIE_SERVICE_ACCOUNT=$HOME/.plannie/service-account.json -e PLANNIE_APP_URL=https://adresa-plannie.cz -- node /CELA/CESTA/K/Plannie/mcp/dist/index.js
```

**Claude Desktop**: Nastavení → Developer → Edit Config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "plannie": {
      "command": "node",
      "args": ["/CELA/CESTA/K/Plannie/mcp/dist/index.js"],
      "env": {
        "PLANNIE_SERVICE_ACCOUNT": "/Users/ty/.plannie/service-account.json",
        "PLANNIE_APP_URL": "https://adresa-plannie.cz"
      }
    }
  }
}
```

Po restartu stačí agentovi napsat třeba: *„Podívej se do Plannie na plán Kavárny XY na leden a přidej 8 příspěvků…“*

### Nastavení (proměnné prostředí)

| Proměnná | Povinná | Výchozí | Význam |
|---|---|---|---|
| `PLANNIE_SERVICE_ACCOUNT` | ano | – | Cesta k JSON klíči servisního účtu. |
| `PLANNIE_APP_URL` | ne | – | Adresa, kde Plannie běží. Když ji vyplníš, agent vrací odkazy do kalendáře a do klientského portálu. |
| `PLANNIE_TIMEZONE` | ne | `Europe/Prague` | Časové pásmo, ve kterém agent zadává i čte časy. |
| `PLANNIE_PROJECT_ID` | ne | projekt Plannie | Jen kdybys server pustil na jiný Firebase projekt. |

## Nástroje: co agent umí

### `list_clients`: seznam klientů
Vrátí aktivní klienty s jejich ID, kategoriemi videí a odkazem na klientský portál. Agent to volá jako první,
protože všechny ostatní nástroje potřebují ID klienta. `includeInactive: true` přidá i deaktivované klienty.

### `get_client_plan`: plán klienta
Příspěvky a události klienta seřazené podle data: titulek, popisek, typ, stav (Koncept, Ke schválení…),
den v týdnu, média, kategorie videa, odkazy. Volitelně omezí rozsah (`from`, `to`, oba dny včetně)
a stavy (`status`). Agent si ho má projít, než něco přidá, aby netrefil obsazený den nebo duplikát.

### `get_post`: detail příspěvku
Jeden příspěvek celý, včetně **celé konverzace s klientem** (komentáře, kdo psal, co je vyřešené)
a **klientova návrhu popisku**, pokud nějaký poslal. Hodí se, když má agent zapracovat připomínky.

### `create_posts`: přidat příspěvky do plánu
Přidá 1 až 50 příspěvků najednou. Za každý příspěvek:

| Pole | Povinné | Popis |
|---|---|---|
| `title` | ano | Krátký interní název v kalendáři („Vánoční soutěž“). |
| `description` | ne | Popisek, který se bude publikovat. Může mít víc řádků a hashtagy. |
| `postType` | ano | `post` (text), `image` (obrázek), `carousel` (víc obrázků), `video`, `reel`. |
| `scheduledAt` | ano | `2027-01-15T18:00`, nebo jen `2027-01-15` (pak 9:00). |
| `mediaUrls` | ne | Odkazy na média (Google Drive apod.). |
| `videoCategory` | ne | Jen u videa nebo reelu: název nebo ID kategorie klienta. |

`sendToClient: true` je pošle rovnou klientovi ke schválení (jinak zůstanou jako Koncept).
Výsledek vypíše vytvořené příspěvky, přeskočené duplikáty a upozornění na data v minulosti.

### `update_post`: upravit příspěvek
Změní jen pole, která agent pošle (titulek, popisek, typ, čas, média, kategorie; `videoCategory: null` kategorii odebere).
- Koncept / Ke schválení / Vyžaduje úpravu: lze měnit vše.
- Schváleno / Plánováno / Publikováno: jen přesun v čase (`scheduledAt`).
- Událost: jen název a den.

### `send_to_client`: poslat klientovi ke schválení
Přepne příspěvky z **Koncept** nebo **Vyžaduje úpravu** na **Ke schválení**. Klient je uvidí v portálu
a zápis se objeví v Aktivitě. Příspěvky v jiném stavu a události přeskočí a napíše proč.

### `add_event`: přidat událost
Celodenní událost v kalendáři klienta („Black Friday“, „Otevření pobočky“). Události nemají popisek ani schvalování.

### `add_comment`: přidat komentář
Komentář k příspěvku za agenturu (autor „Agency“, jako když píšeš v appce). Pokud příspěvek není Koncept,
klient komentář uvidí. Hodí se třeba k vysvětlení, co se změnilo.

## Příklady zadání pro agenta

- *„Naplánuj pro Kavárnu XY na únor 3 příspěvky týdně (út, čt, so v 18:00). Mix carouselů a reelů, popisky česky,
  tón přátelský. Nech je jako koncepty.“*
- *„Projdi u Kavárny XY komentáře klienta u příspěvků ve stavu Vyžaduje úpravu, přepiš popisky podle připomínek,
  ke každému napiš komentář, co jsi změnil, a pošli je znovu ke schválení.“*
- *„Přidej všem aktivním klientům událost Valentýn na 14. 2. 2027.“*

## Vývoj

```bash
npm run lint   # kontrola typů
npm test       # testy proti lokálnímu Firestore emulátoru (potřebuje Javu, emulátor se stáhne sám)
```

Struktura: `src/plannie.ts` práce s daty a pravidla, `src/server.ts` definice nástrojů pro agenta,
`src/dates.ts` převod časů, `src/index.ts` spuštění.

**Omezení:** server běží lokálně (na počítači, kde běží agent). Kdybys chtěl agenty spouštět z cloudu
(claude.ai konektor, naplánované úlohy), dá se k `createServer()` doplnit HTTP režim s tokenem a nasadit ho
třeba na Cloud Run. Nástroje i pravidla zůstanou stejné.
