import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../api/client'
import { errorMessage, isNotFound } from '../../api/errors'
import { Button, FormAlert } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import { useProject } from '../projects/queries'
import { aiApi, MAX_QUESTION_LENGTH, titleFor, type Conversation } from './aiApi'
import { AnswerView } from './AnswerView'
import { aiKeys, useConversations, useMessages } from './queries'

/** The AI analyst of one project: the user's own conversations, and questions answered from its documents and tasks. */
export function AnalystPage() {
  const org = useCurrentOrg()
  const { projectId = '' } = useParams()
  const project = useProject(org.id, projectId)

  if (project.isPending) {
    return <p role="status" className="py-8 text-center text-sm text-slate-500">Loading project…</p>
  }
  if (project.isError) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-8 text-center">
        <h2 className="text-xl font-semibold">
          {isNotFound(project.error) ? 'Project not found' : 'Could not load the project'}
        </h2>
        {!isNotFound(project.error) && <FormAlert>{errorMessage(project.error)}</FormAlert>}
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          Back to the projects
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          All projects
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{project.data.name} · AI analyst</h2>
        <p className="text-sm text-slate-500">
          Answers come from this project&apos;s documents, tasks, milestones and workload, with their sources. Your
          conversations are visible only to you.
        </p>
      </div>
      <Workspace orgId={org.id} projectId={projectId} />
    </div>
  )
}

function Workspace({ orgId, projectId }: { orgId: string; projectId: string }) {
  const [params, setParams] = useSearchParams()
  const selected = params.get('c')
  const select = (id: string | null) => setParams(id ? { c: id } : {}, { replace: true })

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ConversationList orgId={orgId} projectId={projectId} selected={selected} onSelect={select} />
      <Chat orgId={orgId} projectId={projectId} conversationId={selected} onCreated={select} />
    </div>
  )
}

function ConversationList({ orgId, projectId, selected, onSelect }: {
  orgId: string
  projectId: string
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const conversations = useConversations(orgId, projectId)
  return (
    <aside aria-label="Your conversations" className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-100 p-3">
        <Button variant="secondary" className="w-full" onClick={() => onSelect(null)} disabled={selected === null}>
          New conversation
        </Button>
      </div>
      {conversations.isPending && <p role="status" className="p-3 text-sm text-slate-500">Loading…</p>}
      {conversations.isError && <div className="p-3"><FormAlert>{errorMessage(conversations.error)}</FormAlert></div>}
      {conversations.data && conversations.data.length === 0 && (
        <p className="p-3 text-sm text-slate-500">No conversation yet.</p>
      )}
      {conversations.data && conversations.data.length > 0 && (
        <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
          {conversations.data.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === selected}
              orgId={orgId}
              projectId={projectId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </aside>
  )
}

function ConversationItem({ conversation, active, orgId, projectId, onSelect }: {
  conversation: Conversation
  active: boolean
  orgId: string
  projectId: string
  onSelect: (id: string | null) => void
}) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const remove = useMutation({
    mutationFn: () => aiApi.remove(orgId, projectId, conversation.id),
    onSuccess: () => {
      if (active) {
        onSelect(null)
      }
      return queryClient.invalidateQueries({ queryKey: aiKeys.conversations(orgId, projectId) })
    },
  })

  return (
    <li className={active ? 'bg-indigo-50' : undefined}>
      <div className="flex items-center gap-1 px-3 py-2">
        <button
          type="button"
          onClick={() => onSelect(conversation.id)}
          aria-current={active ? 'true' : undefined}
          className="min-w-0 flex-1 truncate text-left text-sm hover:underline"
        >
          {conversation.title}
        </button>
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="text-xs font-medium text-red-700 hover:underline"
              aria-label={`Confirm deleting ${conversation.title}`}
            >
              Delete
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="text-xs text-slate-500 hover:underline">
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="text-xs text-slate-400 hover:text-red-700"
            aria-label={`Delete ${conversation.title}`}
          >
            ✕
          </button>
        )}
      </div>
      {remove.isError && <p className="px-3 pb-2 text-xs text-red-700">{errorMessage(remove.error)}</p>}
    </li>
  )
}

/** Answers take seconds: say so, and count them, so a slow answer does not look like a frozen page. */
function Thinking() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <p role="status" className="text-sm text-slate-500">
      The analyst is reading the project data… {seconds > 0 && `${seconds} s`}
      {seconds >= 20 && ' (the first question after a pause is slower)'}
    </p>
  )
}

