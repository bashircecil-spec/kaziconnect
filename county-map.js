const counties=["Nairobi","Mombasa","Nakuru","Kisumu","Kisii","Uasin Gishu","Turkana"];
const countyData={
 Nairobi:[["Graduate Management Trainee","Safaricom PLC"],["Industrial Attachment Programme","Kenya Revenue Authority"]],
 Mombasa:[["County Youth Internship","Mombasa County"],["Marine Conservation Attachment","Blue Economy Initiative"]],
 Nakuru:[["County Internship Programme","Nakuru County Government"]],
 Kisumu:[["Community Health Internship","Health NGO"]],
 Kisii:[["Graduate Trainee","Regional Retail Company"]],
 "Uasin Gishu":[["Agribusiness Training","Youth Enterprise Fund"]],
 Turkana:[["Community Development Attachment","Local NGO"]]
};
const select=document.getElementById("countySelect");counties.forEach(c=>select.add(new Option(c,c)));
function escapeHtml(v){const e=document.createElement("span");e.textContent=v;return e.innerHTML}
function selectCounty(county){
 select.value=county||"";document.querySelectorAll(".county-dot").forEach(d=>d.classList.toggle("active",d.dataset.county===county));
 const rows=county?(countyData[county]||[]).map(i=>`<article class="county-list-item"><strong>${escapeHtml(i[0])}</strong><span>${escapeHtml(i[1])}</span></article>`).join(""):"<article class=\"county-list-item\"><strong>Browse opportunities across Kenya</strong><span>Select a county or dot to see listings.</span></article>";
 document.getElementById("countyLabel").textContent=county||"All counties";
 document.getElementById("countyCount").textContent=county?`${rows?countyData[county].length:"0"} opportunities`:"248 opportunities";
 document.getElementById("countyList").innerHTML=rows;
}
select.addEventListener("change",()=>selectCounty(select.value));
document.querySelectorAll(".county-dot").forEach(dot=>dot.addEventListener("click",()=>selectCounty(dot.dataset.county)));
