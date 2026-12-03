const languageStorageKey = "kaziconnect_language";
const translations = new Map(Object.entries({
  "Find opportunities": "Tafuta nafasi",
  "Categories": "Kategoria",
  "Career resources": "Rasilimali za taaluma",
  "All pages": "Kurasa zote",
  "My dashboard": "Dashibodi yangu",
  "Career centre": "Kituo cha taaluma",
  "Automation": "Uendeshaji otomatiki",
  "Submit opportunity": "Wasilisha nafasi",
  "Submit an opportunity": "Wasilisha nafasi",
  "Sign in": "Ingia",
  "Back to opportunities": "Rudi kwenye nafasi",
  "Opportunities": "Nafasi",
  "Your next step": "Hatua yako inayofuata",
  "Build skills, prepare applications, track employer replies and connect with approved mentors.": "Jenga ujuzi, andaa maombi, fuatilia majibu ya waajiri na ungana na washauri walioidhinishwa.",
  "Mentor profiles are limited to a name, field, county and topics. Admins review mentor applications. Don’t include contact details or sensitive information in a request.": "Wasifu wa mshauri una jina, taaluma, kaunti na mada pekee. Wasimamizi hukagua maombi. Usiweke maelezo ya mawasiliano au taarifa nyeti kwenye ombi.",
  "Only the selected opportunity, organization, your display name and optional message are shared. Your CV, notes and other applications stay private. The employer must have a KaziConnect employer account using the address below.": "Nafasi, shirika, jina lako la kuonyesha na ujumbe wa hiari pekee ndivyo vitashirikiwa. CV, madokezo na maombi mengine hubaki ya faragha. Mwajiri anahitaji akaunti ya mwajiri ya KaziConnect yenye anwani iliyo hapa chini.",
  "We flag possible duplicates, expired deadlines, older reviews and missing salary or deadline information. A flag is not proof that a listing is unsafe.": "Tunaweka alama kwa nakala zinazowezekana, tarehe zilizopita, ukaguzi wa zamani na taarifa za mshahara au tarehe ya mwisho zinazokosekana. Alama haithibitishi kuwa tangazo si salama.",
  "Career growth": "Ukuaji wa taaluma",
  "Find your skill gaps": "Tambua ujuzi unaohitaji",
  "Choose a target role and compare its common skills with your profile. Suggestions are a guide, not a hiring guarantee.": "Chagua kazi unayolenga na ulinganishe ujuzi unaohitajika na wasifu wako. Mapendekezo ni mwongozo, si ahadi ya ajira.",
  "Target role": "Kazi unayolenga",
  "Data analyst": "Mchambuzi wa data",
  "Software developer": "Msanidi programu",
  "Project coordinator": "Mratibu wa miradi",
  "Customer service": "Huduma kwa wateja",
  "Accounting assistant": "Msaidizi wa uhasibu",
  "Digital marketer": "Mtaalamu wa masoko ya kidijitali",
  "Skills you already have": "Ujuzi ulio nao tayari",
  "Build my learning plan": "Tengeneza mpango wangu wa kujifunza",
  "Application support": "Msaada wa maombi",
  "Prepare and follow up": "Andaa na ufuatilie",
  "Keep a private checklist and notes for an application. Share only a short summary with an employer you trust.": "Hifadhi orodha na madokezo ya faragha kwa ombi. Shiriki muhtasari mfupi tu na mwajiri unayemwamini.",
  "Application": "Ombi",
  "Preparation checklist": "Orodha ya maandalizi",
  "Reviewed role requirements": "Nimepitia mahitaji ya kazi",
  "Tailored my CV": "Nimebadilisha CV yangu kulingana na kazi",
  "Prepared a cover letter": "Nimetayarisha barua ya maombi",
  "Checked references and documents": "Nimehakiki wadhamini na nyaraka",
  "Prepared interview examples": "Nimetayarisha mifano ya mahojiano",
  "Private notes": "Madokezo ya faragha",
  "Save preparation": "Hifadhi maandalizi",
  "Share a response request with an employer": "Shiriki ombi la jibu na mwajiri",
  "Employer account email": "Barua pepe ya akaunti ya mwajiri",
  "Optional message": "Ujumbe wa hiari",
  "Create response request": "Tuma ombi la jibu",
  "Shared application responses": "Majibu ya maombi yaliyoshirikiwa",
  "Employer response inbox": "Kikasha cha majibu ya mwajiri",
  "Listing transparency": "Uwazi wa matangazo",
  "Check listing quality": "Kagua ubora wa tangazo",
  "A flag is not proof that a listing is unsafe.": "Alama ya tahadhari haithibitishi kuwa tangazo si salama.",
  "Report a possible issue": "Ripoti tatizo linalowezekana",
  "Professional connections": "Mahusiano ya kitaaluma",
  "Mentorship matching": "Kutafuta mshauri",
  "Mentorship and referral matching": "Kutafuta mshauri na rufaa za kazi",
  "County": "Kaunti",
  "Professional field": "Eneo la taaluma",
  "Topics you can mentor on": "Mada unazoweza kushauri",
  "Availability": "Upatikanaji",
  "Your mentoring goal": "Lengo lako la ushauri",
  "Connection type": "Aina ya muunganisho",
  "Mentorship": "Ushauri wa kitaaluma",
  "Referral request": "Ombi la rufaa",
  "Short introduction": "Utambulisho mfupi",
  "Request a connection": "Omba muunganisho",
  "Apply to become a mentor": "Omba kuwa mshauri",
  "Approved mentors": "Washauri walioidhinishwa",
  "Mentorship requests": "Maombi ya ushauri",
  "Requests for your mentor profile": "Maombi ya wasifu wako wa ushauri",
  "Language": "Lugha",
  "English": "Kiingereza",
  "Kiswahili": "Kiswahili"
}));
const reverseTranslations = new Map([...translations].map(([english, swahili]) => [swahili, english]));

