export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-slate-200/75 ${className}`} />;
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <SkeletonBlock className="h-3.5 w-24" />
              <SkeletonBlock className="h-9 w-9 rounded-lg" />
            </div>
            <SkeletonBlock className="h-7 w-16" />
            <SkeletonBlock className="h-3 w-28" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <SkeletonBlock className="h-4 w-40" />
          <SkeletonBlock className="h-3 w-64" />
          <SkeletonBlock className="h-64 w-full rounded-lg" />
        </div>
        <div className="lg:col-span-5 rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <SkeletonBlock className="h-4 w-36" />
          <div className="space-y-3 pt-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-2 border-b border-slate-100 pb-3 last:border-b-0">
                <SkeletonBlock className="h-4 w-3/4" />
                <SkeletonBlock className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function InboxSkeleton() {
  return (
    <div className="grid h-full grid-cols-1 lg:grid-cols-12">
      <div className="divide-y divide-slate-100 border-r border-slate-200 lg:col-span-4 p-4 space-y-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-2 pb-3">
            <div className="flex justify-between">
              <SkeletonBlock className="h-3 w-12" />
              <SkeletonBlock className="h-3 w-14" />
            </div>
            <SkeletonBlock className="h-4 w-4/5" />
            <SkeletonBlock className="h-3 w-2/3" />
          </div>
        ))}
      </div>
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-5 border-r border-slate-200">
        <div className="space-y-4">
          <SkeletonBlock className="h-5 w-2/3" />
          <SkeletonBlock className="h-20 w-3/4 rounded-xl" />
          <SkeletonBlock className="ml-auto h-24 w-3/4 rounded-xl" />
        </div>
        <SkeletonBlock className="h-24 w-full rounded-xl" />
      </div>
      <div className="hidden lg:block lg:col-span-3 p-5 space-y-4">
        <SkeletonBlock className="h-4 w-24" />
        <SkeletonBlock className="h-16 w-full rounded-lg" />
        <SkeletonBlock className="h-9 w-full rounded-lg" />
        <SkeletonBlock className="h-9 w-full rounded-lg" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-slate-100 p-5 space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 pt-3 first:pt-0">
          <div className="space-y-2 flex-1">
            <SkeletonBlock className="h-4 w-1/3" />
            <SkeletonBlock className="h-3 w-1/4" />
          </div>
          <SkeletonBlock className="h-6 w-20 rounded-full" />
          <SkeletonBlock className="h-8 w-24 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
            <SkeletonBlock className="h-3.5 w-28" />
            <SkeletonBlock className="h-7 w-20" />
            <SkeletonBlock className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <SkeletonBlock className="h-4 w-44" />
          <SkeletonBlock className="h-72 w-full rounded-lg" />
        </div>
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <SkeletonBlock className="h-4 w-36" />
          <SkeletonBlock className="mx-auto h-52 w-52 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function CardListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <SkeletonBlock className="h-5 w-16 rounded-full" />
            <SkeletonBlock className="h-5 w-20 rounded-full" />
          </div>
          <SkeletonBlock className="h-5 w-1/2" />
          <SkeletonBlock className="h-12 w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}
