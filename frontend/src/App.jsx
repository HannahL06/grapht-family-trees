import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import ProtectedRoute from './components/ProtectedRoute'
import ContactPage from './pages/ContactPage'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import MemberPage from './pages/MemberPage'
import MemberTreesPage from './pages/MemberTreesPage'
import MembersPage from './pages/MembersPage'
import RegisterPage from './pages/RegisterPage'
import SettingsPage from './pages/SettingsPage'
import Styleguide from './pages/Styleguide'
import TreesPage from './pages/TreesPage'
import TreeView from './pages/TreeView'
import { ThemeProvider } from './theme'

const protectedPage = (page) => <ProtectedRoute>{page}</ProtectedRoute>

function App() {
  // One theme state for every page (the saved or OS theme); the switch
  // itself lives in Settings, which reads and changes this same state.
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/trees" element={protectedPage(<TreesPage />)} />
            <Route path="/trees/:id" element={protectedPage(<TreeView />)} />
            <Route path="/trees/:id/members" element={protectedPage(<MembersPage />)} />
            <Route path="/trees/:id/members/:personId" element={protectedPage(<MemberPage />)} />
            <Route path="/members" element={protectedPage(<MemberTreesPage />)} />
            <Route path="/settings" element={protectedPage(<SettingsPage />)} />
            <Route path="/contact" element={protectedPage(<ContactPage />)} />
            <Route path="/styleguide" element={<Styleguide />} />
            {/* anything unknown goes to the landing page */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ErrorBoundary>
    </ThemeProvider>
  )
}

export default App
