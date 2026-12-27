<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## BST Field phone app (expo/)
- Records are one JSON file each in the app's document folder (`expo/lib/field/disk.ts`, temp-write then rename); media is copied there and verified before a record is created. Why: nothing may be lost on power cut, restart or update. The browser build uses `disk.web.ts`.
- Sync (`expo/lib/field/sync.ts`) posts one record per request to the `field-intake` function of the separate "Bamboo Synergy Technologies" project and marks a record sent only when the server echoes its id. Sync never deletes anything. Why: the phone is the source of truth until the server confirms.
- Every delete goes through `ConfirmDelete` (two confirmations, rule in `deleteFlow`). Why: user requirement.
- Grid and business rules are pure functions in `expo/lib/field/rules.ts` and `h3.ts`, tested with `bun test` from `expo/`. The grid is drawn in SVG from h3-js with no map tiles. Why: must work with no internet.
- All app text goes through `expo/lib/i18n.ts`. Why: more languages will be added.
- New native modules are loaded through `expo/lib/field/native.ts`. Why: a missing module must show a message, not close the app.
- The satellite map is Mapbox (`@rnmapbox/maps`), loaded through `expo/lib/field/mapbox.ts` (null in the browser build via `mapbox.web.ts`); `FieldMap` keeps the SVG grid on top until the map style has loaded. Why: recording must still work where no map is saved and there is no internet.
- Offline maps are Mapbox offline packs managed in `expo/lib/field/offlineMaps.ts`; tiles are never downloaded outside the Mapbox SDK. Why: Mapbox's terms allow offline storage only through its SDK.
- The Mapbox public token lives in `expo/lib/field/mapToken.ts`, copied from the root `.env`. Why: the phone bundle cannot read the web project's env.
- The accuracy gate (`canRegister`, `MIN_ACCURACY_M` in `rules.ts`) is checked in every path that creates a record. Why: user requirement.
- Records sit on H3 resolution 15 (`PLANT_RES`, `cellAt`); the drawn Geode grid is resolution 14 (`GEODE_RES`, `geodeCellAt`). A bamboo spot passes `blockFor` (`expo/lib/field/h3.ts`, rule in `spotBlock`) before it is saved: the cell must not be registered by anyone, and no bamboo cell centre may be closer than the planting distance. Bamboo is looked up through `bambooIndex` by metres between cell centres, never by counting cells or by resolution. Why: user requirement; H3 cells are not evenly spaced and older spots are resolution 14.
- The shared list of registered cells and the planting distance come from the server's `field-grid` function, are folded in with `mergeGrid` and kept on the phone (`loadGrid`/`saveGrid`). Why: blocking must work with no internet, and the distance is set by BST, not by the app.
- A spot the server answers 409 for (`cell_taken`, `too_close`) becomes `sync: "rejected"` and stays on the phone. Why: two offline phones can register the same place; the server decides, and nothing is deleted without the farmer.
- Android's satellite count is the local Expo module `expo/modules/bst-gnss` (Kotlin), reached through `native.ts`. Why: no maintained package exists; iPhones do not report satellites.
- Every record carries the `farmerId` of the farmer signed in when it was made (`addRecord` refuses without one); sync sends each record under its own `farmerId`, and screens show a farmer only their own records (`farmerRecords`). Signing out deletes nothing. Why: phones are shared in the field with no internet between farmers.
- Farmers on a phone live in `settings.farmers`; the ID is BST's 8-character user ID (`validFarmerId`), and the name typed on the phone is sent with each record as `farmerName`. No phone number or device ID is collected. Why: farmers are ordinary BST users; the name helps staff catch a mistyped ID.
- Earnings are computed by pure functions in `rules.ts` (`clumpCount`, `estimateEarnings`, `formatMoney`) from the rate, currency and months the `field-grid` function sends, stored with the shared grid. Why: the amount is set by BST's admin, and must show with no internet.
- `runSync` uploads records only after the farmer agreed (`sendNow`, rule in `connectionStep`); the grid download needs no agreement. The alert is `expo/lib/field/alarm.ts` (`alarm.web.ts` in the browser). Why: user requirement; videos cost mobile data.
- The start screen (`StartScreen`) is shown until `entered` is set for this app session; its picture is bundled in `expo/assets`, not on the CDN. Why: the first screen must show with no internet.
- Plots are `AreaRecord`s, one JSON file each (`disk.ts` `saveArea`), filled by `fillArea` (`h3.ts`): clumps follow the H3 resolution 15 grid's own pattern and each passes `blockFor`; outline rules are pure functions in `expo/lib/field/areas.ts`. Why: thousands of clumps per plot, never closer than the planting distance.
- A plot is sent whole to the `field-area` function with a `revision`; it counts as sent only when the server echoes id and revision (`plotAnswer`). A deleted plot the server holds stays as a `deleted` record until the server confirms. Why: edits and deletes must reach the server's cell list.
- GPS is one shared watch (`useGps.ts`). Why: a second watch gets no fixes in the browser build.
- A farmer's helper (`Farmer.helper`, `helperSent`) is sent by `pushLinks` to `field-link` and counts only when the server echoes the farmer's ID (`linkAnswer`); `field-grid`'s `farmer.facilitator` replaces it. Why: only BST's admin may change a link.
- Incentive amounts are shown only as the server sends them (`helper.ts`), never computed from clump counts. Why: BST's rule.
- Invite-code registration (`Register.tsx`, `invite.ts`, `register.ts`) is online only and writes nothing about the person to the phone except the returned ID and name (`keepRegistered`). Why: shared phones.
- Helper pages (`helperSession.ts`): figures in memory only, token via `secure.ts`, ended when the phone's farmer changes. Why: private data.
- Roles, updates and terms: rules in `expo/lib/field/release.ts`, fetched by `appCheck.ts`; `mayRecordLand` guards record creation. `APP_VERSION` is `expo/app.json`'s version. Why: BST decides roles and terms.
