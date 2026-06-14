import type Database from 'better-sqlite3'
// Reference ensures the module is in scope before augmentation
import type {} from '@fastify/secure-session'

export interface DbTeam {
  id: string
  name: string
}

export interface DbUser {
  id: string
  email: string
  password_hash: string
  role: 'member' | 'manager'
  team_id: string
  active: number
}

export interface DbEntry {
  id: string
  user_id: string
  team_id: string
  date: string
  yesterday: string | null
  today: string | null
  blocked: string | null
  created_at: string
}

// Fastify module augmentation
declare module 'fastify' {
  interface FastifyInstance {
    db: Database.Database
  }
  interface FastifyRequest {
    sessionUser: DbUser | null
  }
}

// secure-session key declarations
declare module '@fastify/secure-session' {
  interface SessionData {
    userId: string
  }
}

