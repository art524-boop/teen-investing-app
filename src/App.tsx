import { Suspense, lazy, useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from './lib/router'
import { onScreenChange } from './lib/pwa'
import { AuthProvider, useAuth } from './lib/auth'
import { FamilyDataProvider } from './lib/familyData'
import { InvestProvider } from './lib/investData'
import { Celebrations } from './components/Celebrations'
import { UiProvider } from './components/rd'
import { configured } from './lib/supabase'
import { Layout } from './components/Layout'
import { Spinner } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PinGate } from './lib/pin'
import { TotpGate } from './lib/totp'

// Every screen is its own chunk, so the first screen only downloads what it needs.
// After a new release the old chunk files are gone: if a screen's chunk can't load, reload once
// onto the new version (the second failure in a row shows the error screen as usual).
const CHUNK_RELOAD_KEY = 'chunk-reload-at'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function screen<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch((err: unknown) => {
    let last = 0
    try { last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0) } catch { /* private mode */ }
    if (Date.now() - last < 10000) throw err
    try { sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now())) } catch { /* private mode */ }
    window.location.reload()
    return new Promise<{ default: T }>(() => {}) // keep showing the spinner until the reload
  }))
}
const Start = screen(() => import('./pages/Start'))
const TourHost = lazy(() => import('./tour/Tour').then((m) => ({ default: m.TourHost })))
const pub = (k: 'How' | 'Safety' | 'Cost' | 'About' | 'Invitation') => screen(() => import('./pages/Public').then((m) => ({ default: m[k] })))
const How = pub('How'), Safety = pub('Safety'), Cost = pub('Cost'), About = pub('About'), Invitation = pub('Invitation')
const NotFound = screen(() => import('./pages/Legal').then((m) => ({ default: m.NotFound })))
const LegalIndex = screen(() => import('./pages/Legal'))
const Accessibility = screen(() => import('./pages/Legal').then((m) => ({ default: m.Accessibility })))
const LegalDocPage = screen(() => import('./pages/Legal').then((m) => ({ default: m.LegalDocPage })))
const FundDocPage = screen(() => import('./pages/Legal').then((m) => ({ default: m.FundDocPage })))
const OpenAccount = screen(() => import('./pages/p/Open'))
const InvestingAccount = screen(() => import('./pages/p/Money').then((m) => ({ default: m.InvestingAccount })))
const OwnNameParent = screen(() => import('./pages/p/OwnName'))
const FamilyFile = screen(() => import('./pages/p/FamilyFile'))
const Documents = screen(() => import('./pages/p/Documents'))
const GetHelp = screen(() => import('./pages/GetHelp'))
const Messages = screen(() => import('./pages/GetHelp').then((m) => ({ default: m.Messages })))
const Unsubscribe = screen(() => import('./pages/Unsubscribe'))
const Records = screen(() => import('./pages/p/Records').then((m) => ({ default: m.Records })))
const FeesPage = screen(() => import('./pages/p/MoneyHome').then((m) => ({ default: m.FeesPage })))
const MoneyPage = screen(() => import('./pages/p/MoneyHome').then((m) => ({ default: m.MoneyPage })))
const Statements = screen(() => import('./pages/p/Money').then((m) => ({ default: m.Statements })))
const MonthStatement = screen(() => import('./pages/p/Money').then((m) => ({ default: m.MonthStatement })))
const TaxSummaryView = screen(() => import('./pages/p/Money').then((m) => ({ default: m.TaxSummaryView })))
const ConfirmationView = screen(() => import('./pages/p/Money').then((m) => ({ default: m.ConfirmationView })))
const MePrivacy = screen(() => import('./pages/t/Privacy').then((m) => ({ default: m.MePrivacy })))
const MeOwnName = screen(() => import('./pages/t/Privacy').then((m) => ({ default: m.MeOwnName })))
/** Development and preview builds only. */
const Gallery = __PREVIEW__ ? screen(() => import('./pages/Gallery')) : null
const Demo = screen(() => import('./pages/Demo'))
const ParentSignUp = screen(() => import('./pages/parent/SignUp'))
const ParentLogin = screen(() => import('./pages/parent/Login'))
const ParentTwoStep = screen(() => import('./pages/parent/TwoStep'))
const ParentForgot = screen(() => import('./pages/parent/Forgot'))
const ParentReset = screen(() => import('./pages/parent/Reset'))
const ParentHome = screen(() => import('./pages/p/Home'))
const ParentIntro = screen(() => import('./pages/Intro').then((m) => ({ default: m.ParentIntro })))
const TeenIntro = screen(() => import('./pages/Intro').then((m) => ({ default: m.TeenIntro })))
const Docs = screen(() => import('./pages/p/Account').then((m) => ({ default: m.Docs })))
const AddTeen = screen(() => import('./pages/parent/AddTeen'))
const AccountMenu = screen(() => import('./pages/p/Account'))
const Security = screen(() => import('./pages/parent/Security'))
const PinSettings = screen(() => import('./pages/parent/Pin'))
const History = screen(() => import('./pages/History'))
const Alerts = screen(() => import('./pages/Alerts'))
const CloseAccount = screen(() => import('./pages/p/Close'))
const Notifications = screen(() => import('./pages/Notifications'))
const Details = screen(() => import('./pages/parent/Details'))
const DeleteFamily = screen(() => import('./pages/parent/DeleteFamily'))
const Teens = screen(() => import('./pages/parent/Teens'))
const Activity = screen(() => import('./pages/p/Activity'))
const Help = screen(() => import('./pages/Help'))
const Owner = screen(() => import('./pages/Owner'))
const TeenJoin = screen(() => import('./pages/teen/Join'))
const TeenLogin = screen(() => import('./pages/teen/Login'))
const Garden = screen(() => import('./pages/t/Garden'))
const WhatTeenSees = screen(() => import('./pages/t/Garden').then((m) => ({ default: m.WhatTeenSees })))
const TeenTasks = screen(() => import('./pages/t/Tasks'))
const Player = screen(() => import('./pages/learn/Player'))
const TeenLearn = screen(() => import('./pages/learn/Learn'))
const ParentLearn = screen(() => import('./pages/learn/ParentLearn'))
const GuidePage = screen(() => import('./pages/learn/ParentLearn').then((m) => ({ default: m.GuidePage })))
const CoursePage = screen(() => import('./pages/learn/Learn').then((m) => ({ default: m.CoursePage })))
const StillGotIt = screen(() => import('./pages/learn/Learn').then((m) => ({ default: m.StillGotIt })))
const Questions = screen(() => import('./pages/learn/Learn').then((m) => ({ default: m.Questions })))
const QuestionPage = screen(() => import('./pages/learn/Learn').then((m) => ({ default: m.QuestionPage })))
/** Links to a lesson from before the six courses. */
const OldLesson = screen(() => import('./pages/learn/Learn').then((m) => ({ default: m.OldLesson })))
const Money = screen(() => import('./pages/t/Money'))
const TeenFund = screen(() => import('./pages/t/Money').then((m) => ({ default: m.TeenFund })))
const TeenActivity = screen(() => import('./pages/t/Money').then((m) => ({ default: m.TeenActivity })))
const Me = screen(() => import('./pages/t/Me'))
const MeLevels = screen(() => import('./pages/t/Me').then((m) => ({ default: m.MeLevels })))
const MeBadges = screen(() => import('./pages/t/Me').then((m) => ({ default: m.MeBadges })))
const MeCredits = screen(() => import('./pages/t/Me').then((m) => ({ default: m.MeCredits })))
const MeEdit = screen(() => import('./pages/t/Me').then((m) => ({ default: m.MeEdit })))
const MeGardenName = screen(() => import('./pages/t/Me').then((m) => ({ default: m.MeGardenName })))
const MeVisitors = screen(() => import('./pages/t/Visitors'))
const ParentTasks = screen(() => import('./pages/p/Tasks'))
const AddTask = screen(() => import('./pages/p/Tasks').then((m) => ({ default: m.AddTaskFlow })))
const TaskScreen = screen(() => import('./pages/p/Tasks').then((m) => ({ default: m.TaskScreen })))
const FamilySettings = screen(() => import('./pages/p/Family'))
const Invest = screen(() => import('./pages/p/Invest'))
const Ways = screen(() => import('./pages/p/Ways'))
const Holdings = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.Holdings })))
const Funds = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.Funds })))
const EtfDetail = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.FundPage })))
const OrderFlow = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.OrderFlow })))
const Orders = screen(() => import('./pages/p/Orders').then((m) => ({ default: m.Orders })))
const Sell = screen(() => import('./pages/p/Sell').then((m) => ({ default: m.Sell })))
const Steady = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.Steady })))
const Milestones = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.Milestones })))
const MilestoneFlow = screen(() => import('./pages/p/Invest').then((m) => ({ default: m.MilestoneFlow })))

