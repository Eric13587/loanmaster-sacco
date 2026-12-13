# LoanMaster Mobile · Demo 3 review

**Kabete Welfare Staff Association · 13 December 2026 · 0.3.0**

Amani can check why August savings stayed at KSh 160,000, see what is scheduled for January and prepare a question about one posting. Zuri can check a Christmas withdrawal without confusing a welfare payout with a withdrawal from her own savings.

[Standalone demo](build/v3.0/LoanMaster-Demo.html) · [Signed APK](build/v3.0/LoanMaster-Demo.apk) · [Fictional statement](build/v3.0/screens/member-statement.pdf) · [August statement](build/v3.0/screens/savings-august.pdf) · [Before and after](build/compare/index.html) · [Phone captures](build/phone/)

The links under `build/` open the local handover files. Generated reports, binaries, screenshots and logs are excluded from Git. Keep the signed APK. Rebuilding uses a new disposable signing key.

## Scope and baseline

The clean checkout was `feature/member-portal` at `17b91c5`, tracking the LoanMaster remote. The local work is on `feature/member-mobile-v3`. Desktop 2.1.0, the ledger, Firestore rules and manual publishing remain unchanged. No production project, private credential, office journal or member contact was used. Both JSON files matched fresh output from the in-memory Rust example byte for byte.

The [previous review](REVIEW.md) records Demo 2’s 22 design and 26 functional changes. The tables below count only additional work. **High** concerns financial interpretation, access or privacy. **Medium** concerns completing a task or reading the interface. **Low** concerns convenience or visual polish. **Addition** identifies a new capability. A screenshot, code constraint or repeatable step describes the starting point. A passing new test does not by itself prove a previous defect.

### How to read the evidence

- **Screens** compares [baseline](build/before/build/screens/) and [final](build/v3.0/screens/) Chrome captures of the standalone file. [Layout](tests/layout.mjs) retains the 44 px floor. [Journeys](tests/journeys-v3.mjs) adds 48 px checks, both file and module builds and isolated synthetic stress cases.
- **Ledger** refers to [integer-cent and date cases](tests/ledger-v3.mjs) alongside the [original tests](tests/portal.test.mjs). **Print** includes [PDF text reconciliation](tests/statements-v3.mjs) and visual inspection of the rendered pages.
- **Access** uses intercepted responses in [access](tests/access.mjs) and [session tests](tests/session-v3.mjs). **Cache** uses [local HTTPS](tests/cache-v3.mjs). The Firebase emulators exercise separate real Auth and Firestore contracts locally.
- **Phone** means the signed, non-instrumented offline APK on the one authorised Android 15 phone. **AVD** means the separate Android 11 emulator build with instrumentation. No live account was used on either.

## What changed for members

