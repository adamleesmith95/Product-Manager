# manage-products

Web port of the VB6 Product Manager (`ProductManager.exe`) to React + TypeScript (Vite) with a Node/Express backend in `server/`.

## Project guidelines
- Functional components and hooks only; no class components.
- Follow the existing `src/` structure (pages, components, hooks, context, utils, layout, navigation, tabs).
- Reuse existing hooks, utilities, and context before creating new abstractions.
- Keep UI, data access, and state logic separated by feature/module.
- Add new pages/tabs/modules within the existing structure; keep changes minimal.
- Type props, state, and data contracts in TypeScript; avoid `any`.
- Use Jest for unit/component tests focused on behavior and regressions.

## VB6 reference (required for new or changed modules)
Before writing code for a new tab or module, in this order:
1. Check for its screenshot; if missing, ask for it and wait.
2. Review the reference sources below.
3. Follow the SQL reference section, then generate, stating anything that could not be confirmed.

- VB6 decides fields, behavior and validation. The webapp decides styling, structure and components.
- Reference sources: `C:\Program Files (x86)\RTP5\Product Manager` (installed app, bulk attribute `.docx` files, QA `.sql` files) and the ProdMgr setup share (ask for its path).
- `ProductManager.exe` is compiled VB6, so screen layout cannot be read from it. Check `.github/reference/screenshots/<Module>/<Tab>.png`; if the screen is missing, ask for a screenshot instead of guessing.
- Use screenshots for fields and flow only, not for styling. Do not commit them.

## UI consistency
- The Upload Tool is exempt: it is a separate app with its own layout, so don't restructure or restyle it to match the other modules.
- Model new modules on Manage Products for Sale, Manage Product Components, Manage Display Category and Manage Display Category Group.
- Reuse before creating: `Modal`, `ModalTabButton`, `ModalSessionProvider`, `DualPane`, `DataTable`, `PaneSearchBar`, `RowContextMenu`, `BrowserModal`, `useModalCachedFetch`, `useLookup`, `useFormSeed`.
- Form fields: `LabeledInput`, `LabeledSelect`, `LabeledDateInput`, `CheckRow`.
- Write new files in TypeScript (`.tsx`/`.ts`). Existing `.jsx` components may be reused, but don't copy patterns from `src/ManageProductsForSale.jsx`.

## Safety
- Ask before running anything that writes to a database.
- Do not run the VB6 executables, installers or `.bat` files.
- This repository is public: do not commit screenshots, exports, network share paths or real data.

## SQL reference (required for new tabs)
Before generating any net-new tab, its server route, or its SQL, consult these in order:

1. `sql/sp_s_proc/sp_s_prodProductHeader.sql` — extract of the original VB6 app's product header stored procedure. It is the source of truth for table names, column names, joins, and filters. Do not invent columns or tables; take them from this file.
2. `sql/queries/*.sql` — existing QA queries, useful for column/table confirmation per area (accounting, components, pricing, etc.).
3. `server/routes/productTables/*.cjs` — existing route patterns to follow.
4. The database's existing stored procedures (read-only lookup) — reuse the one the original app calls before writing new SQL.

Rules:
- Every column and table used by a new tab must be traceable to the reference above. If it is not found there, say so and ask rather than guessing.
- Match the original column names and casing in SQL; map to camelCase only in the client-side types.
- Use parameterized queries through `server/db/pool.cjs`; never concatenate user input into SQL.
- Do not copy credentials or server names into the repo.
