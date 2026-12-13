# LoanMaster Mobile · Demo 3.1 statement review

**13 December 2026 · Android 0.3.1 · Build 4**

[Offline browser demo](build/LoanMaster-Demo.html) · [Signed Android demo](build/LoanMaster-Demo.apk) · [Fictional PDF](build/screens/member-statement.pdf) · [Firebase test guide](FIREBASE-TESTING.md)

## Reading the statement

Open **Statement** and select an account and dates, or keep **All accounts**. On a phone, use the four shortcuts to jump to the account you want. On a wide screen and on A4, loans and savings sit alongside each other.

- The office posting order is preserved within each day. Each loan reference has a table, even when that loan has left the active schedule. Wide tables separate additions, interest and payments. The narrow view names each transaction beside its amount.
- Savings and Christmas show the opening balance, signed movements and closing balance. The last posting for a day shows that day's close. The office publishes dates without times, so earlier rows on that date leave the closing column blank.
- Benevolent shows cumulative contributions. A payout affects the shared pool. It leaves the member's contributions unchanged.
- The two loan balances appear only when the statement ends on the published cutoff. The portal has no historical loan balances. Its figures retain posted cents, including where the desktop printable loan columns use whole shillings.

Compare [the previous three-page statement](build/v3.0/screens/member-statement.pdf) with [the new single A4 page](build/screens/member-statement.pdf) for the same 58 fictional postings. The new layout uses portrait A4 to fit the mobile print workflow. A longer history repeats the account, reference and column headings on continuation pages in Chrome.

## Verification

| Check | Result |
| --- | --- |
| Ledger, portal and session | 31 tests passed across [ledger](build/statement-qa/ledger-v3.log), [portal](build/statement-qa/portal.test.log) and [session](build/statement-qa/session-v3.log). Includes same-day postings, closed loans, signed adjustments and privacy. |
| Browser and web app | [Layout](build/statement-qa/layout.log), [journeys](build/statement-qa/journeys-v3.log), [mock access](build/statement-qa/access.log) and [cache checks](build/statement-qa/cache-v3.log) passed. The tests cover 320–768 px widths and up to 200% text. |
| PDF | [Poppler checks](build/statement-qa/statements-v3.log) matched all 58, 2 and 8 fictional postings and a separate [220-entry stress case](build/screens/long-statement.pdf) spanning four pages. |
| Android 11 emulator | [Instrumentation passed](build/emulator-v31/android-30.log). A wrapper exited 143 after returning the pass. A direct rerun exited 0. The older WebView split a large value at 320 px. Compare [before](build/emulator-v31/before-loans320.png) and [after](build/emulator-v31/loans320.png). |
| Android 15 phone | [Demo 3.1](build/phone-v31/start.png) installed alongside Demo 3. Verified [loan](build/phone-v31/loan.png) and [savings](build/phone-v31/savings.png) shortcuts, Back, [privacy](build/phone-v31/hidden.png), [second member](build/phone-v31/second.png), resume and sign-out. No fatal exception was reported for the demo process. Native PDF saving on the phone remains unverified. |
| Packaging | [Signature and manifest checks](build/statement-qa/apk.log) passed. The demo has no Internet permission or instrumentation. The embedded HTML matched the standalone file [byte for byte](build/statement-qa/sha256.txt). The live ID remains `ke.kabete.loanmaster`. |
| Firebase | [Local emulators](build/statement-qa/emulators.log) passed registration, separate access, stale writes and revocation. No live deployment or real email delivery was attempted. |

A separate private check used two identity-stripped local examples. The journal stayed unchanged. The temporary snapshots were removed after reconciliation. The APK, standalone demo and browser test fixtures contain fictional data only. Use the fictional PDF for demonstrations.

## One-minute walkthrough

1. **0–15 seconds** — Open **With a loan → Statement → Loans**. Show one reference, the interest posting and the repayment on the same day.
2. **15–30 seconds** — Return to Statement and choose **Savings** and **Aug 2026**. A KSh 5,000 deposit and a KSh 5,000 withdrawal leave the closing balance at KSh 160,000.
3. **30–45 seconds** — Show the all-account [fictional statement](build/screens/member-statement.pdf). Compare paid amounts with the two outstanding figures and point out the period.
4. **45–60 seconds** — Choose **Account → Switch demo member → Statement → Benevolent fund**. Show how the welfare payout leaves contributions unchanged. Tap the eye and leave the demo.

For private testing with a Firebase account, start with the [hosted web app and a separate fictional journal](FIREBASE-TESTING.md). Keep the offline APK for demonstrations.
