import { useEffect, useState, type FormEvent, type ReactNode } from 'react'

type Identity = { role: 'owner' | 'viewer', username: string, workspace: string }
type Session = { protected: boolean, user: Identity | null }
const key = 'gstpro.local.session'
const send = window.fetch.bind(window)

window.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return send(input, options)
  const headers = new Headers(options?.headers ?? (input instanceof Request ? input.headers : undefined))
  const token = sessionStorage.getItem(key)
  if (token) headers.set('Authorization', 'Bearer ' + token)
  const result = await send(input, { ...options, headers, redirect: 'error' })
  if (result.status === 401 && token && token === sessionStorage.getItem(key)) {
    sessionStorage.removeItem(key)
    location.reload()
  }
  return result
}

export default function Session({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    fetch('/api/session').then(async response => {
      if (!response.ok) throw new Error()
      const state = await response.json()
      if (!state.user) sessionStorage.removeItem(key)
      setSession(state)
    }).catch(() => setMessage('Local server unavailable. Restart GST Pro and reload.'))
  }, [])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    try {
      const response = await fetch('/api/session', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(form)) })
      if (!response.ok) {
        setMessage(response.status === 429 ? 'Try again in one minute.' : 'Check your username and password.')
        return
      }
      sessionStorage.setItem(key, (await response.json()).token)
      location.replace('/dashboard')
    } catch {
      setMessage('Unable to reach the local server.')
    } finally { setBusy(false) }
  }

  if (!session) return <p className="p-12">{message || 'Opening ledger...'}</p>
  if (!session.protected) return children
  if (import.meta.env.VITE_BLINK_PROJECT_ID?.trim()) {
    return <p role="alert">Protected workspaces require a local build. Clear VITE_BLINK_PROJECT_ID and rebuild.</p>
  }
  if (!session.user) return <main className="min-h-screen bg-slate-100 grid place-items-center p-5">
    <form onSubmit={signIn} className="w-full max-w-sm bg-white p-8 rounded-xl shadow space-y-5">
      <h1 className="text-2xl font-semibold">Sign in to GST Pro</h1>
      <label className="block">Username<input name="username" autoComplete="username" required className="mt-1 border rounded-md w-full p-2" /></label>
      <label className="block">Password<input name="password" type="password" autoComplete="current-password" required className="mt-1 border rounded-md w-full p-2" /></label>
      {message && <p role="alert" className="text-red-700">{message}</p>}
      <button disabled={busy} className="bg-blue-700 text-white rounded-md p-3 w-full">Sign in</button>
    </form>
  </main>
  return <>
    <div className="relative z-50 flex items-center justify-end gap-4 text-sm bg-slate-900 text-white px-5 py-2">
      {session.user.username} / {session.user.workspace} / {session.user.role}
      <button className="underline" onClick={async () => {
        try { await fetch('/api/session', { method: 'DELETE' }) }
        finally { sessionStorage.removeItem(key); location.replace('/') }
      }}>Sign out</button>
    </div>
    {children}
  </>
}
