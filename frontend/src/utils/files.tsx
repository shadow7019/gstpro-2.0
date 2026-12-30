import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'

export function downloadJSON(data: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyToClipboard(text: string, label = 'Value') {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(label + ' copied')
  } catch {
    toast.error('Clipboard access denied')
  }
}

export function getStatusBadge(status: string) {
  return <Badge variant={status === 'failed' ? 'destructive' : 'outline'}>{status}</Badge>
}
