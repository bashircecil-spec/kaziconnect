import { pageTemplates } from "./page-templates.js";
import { initializeLanguage } from "./language.js";

const isAutomationView = new URLSearchParams(window.location.search).get("view") === "automation"
  || window.location.pathname.toLowerCase() === "/automation-center.html";

if (isAutomationView) {
  document.title = "Automation control center | KaziConnect Kenya";
  document.body.innerHTML = pageTemplates.automation;
  document.documentElement.dataset.view = "automation";

  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = "automation-center.css";
  stylesheet.dataset.viewStylesheet = "";
  document.head.append(stylesheet);
  initializeLanguage();

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download")) return;
    const target = new URL(link.href, window.location.href);
    const path = target.pathname.toLowerCase();
    if (path === "/automation-center.html") {
      target.pathname = "/admin-dashboard.html";
      target.searchParams.set("view", "automation");
      link.href = target.href;
      return;
    }

    const userViews = {
      "/accounts.html": "accounts",
      "/application-dashboard.html": "applications",
      "/analytics.html": "applications",
      "/alert-preferences.html": "applications",
      "/advanced-search.html": "advanced-search",
      "/cv-toolkit.html": "toolkit",
      "/employer-dashboard.html": "employer",
      "/opportunity.html": "opportunity",
      "/organizations.html": "organizations",
      "/submit-opportunity.html": "submission"
    };
    if (!userViews[path]) return;

    const destination = new URL("index.html", window.location.href);
    target.searchParams.forEach((value, key) => destination.searchParams.append(key, value));
    destination.searchParams.set("view", userViews[path]);
    destination.hash = target.hash;
    event.preventDefault();
    window.location.assign(destination.href);
  });

  await import("./automation-center.js");
} else {
  initializeLanguage();
  await import("./admin-dashboard.js");
}
