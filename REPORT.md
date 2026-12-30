# GST Pro release assessment

**Decision: hold production release.** Suitable for local evaluation with test data. The changes do not establish statutory correctness, secure multi-user access, or working government submission.

## Baseline audit and gap analysis

The SSH clone checked out branch aa at 441b2c5. The original README promised an offline desktop product. The active TypeScript entry instead required a fixed Blink project for identity, ledger and advice. Compliance pages used relative FastAPI requests without a Vite proxy. A legacy server mixed SQLite configuration with uninitialized Mongo-style collection calls. The standalone API used SQLite but depended on missing scheduler packages, a malformed migration, inconsistent database paths and circular service imports. The release scripts referenced absent Electron tooling. React compiled despite missing symbols that stopped every page rendering. Tests covered arithmetic and selected endpoints, missing entire page and startup paths. Some government responses were randomly generated.

The enterprise runbook, automated filing specification and technical design are plans. They describe capabilities beyond the code in the checkout. The following inventory groups the 20 routed screens and cross-cutting platform features by their baseline and current state.

| Area | Baseline | Delivered and remaining scope |
| --- | --- | --- |
| Dashboard, expenses, income, reports | Cloud CRUD and charts, independent SQLite API | Local entries, deletion, totals, state comparison, opt-out tax handling, validation, history and reports. New ledger tax uses half-up paise arithmetic. SQLite REAL storage, category estimates and legacy rounding remain. |
| Tax advisor | Hosted AI and disconnected rule engine | Rule-based local guidance and saved consultations. Blink optional and unverified. |
| GST returns | Draft generation with serialization issues | GSTR-1 saves dated invoices and accepts supplied items. Derived sales need manual classification. GSTR-3B and annual calculations need statutory review. |
| ITR, TDS, calendar | Forms and calculation endpoints | Local history, recurring calendar and individual ordinary income estimates for FY 2023-24 through 2025-26. No certified returns or FVU output. |
| GSTR-2A/2B | Nonexistent invoice table and columns | Latest local upload, multiline item sums, GSTIN matching and history. Limited JSON subset and single purchase ledger. |
| E-invoicing, e-way bills | Simulated registrations | Preserved forms and history. Registration returns HTTP 503 without generating false records. |
| Attachments | Broken request shape, missing actions | Upload, metadata listing, preview of supported types, download, deletion, 10 MiB limit. No content scanning. |
| Entities and CA access | Partial CRUD, missing revocation and email | Local deactivation, default selection, invitation records and revocation. Optional TLS notices and separate owner/viewer accounts. No remote onboarding or verified CA identity. |
| Bank reconciliation | Disconnected upload, incorrect match direction, simulated manual match | Atomic CSV import, transaction list, manual and automatic one-to-one matching. Reordered duplicate detection for new imports, reciprocal matching and undo. No Excel parsing, automatic overlap resolution or split settlements. |
| Audit trail | Unused logger and incomplete queries | Authenticated actors and selected before/after fields for 16 tables. Filtering, pagination, current-page CSV and SQL update/delete guards. No external immutable archive or comprehensive read logging. |
| ITC reversal, refunds, LUT/bond | Calculation and tracking forms with broken SQL or invented confirmation | Corrected insert count and refund drafts. No portal submission or independent review of reversal and bond rules. |
| Import/export | Job metadata and simulated progress | Local JSON GST draft backup/restore, conflict rollback and history. Official spreadsheet, XML, portal and report formats remain unavailable. |
| Automated filing | Unwired scheduler, simulated success | Cron review of stored drafts, API history and stop/run controls. Scheduler UI, draft checks, transient database lock retries, print and JSON. No live filing, comprehensive rule library, automated notifications, consolidated GSTIN dashboard or Excel filing reports. |
| Startup, builds and tests | Broken fresh setup, obsolete desktop commands | Unified API, local default, Vite proxy, isolated tests, strict type checks, route splitting and bundled Windows launcher. No platform signing or tested macOS/Linux distribution. |

## Verification

