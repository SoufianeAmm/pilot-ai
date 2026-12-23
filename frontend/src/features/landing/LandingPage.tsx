import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Logo } from '../../app/AppLayout'
import { ArrowIcon, ChartIcon, DocumentIcon, ShieldIcon, SparkIcon, TasksIcon, TeamIcon } from './icons'

/** The public home page: what FlowPilot is, for visitors who are not signed in. */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-slate-900">
      <Hero />
      <Highlights />
      <RiskSection />
      <Steps />
      <Capabilities />
      <CallToAction />
      <footer className="bg-ink py-8 text-center text-sm text-slate-400">
        FlowPilot AI · a fifth-year software engineering project
      </footer>
    </div>
  )
}

function PrimaryLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-accent/30 transition-colors hover:bg-accent-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
    >
      {children}
      <ArrowIcon className="h-4 w-4" />
    </Link>
  )
}

function Eyebrow({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <p className={`flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.25em] ${dark ? 'text-indigo-400' : 'text-accent'}`}>
      <span aria-hidden className="h-px w-8 bg-current" />
      {children}
    </p>
  )
}

function Hero() {
  return (
    <header className="bg-hero relative overflow-hidden pb-32 text-white">
      <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5">
        <Logo to="/welcome" />
        <div className="hidden gap-8 text-sm text-slate-300 md:flex">
          <a href="#features" className="hover:text-white">Features</a>
          <a href="#how" className="hover:text-white">How it works</a>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/login" className="rounded-full px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">
            Sign in
          </Link>
          <Link to="/register" className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover">
            Get started
          </Link>
        </div>
      </nav>

      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pt-12 md:grid-cols-2 md:pt-20">
        <div>
          <Eyebrow dark>Project management with AI</Eyebrow>
          <h1 className="mt-5 text-5xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
            Run every project with an <span className="text-brand">AI analyst</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg text-slate-300">
            Tasks, milestones, documents and your team in one workspace. Ask what is at risk and get an
            answer that cites the tasks and pages it comes from.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <PrimaryLink to="/register">Start for free</PrimaryLink>
            <Link to="/login" className="text-sm font-semibold text-white underline-offset-4 hover:underline">
              I already have an account
            </Link>
          </div>
          <p className="mt-8 text-sm text-slate-400">Runs on your own machine · Your data never leaves it</p>
        </div>
        <ProductPreview />
      </div>
    </header>
  )
}

