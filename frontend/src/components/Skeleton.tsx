export function SkeletonLine({ w = "w-full", h = "h-3" }: { w?: string; h?: string }) {
  return <div className={`skeleton ${w} ${h}`} />;
}

export function SkeletonCard() {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
      <SkeletonLine w="w-1/3" h="h-4" />
      <SkeletonLine w="w-2/3" h="h-3" />
      <SkeletonLine w="w-1/2" h="h-2" />
    </div>
  );
}

export function SkeletonRow() {
  return (
    <div className="flex items-center gap-4 px-5 py-4 border-b border-[var(--border)]">
      <SkeletonLine w="w-8" h="h-8" />
      <div className="flex-1 space-y-2">
        <SkeletonLine w="w-1/3" h="h-3" />
        <SkeletonLine w="w-1/4" h="h-2" />
      </div>
      <SkeletonLine w="w-16" h="h-2" />
    </div>
  );
}

export function SkeletonStat() {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 flex items-center gap-4">
      <div className="skeleton w-10 h-10 rounded-lg" />
      <div className="space-y-2">
        <SkeletonLine w="w-12" h="h-5" />
        <SkeletonLine w="w-20" h="h-2" />
      </div>
    </div>
  );
}
