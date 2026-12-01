import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import "./tenant.css";

const blank = { business_name: "", business_slug: "", industry: "Other", website_url: "", public_contact_email: "", public_contact_phone: "" };
const slugify = value => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

export default function TenantPortal() {
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      .select("id,business_name,business_slug,industry,status,website_url,public_contact_email,public_contact_phone")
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
    const result = mode === "signup"
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) setError(result.error.message);
    else if (mode === "signup" && !result.data.session) setMessage("Check your email to confirm your account, then sign in.");
    else setMessage(mode === "signup" ? "Account created." : "Signed in.");
    setPassword("");
  }

  async function createBusiness(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const name = business.business_name.trim();
    const slug = slugify(business.business_slug || name);
    const { data, error: err } = await supabase.from("sasha_businesses").insert({
      owner_user_id: session.user.id, business_name: name, business_slug: slug,
      industry: business.industry.trim() || "Other", website_url: business.website_url.trim() || null,
      public_contact_email: business.public_contact_email.trim() || null,
      public_contact_phone: business.public_contact_phone.trim() || null
    }).select("id").single();
    if (err) { setBusy(false); setError(err.message); return; }
    const { error: assistantError } = await supabase.from("sasha_assistants").insert({
      business_id: data.id, public_slug: slug + "-sasha", display_name: "Sasha AI",
      greeting: "Hello! I am the virtual assistant for " + name + ". How can I help you today?",
      branding_mode: "white_label", enabled: false
    });
    setBusiness(blank); await refreshBusinesses(); setSelected(data.id); setBusy(false);
    if (assistantError) setError("Business saved, but assistant setup needs attention: " + assistantError.message);
    else setMessage("Business created as pending. ORBITAL X FUTURE approval is required before the assistant can be activated.");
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
      <p>Manage your business profile, assistant settings and business knowledge.</p>
      <form onSubmit={authenticate}>
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" minLength="8" autoComplete={mode === "signup" ? "new-password" : "current-password"} required value={password} onChange={e => setPassword(e.target.value)} /></label>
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
          <h3>Add a business</h3>
          <form onSubmit={createBusiness}>
            <label>Business name<input required minLength="2" maxLength="120" value={business.business_name} onChange={e => setBusiness(v => ({ ...v, business_name: e.target.value, business_slug: v.business_slug || slugify(e.target.value) }))} /></label>
            <label>Business slug<input required maxLength="80" value={business.business_slug} onChange={e => setBusiness(v => ({ ...v, business_slug: slugify(e.target.value) }))} /></label>
            <label>Industry<input maxLength="80" value={business.industry} onChange={e => setBusiness(v => ({ ...v, industry: e.target.value }))} /></label>
            <label>Website (optional)<input type="url" placeholder="https://" value={business.website_url} onChange={e => setBusiness(v => ({ ...v, website_url: e.target.value }))} /></label>
            <label>Public email (optional)<input type="email" value={business.public_contact_email} onChange={e => setBusiness(v => ({ ...v, public_contact_email: e.target.value }))} /></label>
            <label>Public phone (optional)<input value={business.public_contact_phone} onChange={e => setBusiness(v => ({ ...v, public_contact_phone: e.target.value }))} /></label>
            <button disabled={busy}>Create business account</button>
          </form>
        </section>
        <div>
          {selected && <>
            <section className="tenant-card">
              <h2>{businesses.find(row => row.id === selected)?.business_name || "Business workspace"}</h2>
              <p>Workspace access is enforced by database Row Level Security. Pending accounts remain private and cannot activate a public assistant.</p>
              <form onSubmit={saveAssistant}>
                <h3>Assistant settings</h3>
                {assistant ? <>
                  <label>Assistant name<input required maxLength="80" value={assistantForm.display_name} onChange={e => setAssistantForm(v => ({ ...v, display_name: e.target.value }))} /></label>
                  <label>Greeting<textarea required maxLength="500" value={assistantForm.greeting} onChange={e => setAssistantForm(v => ({ ...v, greeting: e.target.value }))} /></label>
                  <label>Branding<select value={assistantForm.branding_mode} onChange={e => setAssistantForm(v => ({ ...v, branding_mode: e.target.value }))}><option value="white_label">White label</option><option value="powered_by_orbital">Powered by ORBITAL X FUTURE</option></select></label>
                  <p className="tenant-muted">Assistant slug: {assistant.public_slug} · {assistant.enabled ? "Activated" : "Not activated"}</p>
                  <button disabled={busy}>Save assistant settings</button>
                </> : <p>Assistant configuration is not available for this business yet.</p>}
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
    <p className="tenant-foot">Business data is scoped by Supabase Auth and Row Level Security. Platform approval controls activation. Do not enter passwords, payment-card details or highly sensitive personal information as business knowledge.</p>
  </main>;
}