/** Old addresses with a parameter (bookmarks, links in earlier versions) go to their new home. */
function ParamRedirect({ to }: { to: string }) {
  const params = useParams()
  return <Navigate to={to.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ''))} replace />
}

/** Parent pages need a parent login AND the authenticator code for this session. */
function RequireParent({ children }: { children: ReactNode }) {
  const { loading, session, role, aal } = useAuth()
  if (loading) return <Spinner />
  if (!session || role !== 'parent') return <Navigate to="/parent/login" replace />
  if (aal !== 'aal2') return <Navigate to="/parent/two-step" replace />
  return <>{children}</>
}

function RequireTeen({ children }: { children: ReactNode }) {
  const { loading, session, role } = useAuth()
  if (loading) return <Spinner />
  if (!session || role !== 'teen') return <Navigate to="/teen/login" replace />
  return <>{children}</>
}

/**
 * Signed-in areas share one live copy of the family's data. A screen that is still downloading
 * suspends inside the area (its own Suspense), so the providers and live connections stay put.
 */
/** Stage 12: first sign-in starts the guided tour on the real screens (TourHost); the old 3-card
 *  intro is no longer shown first (the start cards tell the story). /parent/intro still works. */
function IntroGate() {
  return <Outlet />
}

/**
 * Each screen gets its own loading boundary (keyed by the path). Leaving a screen while its code
 * is still downloading (tap Me, then Back at once) could leave a shared boundary stuck showing
 * nothing; a fresh one per screen can't.
 */