| ID | Screen and severity | Demo 2 evidence and member impact | Implemented change | Validation |
|---|---|---|---|---|
| D01 | Privacy · High | Hide on Activity. Amounts disappeared, but transaction types and dates still disclosed activity. | A neutral cover replaces the full record, with Reveal and Sign out in reach. | Access, [phone](build/phone/private.png) |
| D02 | Home · High | The savings badge said “in Dec” on 13 December. It could read as a full month. | The change now has a precise day span and a partial label. The cutoff remains beside the greeting. | [Home comparison](build/compare/home.png), phone |
| D03 | Loans · High | The two KSh 7,500 figures in Amani’s lifetime view could be confused. | A labelled debt summary explains charged interest. A separate current-month block shows actual charges and payments above the full-period history. | [Loans](build/compare/loans.png), Ledger |
| D04 | Loans · High | With multiple loans, the earliest group disappeared into one list after tapping Home. | A dated total heads the corresponding instalments. Later, undated, elapsed and paused records appear below it. | Journeys, six synthetic loans |
| D05 | Home · High | “Christmas fund” and “Benevolent fund” sat together without saying who owned the money. | Supporting rows explicitly name personal savings, current debt and contributions paid into the shared pool. | [Home](build/phone/home.png), [Zuri](build/phone/zuri.png) |
| D06 | Fund detail · High | Picking August changed the summary but left the biggest figure at the current balance. | The leading figure and date now follow the inspected month, with the accounting cutoff still visible. | [August](build/phone/august.png) |
| D07 | Home · Medium | The next deduction stood apart as another balance-like card. Its status was implicit. | A single navy savings surface with a fine water motif leads into a white scheduled-action row. The date, status and amount read together. | Screens at 320 and 390, phone |
| D08 | No-loan Home · Medium | Switch to Zuri. The upcoming row disappeared, leaving the absence of a deduction unexplained. | A checked row confirms no upcoming deduction and explains why. | [Large text comparison](build/compare/large-home.png) |
| D09 | Header · Medium | At 21 px text, LoanMaster and the separate Demo tag both broke mid-word. | The existing droplet remains legible at 32–38 px. The version sits in the subtitle, leaving room for both actions. | Same comparison, Journeys at 200% |
| D10 | Navigation · Medium | The last letter of Statement wrapped at larger text sizes. | The tab bar switches to short visible labels when space is tight and keeps full accessible names. | Layout, 320 and 768 at 200% |
| D11 | Navigation · Medium | A fixed five-tab bar competed with the keyboard in a shallow viewport. | The bar gives way while entering text on touch or short screens. Landscape uses a shallower arrangement. | Journeys, [phone search](build/phone/query-field.png) |
| D12 | Lists · Medium | With long amounts, label and value competed for narrow side-by-side columns. | Rows reflow to label over amount at large text. Extremely wide headline figures get a separate number line. | [Stress case](build/v3.0/screens/large-768.png) |
| D13 | Chart · Medium | Only the newest point could be highlighted. Older selections had no visual anchor. | A vertical guide, ring and month readout identify the selected balance. Month markers remain circular when the plot stretches. | [August chart](build/v3.0/screens/august.png), touch and keys |
| D14 | Chart · Medium | The 3M, 6M and 12M controls were inside the dark balance card, apart from the month selector. | The fund chart has a segmented range selector and previous, month and next controls in one surface. | [Savings](build/compare/savings.png), 48 px tests |
| D15 | Monthly detail · Medium | A flat closing chart could hide a deposit offset by a withdrawal. Interest vanished from the breakdown when zero. | Stable line items and a separate net-change comparison make the offset and zero interest explicit. | [Phone breakdown](build/phone/august-entries.png) |
| D16 | Activity · Medium | A narrow select obscured long criteria, and search scope could be hard to scan. | Removable, wrapping filters summarise what is active. Date and amount inputs expand on demand. | Journeys, [phone results](build/phone/search.png) |
| D17 | Activity · Medium | Repayments and incoming deposits shared identical green emphasis. | Loan payments use the debt accent and an explicit repayment label. Personal inflows retain plus signs. | [Activity](build/compare/activity.png) |
| D18 | Transaction · Medium | A paragraph instructed the member to contact the office, with no obvious safe starting point. | A full-width action opens a visually separate private preview with a clear return path. | [Receipt](build/compare/receipt.png), [preview](build/v3.0/screens/query.png) |
| D19 | Statement · Medium | A long single-column print summary pushed entries down. Continuation pages lacked account and period context. | A4 has compact paired summaries, a full-width single-account variant, repeated coverage and column headings, and Chrome page numbers. | Print, five pages across three files |
| D20 | Account · Medium | Publication status and dates were small lines under a large avatar. | A compact identity row makes space for individually labelled dates and their meaning. | [Account](build/compare/account.png), Access |
| D21 | Welcome · Medium | One undifferentiated entry point hid the quiet sample behind Account. | Two labelled scenarios sit below the existing Nairobi scene, with explicit offline and fictional cues. | [Welcome](build/compare/welcome.png), phone |
| D22 | Access · Medium | Waiting and suspension looked much alike. A first revocation produced a green “still paused” notice. | Clock and lock cues, a distinct warning, the next step and a full-width sign-out control clarify the state. | [Waiting](build/compare/auth6.png), [revoked](build/compare/auth9.png) |
| D23 | Sign-in · Medium | Errors appeared after the fields and could be below the keyboard. Shared-phone guidance was missing. | Feedback precedes the form, actions have separate spacing, and a reminder explains password saving. | Access, [320 px error](build/after/auth11.png) |
| D24 | Cross-screen · Medium | The 46 px round targets cleared the original floor but missed the 48 dp aim. High-contrast selection depended on surface tints. | A 48 px control minimum, explicit outlines, forced-colour selection cues and short motion with a reduced-motion opt-out. | Journeys, forced colours and reduced motion |

