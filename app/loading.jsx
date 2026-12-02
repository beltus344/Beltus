export default function Loading() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-white" role="status" aria-live="polite">
      <div className="text-center">
        <div className="relative mx-auto h-12 w-12">
          <span className="absolute inset-0 animate-ping rounded-full bg-electric-500/20" />
          <span className="absolute inset-2 rounded-full bg-gradient-to-br from-electric-500 to-violet-500" />
        </div>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist-400">Loading Beltus</p>
        <span className="sr-only">Loading page content…</span>
      </div>
    </div>
  );
}
