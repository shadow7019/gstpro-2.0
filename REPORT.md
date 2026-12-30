# GST Pro release assessment

**Decision: hold production release.** Suitable for local evaluation with test data. The changes do not establish statutory correctness, secure multi-user access, or working government submission.

## Baseline audit and gap analysis

The SSH clone checked out branch aa at 441b2c5. The original README promised an offline desktop product. The active TypeScript entry instead required a fixed Blink project for identity, ledger and advice. Compliance pages used relative FastAPI requests without a Vite proxy. A legacy server mixed SQLite configuration with uninitialized Mongo-style collection calls. The standalone API used SQLite but depended on missing scheduler packages, a malformed migration, inconsistent database paths and circular service imports. The release scripts referenced absent Electron tooling. React compiled despite missing symbols that stopped every page rendering. Tests covered arithmetic and selected endpoints, missing entire page and startup paths. Some government responses were randomly generated.

The enterprise runbook, automated filing specification and technical design are plans. They describe capabilities beyond the code in the checkout. The following inventory groups the 20 routed screens and cross-cutting platform features by their baseline and current state.

| Area | Baseline | Delivered and remaining scope |
| --- | --- | --- |
| Dashboard, expenses, income, reports | Cloud CRUD and charts, independent SQLite API | Local entries, deletion, totals, state comparison, opt-out tax handling, validation, history and reports. Category estimates and binary floating point remain. |
| Tax advisor | Hosted AI and disconnected rule engine | Rule-based local guidance and saved consultations. Blink optional and unverified. |
| GST returns | Draft generation with serialization issues | GSTR-1 saves dated invoices and accepts supplied items. Derived sales need manual classification. GSTR-3B and annual calculations need statutory review. |
| ITR, TDS, calendar | Forms and calculation endpoints | Fixed rendering and local history wiring. Financial-year coverage, filing forms, deadlines and tax calculations remain unverified. |
| GSTR-2A/2B | Nonexistent invoice table and columns | Latest local upload, multiline item sums, GSTIN matching and history. Limited JSON subset and single purchase ledger. |
| E-invoicing, e-way bills | Simulated registrations | Preserved forms and history. Registration returns HTTP 503 without generating false records. |
| Attachments | Broken request shape, missing actions | Upload, metadata listing, preview of supported types, download, deletion, 10 MiB limit. No content scanning. |
| Entities and CA access | Partial CRUD, missing revocation and email | Local deactivation, default selection, invitation records and revocation. No identity verification, delivery or enforceable roles. |
| Bank reconciliation | Disconnected upload, incorrect match direction, simulated manual match | Atomic CSV import, transaction list, manual and automatic one-to-one matching. No Excel parsing, duplicate-file detection or institution-specific parsers. |
| Audit trail | Unused logger and incomplete queries | Transactional local change IDs for income, expenses, entities, returns and bank transactions. Filtering, pagination and ID inspection. No immutable history or full before/after snapshots. |
| ITC reversal, refunds, LUT/bond | Calculation and tracking forms with broken SQL or invented confirmation | Corrected insert count and refund drafts. No portal submission or independent review of reversal and bond rules. |
| Import/export | Job metadata and simulated progress | Local JSON GST draft backup/restore, conflict rollback and history. Official spreadsheet, XML, portal and report formats remain unavailable. |
| Automated filing | Unwired scheduler, simulated success | Cron review of stored drafts, API history and stop/run controls. No live filing, full validation library, retries, notifications, consolidated GSTIN dashboard, scheduler UI or PDF/Excel filing reports. |
| Startup, builds and tests | Broken fresh setup, obsolete desktop commands | Unified API, local default, Vite proxy, isolated tests, strict type checks, route splitting and bundled Windows launcher. No platform signing or tested macOS/Linux distribution. |

## Verification

A second local Git clone used a new virtual environment and frozen frontend lockfile. Tested on Windows with CPython 3.12.16, Node 24.18.0 and Yarn 1.22.22. See README.md for exact install, run, test and packaging commands.

* Pytest passed 44 tests and Vitest passed 40 tests in four files.
* Strict TypeScript, Vite production build and Windows PyInstaller build passed. Yarn emitted peer dependency warnings. An incomplete pre-existing Yarn cache required a clean cache on the original checkout.
* Edge opened all 20 routes, exercised visible tabs, submitted an income entry and verified persistence after reload. This smoke pass did not complete every form or inspect every calculated value.
* The packaged executable served the SPA and passed 11 live HTTP checks using a disposable database. The first run found a bare /api fallback problem, fixed before the final run.
* The SQL audit found four invalid statements. Rechecked the static SQL after repairing them. Tests cover malformed input, isolated startup, ledger actions, attachment round trips, bank and supplier matching, draft transfers, scheduled review and refund status.

## Review API

Use the API docs to POST /api/reviews with entity_id, gstin, return_type, financial_year, period, cron_expression and optionally timezone. Register the matching active entity first. For a monthly GSTR-1 draft use period 042026, financial_year 2026-27 and cron_expression "0 9 1 * *". For GSTR-9 use ANNUAL. The default timezone is Asia/Kolkata. POST /api/reviews/{key}/run checks the latest stored draft, GET /api/reviews lists schedules and the latest 100 jobs, and DELETE /api/reviews/{key} stops future reviews. The local process must be running. Filing status stays failed without government confirmation. No rule set is seeded.

## Release blockers

Obtain authorized provider contracts and sandbox access for GSTN, registration, transport and email. Validate calculations and return schemas against maintained authoritative fixtures. Add authenticated authorization, per-entity data isolation, secure backups, retention controls and independent security review before serving multiple users. Audit historical repository data separately. Removing tracked databases and environment files does not erase Git history. Rotate any credentials previously exposed. The source archive excludes Git history and local records.
