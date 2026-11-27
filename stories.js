const stories=[
 {initials:"JM",name:"Jane M.",role:"Graduate trainee",color:"",quote:"A clear job description and official application link helped me prepare and apply before the deadline."},
 {initials:"AK",name:"Amina K.",role:"Scholarship applicant",color:"blue",quote:"Finding eligibility and funding details in one place made the application process feel manageable."},
 {initials:"BO",name:"Brian O.",role:"Digital skills learner",color:"green",quote:"A free training listing gave me a practical skill and a focused next step for my career."}
];
document.getElementById("storyGrid").innerHTML=stories.map(s=>`
 <article class="story-card"><div class="story-art ${s.color}"><span class="story-avatar">${s.initials}</span></div><div class="story-content"><span>${s.role}</span><h2>${s.name}</h2><p>“${s.quote}”</p></div></article>
`).join("");
