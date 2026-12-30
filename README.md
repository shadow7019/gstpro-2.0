# GST Pro

A local ledger and GST draft workspace. The verified configuration runs locally on Windows with the default browser, FastAPI and SQLite. It requires no cloud account. Treat calculations as estimates. Government submission and registration are unavailable. Local login and invitation email are optional. See [the release assessment](REPORT.md) before using real records.

## Windows quick start

The unsigned GSTPro.exe bundles the UI and API. Run it as a normal user, keep the console open, and browse to http://127.0.0.1:8001 if the browser does not open. Stop with Ctrl+C. Use one instance. The database is %LOCALAPPDATA%\GSTPro\gst_data.db by default.

## Build and run from source

Use Python 3.12, Node 24 and Yarn Classic 1.22.22. The following commands start at the root of this source archive or a checkout containing these commits. The remote branch has not been updated. Install Yarn with npm install --global yarn@1.22.22 if needed.

### PowerShell

~~~powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-test.txt
yarn --cwd frontend install --frozen-lockfile
yarn --cwd frontend build
.\.venv\Scripts\python.exe -m backend.desktop
~~~

### Bash

~~~bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements-test.txt
yarn --cwd frontend install --frozen-lockfile
yarn --cwd frontend build
python -m backend.desktop
~~~

The build runs strict TypeScript checks and Vite. Start the server after building so the route fallback sees frontend/dist. For hot reload use python -m backend.server_standalone in the activated environment and yarn --cwd frontend dev in another terminal. Visit http://127.0.0.1:3000. Vite forwards /api to port 8001. API documentation lives at http://127.0.0.1:8001/docs. A static frontend alone cannot run the local ledger.

## Test and package

~~~powershell
.\.venv\Scripts\python.exe -m pytest backend/tests
yarn --cwd frontend test
yarn --cwd frontend typecheck
yarn --cwd frontend build
.\.venv\Scripts\python.exe -m backend.build_executable
~~~

Bash users can substitute python in the active environment. PyInstaller builds for the current OS under backend/dist. Windows was tested. To run the optional live checks, stop other instances, set GST_DB_PATH to an unused file, start the server and run .\.venv\Scripts\python.exe backend_test.py in another terminal. Those checks write sample transactions. Never run them against your working database.

### Browser workflows

Stop other instances and build the local UI without VITE_BLINK_PROJECT_ID. Use Edge on Windows. On other platforms install Chromium with python -m playwright install chromium after installing Playwright. The suite starts its own API on port 8001, creates a temporary protected ledger and clears mail settings. The TLS mail integration test in pytest needs openssl on PATH.

~~~powershell
.\.venv\Scripts\python.exe -m pip install playwright==1.66.1
.\.venv\Scripts\python.exe -m tests.browser_workflows
~~~

## Protected local workspaces

Stop the server. From the source checkout, use a private directory outside the checkout and web root. For example in PowerShell run

~~~powershell
$folder = Join-Path $env:LOCALAPPDATA 'GSTPro\private'
New-Item -ItemType Directory -Force -Path $folder
$env:GST_ACCOUNTS = Join-Path $folder 'accounts.json'
.\.venv\Scripts\python.exe -m backend.access $env:GST_ACCOUNTS alice business owner
.\.venv\Scripts\python.exe -m backend.access $env:GST_ACCOUNTS bob business viewer
.\.venv\Scripts\python.exe -m backend.desktop
~~~

Choose unique passwords of 14 to 256 characters at the prompts. Reusing a username replaces its password and assignment. Set GST_ACCOUNTS at every launch, including when starting the executable from that shell. Omitting it starts the separate unprotected ledger. A missing configured registry stops startup. Sessions expire after one hour or a restart.

Each workspace has a separate ledger-WORKSPACE.db beside the registry. There is no automatic migration. Owners can write and viewers can read the entire workspace, including all registrations and attachments. Use one workspace per business. Protect the registry and databases with OS permissions. CA invitations and revocations do not change local accounts.

### Encrypted backup and retention

Use a private existing backup folder. Stop other backup or rotation jobs first. With the virtual environment activated, substitute the actual ledger path and a unique series per ledger. In protected mode use ledger-WORKSPACE.db. The cryptography dependency supplies authenticated AES-256-GCM encryption. Each backup uses a new salt and nonce and derives its key with scrypt. The snapshot must fit in memory with space for working copies. Keep the password (at least 14 characters) separately in a password manager. There is no recovery key.

