import { RotateCcw, Building2, CheckCircle2 } from 'lucide-react';

export default function CustomTemplateSheet({
  schema,
  fileName,
  fontScale,
  setFontScale,
  onReset,
}) {
  const pages = schema?.pages || [];
  if (!pages.length) return null;

  return (
    <div className="space-y-3">
      {/* 상단 양식 컨트롤 바 (인쇄 시 숨김) */}
      <div className="bg-[#f2f8f3] px-4 py-2.5 rounded-2xl border border-[#b5d9be] flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
        <div className="flex items-center gap-2 font-extrabold text-[#162419]">
          <Building2 className="w-4 h-4 text-[#2f6f44]" />
          <span>기업 양식 실제 미리보기 ({fileName})</span>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-[#2f6f44] text-[10px] font-bold border border-[#b5d9be]">
            <CheckCircle2 className="w-3 h-3" /> 저장 파일과 100% 동일
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-white border border-[#d7e2d8] rounded-lg overflow-hidden text-[11px] font-bold">
            <span className="px-2 text-[#546657]">배율</span>
            {[85, 95, 100, 110].map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => setFontScale(scale)}
                className={
                  'px-2 py-1 cursor-pointer transition ' +
                  (fontScale === scale ? 'bg-[#2f6f44] text-white' : 'hover:bg-[#e3f0e5] text-[#162419]')
                }
              >
                {scale}%
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-lg text-[11px] font-extrabold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>기본 양식 복귀</span>
          </button>
        </div>
      </div>

      {/* 실제 작성된 기업 양식 페이지 이미지 렌더링 */}
      <div
        id="resume-a4-sheet"
        style={{ zoom: `${fontScale}%` }}
        className="space-y-4 print:space-y-0"
      >
        {pages.map((b64, idx) => (
          <div
            key={idx}
            className="bg-white rounded-2xl border border-[#d7e2d8] shadow-sm overflow-hidden print:border-0 print:shadow-none"
          >
            <img
              src={`data:image/png;base64,${b64}`}
              alt={`기업 양식 ${idx + 1}페이지`}
              className="w-full h-auto block"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
