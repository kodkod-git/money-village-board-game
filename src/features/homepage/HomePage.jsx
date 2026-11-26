import useBodyClass from '../../hooks/useBodyClass'
import {
  NAV_ITEMS, HEADER_ACTIONS, HERO, ABOUT, CURRICULUM,
  GAME_INTRO, TEACHERS, GALLERY, CONTACT,
} from './homeContent'
import HomeHeader from './components/HomeHeader'
import HeroSection from './components/HeroSection'
import AboutSection from './components/AboutSection'
import CurriculumSection from './components/CurriculumSection'
import GameIntroSection from './components/GameIntroSection'
import TeacherSection from './components/TeacherSection'
import GallerySection from './components/GallerySection'
import HomeFooter from './components/HomeFooter'
import styles from './HomePage.module.css'

export default function HomePage() {
  // 앱 공통 폰 프레임(#root 430px 카드)을 풀고 일반 웹페이지처럼 스크롤한다.
  useBodyClass('home-mode')

  return (
    <div id="top" className={styles.page}>
      <HomeHeader navItems={NAV_ITEMS} actions={HEADER_ACTIONS} />
      <main>
        <HeroSection hero={HERO} />
        <AboutSection about={ABOUT} />
        <CurriculumSection curriculum={CURRICULUM} />
        <GameIntroSection gameIntro={GAME_INTRO} />
        <TeacherSection teachers={TEACHERS} />
        <GallerySection gallery={GALLERY} />
      </main>
      <HomeFooter contact={CONTACT} />
    </div>
  )
}
