# KaziConnect Kenya

A static web app for discovering jobs, internships, scholarships, training, and funding opportunities in Kenya. Firebase Authentication and Cloud Firestore power account and listing features.

## Run locally

Use Node.js 22 or newer:

```sh
npm run validate
npm start
```

Firebase-backed features require the web app configuration in `firebase-config.js`. That browser configuration is not an Admin SDK credential; keep service-account keys out of source control.

The personal workspace is consolidated at `application-dashboard.html`, with tabs for applications, alerts, notifications, and career progress. Administrator accounts also see platform analytics. Previous dashboard URLs redirect to the relevant tab.

The automation control center includes a curated catalog of 100 job sources. Administrators can import missing entries into Firestore as unapproved proposals; career websites are health-check-only, while discovery remains limited to approved RSS/Atom feeds.

## Deploy

GitHub Actions validates changes. To enable live Hosting deploys from `main`, add the `FIREBASE_SERVICE_ACCOUNT_KAZICONNECT_KENYA_656DB` repository secret and set the `FIREBASE_HOSTING_ENABLED` repository variable to `true`. See [DEPLOYMENT.md](DEPLOYMENT.md) for setup and launch requirements.
