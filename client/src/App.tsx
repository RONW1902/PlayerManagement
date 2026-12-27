import { useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider.tsx'
import { ToastProvider } from './components/ToastProvider.tsx'
import { ModuleRoute, ProtectedRoute } from './components/ProtectedRoute.tsx'
import AdminPage from './pages/AdminPage.tsx'
import { AppLayout } from './components/layouts/AppLayout.tsx'
import { useAuth } from './hooks/useAuth.ts'
import { Spinner } from './components/ui/Spinner.tsx'
import AuthPage from './pages/AuthPage.tsx'
import HomePage from './pages/HomePage.tsx'
import RaidTeamsPage from './pages/RaidTeamsPage.tsx'
import GameplayPage from './pages/GameplayPage.tsx'
import AnnouncementsPage from './pages/AnnouncementsPage.tsx'
import BiddingPage from './pages/BiddingPage.tsx'
import MembersPage from './pages/MembersPage.tsx'
import EventsPage from './pages/EventsPage.tsx'
import SuggestionsPage from './pages/SuggestionsPage.tsx'
import ForumPage from './pages/ForumPage.tsx'
import ProfilePage from './pages/ProfilePage.tsx'
import SettingsPage from './pages/SettingsPage.tsx'

function PublicAuth({ register = false }: { register?: boolean }) {
  const { loading } = useAuth()
  if (loading) return <Spinner />
  return <AuthPage key={register ? 'register' : 'login'} register={register} />
}

function guildRoutes(admin = false) {
  const modules = [
    { path: 'raids', permission: 'view_raids', element: <RaidTeamsPage /> },
    { path: 'gameplay', permission: 'view_gameplay', element: <GameplayPage /> },
    { path: 'announcements', permission: 'view_announcements', element: <AnnouncementsPage /> },
    { path: 'bidding', permission: 'view_bidding', element: <BiddingPage /> },
    { path: 'members', permission: 'view_members', element: <MembersPage /> },
    { path: 'events', permission: 'view_events', element: <EventsPage /> },
    { path: 'suggestions', permission: 'view_suggestions', element: <SuggestionsPage /> },
    { path: 'forum', permission: 'view_forum', element: <ForumPage /> },
  ] as const

  return (
    <>
      <Route index element={<HomePage />} />
      {modules.map((module) => (
        <Route key={module.path} element={<ModuleRoute permission={module.permission} />}>
          <Route path={module.path} element={module.element} />
        </Route>
      ))}
      {!admin && <Route path="profile" element={<ProfilePage />} />}
      <Route path="settings" element={<SettingsPage />} />
      <Route
        path="*"
        element={
          <div className="p-8 text-center">
            <h1 className="mb-3 text-xl font-semibold">Page not found</h1>
            <Link to={admin ? '/admin' : '/'} className="text-accent hover:underline">
              {admin ? 'Return to administration' : 'Return to dashboard'}
            </Link>
          </div>
        }
      />
    </>
  )
}

function App() {
  useEffect(() => {
    const theme = localStorage.getItem('ragnarok-theme') === 'light' ? 'light' : 'dark'
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.classList.toggle('light', theme === 'light')
  }, [])

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<PublicAuth />} />
            <Route path="/register" element={<PublicAuth register />} />
            <Route element={<ProtectedRoute admin />}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>
            <Route path="/admin/guilds/:guildId" element={<ProtectedRoute admin />}>
              <Route element={<AppLayout />}>
                {guildRoutes(true)}
              </Route>
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/homepage" element={<Navigate to="/" replace />} />
                <Route path="/home" element={<Navigate to="/" replace />} />
                {guildRoutes()}
              </Route>
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
