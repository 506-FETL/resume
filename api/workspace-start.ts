/// <reference types="node" />

import defaults from '../build/experience-file-view-config.json' with { type: 'json' }
import { workspaceStart } from '../server/workspace-start/handler.js'

export function POST(request: Request) {
  return workspaceStart(request, {
    VITE_SUPABASE_URL:
      process.env.VITE_SUPABASE_URL ?? defaults.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY:
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
      defaults.VITE_SUPABASE_PUBLISHABLE_KEY,
  })
}