/** The analyst's errors are written for users; 5xx details here are not internal leaks, unlike elsewhere. */
function askProblem(error: unknown): string {
  if (error instanceof ApiError && error.problem?.detail) {
    const wait = error.status === 503 && error.retryAfter ? ` (try again in about ${error.retryAfter} s)` : ''
    return error.problem.detail + wait
  }
  return errorMessage(error)
}

function Chat({ orgId, projectId, conversationId, onCreated }: {
  orgId: string
  projectId: string
  conversationId: string | null
  onCreated: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const messages = useMessages(orgId, projectId, conversationId)
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState<string>()
  const end = useRef<HTMLDivElement>(null)
  // the conversation this panel created for the question being asked: switching to it must not reset the panel
  const created = useRef<string | null>(null)
  const trimmed = question.trim()
  const tooLong = trimmed.length > MAX_QUESTION_LENGTH

  const ask = useMutation({
    mutationFn: async (text: string) => {
      let id = conversationId
      if (id === null) {
        id = (await aiApi.create(orgId, projectId, titleFor(text))).id
        created.current = id
        onCreated(id)
      }
      await aiApi.ask(orgId, projectId, id, text)
      return id
    },
    onMutate: (text) => setAsked(text),
    onSuccess: () => setQuestion(''),
    onSettled: async (id) => {
      // a timeout or an outage is stored as a message too, so refresh in every case
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: aiKeys.conversations(orgId, projectId) }),
        id ? queryClient.invalidateQueries({ queryKey: aiKeys.messages(orgId, projectId, id) }) : undefined,
      ])
      setAsked(undefined)
    },
  })

  const { reset } = ask
  useEffect(() => {
    // another conversation was opened: forget the error and the pending question of the previous one
    if (conversationId !== created.current) {
      reset()
      setAsked(undefined)
    }
  }, [conversationId, reset])

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [messages.data, asked])

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (trimmed.length > 0 && !tooLong && !ask.isPending) {
      ask.mutate(trimmed)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  const thread = messages.data ?? []
  return (
    <section aria-label="Conversation" className="flex min-h-[28rem] flex-col rounded-lg border border-slate-200 bg-white">
      <div className="flex-1 space-y-5 p-5" aria-live="polite">
        {conversationId === null && thread.length === 0 && !asked && (
          <div className="py-10 text-center text-sm text-slate-500">
            <p className="font-medium text-slate-700">Ask about this project</p>
            <p className="mt-1">For example: “What is the budget?” or “Which risks are rated high?”</p>
          </div>
        )}
        {messages.isPending && conversationId !== null && <p role="status" className="text-sm text-slate-500">Loading…</p>}
        {messages.isError && <FormAlert>{errorMessage(messages.error)}</FormAlert>}
        {thread.map((message) =>
          message.role === 'USER' ? (
            <Question key={message.id} text={message.content} />
          ) : (
            <AnswerView key={message.id} message={message} orgId={orgId} projectId={projectId} />
          ),
        )}
        {ask.isPending && asked && (
          <>
            <Question text={asked} />
            <Thinking />
          </>
        )}
        <div ref={end} />
      </div>

      <form onSubmit={submit} className="space-y-2 border-t border-slate-100 p-4">
        {ask.isError && <FormAlert>{askProblem(ask.error)}</FormAlert>}
        <label htmlFor="ai-question" className="sr-only">Your question</label>
        <textarea
          id="ai-question"
          rows={2}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={ask.isPending}
          placeholder="Ask a question about this project…"
          aria-describedby="ai-question-help"
          className="block w-full resize-y rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id="ai-question-help" className={`text-xs ${tooLong ? 'text-red-700' : 'text-slate-500'}`}>
            {tooLong
              ? `${trimmed.length} / ${MAX_QUESTION_LENGTH} characters: please shorten the question.`
              : 'Enter to send, Shift + Enter for a new line.'}
          </p>
          <Button type="submit" disabled={trimmed.length === 0 || tooLong || ask.isPending}>
            {ask.isPending ? 'Asking…' : 'Ask'}
          </Button>
        </div>
      </form>
    </section>
  )
}

function Question({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-accent px-3.5 py-2 text-sm text-white shadow-md shadow-accent/20">{text}</p>
    </div>
  )
}
