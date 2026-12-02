import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import useBodyClass from '../../hooks/useBodyClass'
import HomeHeader from './components/HomeHeader'
import HomeFooter from './components/HomeFooter'
import { NAV_ITEMS, HEADER_CTA, FOOTER, CONTACT_EMAIL } from './content/common'
import layout from './homeLayout.module.css'

/** 홈페이지 4개 페이지의 공통 틀. 페이지를 옮겨도 헤더·푸터·home-mode는 유지된다. */
export default function HomeLayout() {
  // 앱 공통 폰 프레임(#root 430px 카드)을 풀고 일반 웹페이지처럼 스크롤한다.
  useBodyClass('home-mode')
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className={layout.page}>
      <HomeHeader navItems={NAV_ITEMS} cta={HEADER_CTA} />
      <main className={layout.main}>
        {/* 하위 페이지는 lazy라서, 불러오는 동안 헤더·푸터가 사라지지 않도록 여기서 기다린다. */}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
      <HomeFooter footer={FOOTER} email={CONTACT_EMAIL} />
    </div>
  )
}
