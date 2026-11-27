const organizations=[
 {name:"Safaricom PLC",initials:"SP",type:"Private company",count:12,featured:true,description:"Telecommunications and technology opportunities across Kenya."},
 {name:"Kenya Revenue Authority",initials:"KRA",type:"Government",count:8,featured:false,description:"Public-sector roles, attachments and graduate opportunities."},
 {name:"University of Edinburgh",initials:"UE",type:"Education",count:5,featured:true,description:"Scholarships, research funding and postgraduate programmes."},
 {name:"Ajira Digital",initials:"AD",type:"Training",count:9,featured:false,description:"Free digital-skills training and online-work programmes."},
 {name:"Nakuru County Government",initials:"NC",type:"County government",count:6,featured:false,description:"County internships and public-service opportunities."},
 {name:"Cloud Direct Africa",initials:"CD",type:"Remote employer",count:3,featured:false,description:"Remote employment and contract support opportunities."}
];
function escapeHtml(v){const e=document.createElement("span");e.textContent=v;return e.innerHTML}
function renderOrganizations(){
 const q=document.getElementById("organizationSearch").value.trim().toLowerCase();
 const filtered=organizations.filter(o=>`${o.name} ${o.type}`.toLowerCase().includes(q));
 document.getElementById("organizationGrid").innerHTML=filtered.length?filtered.map(o=>`
 <article class="organization-card${o.featured?" featured-org":""}">
  <div class="organization-card-top"><span>${o.initials}</span><div><strong>${escapeHtml(o.name)}</strong></div></div>
  <h2>${escapeHtml(o.type)}</h2><p>${escapeHtml(o.description)}</p>
  <div class="organization-card-footer"><span>${o.count} opportunities</span><a href="advanced-search.html">View opportunities →</a></div>
 </article>`).join(""):'<div class="application-empty">No organizations found.</div>';
}
document.getElementById("organizationSearch").addEventListener("input",renderOrganizations);
renderOrganizations();
