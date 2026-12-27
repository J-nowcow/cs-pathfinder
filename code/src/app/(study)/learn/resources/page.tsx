import { learningMetadata } from '@/lib/seo/learning'
import { LearningSeo } from '@/components/library/LearningSeo'
import { LearningAreas } from '@/components/LearningAreas'
import { StudyDesk } from '@/components/library/StudyDesk'

export const metadata = learningMetadata('/learn/resources')

export default function LearningResources() {
  return (
    <StudyDesk section="resources">
      <LearningSeo path="/learn/resources" breadcrumbs={false} />
      <LearningAreas />
    </StudyDesk>
  )
}
