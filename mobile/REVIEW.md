# LoanMaster mobile review · Demo 2

**13 December 2026 · Kabete Welfare Staff Association**

The first version told members how much they had. Finding the next deduction, explaining a change or checking a particular month took more work. Those three tasks guided this update.

The comparison starts at [the original demo](https://github.com/Eric13587/loanmaster-sacco/tree/9b1030b05585a9662698299a630ac170df1e86d9/mobile). The [baseline browser run](https://github.com/Eric13587/loanmaster-sacco/actions/runs/49050812142) measured four controls under 44 CSS pixels on Home, two on Loans, three on Activity, two on Account and three on Statement at each tested width. The new browser test fails if a visible button, input or select falls below 44 pixels on either axis or if a screen overflows horizontally.

## 22 design findings and changes

| # | What made the first version harder to use | Change in Demo 2 |
|---|---|---|
| D01 | The generic welcome graphic could belong to any finance app. | An original Nairobi skyline and water scene gives Kabete a locally recognisable opening screen. |
| D02 | The opening copy left the most time-sensitive member task vague. | The introduction names the next deduction, savings and statement download. |
| D03 | The initialled avatar duplicated the Account tab. | The header now pairs refresh and privacy icons with accessible names. |
| D04 | The Home screen gave no visual priority to the upcoming deduction. | A mint calendar row puts its amount and date beside each other under savings. |
| D05 | Monthly movement looked like a second balance. | A separate change badge uses direction, value and a month label, including a neutral flat state. |
| D06 | A continuous line made individual monthly observations hard to locate. | Each observation has a marker and the final point has a distinct halo. |
| D07 | The statement shortcut was a small action beside a section heading. | Statement has a persistent, labelled place in the bottom navigation. |
| D08 | A statement appeared to be part of Home even when opened from Account. | The selected navigation item follows the current destination and the source of a transaction detail. |
| D09 | Several links and icon controls had small hit areas. | Buttons have a minimum height of 46 pixels, with separate checks on actual rendered sizes. |
| D10 | An activity row looked like static text. | Each transaction now has a full-width button and a disclosure chevron. |
| D11 | Incoming and outgoing savings looked similar. | Deposits and withdrawals use explicit plus and minus signs with contrasting text colours. |
| D12 | Interest and repayments had the same visual weight and treatment. | Repayments are emphasised in green. Plain-language labels and detail text also explain their effect. |
| D13 | Active and suspended loans used the same badge treatment. | Active, paused, missing and elapsed dates have distinct text and two levels of emphasis. |
| D14 | The jump from the current balance to the larger loan total was unexplained. | A separate interest line sits between the two totals. |
| D15 | Empty transaction lists gave little guidance. | Empty screens explain whether there is no loan, no activity or no filter match. |
| D16 | The same narrow stack was used on larger screens. | At 740 pixels and above the account summary and activity use adjacent columns. |
| D17 | Only the light palette was available. | System, light and dark palettes cover cards, controls, status badges, alerts and navigation. |
| D18 | A record older than a month could blend into a small timestamp. | A separate warning identifies stale live records and suggests what to do. |
| D19 | There was no distinct visual focus destination after a screen change. | Navigation focuses the page heading. Keyboard controls have a visible focus ring. |
| D20 | The profile had little separation between identity, publication and actions. | A profile panel groups identity and dates above a separate list of controls. |
| D21 | Statements combined balances and a single long ledger with little grouping. | Labelled subtotals, aligned columns and print rules separate accounts and keep rows together. |
| D22 | A pending request could look like a tap that did nothing. | A visible status message names the operation while the app works. |

## 26 functional findings and changes

| # | Limitation or risk | Implemented behaviour |
|---|---|---|
| F01 | The demo covered a single member with an active loan. | Account → Switch demo member opens a second fictional journal record and resets navigation, filters and report selections. |
| F02 | Members had to inspect individual loans to find the next date. | Home finds the earliest eligible date and sums instalments sharing it. |
| F03 | A past date could be shown as the next deduction. | Passed, undated and paused schedules stay out of the upcoming total. The loan card explains each state. |
| F04 | The cost still to be charged required manual subtraction. | The app calculates the difference between the office’s gross and net figures when the difference is non-negative. |
| F05 | Checking how much went towards a loan required summing rows. | Loans and statements total repayments and settlements for the displayed period. |
| F06 | There was no posted-interest total for a selected period. | Interest charged is summed separately from paid amounts. |
| F07 | Tracking a single loan meant picking out its reference by eye. | Each active loan opens its own postings. Activity can also filter by historical reference. |
| F08 | A list could be filtered only by account and month. | Search combines words in dates, entry names, account names and loan references. |
| F09 | There was no way to isolate a posting type. | The transaction-type control uses the types actually posted to the selected account. |
| F10 | Months without entries were impossible to select. | All months in the publication window are selectable, including quiet months. |
| F11 | The activity list was always newest first. | Oldest-first ordering preserves the original order of transactions within a date. |
| F12 | Every matching row rendered immediately. | The first 12 matches load together, with a remaining count and a button for the next 12. |
| F13 | Members could not inspect the meaning of a posting. | Transaction detail shows the posted date, account, effect, applicable reference and a route to related entries. |
| F14 | Historical savings checks required reading the whole ledger. | Savings and Christmas entries show the balance at the end of that day, avoiding any invented ordering within the day. |
| F15 | The savings chart stopped at six months and excluded the other funds. | Fund views offer three, six and twelve months and carry balances through quiet periods. |
| F16 | Exact historical values were hard to read from a line chart. | An expandable list gives the closing amount for each month in the selected range. |
| F17 | Withdrawals and interest were hard to reconcile against a closing balance. | Fund summaries show opening, deposits, interest when posted, withdrawals and closing for the selected period. |
| F18 | Pooled payouts looked like a deduction from a member’s contributions. | Payouts are shown separately. Only personal contributions increase the member’s cumulative figure. |
| F19 | A statement always covered every account. | Choose one account or the full membership record before printing. |
| F20 | A statement always covered the full publication window. | Monthly statements use the actual calendar boundaries and stop at the office cutoff. Historical loan reports omit unavailable historical balances. |
| F21 | Back could exit a detail screen without restoring the search. | In-app, browser and Android back handling restores the previous view, scroll position and filters. |
| F22 | The privacy button left the member’s name, email and references visible. | Concealment removes these details, chart data and amounts from the rendered view, clears sensitive search criteria and disables statement printing. |
| F23 | A refresh discarded the member’s place and filters. | Refresh retains compatible selections, reports publication status and drops obsolete selections. A failed or revoked live refresh clears the previous record. |
| F24 | There was no way to inspect a password before submitting it. | Each password field has an independent reveal control with a changing accessible label. |
| F25 | Registration accepted a mistyped password without a second check. | Mismatched confirmation blocks the network request and explains the correction. |
| F26 | Individually valid numbers could produce an unsafe aggregate, and invalid posting types or signs could distort summaries. | Snapshot validation checks posting types, fund signs, references and bounds on integer-cent totals before rendering. It also sorts a copy of the entries by posting date. |

## Checks a reviewer can repeat

| In the offline demo | Expected result |
|---|---|
| Explore demo account → Loans | Amani has KSh 185,000 in savings. Her KSh 50,000 loan balance plus KSh 7,500 of future interest gives KSh 57,500. Her scheduled instalment is KSh 5,750 on 5 January 2027. |
| Savings → August 2026 | Opening and closing balances are both KSh 160,000. A deposit and withdrawal of KSh 5,000 offset each other. |
| Activity → search for `withdrawal` → open the result → Back | The detail shows the closing figure for 10 August. The search is still in place on return. |
| Statement → Savings → August 2026 | The report includes exactly two entries. Print preview leaves the controls off the page. |
| Hide details → Account → Statement | The name and amounts disappear. Printing requires revealing the record. |
| Reveal details → Account → Switch demo member | Zuri has KSh 9,500.25 in savings and no active loan. Her KSh 2,000 welfare payout leaves her contributions at KSh 1,000. |

### Verification scope

- The [JavaScript tests](tests/portal.test.mjs) check calculations, filtering, redaction, offline execution and the Firebase client. The two demo records come from the [in-memory desktop journal](../crates/core/examples/portal_demo.rs).
- The [Chrome checks](tests/layout.mjs) exercise three viewport widths, larger text, dark mode, navigation, member switching, print layout and PDF generation. [Access tests](tests/access.mjs) exercise the sign-in screens with intercepted, fictional responses.
- The [Firebase emulator checks](tests/member-flow.mjs) exercise two distinct members, approval, separate balances, rejected cross-account reads, revocation and stale writes. [Android instrumentation](tests/PortalSmoke.java) runs in a separate emulator build.
- Live publication still needs an association-controlled Firebase project. The standalone demo uses fictional records as of 13 December 2026. It sends no payments and cannot log in to a live project. The app shows scheduled instalments separately from payments already posted.
