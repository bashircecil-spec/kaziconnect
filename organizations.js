import { getFirebaseSession, firebaseErrorMessage } from "./firebase-session.js";
import { opportunityCatalog } from "./opportunity-catalog.js";

const previewOrganizations = [
  {
    name: "Safaricom PLC",
    type: "Telecommunications and technology",
    description: "Explore telecommunications, technology and early-career opportunities in Kenya.",
    website: "https://www.safaricom.co.ke/careers"
  },
  {
    name: "Kenya Revenue Authority",
    type: "Public service",
    description: "Explore public-sector roles, attachments and graduate opportunities.",
    website: "https://www.kra.go.ke/careers"
  },
  {
    name: "University of Edinburgh",
    type: "Education and research",
    description: "Explore scholarships, research funding and postgraduate programmes.",
    website: "https://www.ed.ac.uk/"
  },
  {
    name: "Ajira Digital",
    type: "Digital skills and training",
    description: "Explore digital-skills training and programmes for online work.",
    website: "https://ajiradigital.go.ke"
  },
  {
    name: "Nakuru County Government",
    type: "County government",
    description: "Explore county internships and public-service opportunities.",
    website: "https://nakuru.go.ke"
  },
  {
    name: "Cloud Direct Africa",
    type: "Remote employer",
    description: "Explore remote employment and contract opportunities.",
    website: ""
  }
];

let listings = [...opportunityCatalog];
let profiles = [];
let usingLiveListings = false;

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function initials(value) {
  return String(value || "")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
}

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function opportunityDetailUrl(listing) {
  const query = usingLiveListings
    ? `id=${encodeURIComponent(listing.id)}&title=${encodeURIComponent(listing.title || "")}`
    : `title=${encodeURIComponent(listing.title || "")}`;
  return `index.html?view=opportunity&${query}`;
}

function profileMap() {
  const map = new Map((usingLiveListings ? [] : previewOrganizations).map((organization) => [
    organization.name.toLowerCase(),
    { ...organization, listings: [], employerVerified: false, reviewed: false }
  ]));

  listings.forEach((listing) => {
    const name = String(listing.organization || "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    const profile = map.get(key) || {
      name,
      type: listing.organizationType || listing.category || "Opportunity provider",
      description: "",
      website: "",
      listings: [],
      employerVerified: false,
      reviewed: false
    };
    profile.listings.push(listing);
    profile.employerVerified ||= listing.employerVerified === true;
    profile.reviewed ||= listing.verificationStatus === "admin-reviewed";
    profile.description ||= String(listing.organizationDescription || "").trim();
    profile.website ||= safeHttpsUrl(listing.organizationWebsite);
    map.set(key, profile);
  });

  return [...map.values()].map((profile) => ({
    ...profile,
    website: safeHttpsUrl(profile.website),
    listings: profile.listings.sort((a, b) => String(a.title).localeCompare(String(b.title)))
  })).sort((a, b) =>
    Number(b.employerVerified) - Number(a.employerVerified)
    || b.listings.length - a.listings.length
    || a.name.localeCompare(b.name)
  );
}

function renderDirectory() {
  const query = document.getElementById("organizationSearch").value.trim().toLowerCase();
  const filtered = profiles.filter((profile) =>
    `${profile.name} ${profile.type} ${profile.description}`.toLowerCase().includes(query)
  );
  document.getElementById("organizationGrid").innerHTML = filtered.length
    ? filtered.map((profile) => `
      <article class="organization-card${profile.employerVerified ? " verified-org" : ""}">
        <div class="organization-card-top"><span>${escapeHtml(initials(profile.name))}</span><div><strong>${escapeHtml(profile.name)}</strong><small>${escapeHtml(profile.type)}</small></div></div>
        <p>${escapeHtml(profile.description || "Organization information is being completed.")}</p>
        <div class="organization-card-badges">
          ${profile.employerVerified
            ? '<span class="organization-verified-badge">Verified employer</span>'
            : profile.reviewed
              ? '<span class="organization-reviewed-badge">Reviewed listing</span>'
              : '<span>Verification not confirmed</span>'}
        </div>
        <div class="organization-card-footer"><span>${profile.listings.length} active ${profile.listings.length === 1 ? "opportunity" : "opportunities"}</span><a href="index.html?view=organizations&organization=${encodeURIComponent(profile.name)}">View company profile →</a></div>
      </article>`).join("")
    : '<div class="application-empty">No organizations match your search.</div>';
}