### Changes to behaviour and reliability

| ID | Screen and severity | Evidence and member impact | Implemented change | Validation |
|---|---|---|---|---|
| F01 | Refresh · High | Delay A’s refresh, sign A out, open B’s search result, release A’s reply. Back lost B’s search because an obsolete operation cleared the trail. | Only the current session can commit a response or clear navigation. | [Before](build/before/session-race.log), Access |
| F02 | Login · High | Leave during a pending sign-in. A later reply could open an account after returning. | Backgrounding before authentication completes discards the attempt and its credentials. | Access delayed sign-in |
| F03 | Login · High | Reveal a password and background the sign-in screen. The live-only handler left it visible. | Recreate a blank masked form when leaving an unauthenticated screen. | Access checks type and value |
| F04 | Session · High | At exactly five idle minutes Demo 2 still displayed the member. A delayed timer could also lose a race to refresh. | Inclusive expiry checks run on interaction, response, return, print and a one-second timer. Clock rollback closes the session. | Access at 5, 45 and 1 minute, including a 59-second return |
| F05 | Verification · High | Resending for an already verified email could load or request membership. Unverified success appeared as an error. | Both resend outcomes stop before Firestore, with a neutral confirmation. Reset still conceals unknown emails. | Ledger and Access, double click and zero member reads |
| F06 | Session · High | The Android shell relied solely on the page clock, which may pause while stopped. | An independent elapsed-time check recreates a live activity after one minute away. No saved WebView state, autofill or content capture. | Live variant compiled, JS deadlines tested. Real live-device timeout remains open |
| F07 | Snapshot · High | A negative repayment or disbursement passed type checks and could invert loan activity. | Check signs against the Rust fields. Preserve signed interest adjustments and signed fund balances. | Ledger negative event cases |
| F08 | Snapshot · High | Duplicate active references could count the same loan twice. | Reject duplicate active references before scheduling. Historical postings can repeat their reference. | Ledger invalid snapshot and schedule cases |
| F09 | Welfare · High | A published lifetime contribution below visible contributions implied an impossible negative opening. | Reject contradictory contribution history. Exclude payouts and pool interest from the personal total. | Ledger, Zuri’s November statement |
| F10 | History · High | A thirteenth month was accepted despite a twelve-month selector. Unsupported bounds could return reversed dates. | Check publication length and reject unsupported intervals. Keep valid quiet periods selectable. | Ledger leap year, rollover, partial, invalid and quiet periods |
| F11 | Statement · High | Addition. Only whole publication or calendar months were available. | Inclusive custom dates reconstruct personal openings and closings. Show current loan totals only when coverage ends at the cutoff. | Ledger interval sweep, Journeys, Print |
| F12 | Statement · High | Addition. An unavailable period could be mistaken for zero activity. | Invalid or unpublished dates suppress the statement and print action. An empty published period still reports carried values. | Journeys, invalid August interval and quiet September |
| F13 | Loans · High | Addition. A scheduled amount did not answer whether an entry was posted. | Inspect actual repayments and settlements for the reference and date if covered. Distinguish no match, unavailable dates and future schedules. Never infer arrears. | Ledger, synthetic loan screen, phone |
| F14 | Loans · High | Addition. The combined deduction could not be reconciled directly to its component loans. | Return the exact source group with indices for activity lookup. Other schedules retain their own states. | Ledger and Journeys, two loans totalling KSh 4,000.03 |
| F15 | Dates · High | A parseable ambiguous timestamp could be displayed as a publication time. There was no independently recorded successful check. | Require a zoned publication timestamp. Record successful checks in memory and keep the cutoff unchanged when refreshing. Offline reloads are clearly local. | Ledger malformed timestamps, Access 12:00 publication and 13:30 to 13:31 EAT check |
| F16 | Privacy · High | The top eye scrolled away in long histories. Existing masking left activity visible. | Keep the eye reachable, replace the dashboard while hidden, clear queries, amounts and references throughout Back history, and disable sensitive actions. | Access, phone after scrolling, AVD |
| F17 | Android print · High | The shell accepted the local print path without rechecking whether a statement was still visible. | Confirm the visible report and enabled print action immediately before opening the native print adapter. | Build, hidden controls in AVD. Native PDF saving remains open |
| F18 | Transaction · High | Addition. Reporting an issue risked sharing a full screenshot. | Prepare only the posting description, account context and day. No amount, name, reference, automatic clipboard or transmission. | Journeys private preview, offline CSP |
| F19 | Savings · Medium | Addition. Chart points had no input path. | Touch, drag, arrow keys, adjacent-month buttons and monthly rows update the inspected amount and matching entries. | Journeys and phone August selection |
| F20 | Savings · Medium | Addition. Members had to calculate how one month compared with the last. | Compare signed net movement, including flat or negative periods. Mark partial periods and do not extrapolate before the first month or divide by zero. | Ledger, July +KSh 5,000 versus August no change |
| F21 | Activity · Medium | Addition. A month filter could not isolate a payroll interval. | Combine inclusive dates with account, kind, reference and order. Calendar month and custom range replace each other. | Journeys 8–10 August |
| F22 | Activity · Medium | Addition. Amounts were excluded from search. | Parse KSh as digits and cents. Match magnitudes for inflows and withdrawals, including exact, open and closed ranges. Reject invalid grouping, unsafe precision and reversed bounds. | Ledger and Journeys |
| F23 | Activity · Medium | Addition. The count provided no totals, and a single mixed sum would misrepresent repayment and pooled funds. | Sum all matches separately by account and posting type before paging. Show the number of rows in each group. | Ledger, Journeys |
| F24 | Activity · Medium | Addition. Changing one criterion could require rebuilding the search. | Remove an individual criterion while keeping compatible filters. Include familiar day/month/year search text. | Journeys and Ledger |
| F25 | Activity to statement · Medium | Addition. Members had to reconstruct the selection after opening Statement. | Carry account and dates into the report. State explicitly that search, type, amount and reference do not limit a ledger statement. Back restores the investigation. | Journeys, one withdrawal search leads to both entries |
| F26 | Activity · Medium | The original model formatted a date for every searched row. | Format once per distinct day for each search. The temporary index never survives a query. | Paired performance runs below |
| F27 | Welcome · Medium | Addition. Presenting the second example required opening the first. | Either fictional member opens directly. Switching clears the previous view before awaiting the next record. | Journeys, phone and Cache |
| F28 | Startup · Medium | Failed configuration left only a reopen instruction. | A retry reloads the configuration and does not display any balance until a snapshot passes validation. | Access startup interruption |
| F29 | Authentication · Medium | Addition. Registration Enter could submit before reaching confirmation. | Next moves from email to password to confirmation. Enter on the last field submits. Search Enter dismisses the keyboard. | Access and phone keyboard |
| F30 | Android distribution · High | The old script could default to the only attached device. A disposable signature cannot update Demo 2 safely. | Unique Demo 3 package, explicit emulator guard and build checks for launcher, signature, permissions, instrumentation and embedded bytes. | Build, AVD, signed phone install |


