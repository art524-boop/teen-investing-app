import { useEffect, useRef, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { onScreenChange } from './lib/pwa'
import { AuthProvider, useAuth } from './lib/auth'
import { FamilyDataProvider } from './lib/familyData'
import { InvestProvider } from './lib/investData'
import { configured } from './lib/supabase'
import { Layout } from './components/Layout'
import { Spinner } from './components/ui'
import Start from './pages/Start'
import Privacy from './pages/Privacy'
import Demo from './pages/Demo'
import ParentSignUp from './pages/parent/SignUp'
import ParentLogin from './pages/parent/Login'
import ParentTwoStep from './pages/parent/TwoStep'
import ParentHome from './pages/parent/Home'
import AddTeen from './pages/parent/AddTeen'
import AccountMenu from './pages/parent/AccountMenu'
import Security from './pages/parent/Security'
import Details from './pages/parent/Details'
import DeleteFamily from './pages/parent/DeleteFamily'
import Teens from './pages/parent/Teens'
import Activity from './pages/parent/Activity'
import PrivacyTeen from './pages/PrivacyTeen'
import Notice from './pages/Notice'
import Help from './pages/Help'
import Owner from './pages/Owner'
import { ErrorBoundary } from './components/ErrorBoundary'
import TeenJoin from './pages/teen/Join'
import TeenLogin from './pages/teen/Login'
import Garden from './pages/teen/Garden'
import TeenTasks from './pages/teen/Tasks'
import TeenCredits from './pages/teen/Credits'
import Learn from './pages/teen/Learn'
import LearnModule from './pages/teen/LearnModule'
import Journey from './pages/teen/Journey'
import MyInvestments, { ParentTeenView } from './pages/teen/MyInvestments'
import FundPage, { ParentTeenFund } from './pages/teen/Fund'
import Approvals from './pages/parent/Approvals'
import FamilySettings from './pages/parent/FamilySettings'
import Invest from './pages/parent/Invest'
import EtfDetail from './pages/parent/EtfDetail'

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

/** Signed-in areas share one live copy of the family's data. */
function ParentArea() {
  return <RequireParent><FamilyDataProvider><InvestProvider><Outlet /></InvestProvider></FamilyDataProvider></RequireParent>
}
function TeenArea() {
  return <RequireTeen><FamilyDataProvider><InvestProvider><Outlet /></InvestProvider></FamilyDataProvider></RequireTeen>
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
      <BrowserRouter>
        <UpdateOnScreenChange />
        <Routes>
          <Route path="/" element={<Start />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/privacy/teen" element={<PrivacyTeen />} />
          <Route path="/notice" element={<Notice />} />
          <Route path="/help" element={<Help />} />
          <Route path="/owner" element={<Owner />} />
          <Route path="/demo" element={<Demo />} />
          <Route path="/parent/signup" element={<ParentSignUp />} />
          <Route path="/parent/login" element={<ParentLogin />} />
          <Route path="/parent/two-step" element={<ParentTwoStep />} />
          <Route element={<ParentArea />}>
            <Route path="/parent" element={<ParentHome />} />
            <Route path="/parent/approvals" element={<Approvals />} />
            <Route path="/parent/family" element={<FamilySettings />} />
            <Route path="/parent/invest" element={<Invest />} />
            <Route path="/parent/invest/etf/:code" element={<EtfDetail />} />
            <Route path="/parent/add-teen" element={<AddTeen />} />
            <Route path="/parent/account" element={<AccountMenu />} />
            <Route path="/parent/account/security" element={<Security />} />
            <Route path="/parent/account/details" element={<Details />} />
            <Route path="/parent/account/delete" element={<DeleteFamily />} />
            <Route path="/parent/teens" element={<Teens />} />
            <Route path="/parent/activity" element={<Activity />} />
            <Route path="/parent/teen-view/:teenId" element={<ParentTeenView />} />
            <Route path="/parent/teen-view/:teenId/:code" element={<ParentTeenFund />} />
          </Route>
          <Route path="/teen/join" element={<TeenJoin />} />
          <Route path="/teen/login" element={<TeenLogin />} />
          <Route element={<TeenArea />}>
            <Route path="/teen" element={<Garden />} />
            <Route path="/teen/tasks" element={<TeenTasks />} />
            <Route path="/teen/credits" element={<TeenCredits />} />
            <Route path="/teen/journey" element={<Journey />} />
            <Route path="/teen/investments" element={<MyInvestments />} />
            <Route path="/teen/investments/:code" element={<FundPage />} />
            <Route path="/teen/learn" element={<Learn />} />
            <Route path="/teen/learn/:id" element={<LearnModule />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ErrorBoundary>
  )
}