function preferredLanguage() {
  try {
    return localStorage.getItem(languageStorageKey) === "sw" ? "sw" : "en";
  } catch (error) {
    console.warn("Could not read the saved language preference:", error);
    return "en";
  }
}

function translateValue(value, language) {
  const phrase = value.trim();
  const translated = language === "sw"
    ? translations.get(phrase)
    : reverseTranslations.get(phrase);
  if (!translated) return value;
  const leading = value.match(/^\s*/)?.[0] || "";
  const trailing = value.match(/\s*$/)?.[0] || "";
  return `${leading}${translated}${trailing}`;
}

function translateNode(node, language) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (parent?.closest("script, style, textarea, option[data-language-control]")) return;
    node.nodeValue = translateValue(node.nodeValue, language);
    return;
  }
  if (!(node instanceof Element)) return;
  for (const attribute of ["placeholder", "aria-label", "title"]) {
    if (node.hasAttribute(attribute)) {
      node.setAttribute(attribute, translateValue(node.getAttribute(attribute), language));
    }
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let textNode;
  while ((textNode = walker.nextNode())) translateNode(textNode, language);
}

export function initializeLanguage() {
  let activeLanguage = preferredLanguage();
  document.documentElement.lang = activeLanguage;
  const headerActions = document.querySelector(".header-actions");
  if (headerActions && !document.getElementById("languageSelect")) {
    const label = document.createElement("label");
    label.className = "language-control";
    label.htmlFor = "languageSelect";
    label.textContent = "Language";
    const select = document.createElement("select");
    select.id = "languageSelect";
    select.className = "language-select";
    select.setAttribute("aria-label", "Language");
    select.innerHTML = '<option value="en">English</option><option value="sw">Kiswahili</option>';
    select.value = activeLanguage;
    label.append(select);
    headerActions.prepend(label);
    select.addEventListener("change", () => {
      document.documentElement.lang = select.value;
      try {
        localStorage.setItem(languageStorageKey, select.value);
      } catch (error) {
        console.warn("Could not save the language preference:", error);
      }
      translateNode(document.body, select.value);
      document.dispatchEvent(new CustomEvent("kaziconnect:languagechange", {
        detail: { language: select.value }
      }));
    });
  }

  translateNode(document.body, activeLanguage);
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData") translateNode(record.target, activeLanguage);
      for (const node of record.addedNodes) translateNode(node, activeLanguage);
    }
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  document.addEventListener("kaziconnect:languagechange", (event) => {
    activeLanguage = event.detail.language;
    observer.disconnect();
    translateNode(document.body, activeLanguage);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  });
}
