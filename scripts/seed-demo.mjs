// Demo data: one organization with a project that has known problems (overdue tasks, a blocked
// chain, an overloaded member, a late schedule), built through the real REST API so every rule of
// the application applies. It is deterministic (fixed names, dates relative to today) and safe to
// run twice: it stops if the demo project already exists.
//
//   node scripts/seed-demo.mjs                    (app on http://localhost:8090)
//   FLOWPILOT_URL=http://localhost:8090 node scripts/seed-demo.mjs
//
// Invitations are accepted by reading the link the dev mailer writes in the app logs, so run it
// from the repository root with the Docker Compose stack up.
import { execSync } from 'node:child_process'

const BASE = (process.env.FLOWPILOT_URL ?? 'http://localhost:8090') + '/api/v1'
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo-Passw0rd-2026!'
const ORG_NAME = 'Atlas Labs'
const PROJECT_KEY = 'ATL'

const PEOPLE = {
  owner: { name: 'Soufiane Ammari', email: 'demo.lead@flowpilot.test' },
  nadia: { name: 'Nadia Karim', email: 'demo.nadia@flowpilot.test' },
  omar: { name: 'Omar Benali', email: 'demo.omar@flowpilot.test' },
  lina: { name: 'Lina Haddad', email: 'demo.lina@flowpilot.test' },
  victor: { name: 'Victor Morel', email: 'demo.victor@flowpilot.test' },
}

async function call(method, path, token, body, okStatuses = [200, 201, 204]) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  if (!okStatuses.includes(response.status)) {
    throw new Error(`${method} ${path} -> ${response.status} ${text}`)
  }
  return text ? JSON.parse(text) : null
}

function day(offset) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return date.toISOString().slice(0, 10)
}

async function signIn(person) {
  const registered = await fetch(BASE + '/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: person.email, password: PASSWORD, displayName: person.name }),
  })
  if (![201, 409].includes(registered.status)) {
    throw new Error(`register ${person.email} -> ${registered.status} ${await registered.text()}`)
  }
  const login = await call('POST', '/auth/login', null, { email: person.email, password: PASSWORD })
  const me = await call('GET', '/me', login.accessToken)
  return { ...person, token: login.accessToken, id: me.id }
}

function tokenFromLogs(email) {
  const logs = execSync('docker compose logs --no-color --tail 400 app', { encoding: 'utf8' })
  const lines = logs.split('\n').filter((line) => line.includes('[dev mailer]') && line.includes(email))
  const match = lines.at(-1)?.match(/token=([A-Za-z0-9_%.-]+)/)
  if (!match) throw new Error(`No invitation link found in the app logs for ${email}`)
  return decodeURIComponent(match[1])
}

