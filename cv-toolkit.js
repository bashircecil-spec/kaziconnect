document.querySelectorAll("[data-tool]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-tool]").forEach((tab) => tab.classList.remove("active"));
    button.classList.add("active");
    document.querySelectorAll(".toolkit-panel").forEach((panel) => panel.hidden = true);
    document.getElementById(`${button.dataset.tool}Tool`).hidden = false;
  });
});

function copyText(elementId) {
  const text = document.getElementById(elementId).textContent;
  navigator.clipboard?.writeText(text);
}
document.getElementById("copyCv").addEventListener("click", () => copyText("cvPreview"));
document.getElementById("copyCover").addEventListener("click", () => copyText("coverPreview"));

document.getElementById("cvForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("cvName").value.trim() || "Your Name";
  const title = document.getElementById("cvTitle").value.trim() || "Professional Title";
  const summary = document.getElementById("cvSummary").value.trim() || "Professional summary";
  const skills = document.getElementById("cvSkills").value.trim() || "Key skills";
  const experience = document.getElementById("cvExperience").value.trim() || "Experience and education";
  document.getElementById("cvPreview").textContent =
`${name.toUpperCase()}
${title}

PROFESSIONAL SUMMARY
${summary}

KEY SKILLS
${skills}

EXPERIENCE AND EDUCATION
${experience}`;
});

document.getElementById("coverForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("coverName").value.trim() || "Your Name";
  const role = document.getElementById("coverRole").value.trim() || "the advertised role";
  const organization = document.getElementById("coverOrganization").value.trim() || "the organization";
  const strength = document.getElementById("coverStrength").value.trim() || "I offer relevant skills";
  const reason = document.getElementById("coverReason").value.trim() || "This opportunity matches my career goals";
  document.getElementById("coverPreview").textContent =
`Dear Hiring Team,

I am writing to apply for ${role} at ${organization}.

${strength}

${reason}

I would welcome the opportunity to discuss how I can contribute to ${organization}. Thank you for considering my application.

Sincerely,
${name}`;
});

document.querySelectorAll("#applicationChecklist input").forEach((checkbox) => {
  checkbox.addEventListener("change", () => {
    const items = [...document.querySelectorAll("#applicationChecklist input")];
    const complete = items.filter((item) => item.checked).length;
    document.getElementById("checkProgress").textContent = `${complete} of ${items.length} complete`;
    document.getElementById("checkProgressBar").style.width = `${complete / items.length * 100}%`;
  });
});
