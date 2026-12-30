import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { downloadJSON } from '@/utils/files'

type Draft = { id: string, gstin: string, fp: string, financial_year: string, return_type: string, status: string }
type Entity = { id: string, gstin: string, name: string }
type Schedule = { id: string, gstin: string, period: string, return_type: string, financial_year: string,
  is_active: boolean, cron_expression: string, next_run_at: string | null }
type Job = Schedule & { completed_at: string, validation_errors: string, attempt: number, error_message: string }
type History = { schedules: Schedule[], jobs: Job[] }
type Issue = { message: string, field?: string }

export default function Reviews({ drafts }: { drafts: Draft[] }) {
  const [history, setHistory] = useState<History>({ schedules: [], jobs: [] })
  const [entities, setEntities] = useState<Entity[]>([])
  const [selected, setSelected] = useState('')
  const [cron, setCron] = useState('0 9 1 * *')
  const [busy, setBusy] = useState(false)
  const options = drafts.filter(d => d.status === 'draft' && entities.some(e => e.gstin === d.gstin))
    .filter((d, i, all) => all.findIndex(o => o.gstin === d.gstin && o.fp === d.fp &&
      o.financial_year === d.financial_year && o.return_type === d.return_type) === i)
  const draft = options.find(d => d.id === selected) ?? options[0]

  async function refresh() {
    try {
      const [ledger, reviews] = await Promise.all([fetch('/api/compliance/entities'), fetch('/api/reviews')])
      if (!reviews.ok || !ledger.ok) throw new Error()
      setEntities(await ledger.json())
      setHistory(await reviews.json())
    } catch { toast.error('Could not refresh scheduled reviews') }
  }

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 30000)
    return () => clearInterval(timer)
  }, [])

  async function action(path: string, method: 'POST' | 'DELETE', body?: object) {
    setBusy(true)
    try {
      const response = await fetch('/api/reviews' + path, { method,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const result = await response.json()
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Check period and cron expression')
      await refresh()
      toast.success(method === 'DELETE' ? 'Review stopped' : path ? 'Review finished' : 'Review scheduled')
    } catch (error) { toast.error(String(error)) }
    finally { setBusy(false) }
  }

  return <div className="space-y-6" id="review-report">
    <section className="border rounded-xl bg-white p-5 space-y-4 print:hidden">
      <h2 className="text-xl font-semibold">Schedule a draft review</h2>
      <p>Checks the latest local draft for the selected period while GST Pro is running. No submission or payment is made.</p>
      {draft ? <form className="grid gap-3 md:grid-cols-2" onSubmit={event => {
        event.preventDefault()
        action('', 'POST', { entity_id: entities.find(e => e.gstin === draft.gstin)?.id, gstin: draft.gstin,
          period: draft.fp, financial_year: draft.financial_year, return_type: draft.return_type, cron_expression: cron })
      }}>
        <label>Registration and period
          <select value={draft.id} onChange={e => setSelected(e.target.value)} className="w-full block border rounded-lg p-2">
            {options.map(d => <option key={d.id} value={d.id}>{[d.gstin, d.return_type, d.fp, d.financial_year].join(' / ')}</option>)}
          </select>
        </label>
        <label>Five-field cron in Asia/Kolkata<Input value={cron} onChange={e => setCron(e.target.value)} required /></label>
        <Button type="submit" disabled={busy}>Schedule review</Button>
      </form> : <p>Create an entity and a GST draft with the same GSTIN to begin.</p>}
      {history.schedules.filter(s => s.is_active).map(s => <div key={s.id} className="flex flex-wrap gap-3 border-t pt-3">
        <div className="mr-auto">{s.gstin} / {s.return_type} / {s.period} / {s.financial_year}
          <p className="text-sm">Next review {s.next_run_at ? new Date(s.next_run_at).toLocaleString() : 'unavailable'}</p>
        </div>
        <Button disabled={busy} onClick={() => action('/' + s.id + '/run','POST')}>Review now</Button>
        <Button variant="outline" disabled={busy} onClick={() => action('/' + s.id,'DELETE')}>Stop review</Button>
      </div>)}
    </section>
    <section className="border rounded-xl bg-white p-5 space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h2 className="text-xl font-semibold mr-auto">Local review history</h2>
        <Button variant="outline" className="print:hidden" onClick={refresh}>Refresh</Button>
        <Button variant="outline" className="print:hidden" onClick={() => window.print()}>Print / PDF</Button>
        <Button variant="outline" className="print:hidden" onClick={() => downloadJSON(history, 'gst-review-history.json')}>Save history</Button>
      </div>
      <p>Latest 100 reviews across this ledger. Checks are partial. No government confirmation is available.</p>
      {entities.map(e => {
        const count = history.jobs.filter(job => job.gstin === e.gstin).length
        return <p key={e.id}>{e.name} / {e.gstin} / {count} reviews</p>
      })}
      {history.jobs.map(job => {
        const issues: Issue[] = JSON.parse(job.validation_errors || '[]')
        return <article key={job.id} className="border-t pt-3 break-inside-avoid">
          <strong>{job.return_type} / {job.gstin} / {job.period} / {job.financial_year}</strong>
          <p>{job.completed_at} UTC / Attempt {job.attempt} / {issues.length} issues / Unfiled</p>
          {issues.map((issue, index) => <p key={index}>{issue.field} {issue.message}</p>)}
          <Button className="print:hidden" onClick={() => downloadJSON(job,'review-' + job.id + '.json')} variant="link">Save review</Button>
        </article>
      })}
    </section>
  </div>
}