/** A drawn preview of the app (no screenshot): a health card and an AI answer with sources. */
function ProductPreview() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md">
      <div className="card-lift rounded-2xl bg-white p-5 text-slate-900">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Atlas Mobile App</p>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">At risk</span>
        </div>
        <div className="mt-4 flex items-end gap-3">
          <p className="text-5xl font-extrabold">71</p>
          <p className="pb-1.5 text-sm text-slate-500">health score</p>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {[['21', 'Tasks'], ['8', 'Done'], ['3', 'Overdue'], ['4', 'Blocked']].map(([n, l]) => (
            <div key={l} className="rounded-lg bg-slate-50 py-2">
              <p className="text-lg font-bold">{n}</p>
              <p className="text-[11px] text-slate-500">{l}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 h-16 rounded-lg bg-gradient-to-t from-indigo-50 to-white">
          <svg viewBox="0 0 200 60" className="h-full w-full" preserveAspectRatio="none">
            <polyline points="0,40 30,35 60,42 90,25 120,30 150,18 200,22" fill="none" stroke="#f26a1b" strokeWidth="2.5" />
          </svg>
        </div>
      </div>
      <div className="card-lift absolute -bottom-20 -left-6 w-72 rounded-2xl bg-ink-soft p-4 text-sm text-slate-200 ring-1 ring-white/10 md:-left-14">
        <p className="flex items-center gap-2 text-xs font-semibold text-indigo-400">
          <SparkIcon className="h-4 w-4" /> AI analyst
        </p>
        <p className="mt-2">ATL-1 is 5 days late and blocks ATL-2, so the Beta milestone is at risk.</p>
        <div className="mt-3 flex gap-2">
          {['ATL-1', 'ATL-2', 'M-1'].map((ref) => (
            <span key={ref} className="rounded-md bg-white/10 px-2 py-0.5 text-xs">{ref}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

const HIGHLIGHTS = [
  { icon: TasksIcon, title: 'Tasks and milestones', text: 'A list and a board, dependencies, due dates and estimates.' },
  { icon: DocumentIcon, title: 'Searchable documents', text: 'Upload PDFs once; search them by meaning, not only by words.' },
  { icon: SparkIcon, title: 'An AI that shows sources', text: 'Every answer is checked against the data it was given.' },
]

function Highlights() {
  return (
    <section id="features" aria-label="Highlights" className="relative z-10 mx-auto -mt-16 max-w-6xl px-4">
      <div className="grid gap-5 md:grid-cols-3">
        {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
          <div key={title} className="card-lift flex gap-4 rounded-2xl bg-white p-6">
            <span className="bg-brand grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white shadow-md shadow-accent/30">
              <Icon />
            </span>
            <div>
              <h2 className="font-bold">{title}</h2>
              <p className="mt-1 text-sm text-slate-600">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function RiskSection() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-14 px-4 py-24 md:grid-cols-2">
      <div className="relative">
        <div className="bg-hero card-lift rounded-3xl p-8 text-white">
          <p className="text-sm font-semibold text-indigo-400">What is at risk this week?</p>
          <ul className="mt-5 space-y-3 text-sm">
            {[
              ['High', 'Payment API is 5 days overdue', 'bg-red-500/20 text-red-200'],
              ['Medium', 'Checkout page waits on the Payment API', 'bg-amber-500/20 text-amber-200'],
              ['Medium', 'Nadia has 29 points for a capacity of 10', 'bg-amber-500/20 text-amber-200'],
            ].map(([level, text, look]) => (
              <li key={text} className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{level}</span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <div className="card-lift absolute -right-4 -top-6 rounded-2xl bg-white px-5 py-4 text-center md:-right-8">
          <p className="text-3xl font-extrabold text-accent">6</p>
          <p className="text-xs font-medium text-slate-500">project tools<br />for the AI</p>
        </div>
      </div>
      <div>
        <Eyebrow>The AI analyst</Eyebrow>
        <h2 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight">
          Know what is at risk <span className="text-brand">before it is late</span>
        </h2>
        <p className="mt-5 text-slate-600">
          The analyst reads overdue and blocked tasks, milestones, workload, recent activity and your
          documents, then explains the risks in plain words. It can never change anything, and it only
          sees the project you ask about.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {[
            [ShieldIcon, 'Verified sources', 'References that do not exist are removed and flagged.'],
            [ChartIcon, 'Calculated numbers', 'Health scores are computed, never invented by the AI.'],
          ].map(([Icon, title, text]) => {
            const I = Icon as typeof ShieldIcon
            return (
              <div key={title as string} className="rounded-2xl border border-slate-200 bg-white p-5">
                <I className="h-6 w-6 text-accent" />
                <p className="mt-3 font-bold">{title as string}</p>
                <p className="mt-1 text-sm text-slate-600">{text as string}</p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Steps() {
  const steps = [
    ['Create your organization', 'Invite your team and give each person a role.'],
    ['Plan the work', 'Add projects, tasks, milestones and the documents you already have.'],
    ['Ask the analyst', 'Get the risks, the evidence behind them, and what to do first.'],
  ]
  return (
    <section id="how" className="bg-white py-24">
      <div className="mx-auto max-w-6xl px-4 text-center">
        <div className="flex justify-center"><Eyebrow>How it works</Eyebrow></div>
        <h2 className="mt-4 text-4xl font-extrabold tracking-tight">
          From zero to <span className="text-brand">clear answers</span> in three steps
        </h2>
        <ol className="mt-14 grid gap-6 text-left md:grid-cols-3">
          {steps.map(([title, text], index) => (
            <li key={title} className="relative rounded-2xl border border-slate-200 bg-canvas p-7">
              <span className="text-5xl font-extrabold text-indigo-100">0{index + 1}</span>
              <p className="mt-2 text-lg font-bold">{title}</p>
              <p className="mt-1 text-sm text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Capabilities() {
  const items = [
    [TasksIcon, 'Board and list', 'Drag tasks across statuses, filter by person or milestone.'],
    [DocumentIcon, 'Document Q&A', 'Answers point to the file and page they came from.'],
    [ChartIcon, 'Health score', 'Overdue, blocked, schedule and workload, with a 30-day trend.'],
    [TeamIcon, 'Teams and roles', 'Owners, admins, managers, contributors and viewers.'],
    [ShieldIcon, 'Private by design', 'Each company only ever sees its own data.'],
    [SparkIcon, 'Local AI', 'A model running on your own machine, at no cost per question.'],
  ] as const
  return (
    <section className="mx-auto max-w-6xl px-4 py-24">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(([Icon, title, text]) => (
          <div key={title} className="group rounded-2xl border border-slate-200 bg-white p-6 transition-shadow hover:card-lift">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-accent-soft text-accent transition-colors group-hover:bg-accent group-hover:text-white">
              <Icon />
            </span>
            <p className="mt-4 font-bold">{title}</p>
            <p className="mt-1 text-sm text-slate-600">{text}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function CallToAction() {
  return (
    <section className="bg-hero text-white">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-16 md:flex-row md:items-center">
        <h2 className="text-3xl font-extrabold tracking-tight">
          Ready to see your projects <span className="text-brand">clearly</span>?
        </h2>
        <PrimaryLink to="/register">Create your workspace</PrimaryLink>
      </div>
    </section>
  )
}
