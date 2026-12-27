import { SiteFooter } from '@/components/SiteFooter'
import { SyncAgent } from '@/components/SyncAgent'

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* 로그인한 사람의 기록을 계정과 합친다. 아무것도 안 그린다 (C4) */}
      <SyncAgent />
      {children}
      <SiteFooter />
    </>
  )
}
