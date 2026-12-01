const accessKey="kaziconnect_accessibility";
function applyAccess(){
 const settings=JSON.parse(localStorage.getItem(accessKey)||"{}");
 if (!localStorage.getItem(accessKey)) {
   settings.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 }
 document.body.classList.toggle("access-large",Boolean(settings.large));
 document.body.classList.toggle("access-contrast",Boolean(settings.contrast));
 document.body.classList.toggle("access-reduced",Boolean(settings.reduced));
 document.querySelectorAll("[data-access]").forEach(button=>button.classList.toggle("active",Boolean(settings[button.dataset.access])));
}
document.querySelectorAll("[data-access]").forEach(button=>button.addEventListener("click",()=>{
 const settings=JSON.parse(localStorage.getItem(accessKey)||"{}");
 settings[button.dataset.access]=!settings[button.dataset.access];
 localStorage.setItem(accessKey,JSON.stringify(settings));applyAccess();
}));
document.getElementById("resetAccess").addEventListener("click",()=>{localStorage.removeItem(accessKey);applyAccess()});
applyAccess();
