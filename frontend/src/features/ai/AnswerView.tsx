import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { saveFile } from '../../api/download'
import { errorMessage } from '../../api/errors'
import { documentApi } from '../documents/documentApi'
import { pageLabel } from '../documents/documentFormat'
import type { Citation, Message, Severity } from './aiApi'

const SEVERITY_CLASSES: Record<Severity, string> = {
  HIGH: 'bg-red-100 text-red-700',
  MEDIUM: 'bg-amber-100 text-amber-800',
  LOW: 'bg-slate-100 text-slate-700',
}

/** One answer of the analyst: the summary first, then what it is based on. */
export function AnswerView({ message, orgId, projectId }: { message: Message; orgId: string; projectId: string }) {
  if (message.status !== 'OK' || !message.answer) {
    return (
      <div role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {message.content}
      </div>
    )
  }
  const { answer, citations, verification } = message
  const byRef = new Map(citations.map((citation) => [citation.ref, citation]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">AI interpretation</span>
        {verification?.hasEvidence ? (
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            Sources checked
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">No source cited</span>
        )}
      </div>

      <p className="whitespace-pre-line text-slate-900">{answer.summary}</p>

      {verification && verification.unverifiedReferences.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
          The AI cited {verification.unverifiedReferences.length === 1 ? 'a source' : 'sources'} it was not given (
          {verification.unverifiedReferences.join(', ')}). {verification.unverifiedReferences.length === 1 ? 'It was' : 'They were'} removed
          from this answer.
        </p>
      )}

      {answer.risks.length > 0 && (
        <Section title="Risks">
          <ul className="space-y-2">
            {answer.risks.map((risk, index) => (
              <li key={index} className="text-sm">
                <span className={`mr-2 rounded px-1.5 py-0.5 text-xs font-medium ${SEVERITY_CLASSES[risk.severity]}`}>
                  {risk.severity.charAt(0) + risk.severity.slice(1).toLowerCase()}
                </span>
                <span className="font-medium">{risk.title}</span>
                <span className="text-slate-600"> · {risk.explanation}</span>
                <Refs refs={risk.evidenceRefs} byRef={byRef} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {answer.evidence.length > 0 && (
        <Section title="Based on">
          <ul className="space-y-1">
            {answer.evidence.map((item, index) => (
              <li key={index} className="text-sm text-slate-700">
                “{item.fact}”
                <Refs refs={[item.ref]} byRef={byRef} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {answer.suggestedActions.length > 0 && (
        <Section title="Suggestions" hint="Ideas for you to decide on. The AI never changes anything itself.">
          <ul className="list-disc space-y-1 pl-5">
            {answer.suggestedActions.map((action, index) => (
              <li key={index} className="text-sm">
                {action.action}
                {action.rationale && <span className="text-slate-500"> · {action.rationale}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {answer.uncertainties.length > 0 && (
        <Section title="What the data doesn't say">
          <ul className="list-disc space-y-1 pl-5">
            {answer.uncertainties.map((text, index) => (
              <li key={index} className="text-sm text-slate-600">{text}</li>
            ))}
          </ul>
        </Section>
      )}

      {citations.length > 0 && (
        <Section title="Sources">
          <ul className="flex flex-wrap gap-2">
            {citations.map((citation) => (
              <li key={citation.ref}>
                {citation.kind === 'DOCUMENT' || citation.kind === undefined ? (
                  <SourceButton citation={citation} orgId={orgId} projectId={projectId} />
                ) : (
                  <ProjectDataSource citation={citation} orgId={orgId} projectId={projectId} />
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h4>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="mt-1">{children}</div>
    </div>
  )
}

/** "[spec.pdf p. 3]" after a fact or risk. */
function Refs({ refs, byRef }: { refs: string[]; byRef: Map<string, Citation> }) {
  const known = refs.map((ref) => byRef.get(ref)).filter((citation) => citation !== undefined)
  if (known.length === 0) {
    return null
  }
  return (
    <span className="ml-1 text-xs text-slate-500">
      {known.map((citation) => `[${sourceLabel(citation)}]`).join(' ')}
    </span>
  )
}

function sourceLabel(citation: Citation): string {
  if (citation.kind !== 'DOCUMENT' && citation.kind !== undefined) {
    return citation.label ? `${citation.ref} ${citation.label}` : citation.ref
  }
  const filename = citation.filename ?? citation.ref
  const pages = pageLabel(citation.pageFrom, citation.pageTo)
  return pages ? `${filename} ${pages}` : filename
}

const PROJECT_PAGE: Record<string, string> = {
  TASK: 'tasks',
  MILESTONE: 'milestones',
  TEAM: 'analytics',
  PROJECT: 'analytics',
  ACTIVITY: 'activity',
}

/** Project data the analyst read: links to the page where it lives, and opens a cited task directly. */
function ProjectDataSource({ citation, orgId, projectId }: { citation: Citation; orgId: string; projectId: string }) {
  const page = PROJECT_PAGE[citation.kind ?? 'TASK'] ?? 'tasks'
  const query = citation.kind === 'TASK' && citation.taskId ? `?task=${encodeURIComponent(citation.taskId)}` : ''
  return (
    <Link
      to={`/orgs/${orgId}/projects/${projectId}/${page}${query}`}
      className="inline-block rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      {citation.label ? `${citation.ref} · ${citation.label}` : citation.ref}
    </Link>
  )
}

/** Opens the cited PDF: it downloads with the user's access, like the Documents page. */
function SourceButton({ citation, orgId, projectId }: { citation: Citation; orgId: string; projectId: string }) {
  const [problem, setProblem] = useState<string>()
  const open = useMutation({
    mutationFn: () => documentApi.download(orgId, projectId, citation.documentId ?? ''),
    onMutate: () => setProblem(undefined),
    onSuccess: (blob) => saveFile(blob, citation.filename ?? `${citation.ref}.pdf`),
    onError: (error) => setProblem(errorMessage(error)),
  })
  return (
    <span>
      <button
        type="button"
        onClick={() => open.mutate()}
        disabled={open.isPending}
        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        aria-label={`Open ${sourceLabel(citation)}`}
      >
        {citation.ref} · {sourceLabel(citation)}
      </button>
      {problem && <span className="ml-2 text-xs text-red-700">{problem}</span>}
    </span>
  )
}