function renderCompanyProfile(profile) {
  document.title = `${profile.name} | KaziConnect Kenya`;
  document.getElementById("organizationDirectory").hidden = true;
  document.getElementById("organizationProfile").hidden = false;
  document.getElementById("organizationProfileInitials").textContent = initials(profile.name);
  document.getElementById("organizationProfileName").textContent = profile.name;
  document.getElementById("organizationProfileType").textContent = profile.type;
  document.getElementById("organizationProfileDescription").textContent =
    profile.description || "Organization information is being completed. Review the linked opportunity and official source before applying.";
  document.getElementById("organizationProfileTrust").innerHTML = profile.employerVerified
    ? '<span class="organization-verified-badge">Verified employer</span><span>Employer identity checked by KaziConnect</span>'
    : profile.reviewed
      ? '<span class="organization-reviewed-badge">KaziConnect-reviewed listing</span><span>Listing review does not confirm all employer details.</span>'
      : '<span class="organization-unverified-badge">Employer not yet verified</span><span>Confirm organization details on the official website before applying.</span>';

  const website = document.getElementById("organizationWebsite");
  website.href = profile.website;
  website.hidden = !profile.website;
  document.getElementById("organizationListingCount").textContent =
    `${profile.listings.length} active ${profile.listings.length === 1 ? "opportunity" : "opportunities"}`;
  document.getElementById("organizationListings").innerHTML = profile.listings.length
    ? profile.listings.map((listing) => `
      <article class="organization-listing-card">
        <div><span class="section-kicker">${escapeHtml(listing.category || "Opportunity")}</span><h3>${escapeHtml(listing.title || "Untitled opportunity")}</h3>
          <p>${escapeHtml(listing.location || "Location not specified")} · ${escapeHtml(listing.type || "Type not specified")}${listing.salaryRange ? ` · ${escapeHtml(listing.salaryRange)}` : ""}</p>
        </div>
        <div><span>${escapeHtml(listing.deadline || "Deadline not specified")}</span><a href="${opportunityDetailUrl(listing)}">View opportunity →</a></div>
      </article>`).join("")
    : '<div class="application-empty">No active opportunities are listed right now.</div>';
}

document.getElementById("organizationSearch").addEventListener("input", renderDirectory);
document.getElementById("shareOrganization").addEventListener("click", async () => {
  const feedback = document.getElementById("organizationShareFeedback");
  const shareData = {
    title: `${document.getElementById("organizationProfileName").textContent} | KaziConnect Kenya`,
    url: window.location.href
  };
  try {
    if (navigator.share) await navigator.share(shareData);
    else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(shareData.url);
    else throw new Error("Sharing is not available in this browser.");
    feedback.textContent = "Organization profile shared.";
  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error("Could not share the organization profile:", error);
      feedback.textContent = error.message || "Could not share this organization profile.";
    }
  }
});

async function loadOrganizations() {
  const status = document.getElementById("organizationStatus");
  try {
    const session = await getFirebaseSession();
    if (session.configured) {
      const { db, firestoreSdk } = session.services;
      const snapshot = await firestoreSdk.getDocs(firestoreSdk.query(
        firestoreSdk.collection(db, "opportunities"),
        firestoreSdk.where("listingStatus", "==", "active")
      ));
      if (snapshot.size) {
        listings = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
        usingLiveListings = true;
        status.textContent = "Organization profiles and active counts are based on current Firebase listings.";
      } else {
        status.textContent = "No live opportunities are published yet. Preview organization profiles are shown.";
      }
    } else {
      status.textContent = "Preview organization profiles are shown. Live listings appear when Firebase is configured.";
    }
  } catch (error) {
    console.error("Could not load live organization listings:", error);
    status.textContent = `${firebaseErrorMessage(error)} Preview organization profiles are shown.`;
  }

  profiles = profileMap();
  renderDirectory();
  const requestedName = new URLSearchParams(window.location.search).get("organization");
  if (requestedName) {
    const profile = profiles.find((item) => item.name.toLowerCase() === requestedName.toLowerCase());
    if (profile) renderCompanyProfile(profile);
    else status.textContent = "That organization profile could not be found.";
  }
}

loadOrganizations().catch((error) => {
  console.error("Organization directory initialization failed:", error);
  document.getElementById("organizationStatus").textContent =
    `Could not load organizations: ${firebaseErrorMessage(error)}`;
});
