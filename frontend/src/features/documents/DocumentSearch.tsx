import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/errors'
import { Button, FormAlert, TextField } from '../../components/form'
import { documentApi, MAX_QUESTION_LENGTH } from './documentApi'
import { pageLabel } from './documentFormat'

/** Asks a question over the project's documents and shows the passages found, with their source. */
export function DocumentSearch({ orgId, projectId }: { orgId: string; projectId: string }) {
  const [question, setQuestion] = useState('')
  const trimmed = question.trim()

  const search = useMutation({
    mutationFn: (text: string) => documentApi.search(orgId, projectId, text),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (trimmed.length > 0 && trimmed.length <= MAX_QUESTION_LENGTH) {
      search.mutate(trimmed)
    }
  }

  return (
    <section aria-labelledby="search-heading" className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id="search-heading" className="font-semibold">Search the documents</h2>
      <p className="mt-1 text-sm text-slate-600">
        Ask a question in your own words. Only documents that are ready are searched.
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
        <TextField
          label="Your question"
          className="min-w-64 flex-1"
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button type="submit" disabled={trimmed.length === 0 || search.isPending}>
          {search.isPending ? 'Searching…' : 'Search'}
        </Button>
      </form>

      {search.isError && <div className="mt-4"><FormAlert>{errorMessage(search.error)}</FormAlert></div>}

      {search.data && search.data.results.length === 0 && (
        <p role="status" className="mt-4 text-sm text-slate-600">No matching passage was found.</p>
      )}
      {search.data && search.data.results.length > 0 && (
        <ol aria-label="Passages found" className="mt-4 space-y-3">
          {search.data.results.map((passage) => {
            const pages = pageLabel(passage.citation.pageFrom, passage.citation.pageTo)
            return (
              <li key={passage.chunkId} className="rounded-md border border-slate-200 p-3">
                <p className="text-xs font-medium text-slate-500">
                  {passage.citation.filename}
                  {pages && ` · ${pages}`}
                  {' · '}
                  {Math.round(passage.score * 100)}% match
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-800">{passage.content}</p>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