~~~powershell
New-Item -ItemType Directory -Force -Path .\private-backups
python -m backend.vault create .\gst_data.db .\private-backups business
$archive = Get-ChildItem .\private-backups\business.*.gstenc | Sort-Object Name -Descending | Select-Object -First 1
python -m backend.vault restore $archive.FullName .\recovered.db
python -m backend.vault prune .\private-backups business --keep 7
~~~

Alternatively replace python -m backend.vault with .\GSTPro.exe vault. Keep the original filename when copying an archive. The filename is authenticated and includes the series and UTC timestamp. Restore checks authentication and SQLite integrity before creating a new **plaintext** database. Protect it with OS permissions and encrypted storage. Keep the account registry separately secured.

Prune previews expired backups. Only after checking the preview and testing a restore, repeat the command with --apply to permanently delete older archives. It keeps at least one, skips symlinks and unrelated names, and checks every archive in that series with the same password before deletion. Start a new series when changing passwords. This is manual backup retention only. It never expires live transactions, attachments or audit records. Choose limits according to your retention obligations.

### Plain SQLite backup and restore

Run these commands with the virtual environment activated and private paths substituted. The destination must be new. Both operations verify SQLite integrity.

~~~bash
python -m backend.backup gst_data.db archive.snapshot
python -m backend.backup archive.snapshot recovered.db
~~~

Stop the app before switching databases. In default mode set GST_DB_PATH to the restored file. For protected mode back up each database separately and store the registry securely. Restore into a new private directory with the correct ledger-WORKSPACE.db names and registry, then point GST_ACCOUNTS there. Snapshots are unencrypted. Check restored balances and attachments before resuming work.

### Optional invitation delivery

Configure GST_SMTP_HOST, GST_SMTP_PORT (implicit TLS, default 465), GST_SMTP_USER, GST_SMTP_PASSWORD and GST_SMTP_FROM in the server process. Set GST_SMTP_CA_FILE only for a private CA bundle. Use a secret manager for credentials. A protected owner can explicitly confirm Send email after recording an invitation. The notice contains no login link. Relay acceptance does not prove inbox delivery.

## Operations and configuration

* Source builds use gst_data.db at the repository root. Set GST_DB_PATH to a file under an existing writable private directory before launching to choose another ledger. The parent directory must exist. Keep this database out of source control and shared folders.
* Set GST_NO_BROWSER=1 to skip automatic browser launch. No environment file is required. To back up, stop GST Pro and copy the database to private storage. Restore only with the application stopped. Test upgrades on a copy. The draft archive is not a full backup.
* By default there is no login. Neither mode encrypts the database. Use a private OS account and encrypted storage. Other processes on the machine may access the API. Never expose it on a network. Host and origin filtering are defense in depth.
* VITE_BLINK_PROJECT_ID is an optional public build-time project ID for the legacy Blink account, ledger and AI path. It enables external data transfer. It does not synchronize compliance records or authenticate the local API. Leave it unset for local operation. Never put credentials in VITE variables.
* If Yarn reports missing files in Vite, retry yarn --cwd frontend install --force --frozen-lockfile --cache-folder ../.yarn-clean. Use a new empty cache location. Stop any existing process listening on port 8001 before launching the app.

## Workflow

Add income and expenses first. Record the supplier GSTIN and invoice number for purchase matching. Review totals in Dashboard and Reports. The local Tax Guide uses rules. Verify rates, classifications and dates independently.

For bank CSV imports choose an account and use UTF-8 with Date, Description, Debit, Credit and optionally Balance, Reference, Cheque No. Use YYYY-MM-DD and one positive debit or credit per row. Amounts must have at most two decimal places. Repeated statements imported since this upgrade are rejected for the same account even if reordered. Review partially overlapping statements separately. Automatic matching defaults to exact amounts and a three-day window. Both sides must have a unique candidate in the selected account and ledger. Use Matches > Undo match to release a pair. Deleting an entry releases its match.

Ledger GST uses integer paise, with half-up rounding on total transaction tax. For intrastate entries the odd paisa goes to SGST. The new ledger entry limit is INR 1 trillion. Historical entries keep their original calculations. Review legacy discrepancies before reconciling.

Audit Trail shows the local actor and selected before/after values for new ledger, registration, draft, reconciliation and document changes. CSV export covers the current page. Database triggers reject normal updates and deletes of audit rows. Administrators with file access can still change the database.

GST returns are local drafts. Import and export transfers GST Pro JSON draft archives for the whole ledger, across registrations. Supplier matching supports the b2b / inv / itms JSON subset. In GST Returns > Reviews, select a draft for a registered entity and schedule a five-field cron expression. Keep the server running. API examples are in REPORT.md. A failed filing status means no submission was confirmed.
