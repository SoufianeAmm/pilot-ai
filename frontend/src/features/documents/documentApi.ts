import { apiDelete, apiGet, apiGetBlob, apiPost } from '../../api/client'
import type { Page } from '../orgs/orgApi'

export type DocumentStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED'

export interface DocumentItem {
  id: string
  projectId: string
  filename: string
  sizeBytes: number
  status: DocumentStatus
  errorMessage: string | null
  pageCount: number | null
  uploadedBy: string
  createdAt: string
}

export interface Passage {
  chunkId: string
  citation: { documentId: string; filename: string; pageFrom: number | null; pageTo: number | null }
  content: string
  /** Similarity between the question and the passage, from 0 to 1. */
  score: number
}

export interface KnowledgeAnswer {
  question: string
  results: Passage[]
}

export const DOCUMENTS_PAGE_SIZE = 20
/** The backend refuses larger files; checking here saves a useless upload. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
export const MAX_QUESTION_LENGTH = 1000

function base(orgId: string, projectId: string): string {
  return `/orgs/${orgId}/projects/${projectId}`
}

export const documentApi = {
  list: (orgId: string, projectId: string, page: number, signal?: AbortSignal) =>
    apiGet<Page<DocumentItem>>(`${base(orgId, projectId)}/documents?page=${page}&size=${DOCUMENTS_PAGE_SIZE}`, signal),

  upload: (orgId: string, projectId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return apiPost<DocumentItem>(`${base(orgId, projectId)}/documents`, form)
  },

  remove: (orgId: string, projectId: string, documentId: string) =>
    apiDelete(`${base(orgId, projectId)}/documents/${documentId}`),

  download: (orgId: string, projectId: string, documentId: string) =>
    apiGetBlob(`${base(orgId, projectId)}/documents/${documentId}/content`),

  search: (orgId: string, projectId: string, question: string, limit = 5) =>
    apiPost<KnowledgeAnswer>(`${base(orgId, projectId)}/knowledge/query`, { question, limit }),
}
