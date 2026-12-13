# LoanMaster Member Portal

Members can review their savings, loans, Christmas savings, pooled welfare contributions and the last twelve calendar months of postings. They can print a statement or save it as a PDF. The Android app bundles the same interface as the installable web app. Neither edition can edit the journal.

[Test with your Firebase account](FIREBASE-TESTING.md) walks through a separate project, two fictional members and the desktop approval process. See the [Demo 3.1 statement review](REVIEW-V31.md) for the latest changes and the [Demo 3 review](REVIEW-V3.md) for the earlier release.

## Try the offline demo

Use `build/LoanMaster-Demo.html` in a current browser or install `build/LoanMaster-Demo.apk` on Android 8 or later with an **up-to-date Android System WebView**. Both files work offline with two fictional members. The APK has no internet permission. The offline demo cannot contact Firebase.

- Choose **With a loan** for Amani or **Without a loan** for Zuri. Use **Account → Switch demo member** to start fresh with the other account.
- Open **Personal savings**, Christmas or Benevolent. Tap or drag the chart, use the arrow keys or choose a month. The figures, comparison and posted entries follow that selection. **View statement** carries the month and account into a printable statement.
- **Loans** explains the next scheduled amount and lists the loans behind it. Compare the plan with posted entries. **Activity** supports search, date and amount intervals, reference, type and order. Use a matching minimum and maximum for an exact amount.
- Open an entry and choose **Prepare a query for the treasurer**. This prepares a short local preview without copying or sending anything.
- **Statement** accepts an account and a month or custom dates. Only the account and period carry over from Activity. Tap an account to jump to its entries. Each loan reference has its own table. The last posting each day shows the closing savings balance or cumulative personal contributions. **Print or save PDF** uses the system print service. A saved PDF remains on the device.
- The eye in the top bar hides the entire record. Sign out before handing over a shared phone. **Account** explains the publication dates and lets you choose the system, light or dark theme.

To build from a checkout on Linux, use Node 22.22 or newer. For the APK, also install JDK 21, Android SDK platform 36 and build tools 36.1.0. Set `ANDROID_HOME` to the SDK folder.

```sh
cd mobile
node build.mjs
node offline.mjs
node tests/portal.test.mjs
node tests/ledger-v3.mjs
bash android/build.sh
adb devices -l
# Set ANDROID_SERIAL to the authorised device and confirm Demo 3.1 is absent.
adb -s "$ANDROID_SERIAL" shell pm path ke.kabete.loanmaster.v31.demo
adb -s "$ANDROID_SERIAL" install --no-incremental build/LoanMaster-Demo.apk
adb -s "$ANDROID_SERIAL" shell am start -n ke.kabete.loanmaster.v31.demo/ke.kabete.loanmaster.MainActivity
```

Demo 3.1 has a separate Android package and can sit alongside Demo 2 and Demo 3. Each build uses a fresh disposable signing key. Keep the installed APK for redistribution. A separately rebuilt APK cannot update an installed copy in place. Keep the association's signing key out of this repository. The demo and release use separate package names.

Both samples come from the same in-memory journal in `crates/core/examples/portal_demo.rs`. To regenerate them, run these commands from the repository root.

```sh
cargo run --locked -p loanmaster-core --example portal_demo > mobile/web/demo.json
cargo run --locked -p loanmaster-core --example portal_demo -- --second > mobile/web/second.json
cargo test --workspace --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
```

The example accepts no journal path. Expected amounts for Amani Kamau on 13 December 2026 are KSh 185,000 savings, KSh 50,000 outstanding with interest charged so far and KSh 57,500 including future interest. A benevolent payout draws on the shared pool and does not reduce personal contributions.

## How a live sign-in works

1. A member registers with the email already recorded by the treasurer. They follow Firebase's verification link and sign in again. The app creates a pending registration for the authenticated UID and verified email.
2. An authorised operator opens **Tools → Member portal** in the desktop application, loads the web configuration, and signs in with a separate verified publisher account.
3. The operator checks the person's identity independently, compares the name and PF number on screen, and confirms the link. An email must have exactly one match in the journal and that person must be active. Matching an email alone never approves a registration.
4. The desktop creates a random link per account, keeps its local association in the journal settings and sends a member-specific snapshot. The phone reads its own document and displays the accounting cutoff. **Account** also shows the publication time in Nairobi.
5. After saving corrections or payroll, select **Reload registrations → Publish all approved**. Review the counts before confirming. Members refresh in **Account**. When the office is offline the previous publication remains visible. Publication is manual in this version.
6. Select **Revoke** immediately for leavers or compromised accounts. This replaces the remote record and drops its financial fields. A batch also revokes recognised links whose original member is missing, inactive, ambiguous or has a changed email. Investigate skipped links separately, especially after restoring a backup. A revoked account needs fresh approval. Disable compromised logins separately in Firebase Authentication.

Firestore checks the UID and verified email on each read. Members cannot list accounts, change a snapshot, write the publisher list or approve themselves. Transactions remove old fields on revocation and use document update times to reject concurrent changes. Groups of 15 updates are atomic individually. In a network failure some groups may have completed. Reload before retrying and reconcile the last publication time. Never upload a journal, a backup, a raw audit log, or a credential file.

