import { getFirebaseSession, firebaseErrorMessage } from "./firebase-session.js";
import { opportunityCatalog } from "./opportunity-catalog.js";

let searchResults = [...opportunityCatalog];
let usingLiveListings = false;
const savedSearchKey = "kaziconnect_saved_search";
const savedSearchResultsKey = "kaziconnect_saved_search_result_count";

function escapeHtml(value) {
  const element = document.createElement("span");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function normalizedCategory(category) {
  return category === "Remote" ? "Remote work" : category;
}

function renderResults() {
  const keyword = document.getElementById("keywordFilter").value.trim().toLowerCase();
  const category = document.getElementById("categoryFilter").value;
  const location = document.getElementById("locationFilter").value;
  const type = document.getElementById("typeFilter").value;
  const experience = document.querySelector('input[name="experience"]:checked').value;
  const sort = document.getElementById("sortResults").value;
  let results = searchResults.filter((item) => {
    const haystack = `${item.title} ${item.organization} ${item.keywords || ""}`.toLowerCase();
    return (!keyword || haystack.includes(keyword)) &&
      (!category || normalizedCategory(item.category) === category) &&
      (!location || item.location === location) &&
      (!type || item.type === type) &&
      (!experience || item.experience === experience);
  });
  if (keyword) {
    results.sort((a, b) =>
      Number(b.title.toLowerCase().includes(keyword)) - Number(a.title.toLowerCase().includes(keyword))
    );
  }
  if (sort === "newest") results = [...results].reverse();
  if (sort === "deadline") {
    results = [...results].sort((a, b) => {
      const first = a.deadlineDate ? Date.parse(a.deadlineDate) : Number.MAX_SAFE_INTEGER;
      const second = b.deadlineDate ? Date.parse(b.deadlineDate) : Number.MAX_SAFE_INTEGER;
      return first - second;
    });
  }
  document.getElementById("resultCount").textContent = `${results.length} result${results.length === 1 ? "" : "s"}`;
  updateSavedSearchAlert(results.length);
  document.getElementById("advancedResults").innerHTML = results.length ? results.map((item) => `
    <article class="advanced-result${item.featured ? " featured" : ""}">
      <div class="advanced-result-top"><div><strong>${escapeHtml(item.organization)}</strong></div>${item.featured ? ' <span class="featured-label">Featured</span>' : ""}</div>
      <h2>${escapeHtml(item.title)}</h2>
      <p>${escapeHtml(item.keywords || "")}</p>
      <div class="advanced-result-meta"><span>${escapeHtml(item.location)}</span><span>${escapeHtml(normalizedCategory(item.category))}</span><span>${escapeHtml(item.type)}</span></div>
      <a href="opportunity.html?id=${encodeURIComponent(item.id)}&title=${encodeURIComponent(item.title)}">View details →</a>
    </article>
  `).join("") : '<div class="application-empty">No opportunities match these filters.</div>';
}

function readSavedSearch() {
  try {
    return JSON.parse(localStorage.getItem(savedSearchKey) || "null");
  } catch (error) {
    console.warn("Could not read the saved search:", error);
    return null;
  }
}

function restoreSavedSearch() {
  const params = new URLSearchParams(window.location.search);
  if ([...params.keys()].length) {
    document.getElementById("keywordFilter").value = params.get("keyword") || "";
    document.getElementById("categoryFilter").value = params.get("category") || "";
    document.getElementById("locationFilter").value = params.get("location") || "";
    document.getElementById("typeFilter").value = params.get("type") || "";
    document.getElementById("sortResults").value = params.get("sort") || "relevance";
    const experience = params.get("experience");
    const experienceRadio = document.querySelector(
      `input[name="experience"][value="${CSS.escape(experience || "")}"]`
    );
    if (experienceRadio) experienceRadio.checked = true;
  }
  const saved = readSavedSearch();
  if ([...params.keys()].length) return;
  if (!saved || typeof saved !== "object") return;
  document.getElementById("removeSavedSearch").hidden = false;
  document.getElementById("keywordFilter").value = saved.keyword || "";
  document.getElementById("categoryFilter").value = saved.category || "";
  document.getElementById("locationFilter").value = saved.location || "";
  document.getElementById("typeFilter").value = saved.type || "";
  document.getElementById("sortResults").value = saved.sort || "relevance";
  const experienceRadio = document.querySelector(
    `input[name="experience"][value="${CSS.escape(saved.experience || "")}"]`
  );
  if (experienceRadio) experienceRadio.checked = true;
}

function updateSavedSearchAlert(resultCount) {
  const saved = readSavedSearch();
  const feedback = document.getElementById("savedSearchFeedback");
  if (!saved) {
    feedback.textContent = "Saved searches stay in this browser.";
    return;
  }
  let previousCount = 0;
  try {
    previousCount = Number(localStorage.getItem(savedSearchResultsKey) || "0");
  } catch {
    previousCount = 0;
  }
  if (resultCount !== previousCount) {
    feedback.textContent = `Saved-search update: ${resultCount} matching ${resultCount === 1 ? "opportunity" : "opportunities"} now.`;
  } else {
    feedback.textContent = `Saved search: ${resultCount} matching ${resultCount === 1 ? "opportunity" : "opportunities"}.`;
  }
}

function saveCurrentSearch() {
  const saved = {
    keyword: document.getElementById("keywordFilter").value.trim(),
    category: document.getElementById("categoryFilter").value,
    location: document.getElementById("locationFilter").value,
    type: document.getElementById("typeFilter").value,
    experience: document.querySelector('input[name="experience"]:checked').value,
    sort: document.getElementById("sortResults").value
  };
  try {
    localStorage.setItem(savedSearchKey, JSON.stringify(saved));
    const visibleCount = document.querySelectorAll("#advancedResults .advanced-result").length;
    localStorage.setItem(savedSearchResultsKey, String(visibleCount));
    document.getElementById("savedSearchFeedback").textContent =
      "Search saved. Revisit this page to see its latest match count.";
  } catch (error) {
    console.error("Could not save search:", error);
    document.getElementById("savedSearchFeedback").textContent =
      "The search could not be saved in this browser.";
  }
  document.getElementById("removeSavedSearch").hidden = false;
}

function currentSearchState() {
  return {
    keyword: document.getElementById("keywordFilter").value.trim(),
    category: document.getElementById("categoryFilter").value,
    location: document.getElementById("locationFilter").value,
    type: document.getElementById("typeFilter").value,
    experience: document.querySelector('input[name="experience"]:checked').value,
    sort: document.getElementById("sortResults").value
  };
}

async function shareCurrentSearch() {
  const state = currentSearchState();
  const params = new URLSearchParams();
  Object.entries(state).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const url = `${window.location.origin}${window.location.pathname}${params.size ? `?${params}` : ""}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: "KaziConnect opportunity search", url });
      return;
    }
    await navigator.clipboard.writeText(url);
    document.getElementById("savedSearchFeedback").textContent = "Search link copied to the clipboard.";
  } catch (error) {
    if (error?.name !== "AbortError") {
      document.getElementById("savedSearchFeedback").textContent = "Could not share this search.";
    }
  }
}

async function loadListings() {
  const notice = document.getElementById("searchDataNotice");
  try {
    const session = await getFirebaseSession();
    if (!session.configured) {
      notice.textContent = "Preview listings are shown. Configure Firebase to load live opportunities.";
      return;
    }
    const { db, firestoreSdk } = session.services;
    const snapshot = await firestoreSdk.getDocs(firestoreSdk.query(
      firestoreSdk.collection(db, "opportunities"),
      firestoreSdk.where("listingStatus", "==", "active")
    ));
    if (snapshot.size) {
      searchResults = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
      usingLiveListings = true;
      notice.textContent = "Search results loaded from Firebase.";
    } else {
      notice.textContent = "No published opportunities yet. Preview listings are shown.";
    }
  } catch (error) {
    console.error("Could not load Firebase opportunities for search:", error);
    notice.textContent = `${firebaseErrorMessage(error)} Preview listings are shown where available.`;
  }
  renderResults();
}

["keywordFilter", "categoryFilter", "locationFilter", "typeFilter", "sortResults"]
  .forEach((id) => document.getElementById(id).addEventListener(
    id === "keywordFilter" ? "input" : "change",
    renderResults
  ));
document.querySelectorAll('input[name="experience"]')
  .forEach((radio) => radio.addEventListener("change", renderResults));
document.getElementById("clearFilters").addEventListener("click", () => {
  document.getElementById("keywordFilter").value = "";
  document.getElementById("categoryFilter").value = "";
  document.getElementById("locationFilter").value = "";
  document.getElementById("typeFilter").value = "";
  document.querySelector('input[name="experience"][value=""]').checked = true;
  window.history.replaceState({}, "", window.location.pathname);
  renderResults();
});

document.getElementById("saveSearch").addEventListener("click", saveCurrentSearch);
document.getElementById("shareSearch").addEventListener("click", shareCurrentSearch);
document.getElementById("removeSavedSearch").addEventListener("click", () => {
  localStorage.removeItem(savedSearchKey);
  localStorage.removeItem(savedSearchResultsKey);
  document.getElementById("removeSavedSearch").hidden = true;
  document.getElementById("savedSearchFeedback").textContent = "Saved search removed.";
});

restoreSavedSearch();
renderResults();
loadListings().catch((error) => {
  console.error("Firebase search initialization failed:", error);
  document.getElementById("searchDataNotice").textContent = firebaseErrorMessage(error);
});
