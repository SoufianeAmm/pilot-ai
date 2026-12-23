import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage, isConflict } from '../../api/errors'
import { Button, FormAlert, TextField } from '../../components/form'
import { projectApi, type CreateProjectInput } from './projectApi'
import { projectKeys } from './queries'

/** Same rule as the backend: a letter, then letters or digits, 2 to 10 characters in total. */
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9]{1,9}$/
const NAME_MAX = 120
const DESCRIPTION_MAX = 2000

type Field = 'name' | 'key' | 'targetDate'

/** A key suggested from the name: the first letters of its words, or its first letters. "Atlas Mobile App" → "AMA". */
function suggestKey(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  const letters = words.filter((word) => /^[A-Z]/.test(word))
  if (letters.length === 0) return ''
  const initials = letters.map((word) => word[0]).join('')
  const key = initials.length >= 2 ? initials : letters[0].slice(0, 3)
  return key.slice(0, 10)
}

/** Creates a project in the organization, then opens its tasks. */
export function NewProjectForm({ orgId, onCancel }: { orgId: string; onCancel: () => void }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [keyEdited, setKeyEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})

  const create = useMutation({
    mutationFn: (input: CreateProjectInput) => projectApi.create(orgId, input),
    onSuccess: async (project) => {
      queryClient.setQueryData(projectKeys.detail(orgId, project.id), project)
      await queryClient.invalidateQueries({ queryKey: projectKeys.all(orgId) })
      navigate(`${project.id}/tasks`)
    },
    onError: (error) => {
      if (isConflict(error)) setErrors({ key: errorMessage(error) })
    },
  })

  function validate(): Partial<Record<Field, string>> {
    const found: Partial<Record<Field, string>> = {}
    const trimmed = name.trim()
    if (!trimmed) found.name = 'Enter a name for the project.'
    else if (trimmed.length > NAME_MAX) found.name = `Use at most ${NAME_MAX} characters.`
    if (!key) found.key = 'Enter a short key, like ATL.'
    else if (!KEY_PATTERN.test(key)) found.key = 'Start with a letter, then letters or digits only (2–10 characters).'
    if (startDate && targetDate && targetDate < startDate) found.targetDate = 'The target date cannot be before the start date.'
    return found
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return
    create.mutate({
      name: name.trim(),
      key,
      description: description.trim() || undefined,
      startDate: startDate || undefined,
      targetDate: targetDate || undefined,
    })
  }

  const clear = (field: Field) => setErrors((current) => ({ ...current, [field]: undefined }))

  return (
    <form onSubmit={handleSubmit} noValidate aria-labelledby="new-project-heading"
      className="space-y-4 border-b border-slate-100 bg-indigo-50/40 px-5 py-5">
      <h3 id="new-project-heading" className="font-semibold">New project</h3>
      {create.isError && !isConflict(create.error) && <FormAlert>{errorMessage(create.error)}</FormAlert>}
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <TextField
          label="Name"
          placeholder="Atlas Mobile App"
          value={name}
          autoFocus
          onChange={(event) => {
            setName(event.target.value)
            if (!keyEdited) setKey(suggestKey(event.target.value))
            clear('name')
          }}
          error={errors.name}
        />
        <TextField
          label="Key"
          placeholder="AMA"
          value={key}
          maxLength={10}
          onChange={(event) => {
            setKey(event.target.value.toUpperCase().replace(/\s/g, ''))
            setKeyEdited(true)
            clear('key')
          }}
          error={errors.key}
          hint="Starts task numbers, like AMA-1. It cannot be changed later."
        />
      </div>
      <div>
        <label htmlFor="new-project-description" className="block text-sm font-medium text-slate-700">
          Description <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <textarea
          id="new-project-description"
          rows={3}
          maxLength={DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Start date (optional)" type="date" value={startDate}
          onChange={(event) => { setStartDate(event.target.value); clear('targetDate') }} />
        <TextField label="Target date (optional)" type="date" value={targetDate}
          onChange={(event) => { setTargetDate(event.target.value); clear('targetDate') }} error={errors.targetDate} />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create project'}</Button>
        <Button variant="secondary" onClick={onCancel} disabled={create.isPending}>Cancel</Button>
      </div>
    </form>
  )
}
