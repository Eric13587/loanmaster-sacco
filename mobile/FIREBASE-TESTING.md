# Test LoanMaster with Firebase

Start with the installable **web app (PWA)** in your phone browser. You can test sign-in, approval, statements and revocation without installing another APK. The offline demo APK and HTML cannot connect to Firebase.

Keep this test separate from the association. Use a new project, a blank journal and three different email addresses where you can receive verification links. Your Google account manages the project. The portal uses separate email and password accounts for the publisher and two fictional members. **Keep `loan_master.db`, its backups and any real examples out of this test.**

## 1. Prepare the desktop journal

1. In LoanMaster, close any open journal with **File → Close Journal**. Choose **Create New Journal** and save a new `portal-test.db`. Check the journal name before each publication.
2. In **Operations → Payroll and month-end close → Operator access**, choose **Register this account as administrator** for this new journal.
3. Add two active fictional members with different PF numbers and the two member emails. Enter a savings deposit dated today for each. For example, give Test One KSh 1,000 and Test Two KSh 2,500.25. Keep the publisher email off the member list.

If **Tools → Member portal** is missing, launch the desktop app from this checkout with `cargo run --locked -p loanmaster` from the repository root.

## 2. Set up a test project

1. In the [Firebase console](https://console.firebase.google.com/), create a fresh project, such as LoanMaster Test. The [no-cost Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) includes Firestore and Hosting quotas for this small test. Record the unique **Project ID**. Choose the **Web** icon to [register a web app](https://firebase.google.com/docs/web/setup). You can skip installing the SDK and setting up Hosting in the wizard. This checkout already includes the web client and Hosting configuration.
2. Under **Authentication → Sign-in method**, enable [Email/Password](https://firebase.google.com/docs/auth/web/password-auth) and save.
3. Under **Firestore Database → Create database**, choose the Standard edition, default database `(default)` and [production mode](https://firebase.google.com/docs/firestore/quickstart) so access starts locked. Choose the [database location](https://firebase.google.com/docs/firestore/locations) carefully. It cannot be changed later.
4. In **Project settings → General → Your apps**, select the web app and find its Firebase configuration. Create `mobile/live.json` locally, replacing both placeholders with the matching values. The build accepts exactly these two fields.

```json
{
  "projectId": "YOUR_TEST_PROJECT_ID",
  "apiKey": "YOUR_WEB_API_KEY"
}
```

These [public web settings](https://firebase.google.com/docs/projects/api-keys) identify the project. Firestore rules control access. Keep service account files, private keys, passwords and verification links out of the repository and chat.

## 3. Publish the test web app

Use Bash with Node 22.22 or newer. From the repository root, use the local [Firebase CLI](https://firebase.google.com/docs/cli) and sign in with the Google account that owns the test project.

```sh
cd mobile
test -x ./node_modules/.bin/firebase || npm install --no-save --no-audit --no-fund playwright-core@1.57.0 firebase@12 @firebase/rules-unit-testing@5 firebase-tools@15
./node_modules/.bin/firebase login
./node_modules/.bin/firebase projects:list
PROJECT_ID=$(node -p 'require("./live.json").projectId')
printf 'Deployment target is %s\n' "$PROJECT_ID"
```

**Stop unless the printed target matches the new test project ID in the list.** These commands [replace its Firestore rules](https://firebase.google.com/docs/rules/manage-deploy) and publish `dist/` publicly. Keep the same terminal open. Skip `firebase init` because the configuration is already in [firebase.json](firebase.json). Always build with `live.json` here. Running `node build.mjs` alone creates the offline demo.

```sh
test -n "$PROJECT_ID" &&
  node build.mjs live.json &&
  test ! -e dist/demo.json && test ! -e dist/second.json &&
  ./node_modules/.bin/firebase deploy --only firestore:rules,firestore:indexes --project "$PROJECT_ID" &&
  ./node_modules/.bin/firebase deploy --only hosting --project "$PROJECT_ID"
```

Open the [Hosting URL](https://firebase.google.com/docs/hosting/quickstart) printed by the CLI on your phone. Expect **Welcome back** with **Create account**. If you see demo member choices, stop and check the build and URL.

## 4. Authorise the publisher

1. At the Hosting URL choose **Create account** with the publisher email and a unique password of at least 10 characters. Follow the emailed verification link. Use the desktop for this account's first sign-in.
2. In the test project's [Authentication → Users](https://firebase.google.com/docs/auth/web/manage-users), locate the exact publisher email and copy its **UID**.
3. In [Firestore Database → Data](https://firebase.google.com/docs/firestore/using-console), start the collection `publishers`. Paste the UID as the document ID instead of generating one. Add a string field called `role` with value `publisher` and save.
4. In the desktop test journal, open **Tools → Member portal → Open Firebase web config**, select the same `mobile/live.json`, check the project ID and sign in with the verified publisher email and password.

The [rules](firestore.rules) grant publishing access to a verified account **by the existence of its UID document**. Never add either member to `publishers` or approve the publisher as a member. Delete the publisher document to remove its privileges. Changing the field alone has no effect.

## 5. Test the full member journey

| Action | Expected result |
| --- | --- |
| For each member, use **Create account** with the exact journal email, verify the email and sign in. Use separate browsers or sign out between accounts. | Both see **Awaiting approval**. The app creates the pending records automatically. |
| Desktop → **Reload registrations**. Verify Test One's name, PF number and email. Choose **Approve link → Confirm and send** for Test One only. | **Check access** shows Test One's savings. Test Two still waits. |
| Approve Test Two the same way. Compare each phone's statement with **Reports → Statements** for the same dates. | Each account shows just its own deposit and balance. |
| Post another KSh 100 for Test One. On desktop choose **Reload registrations → Publish all approved**, review counts and **Confirm and send**. On each phone use **Account → Refresh**. | Test One now has KSh 1,100. Test Two still has KSh 2,500.25. Publication is manual. |
| Choose **Revoke → Confirm and send** for Test One. Refresh both accounts. | Test One shows **Access paused**. Test Two remains active. Revocation removes the published figures but leaves the login in Authentication. |

A missing registration usually means the member still needs to sign in after verifying the email. If approval is unavailable, check that exactly one active member has that email. If the desktop cannot list registrations, check the publisher UID, verified email, project ID and rules deployment.

Keep using the HTTPS site for testing. A network-enabled Android build requires separate signing. See the [mobile README](README.md) for Android packaging, emulator tests and release checks.
