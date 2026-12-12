import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
      <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#1D4ED8]">
        404
      </p>
      <h1 className="mt-3 font-serif text-4xl font-normal text-[#111318]">Page not found</h1>
      <p className="mt-3 text-sm text-[#5C626E]">
        The page you requested does not exist or has moved.
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <Link
          to="/"
          className="inline-flex min-h-[42px] items-center rounded-lg bg-[#111318] px-5 text-sm font-medium text-white hover:bg-[#272B33]"
        >
          Return Home
        </Link>
        <Link
          to="/events"
          className="inline-flex min-h-[42px] items-center rounded-lg border border-[#E5E4DF] bg-white px-5 text-sm font-medium text-[#111318] hover:bg-[#F3F2EE]"
        >
          Browse Events
        </Link>
      </div>
    </div>
  );
}