function ScreenBoundary() {
  const { pathname } = useLocation()
  return <Suspense key={pathname} fallback={<Spinner />}><IntroGate /></Suspense>
}
function ParentArea() {
  return <RequireParent><FamilyDataProvider><InvestProvider><PinGate><TotpGate><ScreenBoundary /><Celebrations /><Suspense fallback={null}><TourHost role="parent" /></Suspense></TotpGate></PinGate></InvestProvider></FamilyDataProvider></RequireParent>
}
function TeenArea() {
  return <RequireTeen><FamilyDataProvider><InvestProvider><ScreenBoundary /><Celebrations /><Suspense fallback={null}><TourHost role="teen" /></Suspense></InvestProvider></FamilyDataProvider></RequireTeen>
}

function NotConfigured() {
  return (
    <Layout side="neutral" title="Setup needed">
      <h1>Almost there</h1>
      <p>This copy of the app is missing its Supabase settings. Copy <code>.env.example</code> to <code>.env</code> and fill it in.</p>
    </Layout>
  )
}

/** On each screen change, move onto a new app version if one is waiting (and nobody is busy). */
function UpdateOnScreenChange() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    // Let the new screen render first, then check whether it's safe to reload.
    const t = setTimeout(onScreenChange, 50)
    return () => clearTimeout(t)
  }, [pathname])
  return null
}

