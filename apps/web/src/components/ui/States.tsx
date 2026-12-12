import { AlertTriangle, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';

export function EventCardSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white"
      aria-hidden="true"
    >
      <div className="aspect-[16/10] w-full animate-pulse bg-[#EEEDE8]" />
      <div className="space-y-3 p-5">
        <div className="h-4 w-24 animate-pulse rounded bg-[#EEEDE8]" />
        <div className="h-5 w-3/4 animate-pulse rounded bg-[#EEEDE8]" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-[#EEEDE8]" />
        <div className="flex items-center justify-between pt-2">
          <div className="h-5 w-16 animate-pulse rounded bg-[#EEEDE8]" />
          <div className="h-9 w-24 animate-pulse rounded-lg bg-[#EEEDE8]" />
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6D4CC] bg-white px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F3F2EE] text-[#5C626E]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-base font-semibold text-[#111318]">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-[#5C626E]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-2xl border border-[#FECACA] bg-[#FEF2F2]/60 px-6 py-12 text-center"
    >
      <AlertTriangle className="h-7 w-7 text-[#B91C1C]" aria-hidden="true" />
      <h2 className="mt-3 text-base font-semibold text-[#111318]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[#5C626E]">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function PaginationControls({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1 && page <= 1) return null;

  return (
    <nav
      aria-label="Pagination"
      className="mt-8 flex items-center justify-between border-t border-[#E5E4DF] pt-5"
    >
      <p className="text-sm text-[#5C626E] tabular-nums">
        Page <span className="font-medium text-[#111318]">{page}</span> of{' '}
        <span className="font-medium text-[#111318]">{totalPages}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
