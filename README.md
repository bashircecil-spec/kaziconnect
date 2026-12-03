# KaziConnect Kenya

A static web app for discovering jobs, internships, scholarships, training, and funding opportunities in Kenya. Firebase Authentication and Cloud Firestore power account and listing features.

## Run locally

Use Node.js 22 or newer:

```sh
npm run validate
npm test
npm start
```

Firebase-backed features require the web app configuration in `firebase-config.js`. That browser configuration is not an Admin SDK credential; keep service-account keys out of source control.

The site uses two HTML documents: `index.html` for public and candidate views, and `admin-dashboard.html` for administrator views. The public page router loads search, opportunity details, accounts, employer tools, career resources, and the personal workspace from `page-templates.js`; the Career Centre has its own template module, and the admin shell also hosts the Automation Centre. Existing page URLs continue to resolve to their matching views.

The personal workspace has tabs for applications, alerts, notifications, career progress, and platform analytics. The Career Centre adds private skill-gap plans, per-application preparation checklists and notes, consent-based employer response requests, a listing-quality report flow, and an admin-reviewed mentor/referral directory. The English/Kiswahili selector translates shared navigation and supported Career Centre text. Employer replies only expose the short application summary the candidate chose to share; CVs and preparation notes remain private.

The CV toolkit includes a candidate profile and matching preferences. Advanced search scores opportunities against a candidate's stated skills, preferred locations, experience level, opportunity types and available salary ranges; match reasons are shown with each score. Profiles can stay in browser storage or be explicitly synced to a private per-user Firestore profile.

Opportunity pages show source, review and employer-verification status without treating every listing as verified. Users can submit safety reports from listing details. Admin-reviewed employer submissions can include salary and company information, and organization profiles aggregate active listings with verification status. The application tracker provides a stage timeline, suggested next steps and private follow-up dates.

The automation control center includes a curated catalog of 100 job sources. Administrators can import missing entries into Firestore as unapproved proposals; career websites are health-check-only, while discovery remains limited to approved RSS/Atom feeds.

## Deploy

GitHub Actions validates changes. To enable live Hosting deploys from `main`, add the `FIREBASE_SERVICE_ACCOUNT_KAZICONNECT_KENYA_656DB` repository secret and set the `FIREBASE_HOSTING_ENABLED` repository variable to `true`. See [DEPLOYMENT.md](DEPLOYMENT.md) for setup and launch requirements.
