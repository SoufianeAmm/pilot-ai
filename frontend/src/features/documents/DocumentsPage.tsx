import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { errorMessage, isNotFound } from '../../api/errors'
import { Button, FormAlert, SuccessNote } from '../../components/form'
import { useCurrentOrg } from '../orgs/orgContext'
import { useProject } from '../projects/queries'
import { documentApi, type DocumentItem, type DocumentStatus } from './documentApi'
import { formatBytes, uploadProblem } from './documentFormat'
import { DocumentSearch } from './DocumentSearch'
import { documentKeys, useDocuments } from './queries'

const STATUS_LOOK: Record<DocumentStatus, { label: string; classes: string }> = {
  PENDING: { label: 'Waiting', classes: 'bg-slate-100 text-slate-700' },
  PROCESSING: { label: 'Processing', classes: 'bg-amber-100 text-amber-800' },
  READY: { label: 'Ready', classes: 'bg-emerald-100 text-emerald-800' },
  FAILED: { label: 'Failed', classes: 'bg-red-100 text-red-700' },
}

/** The documents of one project: upload, follow the processing, download, delete and search. */
export function DocumentsPage() {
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
    <div className="space-y-6">
      <div>
        <Link to={`/orgs/${org.id}/projects`} className="text-sm font-medium text-indigo-600 hover:underline">
          All projects
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{project.data.name} · Documents</h2>
      </div>
      <UploadForm orgId={org.id} projectId={projectId} />
      <DocumentList orgId={org.id} projectId={projectId} />
      <DocumentSearch orgId={org.id} projectId={projectId} />
    </div>
  )
}

function UploadForm({ orgId, projectId }: { orgId: string; projectId: string }) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [problem, setProblem] = useState<string>()
  const [uploaded, setUploaded] = useState<string>()

  const upload = useMutation({
    mutationFn: (chosen: File) => documentApi.upload(orgId, projectId, chosen),
    onMutate: () => {
      setProblem(undefined)
      setUploaded(undefined)
    },
    onSuccess: (document) => {
      setUploaded(`${document.filename} was uploaded. It will be ready to search in a moment.`)
      setFile(undefined)
      if (input.current) {
        input.current.value = ''
      }
      return queryClient.invalidateQueries({ queryKey: documentKeys.all(orgId, projectId) })
    },
    onError: (error) => setProblem(errorMessage(error)),
  })

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    setUploaded(undefined)
    setFile(undefined)
    if (!chosen) {
      setProblem(undefined)
      return
    }
    const refused = uploadProblem(chosen)
    setProblem(refused)
    if (!refused) {
      setFile(chosen)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (file) {
      upload.mutate(file)
    }
  }

  return (
    <section aria-labelledby="upload-heading" className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 id="upload-heading" className="font-semibold">Upload a document</h2>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="document-file" className="block text-sm font-medium text-slate-700">PDF file</label>
          <input
            id="document-file"
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            onChange={choose}
            className="mt-1 block text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium"
          />
          <p className="mt-1 text-xs text-slate-500">PDF only, up to 20 MB.</p>
        </div>
        <Button type="submit" disabled={!file || upload.isPending}>
          {upload.isPending ? 'Uploading…' : 'Upload'}
        </Button>
      </form>
      <div className="mt-3 space-y-2">
        {problem && <FormAlert>{problem}</FormAlert>}
        {uploaded && <SuccessNote>{uploaded}</SuccessNote>}
      </div>
    </section>
  )
}

function DocumentList({ orgId, projectId }: { orgId: string; projectId: string }) {
  const [page, setPage] = useState(0)
  const documents = useDocuments(orgId, projectId, page)
  const [actionError, setActionError] = useState<string>()

  return (
    <section aria-labelledby="documents-heading" className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <h2 id="documents-heading" className="font-semibold">Documents</h2>
        {documents.data && <p className="text-sm text-slate-500">{documents.data.totalElements} in total</p>}
      </div>
      {actionError && <div className="px-5 pt-4"><FormAlert>{actionError}</FormAlert></div>}
      {documents.isPending && <p role="status" className="px-5 py-6 text-sm text-slate-500">Loading documents…</p>}
      {documents.isError && <div className="p-5"><FormAlert>{errorMessage(documents.error)}</FormAlert></div>}
      {documents.data && documents.data.items.length === 0 && (
        <p className="px-5 py-6 text-sm text-slate-500">No document yet. Upload a PDF to get started.</p>
      )}
      {documents.data && documents.data.items.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {documents.data.items.map((item) => (
            <DocumentRow key={item.id} item={item} orgId={orgId} projectId={projectId} onError={setActionError} />
          ))}
        </ul>
      )}
      {documents.data && documents.data.totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-slate-500">Page {page + 1} of {documents.data.totalPages}</span>
          <Button
            variant="secondary"
            disabled={page + 1 >= documents.data.totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  )
}

interface RowProps {
  item: DocumentItem
  orgId: string
  projectId: string
  onError: (message: string | undefined) => void
}

function DocumentRow({ item, orgId, projectId, onError }: RowProps) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const status = STATUS_LOOK[item.status]

  const remove = useMutation({
    mutationFn: () => documentApi.remove(orgId, projectId, item.id),
    onMutate: () => onError(undefined),
    onError: (error) => {
      setConfirming(false)
      onError(errorMessage(error))
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: documentKeys.all(orgId, projectId) }),
  })

  const download = useMutation({
    mutationFn: () => documentApi.download(orgId, projectId, item.id),
    onMutate: () => onError(undefined),
    onError: (error) => onError(errorMessage(error)),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob)
      const link = window.document.createElement('a')
      link.href = url
      link.download = item.filename
      link.click()
      URL.revokeObjectURL(url)
    },
  })

  const details = [formatBytes(item.sizeBytes), item.pageCount === null ? null : `${item.pageCount} pages`]
    .filter((part) => part !== null)
    .join(' · ')

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="truncate font-medium">{item.filename}</p>
        <p className="text-xs text-slate-500">{details}</p>
        {item.status === 'FAILED' && item.errorMessage && (
          <p className="mt-1 text-xs text-red-700">{item.errorMessage}</p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.classes}`}>{status.label}</span>
        <Button
          variant="secondary"
          onClick={() => download.mutate()}
          disabled={download.isPending}
          aria-label={`Download ${item.filename}`}
        >
          Download
        </Button>
        {confirming ? (
          <>
            <Button
              variant="danger"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              aria-label={`Confirm deleting ${item.filename}`}
            >
              Confirm delete
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirming(true)} aria-label={`Delete ${item.filename}`}>
            Delete
          </Button>
        )}
      </div>
    </li>
  )
}
