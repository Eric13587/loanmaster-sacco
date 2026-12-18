# LoanMaster

[![CI](https://github.com/Eric13587/loanmaster-sacco/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Eric13587/loanmaster-sacco/actions/workflows/ci.yml)

Built for the Kabete Welfare Staff Association at Nairobi Water to manage
member loans, savings, and welfare funds.

Desktop loan, savings and fund management for SACCOs (savings and credit
cooperatives). Written in Rust with egui and SQLite; runs fully offline with a
single-file "journal" database that can live on a shared drive.

The optional [member portal](mobile/README.md) provides a read-only Android
and installable web app. Try the offline fictional account without a Firebase
project. Live access requires setup and publication by an authorised operator.
The desktop Member portal menu is temporarily hidden. Existing publications
are unaffected.

See the [migration notes](docs/rust-migration.md) for journal compatibility,
validation, and workflow changes from 1.x. The Ledger Grid replaces the old
mass operations. The general ledger and journal repair tools were removed.

![LoanMaster 2.0 Ledger Grid showing monthly savings contributions for fictional members](docs/images/ledger-grid-demo.webp)

*LoanMaster 2.0 Ledger Grid with demo data.*

## Office workflows

- **Tools › Settings › Financial › Allow cents (2 decimal places)** enables cents for this journal. Balances, statements and reports show two decimal places. New and recalculated loan instalments round up to the next cent when needed. The last deduction takes only the remaining balance. For example, a total of KSh 1,000 over three months gives payments of KSh 333.34, 333.34 and 333.32. The default is whole shillings. Changing this setting leaves posted entries and existing loan terms intact.
- **Print a member statement** from the member's ledger with **Statement…**, or right-click a dashboard row and choose **Statement…**. Select **Financial year**, choose a year, then choose the full year, a quarter, or a month under **Financial period**. The year starts in the month set under Tools › Settings. The current year defaults to year to date. Periods in progress stop at today. Check the dates shown and choose **Save and open…** to print from your PDF viewer or spreadsheet application.
- **Reports › Statements** uses the same periods for batches. Search by name, PF number or phone. Checked members stay selected when the filter changes. **Whole history** starts at each member's first loan or savings entry. **Custom dates** includes the entire first and last months. Use **Customize columns** to change the fields or their order. Folder exports include the date range and keep earlier files by numbering duplicates.
- **Reports › Document builder** exports a selected dataset to PDF or Excel. Choose and reorder fields, edit the letterhead, title and subtitle, and toggle the journal logo (the default is `kaswa_n.png`). Member financial overview combines roster, loan and savings balances in one row per member. Transaction datasets retain one row per posting.
- **Email drafts** open in classic Outlook on Windows or an attachment-capable `xdg-email` client on Linux. The builder attaches the generated document and leaves the recipient for the operator. Under Reports › Statements, select one member with a saved email address to open a private draft, or select several to save one individually addressed .eml draft per member with their own statement attached. The operator reviews the attachment and sends from the mail client.
- **Payroll and month-end close** is temporarily hidden in the desktop menus, including the operator controls on that screen. Existing closed periods and access rules remain in force.
- **Operator access** uses the signed-in operating system account. In journals with registered operators, unlisted accounts have reviewer access. Exit payouts with funds require a request and confirmation from another officer. Give staff distinct OS accounts and retain file-share permissions on journals and backups. Access rules apply inside this application.
- **Tools › Configure secondary backup** saves and verifies a snapshot immediately and on subsequent opens by a writer. Choose a different drive or protected share. Verify backup file checks structure, references and cent records. Secondary copies are retained until your organization removes them.
- **Schema 14** adds payroll decisions, approvals and integer-cent posting records. Payroll and fund totals use integer cents. Fund statements and loan posting reads use the cent records. Loan accrual calculations and the original compatibility columns retain their existing representation. Test upgrades using a copy. Use the pre-upgrade backup if returning to the previous Rust release.
- **Windows distribution** builds installer and portable downloads with checksums for version tags matching `v*.*.*`. CI installs the application and runs its journal self-test before publishing the release.

<details>
<summary>Payroll reference for builds with the menu enabled</summary>

An administrator registers their own account on the Payroll screen and
assigns officers. **Operations › Payroll and month-end close** accepts a
workbook with a header or pasted rows without a header. Supply the PF number
as text, including any leading zeros, followed by the expected and actual
deductions. Optional allocation columns cover loans, savings, Christmas and
benevolent contributions, in that order.

Compare the deductions with the month's journal repayments and deposits.
The comparison assumes those deposits are payroll-funded. Each posted amount
and any supplied allocation must match payroll, and the bank remittance must
equal deductions. Record reasons for differences from expectations. Export
the signed close as PDF or Excel. To change closed postings, request
reopening and have a different officer approve it.

</details>

## Windows downloads

Download the [Windows installer or portable executable for LoanMaster 2.1.0](https://github.com/Eric13587/loanmaster-sacco/releases/tag/v2.1.0). The release also includes SHA-256 checksums and upgrade instructions.

The [legacy Windows release](https://github.com/Eric13587/loanmaster-sacco/releases/tag/loan)
contains the Python version. It can be used to update older journals before
opening them in 2.0.

## Features

- **Members** — roster with PF/ID numbers and membership status. A member who
  retires, resigns, is terminated or dies is paid out their savings and
  Christmas savings; they can be reinstated. Members List export (Excel /
  PDF / CSV).
- **Loans** — issue, monthly deductions, catch-up, top-ups, buy-offs,
  suspensions, and corrections to any entry.
- **Savings** — deposits, withdrawals, catch-up, and suspending a member's
  contributions for some months or until resumed, as a loan can be suspended.
- **Christmas & Benevolent funds** — separate ledgers with enrolment,
  contributions and welfare payouts.
- **Ledger Grid** — every member and month in one table for bulk work: type,
  paste, operations (`@W=500`, `@T=20,000/12`), Fill Forward and month
  deletion. It replaces the old mass operations.
- **Reports** — the quarterly loan interest report, savings by quarter or
  period, the Christmas and benevolent reports, loans in arrears, the members
  list, and member statements in batches (PDF / Excel).
- **Imports** — members and their history from another journal, and rosters
  or fund contributions from Excel; each is previewed first and can be undone
  from Import History.
- **Organization branding** — set the organization's name and logo once
  (Tools › Settings); every statement, report and export carries it.
- **Undo/redo** — Ctrl+Alt+Z / Ctrl+Alt+Y for ledger operations; the Ledger
  Grid has its own Undo Last Save.
- **Activity log** — the audit trail, with what a changed or deleted money row
  said before.
- **Keyboard** — in any dialog, Enter presses the highlighted button and Esc
  cancels; Tab moves between buttons, and Enter then presses the one chosen.
  Leaving the Ledger Grid with unsaved edits, Enter saves them.

## Getting started (development)

Requires Rust 1.95 or newer.

```bash
git clone https://github.com/Eric13587/loanmaster-sacco.git
cd loanmaster-sacco
cargo run --release -p loanmaster                       # choose a journal
cargo run --release -p loanmaster -- path/to/journal.db
```

On first launch, create a new journal (`.db` file) or open an existing one.
Use **Create New Journal** with a new file name. Recent journals, **Open Existing Journal** and the desktop command-line path require an existing journal. If a shared drive is unavailable, reconnect it and open the original file.
Before upgrading, make a separate copy of your journal and test 2.0 with that copy.
A 1.x journal must be at schema version 12: if 2.0 refuses one, open it once
in LoanMaster 1.x, which brings it up to date. This branch then upgrades the copy to schema 14. Use this build for subsequent edits.

`--software` (or `LOANMASTER_SOFTWARE_RENDERING=1`) draws without the graphics
card, for machines whose drivers misbehave. LoanMaster falls back to it by
itself if the window cannot start.

## Tests and lint

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

The application's tests drive the window headlessly. Set `LOANMASTER_SHOTS`
to a folder to have them save screenshots there (this needs a Vulkan driver,
such as Mesa's lavapipe).

The stress test applies random sequences of operations to a fresh journal and
checks the books after every step (see the guard rails in
[docs/rust-migration.md](docs/rust-migration.md#guard-rails)). The workspace
tests run a few seeds of it. A longer run, with seeds in parallel:

```bash
LOANMASTER_STRESS=200 LOANMASTER_STRESS_STEPS=600 cargo test --release -p loanmaster-core --test stress
LOANMASTER_STRESS_SEEDS=7919 cargo test -p loanmaster-core --test stress   # replay one seed
```

CI (GitHub Actions) runs clippy and the tests, and builds the Windows
installer only when both pass and the built program starts on Windows.

## Building the Windows app

On Windows, with Rust and [Inno Setup 6](https://jrsoftware.org/isinfo.php)
installed:

```bat
cargo build --release -p loanmaster
iscc setup.iss
```

The installer is written to `build\LoanMasterSetup.exe` and upgrades a 1.x
installation in place. `target\release\loanmaster.exe` on its own is the
portable copy: fonts, icon and the default logo are built in. CI produces both
on every push to `main`.

## Data safety

- **Automatic backups** — when a writer opens an existing journal the app snapshots it
  to a `backups/` folder next to the journal file (last 10 kept). A warning appears if the local backup fails. Imports,
  restores and other changes that cannot be undone take a named copy first,
  and Tools › Restore From Backup brings any of them back.
- **Integrity check** — SQLite `quick_check` runs on open; a damaged journal
  is reported but still opens, so its data can be exported.
- **Foreign keys** — always enforced. Rows that refer to a member or loan that
  no longer exists are counted in the status bar; sanitize them by hand.
- **Logs** — rotating logs are written to the per-user state directory
  (`%LOCALAPPDATA%\LoanMaster\logs` on Windows,
  `~/.local/state/loanmaster/logs` on Linux). An unexpected error shows a
  dialog pointing at the log file instead of silently killing the app.
- **Never commit member data.** Databases, spreadsheets, CSVs and generated
  statements are gitignored; keep it that way.

## Repository layout

```
crates/core/      the journal: schema, loans, funds, Ledger Grid, policy,
                  undo, report and statement data, imports (no UI)
crates/reports/   writing documents: workbooks, CSV, PDFs typeset with Typst
crates/app/       the egui desktop application
resources/        the icon and the bundled default logo
docs/             design notes; rust-migration.md compares 2.0 with 1.x
setup.iss         Windows installer (Inno Setup)
```

## Known limitations

- Loan schedules use floating-point interest calculations with the journal's rounding preference. Posted cash amounts are stored in integer cents alongside the original compatibility columns.
- Operator roles apply to LoanMaster. Direct access to SQLite and backups is governed by operating system permissions.
