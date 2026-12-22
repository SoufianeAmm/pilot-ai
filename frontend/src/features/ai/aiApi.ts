import { apiDelete, apiGet, apiPost } from '../../api/client'

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH'
/** OK, or why there is no answer: TIMEOUT, ERROR (AI unavailable), INVALID_OUTPUT. */
export type MessageStatus = 'OK' | 'TIMEOUT' | 'ERROR' | 'INVALID_OUTPUT'

export interface AnalystAnswer {
  summary: string
  risks: { title: string; severity: Severity; explanation: string; evidenceRefs: string[] }[]
  evidence: { ref: string; fact: string }[]
  suggestedActions: { action: string; rationale: string | null; relatedRefs: string[] }[]
  uncertainties: string[]
}

export type CitationKind = 'DOCUMENT' | 'TASK' | 'MILESTONE' | 'TEAM' | 'PROJECT' | 'ACTIVITY'

/**
 * Where a reference points to: a document passage (DOC-1), or project data the analyst read through
 * its tools: a task (ATL-3), a milestone (M-2), the team workload (TEAM), the project overview
 * (PROJECT) or recent activity (ACTIVITY).
 */
export interface Citation {
  ref: string
  /** Absent in answers stored before the analyst had tools: those are documents. */
  kind?: CitationKind
  documentId: string | null
  filename: string | null
  pageFrom: number | null
  pageTo: number | null
  /** Task title or milestone name, for project data. */
  label: string | null
  /** The cited task, so its link can open it. Absent in older answers. */
  taskId?: string | null
}

export interface Verification {
  sourcesProvided: number
  citedRefs: string[]
  /** References the model invented; the server removed them from the answer. */
  unverifiedReferences: string[]
  hasEvidence: boolean
  repaired: boolean
}

export interface Message {
  id: string
  role: 'USER' | 'ASSISTANT'
  content: string
  status: MessageStatus
  answer: AnalystAnswer | null
  citations: Citation[]
  verification: Verification | null
  model: string | null
  createdAt: string
}

export interface Conversation {
  id: string
  projectId: string
  title: string
  createdAt: string
  updatedAt: string
}

/** The backend refuses longer questions (flowpilot.ai.analyst.max-question-length). */
export const MAX_QUESTION_LENGTH = 2000
const MAX_TITLE_LENGTH = 60

function base(orgId: string, projectId: string): string {
  return `/orgs/${orgId}/projects/${projectId}/ai/conversations`
}

/** A conversation is named after its first question, shortened. */
export function titleFor(question: string): string {
  const oneLine = question.replace(/\s+/g, ' ').trim()
  return oneLine.length <= MAX_TITLE_LENGTH ? oneLine : `${oneLine.slice(0, MAX_TITLE_LENGTH - 1)}…`
}

export const aiApi = {
  conversations: (orgId: string, projectId: string, signal?: AbortSignal) =>
    apiGet<Conversation[]>(base(orgId, projectId), signal),

  create: (orgId: string, projectId: string, title: string) =>
    apiPost<Conversation>(base(orgId, projectId), { title }),

  messages: (orgId: string, projectId: string, conversationId: string, signal?: AbortSignal) =>
    apiGet<Message[]>(`${base(orgId, projectId)}/${conversationId}/messages`, signal),

  ask: (orgId: string, projectId: string, conversationId: string, question: string) =>
    apiPost<Message>(`${base(orgId, projectId)}/${conversationId}/messages`, { question }),

  remove: (orgId: string, projectId: string, conversationId: string) =>
    apiDelete(`${base(orgId, projectId)}/${conversationId}`),
}
