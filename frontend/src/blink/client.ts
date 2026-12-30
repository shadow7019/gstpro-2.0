import { createClient } from '@blinkdotnew/sdk'
import { localClient } from './local'

const projectId = import.meta.env.VITE_BLINK_PROJECT_ID?.trim()
export const localMode = !projectId
export const blink = projectId ? createClient({ projectId, authRequired: true }) : localClient
export default blink
