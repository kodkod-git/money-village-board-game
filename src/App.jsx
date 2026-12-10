import { lazy, Suspense } from 'react'
import { Routes, Route } from 'react-router-dom'
import Toaster from './components/Toaster'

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
const OfficialRankingPage = lazy(() => import('./pages/OfficialRankingPage'))
const EconomicReport = lazy(() => import('./pages/EconomicReport'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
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
          <Route element={<HomeLayout />}>
            <Route path="/" element={<MainPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/curriculum" element={<CurriculumPage />} />
            <Route path="/contact" element={<ContactPage />} />
          </Route>
          <Route path="/game" element={<LandingPage />} />
          <Route path="/join-code" element={<TeamCodeInput />} />
          <Route path="/join" element={<NameInput />} />
          <Route path="/select" element={<CharacterSelect />} />
          <Route path="/lobby" element={<Lobby />} />
          <Route path="/team/:code" element={<Team />} />
          <Route path="/team/:code/individual" element={<IndividualPage />} />
          <Route path="/ranking" element={<RankingPage />} />
          <Route path="/ranking/official" element={<OfficialRankingPage />} />
          <Route path="/result/:sessionId" element={<RankingPage />} />
          <Route path="/result/:sessionId/report" element={<EconomicReport />} />
          <Route path="/result/:sessionId/guide" element={<ParentGuide />} />
          <Route path="/login" element={<LoginPage />} />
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
