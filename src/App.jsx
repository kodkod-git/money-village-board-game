import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import Toaster from './components/Toaster'
import RouteGate, { JoinGate } from './auth/RouteGate'

// 홈페이지 방문자가 게임 코드를, 게임 참가자가 홈페이지 코드를 미리 내려받지 않도록
// 모든 페이지를 라우트 단위로 나눠 불러온다.
const HomeLayout = lazy(() => import('./features/homepage/HomeLayout'))
const MainPage = lazy(() => import('./features/homepage/pages/MainPage'))
const AboutPage = lazy(() => import('./features/homepage/pages/AboutPage'))
const CurriculumPage = lazy(() => import('./features/homepage/pages/CurriculumPage'))
const ContactPage = lazy(() => import('./features/homepage/pages/ContactPage'))
const LandingPage = lazy(() => import('./pages/LandingPage'))
const TeamCodeInput = lazy(() => import('./pages/TeamCodeInput'))
const NameInput = lazy(() => import('./pages/NameInput'))
const CharacterSelect = lazy(() => import('./pages/CharacterSelect'))
const Lobby = lazy(() => import('./pages/Lobby'))
const Team = lazy(() => import('./pages/Team'))
const IndividualPage = lazy(() => import('./pages/IndividualPage'))
const RankingPage = lazy(() => import('./pages/RankingPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const OfficialRankingPage = lazy(() => import('./pages/OfficialRankingPage'))
const EconomicReport = lazy(() => import('./pages/EconomicReport'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const SignupPage = lazy(() => import('./pages/SignupPage'))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'))
const TermsPage = lazy(() => import('./pages/legal/TermsPage'))
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const QuizIntro = lazy(() => import('./pages/QuizIntro'))
const QuizPlay = lazy(() => import('./pages/QuizPlay'))
const QuizResult = lazy(() => import('./pages/QuizResult'))
const SynergyIntro = lazy(() => import('./pages/SynergyIntro'))
const SynergyPlay = lazy(() => import('./pages/SynergyPlay'))
const SynergyResult = lazy(() => import('./pages/SynergyResult'))
const ParentGuide = lazy(() => import('./pages/ParentGuide'))

export default function App() {
  return (
    <>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<RouteGate level="member"><HomeLayout /></RouteGate>}>
            <Route path="/" element={<MainPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/curriculum" element={<CurriculumPage />} />
            <Route path="/contact" element={<ContactPage />} />
          </Route>
          <Route path="/game" element={<RouteGate level="classOrMember"><LandingPage /></RouteGate>} />
          <Route path="/join-code" element={<RouteGate level="classOrTeacher"><TeamCodeInput /></RouteGate>} />
          <Route path="/join" element={<JoinGate><NameInput /></JoinGate>} />
          <Route path="/select" element={<RouteGate level="classOrTeacher"><CharacterSelect /></RouteGate>} />
          <Route path="/lobby" element={<RouteGate level="classOrTeacher"><Lobby /></RouteGate>} />
          <Route path="/team/:code" element={<RouteGate level="classOrTeacher"><Team /></RouteGate>} />
          <Route path="/team/:code/individual" element={<RouteGate level="classOrTeacher"><IndividualPage /></RouteGate>} />
          <Route path="/ranking" element={<RouteGate level="member"><RankingPage /></RouteGate>} />
          <Route path="/account" element={<RouteGate level="member"><AccountPage /></RouteGate>} />
          <Route path="/ranking/official" element={<RouteGate level="classOrMember"><OfficialRankingPage /></RouteGate>} />
          <Route path="/result/:sessionId" element={<RankingPage />} />
          <Route path="/result/:sessionId/report" element={<EconomicReport />} />
          <Route path="/result/:sessionId/guide" element={<ParentGuide />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/quiz" element={<QuizIntro />} />
          <Route path="/quiz/play" element={<QuizPlay />} />
          <Route path="/quiz/result/:resultId" element={<QuizResult />} />
          <Route path="/synergy/:citizenType" element={<SynergyIntro />} />
          <Route path="/synergy/:citizenType/play" element={<SynergyPlay />} />
          <Route path="/synergy/:citizenType/result/:resultId" element={<SynergyResult />} />
        </Routes>
      </Suspense>
      <Toaster />
    </>
  )
}
