document.getElementById("newsletterForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const email = document.getElementById("newsletterEmail").value.trim();
  if (!email) return;
  let subscribers = [];
  try {
    subscribers = JSON.parse(localStorage.getItem("kaziconnect_newsletter") || "[]");
  } catch {}
  subscribers.push({ email, subscribedAt: new Date().toISOString() });
  localStorage.setItem("kaziconnect_newsletter", JSON.stringify(subscribers));
  document.getElementById("newsletterFeedback").textContent = "You are on the local launch list.";
  event.target.reset();
});