async function main() {
  const users = {}
  for (const [key, person] of Object.entries(PEOPLE)) users[key] = await signIn(person)
  const owner = users.owner

  const orgs = await call('GET', '/orgs', owner.token)
  let org = (Array.isArray(orgs) ? orgs : orgs.items).find((o) => o.name === ORG_NAME)
  if (!org) org = await call('POST', '/orgs', owner.token, { name: ORG_NAME })
  const orgPath = `/orgs/${org.id}`

  const existing = await call('GET', `${orgPath}/projects?page=0&size=50`, owner.token)
  if (existing.items.some((p) => p.key === PROJECT_KEY)) {
    console.log(`The demo project ${PROJECT_KEY} already exists, nothing to do.`)
    return
  }

  for (const key of ['nadia', 'omar', 'lina', 'victor']) {
    // 409: already invited or already a member (the script was started before); carry on
    await call('POST', `${orgPath}/invitations`, owner.token, { email: users[key].email, role: 'MEMBER' }, [200, 201, 204, 409])
    const token = tokenFromLogs(users[key].email)
    await call('POST', '/invitations/accept', users[key].token, { token }, [200, 201, 204, 400, 404, 409, 410])
  }

  const project = await call('POST', `${orgPath}/projects`, owner.token, {
    key: PROJECT_KEY,
    name: 'Atlas Mobile App',
    description: 'Customer mobile app: onboarding, payments and push notifications.',
    startDate: day(-60),
    targetDate: day(21),
  })
  const projectPath = `${orgPath}/projects/${project.id}`

  const members = [
    ['nadia', 'CONTRIBUTOR', 10],
    ['omar', 'CONTRIBUTOR', 20],
    ['lina', 'CONTRIBUTOR', 15],
    ['victor', 'VIEWER', 0],
  ]
  for (const [key, role, weeklyCapacityPoints] of members) {
    await call('POST', `${projectPath}/members`, owner.token, { userId: users[key].id, role, weeklyCapacityPoints })
  }

  const milestone = async (name, dueDate) =>
    (await call('POST', `${projectPath}/milestones`, owner.token, { name, dueDate })).id
  const alpha = await milestone('Alpha build', day(-25))
  const beta = await milestone('Beta release', day(10))
  const launch = await milestone('Store launch', day(21))

  const tasks = {}
  async function task(ref, title, extra = {}, status = 'TODO') {
    const created = await call('POST', `${projectPath}/tasks`, owner.token, {
      title,
      priority: 'MEDIUM',
      ...extra,
    })
    tasks[ref] = created
    if (status !== 'TODO') {
      const changed = await call('POST', `${projectPath}/tasks/${created.id}/status`, owner.token, {
        status,
        version: created.version,
      })
      tasks[ref] = changed
    }
  }

  const who = (key) => users[key].id

  // Finished work (about 40%)
  await task('t1', 'Set up CI for the mobile app', { assigneeId: who('omar'), milestoneId: alpha, estimatePoints: 3, dueDate: day(-50) }, 'DONE')
  await task('t2', 'Design the onboarding screens', { assigneeId: who('lina'), milestoneId: alpha, estimatePoints: 5, dueDate: day(-45) }, 'DONE')
  await task('t3', 'Build the login and sign-up flow', { assigneeId: who('omar'), milestoneId: alpha, estimatePoints: 8, dueDate: day(-35) }, 'DONE')
  await task('t4', 'Choose the payment provider', { assigneeId: who('nadia'), milestoneId: alpha, estimatePoints: 2, dueDate: day(-40) }, 'DONE')
  await task('t5', 'Write the API contract for payments', { assigneeId: who('nadia'), milestoneId: alpha, estimatePoints: 3, dueDate: day(-30) }, 'DONE')
  await task('t6', 'Set up crash reporting', { assigneeId: who('omar'), milestoneId: alpha, estimatePoints: 2, dueDate: day(-28) }, 'DONE')
  await task('t7', 'Prototype the push notification service', { assigneeId: who('lina'), milestoneId: alpha, estimatePoints: 5, dueDate: day(-26) }, 'DONE')
  await task('t8', 'Define the accessibility checklist', { assigneeId: who('lina'), estimatePoints: 2, dueDate: day(-20) }, 'DONE')

  // Nadia is overloaded (capacity 10 points a week, 27 points open) and late
  await task('p1', 'Implement card payment screen', { assigneeId: who('nadia'), milestoneId: beta, priority: 'CRITICAL', estimatePoints: 8, dueDate: day(-9) }, 'IN_PROGRESS')
  await task('p2', 'Handle payment failures and retries', { assigneeId: who('nadia'), milestoneId: beta, priority: 'HIGH', estimatePoints: 8, dueDate: day(-4) })
  await task('p3', 'Add receipts by email', { assigneeId: who('nadia'), milestoneId: beta, priority: 'MEDIUM', estimatePoints: 5, dueDate: day(6) })
  await task('p4', 'Refund flow for support agents', { assigneeId: who('nadia'), milestoneId: launch, priority: 'MEDIUM', estimatePoints: 6, dueDate: day(14) })

  // Other open work
  await task('o1', 'Push notification preferences screen', { assigneeId: who('lina'), milestoneId: beta, priority: 'HIGH', estimatePoints: 5, dueDate: day(5) }, 'IN_PROGRESS')
  await task('o2', 'Dark mode for all screens', { assigneeId: who('lina'), milestoneId: launch, priority: 'LOW', estimatePoints: 5, dueDate: day(18) })
  await task('o3', 'Offline cache for the home feed', { assigneeId: who('omar'), milestoneId: beta, priority: 'HIGH', estimatePoints: 8, dueDate: day(-2) }, 'IN_REVIEW')
  await task('o4', 'Performance pass on cold start', { assigneeId: who('omar'), milestoneId: launch, priority: 'MEDIUM', estimatePoints: 5, dueDate: day(15) })
  await task('o5', 'Store listing text and screenshots', { assigneeId: who('lina'), milestoneId: launch, priority: 'MEDIUM', estimatePoints: 3, dueDate: day(19) })
  await task('o6', 'Security review of token storage', { assigneeId: who('omar'), milestoneId: beta, priority: 'HIGH', estimatePoints: 3, dueDate: day(8) })
  await task('o7', 'Localize the app in French and Arabic', { milestoneId: launch, priority: 'MEDIUM', estimatePoints: 8, dueDate: day(17) })
  await task('o8', 'Decide the analytics events to track', { priority: 'LOW', estimatePoints: 2 })
  await task('o9', 'Beta tester onboarding guide', { assigneeId: who('lina'), milestoneId: beta, priority: 'LOW', estimatePoints: 2, dueDate: day(9) })

  // A cancelled idea does not count anywhere
  await task('x1', 'Tablet layout (postponed to v2)', { priority: 'LOW', estimatePoints: 8 }, 'CANCELLED')

  // Dependencies: the payment chain blocks the rest, and receipts wait for the failed-payment work
  const blocks = (blocked, blocker) =>
    call('PUT', `${projectPath}/tasks/${tasks[blocked].id}/dependencies/${tasks[blocker].id}`, owner.token)
  await blocks('p2', 'p1')
  await blocks('p3', 'p2')
  await blocks('p4', 'p3')
  await blocks('o5', 'o2')

  console.log('Demo data ready.')
  console.log(`Organization: ${ORG_NAME}, project: ${PROJECT_KEY} (Atlas Mobile App)`)
  console.log(`Sign in as ${PEOPLE.owner.email} / ${PASSWORD}`)
  console.log('Other demo users: nadia, omar, lina (contributors) and victor (viewer), same password.')
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
