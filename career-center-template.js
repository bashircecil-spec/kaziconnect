export const careerCenterTemplate = `
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true">K</span><span>KaziConnect <strong>Kenya</strong></span></a>
      <nav class="desktop-nav" aria-label="Career centre navigation">
        <a href="index.html">Opportunities</a>
        <a href="index.html?view=applications">My dashboard</a>
        <a href="index.html?view=career-center" aria-current="page">Career centre</a>
      </nav>
      <div class="header-actions"><a class="button button-outline" href="index.html">Back to opportunities</a></div>
    </div>
  </header>
  <main class="career-center-page">
    <div class="container career-center-heading">
      <span class="section-kicker">Your next step</span>
      <h1>Career centre</h1>
      <p>Build skills, prepare applications, track employer replies and connect with approved mentors.</p>
      <p id="careerCenterStatus" class="career-status" role="status" aria-live="polite">Checking your account…</p>
    </div>
    <div class="container career-center-grid">
      <section class="career-panel" aria-labelledby="skillsHeading">
        <span class="section-kicker">Career growth</span>
        <h2 id="skillsHeading">Find your skill gaps</h2>
        <p>Choose a target role and compare its common skills with your profile. Suggestions are a guide, not a hiring guarantee.</p>
        <form id="skillPlanForm">
          <label for="targetRole">Target role</label>
          <select id="targetRole" required>
            <option value="data-analyst">Data analyst</option>
            <option value="software-developer">Software developer</option>
            <option value="project-coordinator">Project coordinator</option>
            <option value="customer-service">Customer service</option>
            <option value="accounting-assistant">Accounting assistant</option>
            <option value="digital-marketer">Digital marketer</option>
          </select>
          <label for="currentSkills">Skills you already have</label>
          <input id="currentSkills" maxlength="500" placeholder="Comma-separated, e.g. Excel, communication">
          <button class="button button-primary" type="submit">Build my learning plan</button>
        </form>
        <div id="skillGapResults" class="career-results" aria-live="polite"></div>
        <p id="skillPlanFeedback" class="career-feedback" role="status" aria-live="polite"></p>
      </section>

      <section class="career-panel" aria-labelledby="prepHeading">
        <span class="section-kicker">Application support</span>
        <h2 id="prepHeading">Prepare and follow up</h2>
        <p>Keep a private checklist and notes for an application. Share only a short summary with an employer you trust.</p>
        <label for="prepApplication">Application</label>
        <select id="prepApplication"><option value="">Loading your applications…</option></select>
        <fieldset id="prepChecklist" class="prep-checklist">
          <legend>Preparation checklist</legend>
          <label><input type="checkbox" value="role"> Reviewed role requirements</label>
          <label><input type="checkbox" value="cv"> Tailored my CV</label>
          <label><input type="checkbox" value="cover"> Prepared a cover letter</label>
          <label><input type="checkbox" value="references"> Checked references and documents</label>
          <label><input type="checkbox" value="interview"> Prepared interview examples</label>
        </fieldset>
        <label for="prepNotes">Private notes</label>
        <textarea id="prepNotes" rows="3" maxlength="1500" placeholder="Keep your notes private to your account."></textarea>
        <button class="button button-primary" type="button" id="savePrep">Save preparation</button>
        <p id="prepFeedback" class="career-feedback" role="status" aria-live="polite"></p>

        <details class="share-application">
          <summary>Share a response request with an employer</summary>
          <p>Only the selected opportunity, organization, your display name and optional message are shared. Your CV, notes and other applications stay private. The employer must have a KaziConnect employer account using the address below.</p>
          <label for="shareEmployerEmail">Employer account email</label>
          <input id="shareEmployerEmail" type="email" maxlength="254" autocomplete="email" placeholder="hiring@example.org">
          <label for="shareContext">Optional message</label>
          <textarea id="shareContext" rows="2" maxlength="500" placeholder="A short message for the employer"></textarea>
          <label class="consent-label"><input id="shareConsent" type="checkbox"> I consent to share the listed details with this employer so they can respond here.</label>
          <button class="button button-outline" type="button" id="shareApplication">Create response request</button>
          <p id="shareFeedback" class="career-feedback" role="status" aria-live="polite"></p>
        </details>
        <div class="career-subsection">
          <h3>Shared application responses</h3>
          <div id="candidateShares" class="career-list" aria-live="polite"></div>
        </div>
        <section id="employerInbox" class="employer-inbox" hidden aria-labelledby="employerInboxHeading">
          <h3 id="employerInboxHeading">Employer response inbox</h3>
          <p>Only summaries candidates explicitly shared with your account appear here.</p>
          <div id="employerShares" class="career-list" aria-live="polite"></div>
        </section>
      </section>

      <section class="career-panel" aria-labelledby="listingAuditHeading">
        <span class="section-kicker">Listing transparency</span>
        <h2 id="listingAuditHeading">Check listing quality</h2>
        <p>We flag possible duplicates, expired deadlines, older reviews and missing salary or deadline information. A flag is not proof that a listing is unsafe.</p>
        <p id="listingAuditSummary" class="audit-summary" role="status" aria-live="polite">Loading active opportunities…</p>
        <div id="listingAuditResults" class="career-list" aria-live="polite"></div>
      </section>

      <section class="career-panel" aria-labelledby="mentorshipHeading">
        <span class="section-kicker">Professional connections</span>
        <h2 id="mentorshipHeading">Mentorship and referral matching</h2>
        <p>Mentor profiles are limited to a name, field, county and topics. Admins review mentor applications. Don’t include contact details or sensitive information in a request.</p>
        <form id="mentorApplicationForm">
          <label for="mentorName">Name shown to approved members</label>
          <input id="mentorName" required maxlength="80" autocomplete="name">
          <label for="mentorField">Professional field</label>
          <input id="mentorField" required maxlength="80" placeholder="e.g. Public health">
          <label for="mentorCounty">County</label>
          <input id="mentorCounty" maxlength="60" placeholder="e.g. Kisumu or Remote">
          <label for="mentorTopics">Topics you can mentor on</label>
          <input id="mentorTopics" required maxlength="300" placeholder="Comma-separated topics">
          <label for="mentorAvailability">Availability</label>
          <select id="mentorAvailability"><option>Monthly</option><option>Twice a month</option><option>Weekly</option></select>
          <label class="consent-label"><input id="mentorConsent" type="checkbox" required> I agree that these details can be shown to signed-in members if an admin approves my profile.</label>
          <button class="button button-outline" type="submit">Apply to become a mentor</button>
        </form>
        <p id="mentorFeedback" class="career-feedback" role="status" aria-live="polite"></p>
        <div id="mentorAdminQueue" class="career-list" hidden aria-label="Mentor applications awaiting review"></div>
        <div class="career-subsection">
          <h3>Approved mentors</h3>
          <div id="mentorDirectory" class="career-list" aria-live="polite"></div>
        </div>
        <div class="career-subsection">
          <h3>Mentorship requests</h3>
          <div id="mentorRequests" class="career-list" aria-live="polite"></div>
          <div class="career-subsection">
            <h3>Requests for your mentor profile</h3>
            <div id="mentorIncomingRequests" class="career-list" aria-live="polite"></div>
          </div>
        </div>
      </section>
    </div>
  </main>`;
