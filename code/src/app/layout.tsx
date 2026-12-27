import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { SITE_DISPLAY_NAME, SITE_NAME, siteUrl } from '@/lib/site'
import { SiteHeader } from '@/components/SiteHeader'
import './globals.css'

const readingFont = localFont({
  src: './fonts/WantedSansVariable.woff2',
  variable: '--font-reading',
  weight: '100 1000',
  display: 'swap',
  fallback: ['Apple SD Gothic Neo', 'Malgun Gothic', 'sans-serif'],
})
const headingFont = localFont({
  src: './fonts/SUITE-Variable.woff2',
  variable: '--font-heading',
  weight: '300 900',
  display: 'swap',
  fallback: ['Apple SD Gothic Neo', 'Malgun Gothic', 'sans-serif'],
})

const DESCRIPTION =
  '개발하다 생긴 궁금증을 직접 실험하고 관련 개념을 읽는 학습 공간.'

/**
 * OG 태그는 장식이 아니라 유입 경로다.
 *
 * 이 서비스는 카톡방에서 출발했고 공유가 핵심 기능이라, 링크를 붙였을 때
 * 제목·설명이 안 뜨면 아무도 안 누른다. Streamlit을 배제한 결정적 이유가 이거였다.
 */
export const metadata: Metadata = {
  // 상대 경로로 쓴 OG 이미지를 절대 주소로 펴는 기준. 없으면 Next가 추론하는데
  // 프로덕션에서 배포마다 바뀌는 임시 주소가 박힌다(lib/site.ts)
  metadataBase: siteUrl(),
  applicationName: SITE_DISPLAY_NAME,
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: DESCRIPTION,
  robots: process.env.VERCEL_ENV === 'preview' ? { index: false, follow: false } : undefined,
  /*
   * 읽기 도구가 주소만 넣어도 피드를 찾게 한다. 이 줄이 없으면 사용자가
   * `/rss.xml`을 직접 알고 쳐야 한다 — 대부분 그러지 않는다.
   */
  alternates: { types: { 'application/rss+xml': '/rss.xml' } },
  /*
   * Search Console 소유권 인증. 값은 콘솔이 발급한다 — 코드에 박으면
   * 저장소가 공개라 상관은 없지만, 프로젝트 밖 값이라 env로 받는다.
   * env가 없으면 태그 자체가 안 나간다.
   */
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: {
      ...(process.env.NAVER_SITE_VERIFICATION ? { 'naver-site-verification': process.env.NAVER_SITE_VERIFICATION } : {}),
      ...(process.env.BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } : {}),
    },
  },
  openGraph: {
    title: SITE_NAME,
    description: DESCRIPTION,
    type: 'website',
    siteName: SITE_NAME,
    locale: 'ko_KR',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_NAME,
    description: DESCRIPTION,
  },
}

// 모바일이 기준이다. 카톡 링크를 타고 들어오니 첫 방문은 대부분 폰이다.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  /*
   * 폰 브라우저의 주소창 색.
   *
   * 지금까지 아무 값도 안 줘서 사이트는 어두운데 주소창만 흰 띠로 남았다.
   * 여기 media 조건은 **시스템 선호**만 볼 수 있어서, 사용자가 헤더에서 고른
   * 테마와는 어긋날 수 있다. 그래서 토글이 meta[name=theme-color]를 직접
   * 갱신한다(`ThemeToggle`). 여기 값은 그 전까지의 첫 화면용이다.
   *
   * 값은 `--surface`와 같아야 한다. 다르면 화면 위쪽에 경계선이 생긴다.
   */
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6fb' },
    { media: '(prefers-color-scheme: dark)', color: '#12192a' },
  ],
}

/*
 * 그리기 전에 테마를 박는다.
 *
 * `globals.css`가 `data-theme`으로 갈리므로 이 속성이 없으면 시스템 다크
 * 사용자에게도 라이트가 나간다. 그래서 첫 픽셀보다 먼저 동기로 돌아야 한다.
 *
 * body의 첫 자식에 둔다. App Router에서 `<head>`를 직접 여는 것은 권장되지
 * 않고, 여기서는 파서가 만나는 즉시 동기로 돌기만 하면 되므로 이 자리가
 * 목적에 맞다.
 *
 * 저장값이 없으면 그때 시스템 선호를 읽는다. 즉 기본은 여전히 시스템을 따르고,
 * 사용자가 고른 뒤에만 그 선택이 이긴다.
 */
const THEME_BOOT = `(function(){try{var s=localStorage.getItem('csqt.theme');var d=s==='dark'||(s!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}})()`

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    /*
     * 아래 부트 스크립트가 하이드레이션 전에 data-theme을 박는다. 리액트가
     * 서버에서 그린 <html>에는 그 속성이 없어 불일치로 잡히므로, 이 요소에
     * 한해 경고를 끈다. 끄지 않으면 매 방문마다 복구 불가 오류가 남는다.
     */
    <html lang="ko" suppressHydrationWarning>
      <body
        className={`${readingFont.variable} ${headingFont.variable} font-sans antialiased`}
      >
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <link rel="stylesheet" href="/site-shell.css" precedence="default" />
        <SiteHeader />
        {children}
      </body>
    </html>
  )
}
