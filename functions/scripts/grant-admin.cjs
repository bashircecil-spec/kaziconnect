const { applicationDefault, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const [projectId, email] = process.argv.slice(2);

if (!projectId || !email) {
  console.error("Usage: node scripts/grant-admin.cjs <firebase-project-id> <admin-email>");
  process.exit(1);
}

async function grantAdmin() {
  initializeApp({
    credential: applicationDefault(),
    projectId
  });

  const auth = getAuth();
  const user = await auth.getUserByEmail(email);
  await auth.setCustomUserClaims(user.uid, {
    ...user.customClaims,
    role: "admin"
  });

  console.log(`Granted admin role to ${email}. Have the user sign in again to refresh their token.`);
}

grantAdmin().catch((error) => {
  console.error("Could not grant administrator role:", error.message);
  process.exitCode = 1;
});
