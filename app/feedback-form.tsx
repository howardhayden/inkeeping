import { useState } from "react";
import { version } from "../package.json";
import { diagnostics, draftFeedback, roles, type DiagnosticsInput } from "./feedback";
import { InlineInput, InlineText } from "./inline-value";
import { focusWhenScrollable } from "./keyboard";

export function FeedbackForm(props: Omit<DiagnosticsInput, "appVersion">) {
  const [role, setRole] = useState("");
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [note, setNote] = useState("");
  const [include, setInclude] = useState(true);
  const [message, setMessage] = useState("");
  const preview = include ? JSON.stringify(diagnostics({ ...props, appVersion: version }, navigator.userAgent), null, 2) : "";
  const draft = draftFeedback(role, institution, name, note, preview);
  return <form className="feedback-form" autoComplete="off" spellCheck={false} onSubmit={e => e.preventDefault()}>
    <p>Describe the steps using made-up examples. Leave out patron details, records, passwords and vulnerability reports.</p>
    <div className="property-group">
      <label className="property-row"><span>Role <small>(required)</small></span>
        <select required value={role} onChange={e => setRole(e.target.value)}>
          <option value="">Choose a role…</option>{roles.map(r => <option key={r}>{r}</option>)}
        </select>
      </label>
      <label className="property-row"><span>Institution <small>(optional)</small></span>
        <InlineInput maxLength={120} spellCheck={false} value={institution} onValue={setInstitution} placeholder="Add an institution…" />
      </label>
      <label className="property-row"><span>Name <small>(optional)</small></span>
        <InlineInput maxLength={100} spellCheck={false} value={name} onValue={setName} placeholder="Add your name…" />
      </label>
      <label className="property-row"><span>Note</span>
        <InlineText rows={3} maxLength={1500} spellCheck={false} value={note} onValue={setNote} placeholder="Describe what happened…" />
      </label>
    </div>
    <label className="team-check"><input type="checkbox" checked={include} onChange={e => setInclude(e.target.checked)} /> Include diagnostics</label>
    {include ? <>
      <p>Aggregate counts, timing and app settings only. No record contents. The last parse can be larger than the open workspace.</p>
      <pre role="region" aria-label="Diagnostics preview" ref={focusWhenScrollable}>{preview}</pre>
    </> : <p>No diagnostics will be attached.</p>}
    <p>GitHub receives the draft when you open it. Submitted issues are public. For email, choose a recipient in your mail app.</p>
    <div className="team-actions">
      <button type="button" disabled={!role} onClick={() => window.open(draft.issue, "_blank", "noopener,noreferrer")}>Open pre-filled GitHub issue</button>
      <button type="button" className="secondary-button" disabled={!role} onClick={() => { location.href = draft.email; }}>Open in email client</button>
      <button type="button" className="secondary-button" disabled={!role} onClick={async () => {
        try { await navigator.clipboard.writeText(draft.body); setMessage("Copied the draft to your clipboard."); }
        catch { setMessage("Clipboard access failed. Select the draft below to copy it."); }
      }}>{include ? "Copy diagnostic bundle" : "Copy feedback"}</button>
    </div>
    <p role="status">{message}</p>
    {message.startsWith("Clipboard") && <label className="property-row"><span>Draft</span>
      <textarea aria-label="Draft" readOnly rows={6} value={draft.body} onFocus={e => e.currentTarget.select()} />
    </label>}
  </form>;
}
