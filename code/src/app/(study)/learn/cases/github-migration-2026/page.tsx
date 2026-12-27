import type { Metadata } from 'next'
import { StudyDesk } from '@/components/library/StudyDesk'
import { CaseLesson } from '@/components/cases/CaseLesson'
import '@/app/case-learning.css'
import { githubCase as casePage } from '../../../../../../data/public-search-pages.json'

export const metadata: Metadata = {
  title: casePage.title,
  description: casePage.description,
  alternates: { canonical: casePage.path },
}

export default function MigrationCasePage() {
  return <StudyDesk section="cases" document reading><CaseLesson /></StudyDesk>
}
