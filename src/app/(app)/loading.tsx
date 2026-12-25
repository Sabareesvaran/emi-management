// Shown inside the app layout (sidebar + header stay visible) while a page loads.
const Bone = ({ className = "" }: { className?: string }) => <div className={`rounded-md bg-slate-200/70 ${className}`} />;

export default function Loading() {
  return (
    <div className="animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading page">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Bone className="h-6 w-48" />
          <Bone className="h-3.5 w-72 max-w-[70vw]" />
        </div>
        <Bone className="h-9 w-32 rounded-lg" />
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <Bone className="h-3 w-20" />
            <Bone className="mt-3 h-6 w-24" />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex gap-3 border-b border-slate-100 p-4">
          <Bone className="h-9 flex-1 rounded-lg" />
          <Bone className="hidden h-9 w-40 rounded-lg sm:block" />
          <Bone className="hidden h-9 w-40 rounded-lg sm:block" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3.5">
              <Bone className="h-8 w-8 rounded-full" />
              <Bone className="h-3.5 w-1/4" />
              <Bone className="h-3.5 w-1/6" />
              <Bone className="hidden h-3.5 w-1/5 md:block" />
              <Bone className="ml-auto h-5 w-16 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