## Set up an isolated pilot later

**Use fictional records until the association has approved the hosting locations, data handling, access controls, retention and account recovery procedures.** The association should own the Firebase project. Keep the pilot separate from the production journal. Choose the Firestore region carefully and review where authentication data is processed.

1. Create a dedicated Firebase project and a default Cloud Firestore database in locked mode. Enable Email/Password authentication, set a password policy, and configure the verification and reset email templates. Register a Web app. Save only its public `projectId` and `apiKey` as a JSON object in `mobile/live.json`. Do not provide a service-account JSON file. Keep a trusted copy on the designated publishing PC.
2. With the Firebase CLI signed in, use the project ID explicitly. Run the following from `mobile/`. Deploy rules before making the app available. Only use a fresh, dedicated project as this replaces its Firestore rules.

   ```sh
   node build.mjs live.json
   firebase deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
   firebase deploy --only hosting --project YOUR_PROJECT_ID
   ```

3. Open the Hosting URL, register the publisher's email and verify it. Use the Firebase console to check the UID directly in Authentication. As the project owner, create a Firestore document at `publishers/THAT_UID` with a field `role` set to `publisher`. **The existence of this document grants publisher rights.** Delete it to remove those rights. Never approve a publisher as a member. Use separate accounts for each operator.
4. On the desktop, use **Operations → Payroll and month-end close → Operator access** to configure the journal administrator. Only an administrator can use the portal, and the signed-in Firebase account must also have publisher access. The desktop uses the system's HTTPS-capable `curl`, installed by default on modern Windows. No authentication token is saved in the journal.
5. To build the network-enabled Android variant, use `bash android/build.sh live.json`. Sign `build/LoanMaster-unsigned.apk` with a secured release key and verify the signed APK before distribution. The PWA works from its HTTPS origin and can be installed from the mobile browser. The demo has no switch to access the live service.
6. Before inviting members, test sign-in, verification, reset, approval, publishing, removal and recovery with two distinct fictional accounts. Reconcile each with the desktop statement. Confirm the other account's document is inaccessible, an outdated desktop cannot overwrite a newer publication, and financial details disappear after revocation and refresh.

### Boundaries and recovery

- The desktop remains authoritative. Publishing requires a deliberate action, and the desktop never retrieves accounting changes from the cloud. Do not run multiple production journals against a single project.
- The portal publishes names, loan references and scheduled details, amounts in integer cents, posting types and dates. It omits PF numbers, national ID numbers, phone numbers, private notes and raw database IDs. The verified email is used for account linking. A single oversized snapshot fails with an error instead of silently dropping rows.
- Only the public application files are cached for installation. A live phone needs connectivity to sign in and refresh. Its session stays in memory, expires after five minutes without interaction or 45 minutes in total, and closes after a minute in the background. A printed or saved statement is outside the app's control.
- A failed or lost publication can be regenerated from the journal. The remote snapshots are not a complete backup. If a journal was restored, review each skipped link and explicitly revoke and re-approve any missing binding.
- The initial release does not take loan applications, move funds, send push notifications or perform automatic background synchronisation.

### Tests

For Chrome checks, run the **Portal layout** workflow or run the following locally with Chrome, OpenSSL and Node 22.22 or newer. Install all test dependencies together so npm keeps the emulator tools available.

```sh
cd mobile
npm install --no-save --no-audit --no-fund playwright-core@1.57.0 firebase@12 @firebase/rules-unit-testing@5 firebase-tools@15
node build.mjs && node offline.mjs
node tests/layout.mjs && node tests/access.mjs
node tests/session-v3.mjs && node tests/journeys-v3.mjs && node tests/cache-v3.mjs
# With Poppler installed, check the three statements and a long synthetic history.
node tests/statements-v3.mjs
```

The workflow generates fictional screenshots at phone sizes, checks larger text and tablet layouts, saves a sample PDF and runs the sign-in UI with simulated responses. The browser tests never open a live project.

`tests/portal.test.mjs` checks the fictional records, filters, privacy controls, sign-out, statement action and mocked Firebase calls. The GitHub workflow runs `tests/rules.mjs` against the Firestore emulator, checks two verified accounts against both emulators in `tests/member-flow.mjs`, and installs an instrumented demo on a fresh Android emulator. The distributed demo contains no instrumentation. Only run `ANDROID_SERIAL=emulator-PORT bash tests/android-smoke.sh` with the actual identifier of a disposable, fresh emulator. The script checks the target before building or installing. Run the rules suite locally with JDK 21 and Node 22 from this folder.

```sh
./node_modules/.bin/firebase emulators:exec --only auth,firestore --project demo-loanmaster "node tests/rules.mjs && node tests/member-flow.mjs"
```

See [Firebase Auth REST](https://firebase.google.com/docs/reference/rest/auth), [Firestore REST authentication](https://firebase.google.com/docs/firestore/use-rest-api), [Security Rules](https://firebase.google.com/docs/firestore/security/rules-conditions) and [Firebase privacy and security](https://firebase.google.com/support/privacy).
