# KaziConnect Firebase setup

## 1. Create a Firebase project

1. Create a project in Firebase Console.
2. Register a Web app and enable Email/Password in Authentication.
3. Create a Cloud Firestore database in a supported location near the Cloud Functions region. Firestore's location cannot be changed after creation. The existing project database is in `eur3`; the Functions region is `europe-west1`.
4. Copy `.firebaserc.example` to `.firebaserc` and replace the project ID.
5. Copy the Web app config into `firebase-config.js`. The web API key identifies the project; Firestore rules and Auth protect data. Never put Admin SDK credentials in browser code.
6. Publish `firestore.rules` before connecting the app.

## 2. Firestore structure and roles

The app uses `opportunities`, `profiles`, `savedOpportunities`, `applications`, `reports`, `employerSubmissions`, `alertPreferences`, `deadlineReminders`, `notifications/{userId}/items`, `sourceRegistry`, `automationJobs`, and `systemConfig`.

Public opportunity queries only return documents with `listingStatus: "active"`. The bundled opportunity catalog is preview content and is not written to Firestore. Employer submissions are private until an administrator reviews and explicitly publishes them from the admin workspace. Do not mark an opportunity active until its source, eligibility and deadline have been checked.

Applications, saved opportunities, reminders, alert preferences, reports and employer submissions are stored in Firestore with owner-based rules. Existing browser `localStorage` entries are not migrated automatically: they may belong to another person using the same device. Signed-out saves remain on that device only. Email and push notification delivery are not enabled; notification records can only be written by trusted server code.

Roles are Firebase Auth custom claims (`user`, `employer`, `admin`). The client must never assign its own role. Create the first admin account through sign-up, then use an authorized Google Cloud identity from a trusted terminal to grant the claim:

1. Authenticate Application Default Credentials for the correct Google Cloud project.
2. From the project folder run `npm --prefix functions run grant-admin -- YOUR_PROJECT_ID admin@example.com`.
3. Have the administrator sign out and back in so Firebase refreshes their ID token.

The script uses the Admin SDK and must never be exposed as a public endpoint.

To approve an employer account after reviewing the organization, use the same trusted ADC setup and run `npm --prefix functions run grant-employer -- YOUR_PROJECT_ID employer@example.com`. The employer must sign out and back in before the claim takes effect.

## 3. Local development

Install Node.js 22 or newer and Firebase CLI, then:

1. Run `firebase login`.
2. Run `firebase use --add` and select your project.
3. Copy the Firebase Web app settings into `firebase-config.js`.
4. Run `npm run firebase:emulators` to test Auth, Firestore and Functions locally.
5. Run `npm run validate` for local page/asset checks.

Static pages can be previewed with any local HTTP server. Firebase browser SDK features require a registered project and configured Web app.

## 4. Deploy

After reviewing and testing rule changes, deploy Firestore rules and indexes with `npx firebase-tools deploy --only firestore:rules,firestore:indexes`. Deploy Hosting separately with `npx firebase-tools deploy --only hosting`.
Deploy scheduled Functions separately with `npm install --prefix functions` followed by `npm run deploy:functions`.

### GitHub Actions for Hosting

`.github/workflows/firebase-hosting.yml` runs the site and JavaScript checks, creates the additional Hosting site `kaziconnect-kenya-9d49c` on the first deploy if it is available, then deploys the `main` branch to that site's live channel at `https://kaziconnect-kenya-9d49c.web.app/`. The existing default Hosting site remains unchanged. Before it can deploy:

1. Create a dedicated Google Cloud service account for project `kaziconnect-kenya-656db` with only the Firebase Hosting permissions needed to publish the site.
2. Store its service-account JSON as the GitHub repository secret `FIREBASE_SERVICE_ACCOUNT_KAZICONNECT_KENYA_656DB` under **Settings → Secrets and variables → Actions**. Never commit the JSON key or paste it into source files.
3. Set the repository variable `FIREBASE_HOSTING_ENABLED` to `true` under **Settings → Secrets and variables → Actions → Variables**.
4. Push to `main` or run the workflow manually from the repository's Actions tab.

Protect `main` with required review/checks before accepting outside contributions. Pull requests do not deploy to the live channel. Firestore rules, indexes, and Cloud Functions are not deployed by this workflow.

Scheduled Cloud Functions use Cloud Scheduler and may require the Blaze billing plan and an active billing account. Check Firebase's current pricing and set budget alerts before enabling them. Do not deploy paid cloud resources without reviewing the cost implications.

## 5. Opportunity discovery safety

The daily worker health-checks approved public sources and discovers listings from approved RSS/Atom feeds only. Public APIs and sitemaps are health-checked but are not parsed until a source-specific response mapping is implemented. The worker does not crawl general websites, bypass access controls, or copy full listing descriptions.

Each RSS source has a separate `autoPublishApproved` administrator opt-in. Automatic publication is limited to items with a recognized category, employer, location, HTTPS application link, a posting date no older than 30 days, and a future deadline. Items that miss any check are stored in `opportunityCandidates` for admin review; duplicates do not publish again. Manually reviewing a candidate requires verifying the employer, original listing, deadline and permission to use the source. Published discovery records link to the original listing and carry no copied description.

The Automation Center's **Run job discovery** action runs the same guarded worker immediately. Its pause control disables scheduled health checks and discovery. Keep the existing daily schedule in mind when reviewing Firebase/Cloud Scheduler usage; source scanning may incur normal project usage charges.

## 6. Before public launch

- Test every Firestore rule using the Emulator Suite as signed-out, user, employer and admin.
- Verify public users only receive active opportunities.
- Verify employer submissions cannot grant employer/admin privileges.
- Add App Check, abuse controls, backups, audit logs and monitoring.
- Configure authorized domains, email templates, privacy notice and retention rules.
- Review Firebase billing and any third-party service charges.

## 7. Password reset setup and test

The account page requests password-reset emails through Firebase Authentication. Before relying on it:

1. In Firebase Console, open **Authentication → Sign-in method** and enable **Email/Password**.
2. Under **Authentication → Settings → Authorized domains**, ensure the exact domain used to open KaziConnect is listed, including `kaziconnect-kenya-9d49c.web.app` and any custom domain.
3. Under **Authentication → Templates**, review the **Password reset** email template and sender details.
4. Test using an account and inbox you control: open `index.html?view=accounts`, enter that account's email, select **Forgot your password?**, then follow the newest email link and set a new password.
5. Return to the site and sign in with the new password. Never share the reset link; it grants control of the account.

Firebase intentionally gives a generic response so the page does not reveal whether an email address has an account. Check the browser console and Firebase Authentication configuration if a request reports an error.
