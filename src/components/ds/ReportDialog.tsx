import { useState, type FormEvent } from 'react';
import { Dialog } from './Dialog';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

/** The reasons public.reports accepts, in the order a player would look for them. */
export const REPORT_REASONS: { value: string; label: string }[] = [
  { value: 'harassment', label: 'Harassment or personal attacks' },
  { value: 'hate', label: 'Hate or slurs' },
  { value: 'threat', label: 'Threats of violence' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'minor_safety', label: 'Seems unsafe for a young player' },
  { value: 'self_harm', label: 'Self-harm' },
  { value: 'personal_info', label: 'Sharing personal information' },
  { value: 'username', label: 'Offensive username' },
  { value: 'cheating', label: 'Cheating or abuse of the game' },
  { value: 'spam', label: 'Spam' },
  { value: 'verdict', label: 'A problem with the judge’s verdict' },
  { value: 'other', label: 'Something else' },
];

/**
 * Report an opponent from a debate, and optionally block them (Terms section 5).
 * Neither is shown to the other player. Disagreeing with a verdict is a valid
 * reason to write, but the verdict isn't re-judged (Terms section 4).
 */
export function ReportDialog({ open, onClose, debateId, opponentId, opponentName }: {
  open: boolean; onClose: () => void; debateId: string; opponentId: string; opponentName: string;
}) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setReason(''); setDetails(''); setBlock(true); setError(null); };
  const close = () => { if (!busy) { reset(); onClose(); } };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason) { setError('Choose what happened.'); return; }
    setBusy(true);
    setError(null);
    const { error: reportError } = await supabase.rpc('report_player', {
      p_debate_id: debateId, p_reason: reason, p_details: details.trim() || undefined,
    });
    if (reportError) {
      setBusy(false);
      setError(/lot of reports/i.test(reportError.message) ? reportError.message : 'Your report wasn’t sent. Try again in a moment.');
      return;
    }
    if (block) await supabase.rpc('block_player', { p_user_id: opponentId });
    setBusy(false);
    toast({
      title: 'Report sent',
      description: block ? `Thanks. You won’t be matched with ${opponentName} again.` : 'Thanks. We review every report.',
    });
    reset();
    onClose();
  };

  const blockOnly = async () => {
    setBusy(true);
    const { error: blockError } = await supabase.rpc('block_player', { p_user_id: opponentId });
    setBusy(false);
    if (blockError) { setError('That didn’t go through. Try again in a moment.'); return; }
    toast({ title: `${opponentName} is blocked`, description: 'You won’t be matched again. Unblock them from your account page.' });
    reset();
    onClose();
  };

  return (
    <Dialog open={open} onClose={close} labelledBy="report-title" className="report-dlg">
      <h2 id="report-title">Report or block {opponentName}</h2>
      <p>Reports go to us, not to {opponentName}. If someone is in immediate danger, call 911.</p>
      <form className="a-form" noValidate onSubmit={submit}>
        {error && <p className="form-err" role="alert">{error}</p>}
        <label className="field ui" htmlFor="report-reason">
          <span>What happened</span>
          <select id="report-reason" value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose one</option>
            {REPORT_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className="field ui" htmlFor="report-details">
          <span>Details (optional)</span>
          <textarea id="report-details" rows={3} maxLength={1000} value={details} disabled={busy} onChange={(e) => setDetails(e.target.value)} />
        </label>
        <div className="check">
          <input id="report-block" type="checkbox" checked={block} disabled={busy} onChange={(e) => setBlock(e.target.checked)} />
          <label htmlFor="report-block">Also block {opponentName}, so we never match you again</label>
        </div>
        <div className="acts">
          <button className="btn btn-primary" type="submit" aria-busy={busy} disabled={busy}>Send report</button>
          <button className="btn btn-quiet" type="button" disabled={busy} onClick={blockOnly}>Just block</button>
          <button className="btn btn-quiet" type="button" disabled={busy} onClick={close}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}
