import React, { useEffect, useState } from "react";
import { supabase } from "./supabase.js";

const styles = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #080e19; color: #eef5ff; font-family: Arial, sans-serif; }
  .founder-shell { min-height: 100vh; padding: 24px 16px 48px; background: radial-gradient(circle at top, #142844, #080e19 58%); }
  .founder-wrap { width: 100%; max-width: 1100px; margin: auto; }
  .founder-card { background: #101e30; border: 1px solid #294968; border-radius: 16px; padding: 20px; margin: 16px 0; }
  .founder-shell h1,.founder-shell h2,.founder-shell h3 { margin-top: 0; }
  .founder-shell small,.founder-muted { color: #9bb2cc; }
  .founder-shell label { display: block; margin: 12px 0; color: #c9d9eb; font-size: 13px; }
  .founder-shell input,.founder-shell select { width: 100%; padding: 12px; margin-top: 6px; border: 1px solid #355675; border-radius: 9px; background: #0b1727; color: white; font-size: 15px; }
  .founder-shell button,.founder-shell a.action { display: inline-block; border: 1px solid #438dca; border-radius: 9px; padding: 10px 14px; margin: 5px 6px 5px 0; background: #123b61; color: white; cursor: pointer; text-decoration: none; }
  .founder-shell button:disabled { opacity: .45; cursor: not-allowed; }
  .founder-shell button.secondary { background: #26364a; border-color: #50647b; }
  .founder-shell button.danger { background: #542333; border-color: #a84c68; }
  .founder-shell .notice { padding: 12px; border-radius: 9px; background: #152d45; color: #c7e5ff; margin: 12px 0; overflow-wrap: anywhere; }
  .founder-shell .error { background: #421f2a; color: #ffd6df; }
  .founder-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(280px,1fr)); gap: 14px; }
  .founder-row { border-top: 1px solid #29445f; padding: 14px 0; overflow-wrap: anywhere; }
  .founder-row p { color: #b4c7dc; line-height: 1.5; white-space: pre-wrap; }
  .founder-qr { max-width: 230px; background: white; padding: 10px; border-radius: 8px; }
  .founder-top { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; }
  @media(max-width:520px) { .founder-shell { padding: 14px 10px 32px; } .founder-card { padding: 15px; } }
`;

export default function FounderConsole() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [aal, setAal] = useState(null);
  const [factors, setFactors] = useState([]);
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [businesses, setBusinesses] = useState([]);
  const [assistants, setAssistants] = useState([]);
  const [knowledge, setKnowledge] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function refreshAal() {
    const { data, error: err } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (err) throw err;
    setAal(data);
    return data;
  }

  async function refreshConsole() {
    setBusy(true); setError("");
    try {
      const [b, a, k] = await Promise.all([
        supabase.from("sasha_businesses").select("*").order("created_at", { ascending: false }),
        supabase.from("sasha_assistants").select("*").order("created_at", { ascending: false }),
        supabase.from("sasha_knowledge_items").select("*").order("created_at", { ascending: false })
      ]);
      if (b.error) throw b.error;
      if (a.error) throw a.error;
      if (k.error) throw k.error;
      setBusinesses(b.data || []); setAssistants(a.data || []); setKnowledge(k.data || []);
    } catch (err) { setError(err.message || "Founder data could not be loaded."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) {
        try {
          const level = await refreshAal();
          if (alive && level.currentLevel === "aal2") await refreshConsole();
          else if (alive) {
            const { data: factorData } = await supabase.auth.mfa.listFactors();
            if (alive) setFactors([...(factorData?.totp || [])].filter(f => f.status === "verified"));
          }
        } catch (err) { if (alive) setError(err.message); }
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next); setAal(null); setBusinesses([]); setAssistants([]); setKnowledge([]);
      if (!next) { setFactors([]); setQrCode(""); setSecret(""); }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  async function signIn(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (err) throw err;
      setSession(data.session); setPassword("");
      const level = await refreshAal();
      if (level.currentLevel === "aal2") await refreshConsole();
      else {
        const { data: fd, error: fe } = await supabase.auth.mfa.listFactors();
        if (fe) throw fe;
        setFactors((fd?.totp || []).filter(f => f.status === "verified"));
      }
    } catch (err) { setError(err.message || "Sign-in failed."); }
    finally { setBusy(false); }
  }

  async function beginEnrollment() {
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "ORBITAL X FUTURE Founder" });
      if (err) throw err;
      setFactorId(data.id); setQrCode(data.totp.qr_code); setSecret(data.totp.secret);
      setMessage("Scan the QR code with an authenticator app, then enter the current six-digit code.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function verifyFactor(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      let id = factorId;
      if (!id) {
        const { data, error: listError } = await supabase.auth.mfa.listFactors();
        if (listError) throw listError;
        const verified = (data?.totp || []).find(f => f.status === "verified");
        if (!verified) throw new Error("No verified authenticator is available. Start authenticator setup first.");
        id = verified.id;
      }
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: id });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await supabase.auth.mfa.verify({ factorId: id, challengeId: challenge.id, code: code.trim() });
      if (verifyError) throw verifyError;
      setCode(""); setQrCode(""); setSecret(""); setFactorId("");
      const level = await refreshAal();
      if (level.currentLevel !== "aal2") throw new Error("MFA verification did not establish AAL2. Please try again.");
      await refreshConsole();
      setMessage("Founder identity verified with MFA. Console access granted.");
    } catch (err) { setError(err.message || "MFA verification failed."); }
    finally { setBusy(false); }
  }

  async function updateBusiness(id, patch) {
    setBusy(true); setError(""); setMessage("");
    try {
      const { error: err } = await supabase.from("sasha_businesses").update(patch).eq("id", id);
      if (err) throw err;
      await refreshConsole(); setMessage("Business review status updated.");
    } catch (err) { setError(err.message || "Business update failed."); }
    finally { setBusy(false); }
  }

  async function updateAssistant(id, enabled) {
    setBusy(true); setError(""); setMessage("");
    try {
      const { error: err } = await supabase.from("sasha_assistants").update({ enabled }).eq("id", id);
      if (err) throw err;
      await refreshConsole(); setMessage(enabled ? "Assistant activated." : "Assistant deactivated.");
    } catch (err) { setError(err.message || "Assistant update failed."); }
    finally { setBusy(false); }
  }

  async function updateKnowledge(id, is_published) {
    setBusy(true); setError(""); setMessage("");
    try {
      const { error: err } = await supabase.from("sasha_knowledge_items").update({ is_published }).eq("id", id);
      if (err) throw err;
      await refreshConsole(); setMessage(is_published ? "Knowledge published." : "Knowledge unpublished.");
    } catch (err) { setError(err.message || "Knowledge update failed."); }
    finally { setBusy(false); }
  }

  if (!supabase) return <main className="founder-shell"><style>{styles}</style><div className="founder-wrap"><section className="founder-card">Founder portal configuration is missing. Set the public Supabase URL and publishable key in the frontend build environment.</section></div></main>;

  return <main className="founder-shell"><style>{styles}</style><div className="founder-wrap">
    <header className="founder-top"><div><small>ORBITAL X FUTURE · RESTRICTED</small><h1>Sasha AI Founder Console</h1><p className="founder-muted">Business approvals, assistant activation and knowledge publication</p></div><a className="action" href="/">Open Sasha AI</a></header>
    {!session ? <section className="founder-card"><h2>Founder sign in</h2><form onSubmit={signIn}><label>Email<input type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label><label>Password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label><button disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button></form></section> : aal?.currentLevel !== "aal2" ? <section className="founder-card">
      <h2>Verify founder identity</h2><p>Founder access is protected by multi-factor authentication (AAL2). No business records are loaded until this check passes.</p>
      {!factors.length && !qrCode && <button disabled={busy} onClick={beginEnrollment}>Set up authenticator app</button>}
      {qrCode && <><p>Scan this QR code with an authenticator app. Keep the secret private.</p><img className="founder-qr" src={qrCode.startsWith("data:") ? qrCode : "data:image/svg+xml;utf8," + encodeURIComponent(qrCode)} alt="Authenticator setup QR code" /><p><strong>Manual setup key:</strong> {secret}</p></>}
      {factors.length > 0 && <p>A verified authenticator is available. Enter its current code to continue.</p>}
      {(factors.length > 0 || qrCode) && <form onSubmit={verifyFactor}><label>Six-digit authenticator code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={code} onChange={e => setCode(e.target.value)} /></label><button disabled={busy || code.length !== 6}>Verify and open console</button></form>}
      <button className="secondary" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </section> : <>
      <section className="founder-card founder-top"><div><strong>Verified founder session</strong><p className="founder-muted">{session.user.email} · AAL2</p></div><div><button className="secondary" onClick={refreshConsole} disabled={busy}>Refresh records</button><button className="danger" onClick={() => supabase.auth.signOut()}>Sign out</button></div></section>
      <section className="founder-card"><h2>Business applications ({businesses.length})</h2>{!businesses.length && <p className="founder-muted">No business applications found.</p>}
        {businesses.map(b => <article className="founder-row" key={b.id}><div className="founder-top"><div><h3>{b.business_name}</h3><small>{b.industry} · {b.business_city}, {b.business_country} · {b.status}</small></div><strong>{b.currency_code || ""}</strong></div>
          <p>{b.business_description}</p><p><strong>Services:</strong> {b.services_summary}</p><p><strong>Owner:</strong> {b.owner_contact_name || "Not supplied"} · {b.owner_contact_phone || "No private phone"} · {b.internal_escalation_email || "No escalation email"}</p><p><strong>Public contacts:</strong> {b.public_contact_email || "—"} · {b.public_contact_phone || "—"} · {b.website_url || "—"}</p><p><strong>Private address:</strong> {b.business_address_private || "Not supplied"}</p>
          {b.status !== "approved" && <button disabled={busy} onClick={() => updateBusiness(b.id, { status: "approved" })}>Approve business</button>}
        </article>)}
      </section>
      <section className="founder-card"><h2>Assistant activation ({assistants.length})</h2>{assistants.map(a => { const b = businesses.find(row => row.id === a.business_id); return <article className="founder-row" key={a.id}><strong>{a.display_name}</strong><p>{b?.business_name || "Business"} · /a/{a.public_slug}</p><button disabled={busy || !a.enabled && b?.status !== "approved"} onClick={() => updateAssistant(a.id, !a.enabled)}>{a.enabled ? "Deactivate assistant" : "Activate approved assistant"}</button></article>; })}</section>
      <section className="founder-card"><h2>Knowledge review ({knowledge.length})</h2>{knowledge.map(k => <article className="founder-row" key={k.id}><strong>{k.title}</strong><small> · {k.item_type} · {businesses.find(b => b.id === k.business_id)?.business_name || "Business"}</small><p>{k.content}</p><button disabled={busy} onClick={() => updateKnowledge(k.id, !k.is_published)}>{k.is_published ? "Unpublish" : "Publish"}</button></article>)}</section>
    </>}
    {error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice" role="status">{message}</div>}
    <p className="founder-muted">This console uses the signed-in founder session and database row-level security. Approval, activation and publication remain protected by database-side AAL2 checks.</p>
  </div></main>;
}
