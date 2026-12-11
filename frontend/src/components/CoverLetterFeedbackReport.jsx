import { CheckCircle2, FileText, Lightbulb, Sparkles } from 'lucide-react';

export default function CoverLetterFeedbackReport({ report, job, coverLetter }) {
  return (
    <section className="space-y-5 rounded-3xl border border-[#d7e2d8] bg-white p-6 shadow-xs md:p-8">
      <div className="space-y-2 border-b border-stone-100 pb-5">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
          <Sparkles className="h-4 w-4" />
          AI 자소서 맞춤 피드백
        </div>
        <h2 className="text-xl font-extrabold text-[#162419]">
          {job?.company ? `${job.company} · ` : ''}{job?.title || '채용 공고 기준 자소서 분석'}
        </h2>
        {coverLetter?.title && (
          <p className="flex items-center gap-1.5 text-xs text-[#546657]">
            <FileText className="h-3.5 w-3.5" />
            {coverLetter.title.replace(/^자소서:\s*/, '')}
          </p>
        )}
      </div>

      <div className="rounded-2xl bg-[#f4f7f4] p-4">
        <h3 className="mb-2 text-sm font-extrabold text-[#162419]">종합 피드백</h3>
        <p className="whitespace-pre-wrap break-words text-sm leading-7 text-[#546657]">
          {report.overall_feedback}
        </p>
      </div>

      {report.strengths?.length > 0 && (
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            잘 드러난 강점
          </h3>
          <ul className="space-y-2">
            {report.strengths.map((strength, index) => (
              <li key={`${strength}-${index}`} className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-sm leading-6 text-[#36513b]">
                {strength}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#162419]">
          <Lightbulb className="h-4 w-4 text-amber-500" />
          공고에 더 잘 맞추기 위한 개선 제안
        </h3>
        {report.improvements?.length > 0 ? (
          report.improvements.map((item, index) => (
            <article key={`${item.section_title}-${index}`} className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-extrabold text-[#162419]">{item.section_title}</h4>
                <span className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900">
                  공고 요구: {item.job_requirement}
                </span>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#546657]">{item.feedback}</p>
              <div className="rounded-xl border border-emerald-100 bg-white p-3">
                <p className="mb-1 text-xs font-extrabold text-emerald-800">개선 예시</p>
                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-[#36513b]">{item.suggested_revision}</p>
              </div>
            </article>
          ))
        ) : (
          <p className="rounded-xl bg-[#f4f7f4] p-4 text-sm text-[#546657]">
            현재 자소서에서 구체적인 개선 항목이 확인되지 않았습니다. 종합 피드백과 공고 요구사항을 확인해 주세요.
          </p>
        )}
      </div>
      <p className="text-xs leading-5 text-[#718174]">
        개선 예시는 원문에 없는 성과나 사실을 추가하지 않도록 작성되었습니다. 실제 경험과 일치하는지 확인한 뒤 반영해 주세요.
      </p>
    </section>
  );
}