export default function App() {
  if (!configured) return <NotConfigured />
  return (
    <ErrorBoundary>
    <AuthProvider>
      <UiProvider>
      <BrowserRouter>
        <UpdateOnScreenChange />
        <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={<Start />} />
          <Route path="/how-it-works" element={<How />} />
          <Route path="/safety" element={<Safety />} />
          <Route path="/cost" element={<Cost />} />
          <Route path="/about" element={<About />} />
          <Route path="/invitation" element={<Invitation />} />
          <Route path="/accessibility" element={<Accessibility />} />
          <Route path="/legal" element={<LegalIndex />} />
          <Route path="/legal/fund/:code/:doc" element={<FundDocPage />} />
          <Route path="/legal/:kind" element={<LegalDocPage />} />
          <Route path="/privacy" element={<Navigate to="/legal/privacy" replace />} />
          <Route path="/privacy/teen" element={<Navigate to="/legal/teen_guide" replace />} />
          <Route path="/notice" element={<Navigate to="/legal/advice_warning" replace />} />
          <Route path="/help" element={<Help />} />
          <Route path="/help/ask" element={<GetHelp />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          <Route path="/owner" element={<Owner />} />
          {Gallery && <Route path="/gallery" element={<Gallery />} />}
          <Route path="/demo" element={<Demo />} />
          <Route path="/parent/signup" element={<ParentSignUp />} />
          <Route path="/parent/login" element={<ParentLogin />} />
          <Route path="/parent/two-step" element={<ParentTwoStep />} />
          <Route path="/parent/forgot" element={<ParentForgot />} />
          <Route path="/parent/reset" element={<ParentReset />} />
          <Route element={<ParentArea />}>
            <Route path="/parent" element={<ParentHome />} />
            <Route path="/parent/intro" element={<ParentIntro />} />
            <Route path="/parent/docs" element={<Docs />} />
            <Route path="/parent/approvals" element={<Navigate to="/parent/tasks?s=approve" replace />} />
            <Route path="/parent/tasks" element={<ParentTasks />} />
            <Route path="/parent/tasks/new" element={<AddTask />} />
            <Route path="/parent/tasks/:id" element={<TaskScreen />} />
            <Route path="/parent/family" element={<FamilySettings />} />
            <Route path="/parent/learn" element={<ParentLearn />} />
            <Route path="/parent/learn/course/:n" element={<CoursePage />} />
            <Route path="/parent/learn/l/:id" element={<Player />} />
            <Route path="/parent/learn/still" element={<StillGotIt />} />
            <Route path="/parent/learn/ask" element={<Questions />} />
            <Route path="/parent/learn/ask/:id" element={<QuestionPage />} />
            <Route path="/parent/learn/guide/:id" element={<GuidePage />} />
            <Route path="/parent/invest" element={<Invest />} />
            <Route path="/parent/invest/ways" element={<Ways />} />
            <Route path="/parent/invest/funds" element={<Funds />} />
            <Route path="/parent/invest/holdings" element={<Holdings />} />
            <Route path="/parent/invest/etf/:code" element={<EtfDetail />} />
            <Route path="/parent/invest/order" element={<OrderFlow />} />
            <Route path="/parent/invest/orders" element={<Orders />} />
            <Route path="/parent/invest/sell/:code" element={<Sell />} />
            <Route path="/parent/invest/steady" element={<Steady />} />
            <Route path="/parent/invest/milestones" element={<Milestones />} />
            <Route path="/parent/invest/milestone" element={<MilestoneFlow />} />
            <Route path="/parent/invest/money" element={<MoneyPage />} />
            <Route path="/parent/invest/fees" element={<FeesPage />} />
            <Route path="/parent/open" element={<OpenAccount />} />
            <Route path="/parent/account/investing" element={<InvestingAccount />} />
            <Route path="/parent/documents" element={<Documents />} />
            <Route path="/parent/help/messages" element={<Messages />} />
            <Route path="/parent/family/file" element={<FamilyFile />} />
            <Route path="/parent/account/own-name" element={<OwnNameParent />} />
            <Route path="/parent/statements/download" element={<Records />} />
            <Route path="/parent/statements" element={<Statements />} />
            <Route path="/parent/statements/month/:teen/:ym" element={<MonthStatement />} />
            <Route path="/parent/statements/tax/:teen/:fy" element={<TaxSummaryView />} />
            <Route path="/parent/statements/confirmation/:id" element={<ConfirmationView />} />
            <Route path="/parent/add-teen" element={<AddTeen />} />
            <Route path="/parent/account" element={<AccountMenu />} />
            <Route path="/parent/account/security" element={<Security />} />
            <Route path="/parent/account/pin" element={<PinSettings />} />
            <Route path="/parent/tasks/history" element={<History />} />
            <Route path="/parent/alerts" element={<Alerts />} />
            <Route path="/parent/account/close" element={<CloseAccount />} />
            <Route path="/parent/account/notifications" element={<Notifications />} />
            <Route path="/parent/account/details" element={<Details />} />
            <Route path="/parent/account/delete" element={<DeleteFamily />} />
            <Route path="/parent/teens" element={<Teens />} />
            <Route path="/parent/activity" element={<Activity />} />
            <Route path="/parent/teen-view/:teenId" element={<WhatTeenSees />} />
            <Route path="/parent/teen-view/:teenId/:code" element={<ParamRedirect to="/parent/invest/etf/:code" />} />
          </Route>
          <Route path="/teen/join" element={<TeenJoin />} />
          <Route path="/teen/login" element={<TeenLogin />} />
          <Route element={<TeenArea />}>
            <Route path="/teen" element={<Garden />} />
            <Route path="/teen/garden" element={<Garden />} />
            <Route path="/teen/intro" element={<TeenIntro />} />
            <Route path="/teen/tasks" element={<TeenTasks />} />
            <Route path="/teen/learn" element={<TeenLearn />} />
            <Route path="/teen/learn/course/:n" element={<CoursePage />} />
            <Route path="/teen/learn/l/:id" element={<Player />} />
            <Route path="/teen/learn/still" element={<StillGotIt />} />
            <Route path="/teen/learn/ask" element={<Questions />} />
            <Route path="/teen/learn/ask/:id" element={<QuestionPage />} />
            <Route path="/teen/learn/topic/:id" element={<Navigate to="/teen/learn" replace />} />
            <Route path="/teen/learn/m/:id" element={<OldLesson />} />
            <Route path="/teen/learn/quiz/:id" element={<OldLesson />} />
            <Route path="/teen/learn/:id" element={<OldLesson />} />
            <Route path="/teen/money" element={<Money />} />
            <Route path="/teen/money/activity" element={<TeenActivity />} />
            <Route path="/teen/money/fund/:code" element={<TeenFund />} />
            <Route path="/teen/me" element={<Me />} />
            <Route path="/teen/me/levels" element={<MeLevels />} />
            <Route path="/teen/me/badges" element={<MeBadges />} />
            <Route path="/teen/me/credits" element={<MeCredits />} />
            <Route path="/teen/me/edit" element={<MeEdit />} />
            <Route path="/teen/me/garden-name" element={<MeGardenName />} />
            <Route path="/teen/me/visitors" element={<MeVisitors />} />
            <Route path="/teen/me/privacy" element={<MePrivacy />} />
            <Route path="/teen/help/messages" element={<Messages />} />
            <Route path="/teen/me/own-name" element={<MeOwnName />} />
            <Route path="/teen/tasks/history" element={<History />} />
            <Route path="/teen/alerts" element={<Alerts />} />
            <Route path="/teen/me/notifications" element={<Notifications />} />
            <Route path="/teen/investments" element={<Navigate to="/teen/money" replace />} />
            <Route path="/teen/investments/:code" element={<ParamRedirect to="/teen/money/fund/:code" />} />
            <Route path="/teen/journey" element={<Navigate to="/teen/me" replace />} />
            <Route path="/teen/credits" element={<Navigate to="/teen/me" replace />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      </UiProvider>
    </AuthProvider>
    </ErrorBoundary>
  )
}