## Financial checks and boundary of the data

The [Rust export](../crates/core/src/portal.rs) reads the journal through its cutoff and publishes at most twelve calendar months. The [desktop approval logic](../crates/app/src/dialogs/portal/links.rs) requires a unique active match and a confirmed link. [Publication](../crates/app/src/dialogs/portal/cloud.rs) uses the document update time. The phone reads one approved view. It has no ledger write path. Pending registration is separate from approval.

Personal closing balances can be worked backwards by subtracting later signed movements. A quiet period carries its opening forward. Welfare uses contributions only. Loan outstanding and gross figures come from the office. A dated instalment and a posting can be compared by day and reference, but the export supplies no direct settlement link. Historical statements omit the loan balance unless the period ends on the cutoff. The offline timeline uses 13 December 2026. Live schedules use the Nairobi calendar date.

| Member and check | Verified result |
|---|---|
| Amani, published accounts | KSh 185,000 savings, KSh 24,000 Christmas, KSh 6,000 contributed |
| Amani, debt | KSh 50,000 including interest charged, KSh 7,500 future interest, KSh 57,500 including that future amount |
| Amani, deduction | KSh 5,750 scheduled for 5 January 2027. Its date is beyond the publication. |
| Amani, August | KSh 160,000 opening, +KSh 5,000 on 8 August, −KSh 5,000 on 10 August, KSh 160,000 closing |
| Amani, December through the 13th | KSh 5,750 paid and KSh 750 interest charged |
| Zuri | KSh 9,500.25 savings. No active loans or upcoming deduction. |
| Zuri, welfare | KSh 2,000 from the pool on 9 November. Personal contributions remained KSh 1,000. |
| Zuri, Christmas | KSh 4,000 withdrawn on 2 December. KSh 0 at the end of that day. |