A second local Git clone used a new virtual environment and frozen frontend lockfile. Tested on Windows with CPython 3.12.16, Node 24.18.0 and Yarn 1.22.22. See README.md for exact install, run, test and packaging commands.

* Pytest passed 58 tests and Vitest passed 41 tests in five files. Tests include ambiguous matches, reversal, ledger deletion, audit protections and backup tampering.
* Strict TypeScript, Vite production build and Windows PyInstaller build passed. Yarn emitted peer dependency warnings. An incomplete pre-existing Yarn cache required a clean cache on the original checkout.
* Edge passed 21 workflows in a temporary protected workspace across all 20 routes, including sign-in, persistence, review scheduling and sign-out. Unavailable registration flows check failure handling only. These tests do not cover every input or validate statutory accuracy.
* The packaged vault created an encrypted archive and restored a verified fixture row. Retention tests used temporary archives only. The packaged executable served the SPA and passed 11 live HTTP checks using a disposable database. The first run found a bare /api fallback problem, fixed before the final run.
* The SQL audit found four invalid statements. Rechecked the static SQL after repairing them. Tests cover malformed input, isolated startup, ledger actions, attachment round trips, bank and supplier matching, draft transfers, scheduled review and refund status.

## Review API

Use the API docs to POST /api/reviews with entity_id, gstin, return_type, financial_year, period, cron_expression and optionally timezone. Register the matching active entity first. For a monthly GSTR-1 draft use period 042026, financial_year 2026-27 and cron_expression "0 9 1 * *". For GSTR-9 use ANNUAL. The default timezone is Asia/Kolkata. POST /api/reviews/{key}/run checks the latest stored draft, GET /api/reviews lists schedules and the latest 100 jobs, and DELETE /api/reviews/{key} stops future reviews. The local process must be running. Filing status stays failed without government confirmation. Built-in draft checks do not supply official validation master data.

## Release blockers and required access

* Select an authorized [GST provider](https://gstn.org.in/gsp-ecosystem). Supply partner sandbox documentation, endpoint versions, client ID and secret, test GSTIN, consent and test OTP flow, fixtures and any required network allowlisting. For [IRP](https://einvoice6.gst.gov.in/content/kb/taxpayer-authentication-via-partners/) and [e-way bills](https://docs.ewaybillgst.gov.in/apidocs/on-boarding-process.html), include separate enabled test users and partner access. Adapters, payload validation, signing and confirmation handling still need implementation.
* For ITR and TDS provide approved test access, sample PAN/TAN records, current utility versions, schemas and accepted and rejected reference files. Obtain independent CA review. The estimates exclude special income and taxpayer-specific adjustments. Verify [GST periods](https://tutorial.gst.gov.in/userguide/returns/GSTR3B.htm), [input credit](https://tutorial.gst.gov.in/userguide/returns/Create_and_Submit_GSTR3B.htm), [FY 2023-24](https://www.indiabudget.gov.in/budget2023-24/doc/budget_speech.pdf#page=37), [FY 2024-25](https://www.indiabudget.gov.in/budget2024-25/doc/budget_speech.pdf#page=33), [AY 2026-27](https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1?leadId=70936064) and [TDS dates](https://www.incometaxindia.gov.in/documents/d/guest/fn-140#page=1) for each use case, including extensions.
* SMTP was tested with a loopback TLS relay. Real delivery requires the README settings and an approved test inbox. Blink requires a dedicated test project and account only if retained. Configure secrets outside source control.
* Encrypted archives support manual per-series retention. Before release plan off-site rotation, live-record retention and independent assessment of security, rounding policy and reconciliation. Large ledgers require memory testing because encryption processes the complete snapshot. No historic amounts were rewritten. Workspace accounts do not isolate registrations within a ledger. Local processes with filesystem access can read the data. Review historical Git data and rotate exposed credentials. Removing tracked databases and environment files does not erase history.
* Windows distribution needs access to a trusted signing service. Other targets need native runners and macOS signing and notarization access where applicable. No release was published.
