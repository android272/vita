import { Placeholder } from '@vita/ui';

export default function HomePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-lg rounded-2xl border border-black/10 bg-white/80 p-10 shadow-sm dark:border-white/10 dark:bg-white/5">
        <Placeholder title="Vita" message="Your kitchen, on your own server." />
        <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
          Placeholder home page for the Phase 1 web app.
        </p>
      </div>
    </main>
  );
}