## Verification record

Node 22.22.0, JDK 21.0.11, Rust and Cargo 1.95.0, Chrome 150, Playwright Core 1.57.0, Android platform 36 and build tools 36.1.0. The original and final builds ran locally. The [baseline logs](build/before/) and [final logs](build/after/) remain separate.

| Environment | Result | Evidence and scope |
|---|---|---|
| Demo 2 | Pass on original checks | Original Node, layout, access, APK, Rust, Clippy and local Firebase suites. Six failures in eight later session regression probes were reproduced against the archived source. [Baseline replay](build/before/session-v3.log) |
| Demo 3 build | Pass | `node build.mjs`, `node offline.mjs`, [10 original tests](build/after/node.log), [10 new ledger tests](build/after/ledger.log). The standalone script hash matches its policy and excludes network calls. |
| Rust | 266 passed, 1 ignored, 0 failed | [Workspace](build/after/cargo.log), [Clippy with warnings denied](build/after/clippy.log), locked dependencies. The pre-existing ignored smoke test needs a copy of a real journal and stayed disabled. |
| Chrome, standalone | Pass | [42 screen checks](build/after/layout.log) at 320, 390 and 768 px in light and dark themes, including 21 px root text. The first redesign failed on two 21 px-wide month arrows. The final buttons are 48 px. |
| Chrome, file and modules | Pass | [Journeys](build/after/journeys.log) include 320, 360, 375, 412, 568, 740 and 768 px, 100%, 130% and 200% text, landscape, reduced motion, forced colours, simulated keyboard height, long names, high balances, multiple schedules and quiet periods. Sizes and settings were sampled across these runs. |
| Chrome, mocked live service | Pass | [Access](build/after/access.log) and [10 session tests](build/after/session-v3.log), including clocks, late responses, repeated taps, privacy and failure. [Cache](build/after/cache.log) verified 13 public demo assets, 11 live assets, eviction after upgrade and no private cache entries. |
| Chrome A4 | Pass | [PDF reconciliation](build/after/statements.log) verified all 58, 2 and 8 rows across [Amani](build/v3.0/screens/member-statement.pdf), [August savings](build/v3.0/screens/savings-august.pdf) and [Zuri](build/v3.0/screens/second-statement.pdf). All five pages were rendered with Poppler and inspected. No visible row clipping. |
| Firebase emulators | Pass | [Local Auth and Firestore](build/after/emulators.log) on `demo-loanmaster`. Registration, separate access, member write and list denial, publisher restrictions, revocation and stale writes. Expected permission denials are part of the tests. |
| Signed APK | Pass | [Build verification](build/after/android.log), [hashes](build/after/checksums.txt). `ke.kabete.loanmaster.v3.demo`, code 3, label LoanMaster Demo 3, launcher `ke.kabete.loanmaster.MainActivity`. APK signature schemes v2 and v3 verified. No internet permission or test instrumentation. Embedded HTML compared byte for byte. |
| Live variant | Build only | An [isolated build](build/after/live-variant.log) with dummy public configuration retained `ke.kabete.loanmaster` and excluded both fixture files and the offline HTML. No live signing, account, network service or deployment. |
| Android 11 disposable AVD | Pass with legacy rendering limitation | [Instrumentation](build/emulator/android-30.log) covered both members, privacy, statement selection and navigation. An actual edge swipe returned [Savings](build/emulator/gesture-savings.png) to [Home](build/emulator/gesture-home.png). The stock WebView 83 skipped some modern spacing. Use an updated WebView for the complete layout and modern filter APIs. |
| Android 16 disposable AVD | Inconclusive | [Environment errors](build/emulator/android-36.log) included “Error: device is still booting” and “Can't find service: package”. The guest restarted system services. No UI pass claimed. |
| Android 15 physical phone | Pass on exercised paths | [Install](build/phone/install.log), [cold launch](build/phone/launch.log), [Home](build/phone/home.png), [August](build/phone/august.png), [statement](build/phone/statement.png), [Back](build/phone/back.png), [search](build/phone/search.png), [switch](build/phone/zuri-activity.png), [resume](build/phone/resumed.png), [sign-out](build/phone/ready.png). Checked insets, keyboard show and dismissal, scrolling, privacy and system Back. [No fatal exceptions](build/phone/crash-status.log) in the app process during the check. Phone settings and existing apps were preserved. |

