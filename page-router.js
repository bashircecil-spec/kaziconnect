import { pageTemplates } from "./page-templates.js";
import { careerCenterTemplate } from "./career-center-template.js";
import { initializeLanguage } from "./language.js";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("KaziConnect service worker registration failed:", error);
    });
  });
}

const pageRoutes = {
  accessibility: {
    template: "accessibility",
    title: "Accessibility | KaziConnect Kenya",
    stylesheet: "accessibility.css",
    scripts: ["accessibility.js"]
  },
  accounts: {
    template: "accounts",
    title: "Account security | KaziConnect Kenya",
    stylesheet: "accounts.css",
    scripts: ["accounts.js"]
  },
  "advanced-search": {
    template: "advancedSearch",
    title: "Advanced opportunity search | KaziConnect Kenya",
    stylesheet: "advanced-search.css",
    scripts: ["advanced-search.js"]
  },
  applications: {
    template: "applications",
    title: "Application dashboard | KaziConnect Kenya",
    stylesheet: "dashboard.css",
    scripts: [
      "application-dashboard.js",
      "alert-preferences.js",
      "notifications.js",
      "next-step.js",
      "analytics.js"
    ]
  },
  calendar: {
    template: "calendar",
    title: "Opportunity calendar | KaziConnect Kenya",
    stylesheet: "calendar.css",
    scripts: ["calendar.js"]
  },
  "career-center": {
    template: "careerCenter",
    title: "Career centre | KaziConnect Kenya",
    stylesheet: "career-center.css",
    scripts: ["career-center.js"]
  },
  counties: {
    template: "counties",
    title: "Opportunities by county | KaziConnect Kenya",
    stylesheet: "county-map.css",
    scripts: ["county-map.js"]
  },
  toolkit: {
    template: "toolkit",
    title: "Career toolkit | KaziConnect Kenya",
    stylesheet: "cv-toolkit.css",
    scripts: ["cv-toolkit.js"]
  },
  employer: {
    template: "employer",
    title: "Employer workspace | KaziConnect Kenya",
    stylesheet: "dashboard.css",
    scripts: ["employer-dashboard.js"]
  },
  launch: {
    template: "launch",
    title: "KaziConnect Kenya",
    stylesheet: "launch.css",
    scripts: ["launch.js"]
  },
  opportunity: {
    template: "opportunity",
    title: "Opportunity details | KaziConnect Kenya",
    stylesheet: "opportunity.css",
    scripts: ["opportunity.js"]
  },
  organizations: {
    template: "organizations",
    title: "Organizations | KaziConnect Kenya",
    stylesheet: "organizations.css",
    scripts: ["organizations.js"]
  },
  stories: {
    template: "stories",
    title: "Success stories | KaziConnect Kenya",
    stylesheet: "stories.css",
    scripts: ["stories.js"]
  },
  submission: {
    template: "submission",
    title: "Submit an opportunity | KaziConnect Kenya",
    stylesheet: "submit-opportunity.css",
    scripts: ["submit-opportunity.js"]
  }
};

const legacyRoutes = {
  "/accessibility.html": { view: "accessibility" },
  "/accounts.html": { view: "accounts" },
  "/advanced-search.html": { view: "advanced-search" },
  "/application-dashboard.html": { view: "applications" },
  "/analytics.html": { view: "applications", tab: "analytics" },
  "/alert-preferences.html": { view: "applications", tab: "alerts" },
  "/calendar.html": { view: "calendar" },
  "/county-map.html": { view: "counties" },
  "/cv-toolkit.html": { view: "toolkit" },
  "/employer-dashboard.html": { view: "employer" },
  "/launch.html": { view: "launch" },
  "/next-step.html": { view: "applications", tab: "progress" },
  "/notifications.html": { view: "applications", tab: "notifications" },
  "/opportunity.html": { view: "opportunity" },
  "/organizations.html": { view: "organizations" },
  "/stories.html": { view: "stories" },
  "/submit-opportunity.html": { view: "submission" }
};

const viewAliases = {
  "application-dashboard": { view: "applications" },
  "alert-preferences": { view: "applications", tab: "alerts" },
  analytics: { view: "applications", tab: "analytics" },
  "next-step": { view: "applications", tab: "progress" },
  notifications: { view: "applications", tab: "notifications" },
  "cv-toolkit": { view: "toolkit" },
  "employer-dashboard": { view: "employer" },
  "submit-opportunity": { view: "submission" }
};

function routeForLegacyUrl(value) {
  const target = new URL(value, window.location.href);
  const legacyRoute = legacyRoutes[target.pathname.toLowerCase()];
  if (!legacyRoute) return null;

  const destination = new URL("index.html", window.location.href);
  target.searchParams.forEach((value, key) => destination.searchParams.append(key, value));
  destination.searchParams.set("view", legacyRoute.view);
  destination.hash = target.hash || (legacyRoute.tab ? `#${legacyRoute.tab}` : "");
  return destination.href;
}

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest("a[href]");
  if (!link || link.hasAttribute("download")) return;
  const destination = routeForLegacyUrl(link.href);
  if (!destination) return;

  if (link.target && link.target !== "_self") {
    link.href = destination;
    return;
  }

  event.preventDefault();
  window.location.assign(destination);
});

let requestedView = new URLSearchParams(window.location.search).get("view");
let legacyRoute = legacyRoutes[window.location.pathname.toLowerCase()];
if (legacyRoute) {
  requestedView = legacyRoute.view;
  const destination = new URL("index.html", window.location.href);
  const currentUrl = new URL(window.location.href);
  currentUrl.searchParams.forEach((value, key) => destination.searchParams.append(key, value));
  destination.searchParams.set("view", legacyRoute.view);
  destination.hash = currentUrl.hash || (legacyRoute.tab ? `#${legacyRoute.tab}` : "");
  window.history.replaceState({}, "", `${destination.pathname}${destination.search}${destination.hash}`);
}

if (requestedView && viewAliases[requestedView]) {
  const alias = viewAliases[requestedView];
  requestedView = alias.view;
  if (alias.tab && !window.location.hash) {
    window.history.replaceState({}, "", `${window.location.pathname}${window.location.search}#${alias.tab}`);
  }
}

if (!requestedView || requestedView === "home") {
  await import("./script.js");
  initializeLanguage();
} else {
  const route = pageRoutes[requestedView];
  const template = route?.template === "careerCenter"
    ? careerCenterTemplate
    : pageTemplates[route?.template];
  if (!route || !template) {
    document.title = "Page not found | KaziConnect Kenya";
    document.body.innerHTML = '<main class="container"><h1>Page not found</h1><p>This KaziConnect view is unavailable.</p><a href="index.html">Return to opportunities</a></main>';
  } else {
    document.title = route.title;
    document.body.innerHTML = template;
    document.documentElement.dataset.view = requestedView;

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = route.stylesheet;
    stylesheet.dataset.viewStylesheet = "";
    document.head.append(stylesheet);
    initializeLanguage();

    for (const script of route.scripts) {
      await import(`./${script}`);
    }
  }
}
