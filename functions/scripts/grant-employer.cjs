const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const [projectId, email] = process.argv.slice(2);

if (!projectId || !email) {
  console.error("Usage: node scripts/grant-employer.cjs <firebase-project-id> <employer-email>");
  process.exit(1);
}

async function grantEmployer() {
  initializeApp({
    credential: applicationDefault(),
    projectId
  });

  const auth = getAuth();
  const user = await auth.getUserByEmail(email);
  await auth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    role: "employer"
  });

  console.log(`Granted employer role to ${email}. Have the user sign in again to refresh their token.`);
}

grantEmployer().catch((error) => {
  console.error("Could not grant employer role:", error.message);
  process.exitCode = 1;
});