### What the screenshots changed

The first pass still repeated the cutoff in the change badge and repeated the same scheduled date in a group and every loan. The second pass labels the partial interval and puts a shared date on the group once. A synthetic unbroken name filled the first screen. The greeting now falls back to “My overview” for unusually long first names. Full names remain in Account and the visible statement. The first tablet rendering at 200% broke Statement onto two lines. The shorter tab labels now respond to the width of the navigation bar itself. The Android phone confirmed that scrolling down to the August entries leaves the eye accessible.

### Timing on this workstation

[Normal CPU](build/after/performance.log) and [4× CPU slowdown](build/after/performance-4x.log) compare the saved baseline and final file in fresh headless Chrome contexts at 390 × 844. The table shows medians in milliseconds. First paint uses the actual two-member HTML. Search and scrolling use isolated copies with 10,000 synthetic entries, far larger than the desktop’s publication limit. The benchmark verifies counts and recomputes the script policy hash for those temporary copies.

| Measurement | Demo 2 | Demo 3 | Demo 2 at 4× | Demo 3 at 4× |
|---|---:|---:|---:|---:|
| First contentful paint, 6 loads per version | 48 | 52 | 148 | 178 |
| Search including synchronous layout, 54 inputs | 17.60 | 8.55 | 65.95 | 35.95 |
| Animation frame interval during scroll, 270 intervals | 16.70 | 16.70 | 16.70 | 16.70 |

Search improved. First paint was slower in this small sample. Frame intervals were similar. Chrome shared a running browser process, so these are browser measurements only. A single cold launch on the phone reported 1,743 ms for the activity. There was no comparable phone launch measurement for Demo 2.

To reproduce, follow the [setup and test commands](README.md). With Poppler installed, run `node tests/statements-v3.mjs` after both browser suites. For timing, preserve the original standalone file under `build/before/LoanMaster-Demo.html` and run `node tests/performance.mjs` and `CPU_SLOWDOWN=4 node tests/performance.mjs` from `mobile/`.

## Before a private pilot

The demo is offline and fictional. Authentication screens were simulated in Chrome. Local emulators verified the client and rules. No verification email was sent to a real member. No real office publication was made.

1. Obtain the association’s approval for data location, retention, account recovery, independent identity checks and revocation. Assign responsibility for publishing after payroll and corrections.
2. Set up a dedicated association-owned Firebase project with verified email sign-in, a locked default database and reviewed rules and indexes. Restrict publisher access to separate authorised accounts. Keep the existing office approval and link checks.
3. Use fictional accounts first. Reconcile two independent statements against the desktop. Test revocation, a stale publish, network failure and recovery on the intended host and release-signed Android build.
4. Repeat Android 16 checks on a stable image. Verify live screenshot protection, native print/PDF, background expiry, process recreation, TalkBack and gesture handling on target phones. The physical test used three-button navigation. No printer or native print destination was opened on the personal phone. Keep the association’s release signing key outside this repository.

## One-minute committee demonstration

- **0–10 seconds** · Open **With a loan**. “These are fictional records through 13 December. Amani has KSh 185,000 in personal savings.”
- **10–23 seconds** · Tap **Personal savings**, tap August and scroll. “A KSh 5,000 deposit and a KSh 5,000 withdrawal left KSh 160,000. Here are both entries.”
- **23–32 seconds** · Tap **View statement**. “This is just August savings. A member can print it or save a PDF on a private device.”
- **32–44 seconds** · Open **Loans**. “KSh 50,000 is outstanding. KSh 7,500 is future interest. January’s KSh 5,750 is scheduled. We can check what has actually been posted.”
- **44–53 seconds** · Open **Activity**, select a posting and prepare a query. “This gives the treasurer the date and entry without sending the whole account.”
- **53–60 seconds** · **Account → Switch demo member**. “Zuri has KSh 9,500.25 and no upcoming deduction.” Tap the eye to hide the record.
