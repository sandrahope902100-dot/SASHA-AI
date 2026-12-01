import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase.js";

const blankOps = {
  status: "pending", package_name: "", package_price: "", package_currency: "USD",
  billing_cycle: "monthly", payment_status: "not_set", payment_reference: "",
  payment_verified_at: "", review_notes: "", admin_notes: ""
};

const fmt = value => value ? new Date(value).toLocaleString() : "Not recorded";
const textValue = value => value === null || value === undefined || value === "" ? "Not supplied" : String(value);
const draftFromRow = row => ({
  status: row.status || "pending",
  package_name: row.package_name || "",
  package_price: row.package_price == null ? "" : String(row.package_price),
  package_currency: row.package_currency || row.currency_code || "USD",
  billing_cycle: row.billing_cycle || "monthly",
  payment_status: row.payment_status || "not_set",
  payment_reference: row.payment_reference || "",
  payment_verified_at: row.payment_verified_at ? new Date(row.payment_verified_at).toISOString().slice(0, 10) : "",
  review_notes: row.review_notes || "",
  admin_notes: row.admin_notes || ""
});

export default function FounderOperations() {
  const [businesses, setBusinesses] = useState([]);
  const [assistants, setAssistants] = useState([]);
  const [knowledge, setKnowledge] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [draft, setDraft] = useState(blankOps);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selected = businesses.find(row => row.id === selectedId) || null;
  const assistant = assistants.find(row => row.business_id === selectedId) || null;
  const selectedKnowledge = knowledge.filter(row => row.business_id === selectedId);

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const [b, a, k] = await Promise.all([
        supabase.from("sasha_businesses").select("*").order("created_at", { ascending: false }),
        supabase.from("sasha_assistants").select("*").order("created_at", { ascending: false }),
        supabase.from("sasha_knowledge_items").select("*").order("created_at", { ascending: false })
      ]);
      if (b.error) throw b.error;
      if (a.error) throw a.error;
      if (k.error) throw k.error;
      setBusinesses(b.data || []);
      setAssistants(a.data || []);
      setKnowledge(k.data || []);
      const activeRow = (b.data || []).find(row => row.id === selectedId) || (b.data || [])[0] || null;
      if (activeRow) {
        setSelectedId(activeRow.id);
        setDraft(draftFromRow(activeRow));
      } else {
        setSelectedId("");
        setDraft(blankOps);
      }
    } catch (e) {
      setError(e.message || "Customer records could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { refresh(); }, []);

  function selectBusiness(row) {
    setSelectedId(row.id);
    setDraft(draftFromRow(row));
    setNotice("");
    setError("");
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return businesses.filter(row => {
      const fields = [row.business_name, row.owner_email, row.owner_contact_name, row.industry, row.business_city, row.business_country];
      return (!term || fields.some(value => String(value || "").toLowerCase().includes(term))) &&
        (filter === "all" || row.status === filter);
    });
  }, [businesses, search, filter]);

  const checks = selected ? [
    ["Owner email captured", Boolean(selected.owner_email)],
    ["Business location complete", Boolean(selected.business_country && selected.business_city && selected.timezone)],
    ["Business description and services supplied", Boolean(selected.business_description && selected.services_summary)],
    ["Privacy and terms accepted", Boolean(selected.privacy_notice_accepted_at && selected.terms_accepted_at)],
    ["Application approved", selected.status === "approved"],
    ["Payment verified or waived", ["paid", "waived"].includes(selected.payment_status)],
    ["At least one knowledge item published", selectedKnowledge.some(row => row.is_published)],
    ["Dedicated assistant record exists", Boolean(assistant)]
  ] : [];
  const canActivate = Boolean(selected && assistant && checks.every(([, ok]) => ok));

  async function saveOperations(event) {
    event.preventDefault();
    if (!selected) return;
    if (draft.status === "rejected" && !draft.review_notes.trim()) {
      setError("A rejection reason is required."); return;
    }
    if (draft.payment_status === "paid" &&
      (!draft.package_name.trim() || draft.package_price === "" || !draft.package_currency || !draft.billing_cycle || !draft.payment_verified_at)) {
      setError("For a paid account, enter the agreed package, price, currency, billing cycle and payment verification date."); return;
    }
    const price = draft.package_price === "" ? null : Number(draft.package_price);
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      setError("Enter a valid package price."); return;
    }
    setBusy(true); setError(""); setNotice("");
    const patch = {
      status: draft.status,
      package_name: draft.package_name.trim() || null,
      package_price: price,
      package_currency: draft.package_currency || null,
      billing_cycle: draft.billing_cycle || null,
      payment_status: draft.payment_status,
      payment_reference: draft.payment_reference.trim() || null,
      payment_verified_at: draft.payment_verified_at ? new Date(draft.payment_verified_at + "T12:00:00").toISOString() : null,
      review_notes: draft.review_notes.trim() || null,
      admin_notes: draft.admin_notes.trim() || null
    };
    const { error: err } = await supabase.from("sasha_businesses").update(patch).eq("id", selected.id);
    if (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    await refresh();
    setNotice("Customer, review and commercial records saved.");
    setBusy(false);
  }

  async function toggleAssistant(row) {
    if (!row.enabled && !canActivate) {
      setError("Activation is blocked. Complete every item in the readiness checklist first.");
      return;
    }
    setBusy(true); setError(""); setNotice("");
    const { error: err } = await supabase.from("sasha_assistants").update({ enabled: !row.enabled }).eq("id", row.id);
    if (err) setError(err.message);
    else setNotice(row.enabled ? "Assistant deactivated." : "Assistant activated and linked to this customer.");
    await refresh();
    setBusy(false);
  }

  async function toggleKnowledge(row) {
    setBusy(true); setError(""); setNotice("");
    const { error: err } = await supabase.from("sasha_knowledge_items").update({ is_published: !row.is_published }).eq("id", row.id);
    if (err) setError(err.message);
    else setNotice(row.is_published ? "Knowledge unpublished; it will no longer be used in public answers." : "Knowledge published to this business assistant.");
    await refresh();
    setBusy(false);
  }

  function Field({ label, value }) {
    return <p><strong>{label}:</strong><br />{textValue(value)}</p>;
  }

  return <div className="founder-operations">
    <section className="founder-card">
      <div className="founder-top"><div><h2>Customer accounts ({businesses.length})</h2><small>{businesses.filter(row => row.status === "pending").length} pending review · {assistants.filter(row => row.enabled).length} active assistants</small></div><button className="secondary" onClick={refresh} disabled={busy}>Refresh records</button></div>
      <div className="founder-toolbar">
        <input aria-label="Search customers" placeholder="Search business, owner, email or location" value={search} onChange={e => setSearch(e.target.value)} />
        <select aria-label="Filter by application status" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">All statuses</option><option value="pending">Pending</option><option value="changes_requested">Changes requested</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option><option value="closed">Closed</option>
        </select>
      </div>
      <div className="founder-grid">
        {filtered.map(row => <button type="button" key={row.id} className={"founder-business " + (selectedId === row.id ? "active" : "")} onClick={() => selectBusiness(row)}>
          <div className="founder-top"><strong>{row.business_name}</strong><span className="founder-status">{row.status?.replaceAll("_", " ")}</span></div>
          <small>{row.industry} · {row.business_city || "City missing"}, {row.business_country || "Country missing"}</small>
          <p>{row.owner_email || "Owner email unavailable"} · Payment: {row.payment_status || "not set"}</p>
        </button>)}
      </div>
      {!filtered.length && <p className="founder-muted">No customer accounts match those filters.</p>}
    </section>

    {selected && <>
      <section className="founder-card">
        <div className="founder-top"><div><h2>{selected.business_name}</h2><small>Customer detail record · registered {fmt(selected.created_at)}</small></div><span className="founder-status">{selected.status?.replaceAll("_", " ")}</span></div>
        <h3>Account and authorised contact</h3>
        <div className="founder-fields">
          <Field label="Verified owner account email" value={selected.owner_email} />
          <Field label="Owner account ID" value={selected.owner_user_id} />
          <Field label="Authorised contact name" value={selected.owner_contact_name} />
          <Field label="Private owner phone" value={selected.owner_contact_phone} />
          <Field label="Private escalation email" value={selected.internal_escalation_email} />
          <Field label="Privacy accepted" value={fmt(selected.privacy_notice_accepted_at)} />
          <Field label="Terms accepted" value={fmt(selected.terms_accepted_at)} />
          <Field label="Consent version" value={selected.consent_version} />
        </div>
        <h3>Complete business profile</h3>
        <div className="founder-fields">
          <Field label="Business name and slug" value={selected.business_name + " · " + selected.business_slug} />
          <Field label="Industry" value={selected.industry} />
          <Field label="Business address (private)" value={selected.business_address_private} />
          <Field label="City / region / country" value={[selected.business_city, selected.business_region, selected.business_country].filter(Boolean).join(", ")} />
          <Field label="Time zone" value={selected.timezone} />
          <Field label="Business currency" value={selected.currency_code} />
          <Field label="Preferred language" value={selected.preferred_language} />
          <Field label="Opening hours" value={selected.opening_hours} />
          <Field label="Service / delivery area" value={selected.service_area} />
          <Field label="Website" value={selected.website_url} />
          <Field label="Public email" value={selected.public_contact_email} />
          <Field label="Public phone" value={selected.public_contact_phone} />
          <Field label="Business description" value={selected.business_description} />
          <Field label="Services, products and prices" value={selected.services_summary} />
        </div>
        <p className="founder-muted">Last updated {fmt(selected.updated_at)} · Last review {fmt(selected.reviewed_at)}</p>
      </section>

      <section className="founder-card">
        <h2>Review, package and payment controls</h2>
        <form onSubmit={saveOperations}>
          <div className="founder-fields">
            <label>Application status<select value={draft.status} onChange={e => setDraft(v => ({...v,status:e.target.value}))}><option value="pending">Pending</option><option value="changes_requested">Changes requested</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="suspended">Suspended</option><option value="closed">Closed</option></select></label>
            <label>Agreed package<input maxLength="100" value={draft.package_name} onChange={e => setDraft(v => ({...v,package_name:e.target.value}))} placeholder="Package name" /></label>
            <label>Agreed price<input type="number" min="0" step="0.01" value={draft.package_price} onChange={e => setDraft(v => ({...v,package_price:e.target.value}))} placeholder="0.00" /></label>
            <label>Billing currency<select value={draft.package_currency} onChange={e => setDraft(v => ({...v,package_currency:e.target.value}))}>{["JMD","USD","CAD","GBP","EUR","AUD","AED","TTD"].map(code => <option key={code} value={code}>{code}</option>)}</select></label>
            <label>Billing cycle<select value={draft.billing_cycle} onChange={e => setDraft(v => ({...v,billing_cycle:e.target.value}))}><option value="one_time">One time</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option></select></label>
            <label>Payment status<select value={draft.payment_status} onChange={e => setDraft(v => ({...v,payment_status:e.target.value}))}><option value="not_set">Not set</option><option value="pending">Pending</option><option value="paid">Paid — manually verified</option><option value="overdue">Overdue</option><option value="waived">Waived / approved pilot</option><option value="failed">Failed</option><option value="refunded">Refunded</option></select></label>
            <label>Payment verification date<input type="date" value={draft.payment_verified_at} onChange={e => setDraft(v => ({...v,payment_verified_at:e.target.value}))} /></label>
            <label>Payment reference<input maxLength="160" value={draft.payment_reference} onChange={e => setDraft(v => ({...v,payment_reference:e.target.value}))} placeholder="Transaction reference" /></label>
          </div>
          <label>Internal application review note<textarea maxLength="2000" value={draft.review_notes} onChange={e => setDraft(v => ({...v,review_notes:e.target.value}))} placeholder="Reason for changes requested, approval or rejection. This note is not shown to public visitors." /></label>
          <label>Private founder notes<textarea maxLength="4000" value={draft.admin_notes} onChange={e => setDraft(v => ({...v,admin_notes:e.target.value}))} placeholder="Internal account notes, follow-up and setup requirements." /></label>
          <button disabled={busy}>Save review and commercial details</button>
        </form>
        <p className="founder-muted">Payment status is manually maintained here. This does not charge a customer or independently verify a transaction.</p>
      </section>

      <section className="founder-card">
        <h2>Assistant configuration and activation</h2>
        {assistant ? <>
          <div className="founder-fields">
            <Field label="Assistant display name" value={assistant.display_name} />
            <Field label="Unique assistant slug" value={assistant.public_slug} />
            <Field label="Customer URL" value={window.location.origin + "/a/" + assistant.public_slug} />
            <Field label="Greeting" value={assistant.greeting} />
            <Field label="Branding mode" value={assistant.branding_mode} />
            <Field label="Current status" value={assistant.enabled ? "Active" : "Inactive"} />
          </div>
          <div className="founder-checklist">{checks.map(([label, ok]) => <div key={label} className={"founder-check " + (ok ? "ok" : "")}>{ok ? "✓" : "○"} {label}</div>)}</div>
          <button disabled={busy || (!assistant.enabled && !canActivate)} onClick={() => toggleAssistant(assistant)}>{assistant.enabled ? "Deactivate assistant" : "Activate customer assistant"}</button>
          {!canActivate && !assistant.enabled && <p className="founder-muted">Activation remains locked until every checklist item passes. The database independently enforces this gate.</p>}
          {assistant.enabled && <p><a href={"/a/" + assistant.public_slug} target="_blank" rel="noreferrer">Open live customer assistant</a></p>}
        </> : <p className="founder-muted">No dedicated assistant record exists for this business. Customer onboarding or the recovery action must create it before activation.</p>}
      </section>

      <section className="founder-card">
        <h2>Business knowledge review ({selectedKnowledge.length})</h2>
        {selectedKnowledge.map(row => <article className="founder-row" key={row.id}>
          <div className="founder-top"><strong>{row.title}</strong><span className="founder-status">{row.is_published ? "Published" : "Private draft"}</span></div>
          <small>{row.item_type?.replaceAll("_", " ")}</small>
          <p>{row.content}</p>
          <button disabled={busy} onClick={() => toggleKnowledge(row)}>{row.is_published ? "Unpublish knowledge" : "Approve and publish"}</button>
        </article>)}
        {!selectedKnowledge.length && <p className="founder-muted">No FAQ, service, policy or instruction records have been submitted for this business.</p>}
      </section>
    </>}
    {error && <div className="notice error" role="alert">{error}</div>}
    {notice && <div className="notice" role="status">{notice}</div>}
  </div>;
}
