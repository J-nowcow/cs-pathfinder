import origins from '../../site-origins.json'

const LOCAL = 'http://localhost:3000'
export const PUBLIC_SITE_ORIGIN = origins.publicOrigin
export const PREVIOUS_SITE_ORIGIN = origins.previousOrigin

function resolve(): string {
  if (process.env.VERCEL_ENV === 'production') return PUBLIC_SITE_ORIGIN

  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (explicit) return explicit

  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`
  }

  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  return production ? `https://${production}` : LOCAL
}

export const SITE_URL = resolve()

export function siteUrl(): URL {
  try {
    return new URL(SITE_URL)
  } catch {
    // 환경변수에 오타가 나면 빌드가 아니라 미리보기만 조용히 깨진다.
    // 로컬로 떨어뜨리고 넘어간다. 태그가 없는 것보다는 낫다.
    return new URL(LOCAL)
  }
}

/**
 * 기본 공유 이미지 경로.
 *
 * 트리마다 다른 이미지를 그리려면 Satori에 한글 폰트를 실어야 한다. 지금은
 * 한 장으로 간다. 카톡 카드는 제목을 따로 보여주므로 어느 질문인지는 거기서 읽힌다.
 */
export const OG_IMAGE_PATH = '/opengraph-image.png'

/**
 * 공유 태그 한 벌.
 *
 * **generateMetadata가 openGraph를 반환하면 Next가 파일 규약(app/opengraph-image.png)을
 * 합쳐주지 않는다.** 그래서 페이지마다 이미지를 직접 넣어야 하는데, 이걸 두 번
 * 빠뜨렸다. 하필 공유 링크에만 썸네일이 없어지는 형태라 눈에도 잘 안 띈다.
 *
 * 페이지가 늘 때마다 같은 실수가 나므로 한 자리에 모은다. 절대 주소는
 * metadataBase가 펴준다.
 */
/**
 * 서비스 이름.
 *
 * 한 곳에만 둔다. 전에는 `layout.tsx`의 상수와 페이지마다 손으로 적은 제목이
 * 따로 놀아서, 이름을 바꿨을 때 **네 곳에 옛 이름이 남았다**. `/questions`와
 * `/map`의 공유 카드 제목이 그랬다.
 */
export const SITE_NAME = '별타래'
export const SITE_NAME_EN = 'StarSkein'
export const SITE_DISPLAY_NAME = `${SITE_NAME} · ${SITE_NAME_EN}`

export function socialMeta(args: {
  /** 이 화면의 이름만 준다. 뒤에 서비스 이름은 여기서 붙인다 */
  title: string
  description: string
  /** 질문·트리처럼 내용이 있는 문서면 article. 기본은 website */
  type?: 'article' | 'website'
  path?: string
}) {
  const image = { url: OG_IMAGE_PATH, alt: SITE_DISPLAY_NAME }

  /*
   * 공유 카드에는 서비스 이름을 직접 붙인다.
   *
   * 브라우저 제목은 루트 레이아웃의 `template`(`%s · 이름`)이 붙여주지만
   * openGraph·twitter에는 그 규칙이 안 먹는다. 카톡에 붙였을 때 어디서 온
   * 링크인지가 안 보이면 안 누른다.
   */
  const full = `${args.title} · ${SITE_NAME}`
  const canonical = args.path ? new URL(args.path, siteUrl()).href : undefined

  return {
    /*
     * **`title`을 안 내놓고 있었다.**
     *
     * openGraph와 twitter만 채우고 있어서, 이걸 쓰는 화면은 전부 브라우저
     * 제목이 루트 기본값으로 떨어졌다 — `/questions`도 `/map`도 탭 이름이
     * 같은 서비스 이름으로만 표시됐다. 탭을 여러 개 띄우면 어느 것이 무엇인지 모른다.
     */
    title: args.title,
    description: args.description,
    ...(canonical ? { alternates: { canonical, types: { 'application/rss+xml': '/rss.xml' } } } : {}),
    openGraph: {
      title: full,
      description: args.description,
      type: args.type ?? 'website',
      locale: 'ko_KR',
      siteName: SITE_NAME,
      images: [image],
      ...(canonical ? { url: canonical } : {}),
    },
    twitter: {
      card: 'summary_large_image' as const,
      title: full,
      description: args.description,
      images: [{ ...image, url: '/twitter-image.png' }],
    },
  }
}
