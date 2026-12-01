import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import "./tenant.css";

const blank = {
  business_name: "", business_slug: "", industry: "Other", website_url: "",
  public_contact_email: "", public_contact_phone: "", owner_contact_name: "",
  owner_contact_phone: "", internal_escalation_email: "", business_country: "",
  business_city: "", business_region: "", business_address_private: "",
  timezone: "America/Jamaica", currency_code: "JMD", business_description: "",
  services_summary: "", opening_hours: "", service_area: "", preferred_language: "English", common_questions: "", customer_policies: "", booking_process: "", brand_voice: "", pricing_rules: "", customer_complaints: "", handoff_rules: ""
};
const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

export default function TenantPortal() {
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [businesses, setBusinesses] = useState([]);
  const [selected, setSelected] = useState("");
  const [assistant, setAssistant] = useState(null);
  const [knowledge, setKnowledge] = useState([]);
  const [business, setBusiness] = useState(blank);
  const [assistantForm, setAssistantForm] = useState({ display_name: "Sasha AI", greeting: "Hello! How can I help you today?", branding_mode: "white_label" });
  const [item, setItem] = useState({ item_type: "faq", title: "", content: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refreshBusinesses = useCallback(async () => {
    const { data, error: err } = await supabase.from("sasha_businesses")
      .select("*")
      .order("created_at", { ascending: false });
    if (err) { setError(err.message); return; }
    setBusinesses(data || []);
    setSelected(old => (data || []).some(row => row.id === old) ? old : (data?.[0]?.id || ""));
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next); setBusinesses([]); setSelected(""); setAssistant(null); setKnowledge([]);
      setMessage(""); setError("");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session?.user) refreshBusinesses(); }, [session?.user?.id, refreshBusinesses]);

  useEffect(() => {
    let live = true;
    async function load() {
      if (!selected) { setAssistant(null); setKnowledge([]); return; }
      const [a, k] = await Promise.all([
        supabase.from("sasha_assistants").select("id,business_id,public_slug,display_name,greeting,branding_mode,enabled").eq("business_id", selected).maybeSingle(),
        supabase.from("sasha_knowledge_items").select("id,item_type,title,content,is_published").eq("business_id", selected).order("created_at", { ascending: false })
      ]);
      if (!live) return;
      if (a.error) setError(a.error.message);
      setAssistant(a.data || null);
      if (a.data) setAssistantForm({ display_name: a.data.display_name, greeting: a.data.greeting, branding_mode: a.data.branding_mode });
      if (k.error) setError(k.error.message); else setKnowledge(k.data || []);
    }
    load();
    return () => { live = false; };
  }, [selected]);

  async function authenticate(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    if (mode === "signup" && password !== confirmPassword) { setBusy(false); setError("Your passwords do not match."); return; }
    const result = mode === "signup"
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) setError(result.error.message);
    else if (mode === "signup" && !result.data.session) setMessage("Check your email to confirm your account, then sign in.");
    else setMessage(mode === "signup" ? "Account created." : "Signed in.");
    setPassword(""); setConfirmPassword("");
  }

  async function createBusiness(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    if (!privacyAccepted || !termsAccepted) { setBusy(false); setError("Please accept the privacy notice and service terms before creating this business workspace."); return; }
    const name = business.business_name.trim();
    const slug = slugify(business.business_slug || name);
    const { data, error: err } = await supabase.from("sasha_businesses").insert({
      owner_user_id: session.user.id, business_name: name, business_slug: slug,
      industry: business.industry.trim() || "Other", website_url: business.website_url.trim() || null,
      public_contact_email: business.public_contact_email.trim() || null,
      public_contact_phone: business.public_contact_phone.trim() || null,
      owner_contact_name: business.owner_contact_name.trim(),
      owner_contact_phone: business.owner_contact_phone.trim() || null,
      internal_escalation_email: business.internal_escalation_email.trim() || null,
      business_country: business.business_country.trim(),
      business_city: business.business_city.trim(),
      business_region: business.business_region.trim() || null,
      business_address_private: business.business_address_private.trim() || null,
      timezone: business.timezone.trim(),
      currency_code: business.currency_code,
      business_description: business.business_description.trim(),
      services_summary: business.services_summary.trim(),
      opening_hours: business.opening_hours.trim() || null,
      service_area: business.service_area.trim() || null,
      preferred_language: business.preferred_language,
      privacy_notice_accepted_at: new Date().toISOString(),
      terms_accepted_at: new Date().toISOString(),
      consent_version: "2026-12-02-v1"
    }).select("id").single();
    if (err) { setBusy(false); setError(err.message); return; }
    const { error: assistantError } = await supabase.from("sasha_assistants").insert({
      business_id: data.id, public_slug: slug + "-sasha", display_name: "Sasha AI",
      greeting: "Hello! I am the virtual assistant for " + name + ". How can I help you today?",
      branding_mode: "white_label", enabled: false
    });
    const initialKnowledge = [
      { item_type: "faq", title: "Common customer questions", content: business.common_questions.trim() },
      { item_type: "policy", title: "Customer policies and conditions", content: business.customer_policies.trim() },
      { item_type: "other", title: "Booking or order process", content: business.booking_process.trim() },\n      { item_type: "about", title: "Brand voice and customer communication", content: business.brand_voice.trim() },\n      { item_type: "service", title: "Pricing, estimates and quote rules", content: business.pricing_rules.trim() },\n      { item_type: "policy", title: "Customer complaints and issue handling", content: business.customer_complaints.trim() },\n      { item_type: "contact", title: "Human handoff and escalation rules", content: business.handoff_rules.trim() }
    ].filter(entry => entry.content);
    let knowledgeError = null;
    if (initialKnowledge.length) {
      const { error } = await supabase.from("sasha_knowledge_items").insert(
        initialKnowledge.map(entry => ({ business_id: data.id, ...entry, is_published: false }))
      );
      knowledgeError = error;
    }
    setBusiness(blank); setPrivacyAccepted(false); setTermsAccepted(false); await refreshBusinesses(); setSelected(data.id); setBusy(false);
    if (assistantError) setError("Business saved, but assistant setup needs attention: " + assistantError.message);
    else if (knowledgeError) setMessage("Business created. Some initial FAQ/policy drafts need to be added again: " + knowledgeError.message);
    else setMessage("Business created as pending. Your FAQ and policy notes are private drafts. ORBITAL X FUTURE approval and publication are required before customers can use them.");
  }

  async function createMissingAssistant() {
    const businessRow = businesses.find(row => row.id === selected);
    if (!businessRow) return;
    setBusy(true); setError(""); setMessage("");
    const slug = slugify(businessRow.business_slug || businessRow.business_name) + "-sasha";
    const { data, error: err } = await supabase.from("sasha_assistants").insert({
      business_id: selected, public_slug: slug, display_name: "Sasha AI",
      greeting: "Hello! I am the virtual assistant for " + businessRow.business_name + ". How can I help you today?",
      branding_mode: "white_label", enabled: false
    }).select("id,business_id,public_slug,display_name,greeting,branding_mode,enabled").single();
    setBusy(false);
    if (err) setError(err.message); else {
      setAssistant(data);
      setAssistantForm({ display_name: data.display_name, greeting: data.greeting, branding_mode: data.branding_mode });
      setMessage("Dedicated assistant created and linked to this business. It remains inactive until founder approval, payment verification and knowledge publication.");
    }
  }

  async function saveAssistant(event) {
    event.preventDefault(); setBusy(true); setError("");
    const { data, error: err } = await supabase.from("sasha_assistants").update({
      display_name: assistantForm.display_name.trim(), greeting: assistantForm.greeting.trim(),
      branding_mode: assistantForm.branding_mode
    }).eq("business_id", selected).select("id,business_id,public_slug,display_name,greeting,branding_mode,enabled").single();
    setBusy(false);
    if (err) setError(err.message); else { setAssistant(data); setMessage("Assistant settings saved. Activation remains controlled by platform administration."); }
  }

  async function addKnowledge(event) {
    event.preventDefault(); setBusy(true); setError("");
    const { error: err } = await supabase.from("sasha_knowledge_items").insert({
      business_id: selected, item_type: item.item_type, title: item.title.trim(), content: item.content.trim(), is_published: false
    });
    setBusy(false);
    if (err) { setError(err.message); return; }
    setItem({ item_type: "faq", title: "", content: "" });
    const { data } = await supabase.from("sasha_knowledge_items").select("id,item_type,title,content,is_published").eq("business_id", selected).order("created_at", { ascending: false });
    setKnowledge(data || []); setMessage("Knowledge saved as a private draft.");
  }

  async function removeKnowledge(id) {
    setBusy(true);
    const { error: err } = await supabase.from("sasha_knowledge_items").delete().eq("id", id).eq("business_id", selected);
    setBusy(false);
    if (err) setError(err.message); else { setKnowledge(rows => rows.filter(row => row.id !== id)); setMessage("Knowledge item deleted."); }
  }

  if (!supabase) return <main className="tenant-shell"><section className="tenant-card"><h1>Business portal setup required</h1><p>Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the build environment, then rebuild. Never expose a Supabase secret/service-role key in browser code.</p><a href="/">Back to Sasha AI</a></section></main>;

  return <main className="tenant-shell">
    <header className="tenant-header"><div><small>ORBITAL X FUTURE</small><h1>Sasha AI Business Portal</h1></div><a href="/">Back to Sasha AI</a></header>
    {!session ? <section className="tenant-card auth-card">
      <h2>{mode === "signup" ? "Create a business account" : "Sign in"}</h2>
      <p>Create a secure owner login first. After email confirmation, complete the business onboarding form to configure Sasha for your company.</p>
      <form onSubmit={authenticate}>
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" minLength={mode === "signup" ? 12 : 1} autoComplete={mode === "signup" ? "new-password" : "current-password"} required value={password} onChange={e => setPassword(e.target.value)} /></label>
        {mode === "signup" && <label>Confirm password<input type="password" minLength="12" autoComplete="new-password" required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} /></label>}
        <button disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}</button>
      </form>
      <button className="text-button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(""); setMessage(""); }}>{mode === "signup" ? "Already registered? Sign in" : "Need an account? Register"}</button>
    </section> : <>
      <div className="tenant-account"><span>Signed in: {session.user.email}</span><button className="secondary" onClick={() => supabase.auth.signOut()}>Sign out</button></div>
      <div className="tenant-grid">
        <section className="tenant-card">
          <h2>Your businesses</h2>
          {businesses.map(row => <button key={row.id} className={"tenant-business " + (selected === row.id ? "chosen" : "")} onClick={() => { setSelected(row.id); setError(""); setMessage(""); }}>
            <strong>{row.business_name}</strong><small>{row.industry} · {row.status.replaceAll("_", " ")}</small>
          </button>)}
          {!businesses.length && <p>No business accounts yet. Create your first one below.</p>}
          <h3>Register a business workspace</h3><p className="tenant-muted">Complete the required details so Sasha can understand what your business does, where it operates and how customers should reach you.</p>
          <form onSubmit={createBusiness}>
            <label>Business name<input required minLength="2" maxLength="120" value={business.business_name} onChange={e => setBusiness(v => ({ ...v, business_name: e.target.value, business_slug: slugify(e.target.value) }))} /></label>
            <label>Business slug<input required maxLength="80" value={business.business_slug} onChange={e => setBusiness(v => ({ ...v, business_slug: slugify(e.target.value) }))} /></label>
            <label>Industry / business category<input required minLength="2" maxLength="80" value={business.industry} onChange={e => setBusiness(v => ({ ...v, industry: e.target.value }))} placeholder="e.g. Roofing, beauty, restaurant, retail" /></label>
            <label>Owner / authorised contact full name<input required minLength="2" maxLength="120" value={business.owner_contact_name} onChange={e => setBusiness(v => ({ ...v, owner_contact_name: e.target.value }))} /></label>
            <label>Owner contact phone (private)<input maxLength="40" value={business.owner_contact_phone} onChange={e => setBusiness(v => ({ ...v, owner_contact_phone: e.target.value }))} /></label>
            <label>Country<input required maxLength="80" value={business.business_country} onChange={e => setBusiness(v => ({ ...v, business_country: e.target.value }))} placeholder="e.g. Jamaica" /></label>
            <label>City / town<input required maxLength="100" value={business.business_city} onChange={e => setBusiness(v => ({ ...v, business_city: e.target.value }))} /></label>
            <label>Parish / state / region<input maxLength="100" value={business.business_region} onChange={e => setBusiness(v => ({ ...v, business_region: e.target.value }))} /></label>
            <label>Business street address (private; not shown to customers)<input maxLength="300" value={business.business_address_private} onChange={e => setBusiness(v => ({ ...v, business_address_private: e.target.value }))} /></label>
            <label>Time zone<input required maxLength="80" value={business.timezone} onChange={e => setBusiness(v => ({ ...v, timezone: e.target.value }))} placeholder="e.g. America/Jamaica" /></label>
            <label>Business currency<select required value={business.currency_code} onChange={e => setBusiness(v => ({ ...v, currency_code: e.target.value }))}><option value="JMD">JMD — Jamaican Dollar</option><option value="USD">USD — US Dollar</option><option value="CAD">CAD — Canadian Dollar</option><option value="GBP">GBP — Pound Sterling</option><option value="EUR">EUR — Euro</option><option value="AUD">AUD — Australian Dollar</option><option value="AED">AED — UAE Dirham</option><option value="TTD">TTD — Trinidad and Tobago Dollar</option></select></label>
            <label>Preferred customer language<select value={business.preferred_language} onChange={e => setBusiness(v => ({ ...v, preferred_language: e.target.value }))}><option>English</option><option>Jamaican Patois and English</option><option>Spanish</option><option>French</option><option>Portuguese</option></select></label>
            <label>Business description<textarea required maxLength="2000" value={business.business_description} onChange={e => setBusiness(v => ({ ...v, business_description: e.target.value }))} placeholder="What does your business do? Who do you serve? What makes your business different?" /></label>
            <label>Services / products and prices<textarea required maxLength="4000" value={business.services_summary} onChange={e => setBusiness(v => ({ ...v, services_summary: e.target.value }))} placeholder="List services/products, prices or price ranges, and any important conditions. Sasha must not guess missing prices." /></label>
            <label>Opening hours<textarea maxLength="1000" value={business.opening_hours} onChange={e => setBusiness(v => ({ ...v, opening_hours: e.target.value }))} placeholder="e.g. Mon–Fri 9am–5pm; Saturday 10am–2pm; Sunday closed" /></label>
            <label>Service area / delivery area<textarea maxLength="500" value={business.service_area} onChange={e => setBusiness(v => ({ ...v, service_area: e.target.value }))} /></label>
            <label>Common customer questions (optional)<textarea maxLength="4000" value={business.common_questions} onChange={e => setBusiness(v => ({ ...v, common_questions: e.target.value }))} placeholder="Add questions customers often ask and the accurate answers Sasha should use." /></label>
            <label>Customer policies and conditions (optional)<textarea maxLength="4000" value={business.customer_policies} onChange={e => setBusiness(v => ({ ...v, customer_policies: e.target.value }))} placeholder="Refunds, cancellations, deposits, warranties, delivery terms, age restrictions, etc." /></label>
            <label>How customers book, order or request service (optional)<textarea maxLength="3000" value={business.booking_process} onChange={e => setBusiness(v => ({ ...v, booking_process: e.target.value }))} placeholder="Explain the steps and the contact method. Sasha will not claim to complete a booking or payment." /></label>
            <label>Brand voice and communication style (optional)<textarea maxLength="3000" value={business.brand_voice} onChange={e => setBusiness(v => ({ ...v, brand_voice: e.target.value }))} placeholder="How should Sasha sound? Friendly, formal, concise, warm? Words or claims she must avoid?" /></label>
            <label>Pricing, estimates and quote rules (optional)<textarea maxLength="3000" value={business.pricing_rules} onChange={e => setBusiness(v => ({ ...v, pricing_rules: e.target.value }))} placeholder="Which prices are fixed, which require a quote, what affects the final price, and what Sasha must never guess." /></label>
            <label>Customer complaints and issue handling (optional)<textarea maxLength="3000" value={business.customer_complaints} onChange={e => setBusiness(v => ({ ...v, customer_complaints: e.target.value }))} placeholder="How should Sasha respond to complaints, delays, damaged goods or service problems?" /></label>
            <label>Human handoff and escalation rules (optional)<textarea maxLength="3000" value={business.handoff_rules} onChange={e => setBusiness(v => ({ ...v, handoff_rules: e.target.value }))} placeholder="When must Sasha stop and refer the customer to a human? Which public contact method should she give?" /></label>
            <label>Website (optional)<input type="url" placeholder="https://" value={business.website_url} onChange={e => setBusiness(v => ({ ...v, website_url: e.target.value }))} /></label>
            <label>Public email (optional)<input type="email" value={business.public_contact_email} onChange={e => setBusiness(v => ({ ...v, public_contact_email: e.target.value }))} /></label>
            <label>Public phone (optional; visible to customers)<input maxLength="40" value={business.public_contact_phone} onChange={e => setBusiness(v => ({ ...v, public_contact_phone: e.target.value }))} /></label>
            <label>Internal escalation email (private; used for future support workflows)<input type="email" maxLength="254" value={business.internal_escalation_email} onChange={e => setBusiness(v => ({ ...v, internal_escalation_email: e.target.value }))} /></label>
            <div className="tenant-privacy-panel"><strong>Privacy and confidentiality</strong><p>Your workspace is tied to your signed-in account. Database access rules restrict each business owner to their own business records. Your owner contact details, private address and internal escalation email are not sent to the public assistant. Business name, category, location, description, services, hours, service area and public contact details are intended for customers once your assistant is approved and activated. FAQ, policy and booking notes start as private drafts and require separate platform publication. ORBITAL X FUTURE administrators may access account data when necessary for security, support, review or service operation. Do not submit passwords, payment-card data or sensitive personal/customer records.</p>
              <label className="tenant-check"><input type="checkbox" checked={privacyAccepted} onChange={e => setPrivacyAccepted(e.target.checked)} required /> I have read and accept the privacy and data-use notice.</label>
              <details className="tenant-terms"><summary>Read the Sasha AI service terms</summary><ul>
                <li>You confirm you are authorised to register the business and that the details and materials you submit are accurate and that you have permission to use them.</li>
                <li>Your account and business workspace are for your own business. You must keep your password private and notify ORBITAL X FUTURE if you suspect unauthorised access.</li>
                <li>Business profile fields marked for customer use may be displayed by the assistant after platform approval and activation. Knowledge notes remain private drafts until separately reviewed and published.</li>
                <li>Sasha provides information from the approved business profile. She does not independently confirm stock, prices, availability, bookings, payments, refunds or service completion.</li>
                <li>You remain responsible for reviewing business information, policies, legal compliance and customer-facing answers before publication.</li>
                <li>Do not upload payment-card data, passwords, government identity numbers, medical records or confidential customer information.</li>
                <li>Account activation is subject to ORBITAL X FUTURE review. Submission does not guarantee approval, uninterrupted availability or a particular business outcome.</li>
              </ul></details>
              <label className="tenant-check"><input type="checkbox" checked={termsAccepted} onChange={e => setTermsAccepted(e.target.checked)} required /> I confirm I am authorised to register this business, the information is accurate, and I agree to the terms above.</label>
            </div>
            <button disabled={busy || !privacyAccepted || !termsAccepted}>Submit business for review</button>
          </form>
        </section>
        <div>
          {selected && <>
            <section className="tenant-card">
              <h2>{businesses.find(row => row.id === selected)?.business_name || "Business workspace"}</h2>
              <p>Workspace access is enforced by database Row Level Security. Your assistant is permanently linked to this business workspace; it cannot be activated until platform review, commercial verification and knowledge publication are complete.</p><p className="tenant-muted">Owner account: {businesses.find(row => row.id === selected)?.owner_email || session.user.email} · Application: {businesses.find(row => row.id === selected)?.status?.replaceAll("_", " ")} · Payment: {businesses.find(row => row.id === selected)?.payment_status || "not set"}</p>
              <form onSubmit={saveAssistant}>
                <h3>Assistant settings</h3>
                {assistant ? <>
                  <label>Assistant name<input required maxLength="80" value={assistantForm.display_name} onChange={e => setAssistantForm(v => ({ ...v, display_name: e.target.value }))} /></label>
                  <label>Greeting<textarea required maxLength="500" value={assistantForm.greeting} onChange={e => setAssistantForm(v => ({ ...v, greeting: e.target.value }))} /></label>
                  <label>Branding<select value={assistantForm.branding_mode} onChange={e => setAssistantForm(v => ({ ...v, branding_mode: e.target.value }))}><option value="white_label">White label</option><option value="powered_by_orbital">Powered by ORBITAL X FUTURE</option></select></label>
                  <p className="tenant-muted">Assistant slug: {assistant.public_slug} · {assistant.enabled ? "Activated" : "Awaiting platform activation"}</p>{assistant.enabled && <p><a href={"/a/" + assistant.public_slug} target="_blank" rel="noreferrer">Open customer-facing assistant</a></p>}
                  <button disabled={busy}>Save assistant settings</button>
                </> : <><p>Assistant configuration is missing. Create the dedicated assistant record for this business before proceeding.</p><button type="button" disabled={busy} onClick={createMissingAssistant}>Create linked Sasha assistant</button></>}
              </form>
            </section>
            <section className="tenant-card">
              <h2>Business knowledge</h2><p>FAQs, services and policies are saved as private drafts.</p>
              <form onSubmit={addKnowledge}>
                <label>Type<select value={item.item_type} onChange={e => setItem(v => ({ ...v, item_type: e.target.value }))}>{["faq","service","policy","hours","service_area","about","contact","other"].map(type => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
                <label>Title<input required maxLength="160" value={item.title} onChange={e => setItem(v => ({ ...v, title: e.target.value }))} /></label>
                <label>Details<textarea required maxLength="8000" value={item.content} onChange={e => setItem(v => ({ ...v, content: e.target.value }))} /></label>
                <button disabled={busy}>Save knowledge draft</button>
              </form>
              <div className="tenant-knowledge">{knowledge.map(row => <article key={row.id}><div><strong>{row.title}</strong><small>{row.item_type.replaceAll("_", " ")} · {row.is_published ? "Published" : "Draft"}</small><p>{row.content}</p></div><button className="danger" disabled={busy} onClick={() => removeKnowledge(row.id)}>Delete</button></article>)}</div>
            </section>
          </>}
        </div>
      </div>
    </>}
    {error && <div className="tenant-feedback error" role="alert">{error}</div>}
    {message && <div className="tenant-feedback success" role="status">{message}</div>}
    <p className="tenant-foot">Business records are restricted to the signed-in owner by database access policies. Public assistant access is separate and requires platform approval plus explicit publication. Owner contact details, private address and internal escalation email are never included in the public assistant profile. Do not enter passwords, payment-card details or sensitive customer records.</p>
  </main>;
}
