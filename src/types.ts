// Reference @fastify/secure-session so TypeScript can find the module for augmentation
import type {} from '@fastify/secure-session'

declare module '@fastify/secure-session' {
  interface SessionData {
    user: {
      id: number
      email: string
      role: string
      team_id: number | null
    }
  }
}
