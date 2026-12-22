import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import { errorMessage } from '../../api/errors'
import { Button, FormAlert } from '../../components/form'
import { aiApi, type Message } from './aiApi'
import { AnswerView } from './AnswerView'
import { aiKeys } from './queries'

export const RISK_QUESTION =
  'Explain the main risks of this project this week: what is late, blocked or overloaded, why it matters, and what to do first.'

/**
 * The AI's reading of the calculated figures, next to them (backlog F5). It asks the analyst a fixed
 * question in a new conversation of the user's own, so the answer keeps its verified sources and can
 * be continued in the AI analyst. The figures themselves are never written by the AI.
 */
export function RiskExplanationPanel({ orgId, projectId }: { orgId: string; projectId: string }) {
  const queryClient = useQueryClient()
  const [result, setResult] = useState<{ conversationId: string; message: Message }>()
  const explain = useMutation({
    mutationFn: async () => {
      const conversation = await aiApi.create(orgId, projectId, 'Risk explanation')
      const message = await aiApi.ask(orgId, projectId, conversation.id, RISK_QUESTION)
      return { conversationId: conversation.id, message }
    },
    onSuccess: (answered) => setResult(answered),
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiKeys.conversations(orgId, projectId) }),
  })

  return (
    <section aria-labelledby="panel-ai-risk" className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="panel-ai-risk" className="font-semibold">AI risk explanation</h2>
          <p className="text-sm text-slate-500">
            Written by the AI from the project's tasks, milestones, workload and documents. Check its sources.
          </p>
        </div>
        <Button type="button" onClick={() => explain.mutate()} disabled={explain.isPending}>
          {result ? 'Explain again' : 'Explain the risks'}
        </Button>
      </div>
      <div className="mt-3 space-y-3">
        {explain.isPending && <Waiting />}
        {explain.isError && <FormAlert>{problem(explain.error)}</FormAlert>}
        {result && !explain.isPending && (
          <>
            <AnswerView message={result.message} orgId={orgId} projectId={projectId} />
            <Link
              to={`/orgs/${orgId}/projects/${projectId}/ai?c=${result.conversationId}`}
              className="text-sm font-medium text-indigo-600 hover:underline"
            >
              Ask a follow-up in the AI analyst
            </Link>
          </>
        )}
      </div>
    </section>
  )
}

function Waiting() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <p role="status" className="text-sm text-slate-500">
      The analyst is reading the project data… {seconds > 0 && `${seconds} s`}
      {seconds >= 20 && ' (a broad question takes up to a minute or two)'}
    </p>
  )
}

/** The analyst's errors are written for users (busy, timeout, quota). */
function problem(error: unknown): string {
  if (error instanceof ApiError && error.problem?.detail) {
    const wait = error.status === 503 && error.retryAfter ? ` (try again in about ${error.retryAfter} s)` : ''
    return error.problem.detail + wait
  }
  return errorMessage(error)
}
