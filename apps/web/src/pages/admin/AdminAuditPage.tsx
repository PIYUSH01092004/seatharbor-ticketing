import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatEventDate } from '../../components/events/EventCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, PaginationControls } from '../../components/ui/States';
import { apiRequest } from '../../lib/api';
import type { AuditLogItem, PaginatedResponse } from '../../lib/types';

const AUDIT_ACTIONS = [
  'BOOKING_CREATED',
  'BOOKING_CANCELLED',
  'TICKET_CHECKED_IN',
  'EVENT_CREATED',
  'EVENT_UPDATED',
  'EVENT_DELETED',
  'SEATS_ADDED',
  'USER_REGISTERED',
  'SEED_DATABASE',
];

export function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit', page, actionFilter, debouncedQuery],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (actionFilter) params.set('action', actionFilter);
      if (debouncedQuery) params.set('q', debouncedQuery);
      return apiRequest<PaginatedResponse<AuditLogItem>>(`/admin/audit-logs?${params.toString()}`);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#111318]">Audit Timeline</h2>
        <p className="text-sm text-[#5C626E]">
          Append-only trace of administrative mutations, inventory changes, bookings, and
          cancellations.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E5E4DF] bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <label htmlFor="admin-audit-search" className="sr-only">
            Search audit trail by actor, action, or entity ID
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5C626E]"
            aria-hidden="true"
          />
          <input
            id="admin-audit-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search actor email, entity ID, or action…"
            className="h-10 w-full rounded-lg border border-[#E5E4DF] pr-3 pl-9 text-sm"
          />
        </div>

        <div>
          <label htmlFor="admin-audit-action" className="sr-only">
            Filter by audit action
          </label>
          <select
            id="admin-audit-action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
          >
            <option value="">All actions</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </div>
      </div>

      {auditQuery.isLoading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-[#E5E4DF] bg-white" />
      ) : auditQuery.isError ? (
        <ErrorState
          message="Could not fetch audit timeline."
          onRetry={() => void auditQuery.refetch()}
        />
      ) : !auditQuery.data?.items.length ? (
        <EmptyState
          title={
            actionFilter || debouncedQuery ? 'No matching audit records' : 'No audit events yet'
          }
          description={
            actionFilter || debouncedQuery
              ? 'No audit trail records match the active filter criteria.'
              : 'Actions taken across the platform will appear here chronologically.'
          }
          action={
            actionFilter || debouncedQuery ? (
              <Button
                variant="outline"
                onClick={() => {
                  setActionFilter('');
                  setSearchInput('');
                  setDebouncedQuery('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {auditQuery.data.items.map((log) => (
            <article
              key={log.id}
              className="rounded-2xl border border-[#E5E4DF] bg-white p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="accent">{log.action}</Badge>
                  <span className="font-mono text-xs text-[#5C626E]">
                    {log.entityType}:{log.entityId}
                  </span>
                </div>
                <span className="text-xs text-[#5C626E]">{formatEventDate(log.createdAt)}</span>
              </div>

              <p className="mt-2 text-xs text-[#5C626E]">
                Actor:{' '}
                <strong className="text-[#111318]">
                  {log.actorEmail ?? log.actorId ?? 'System'}
                </strong>{' '}
                ({log.actorRole})
                {log.requestId && (
                  <>
                    {' '}
                    · Correlation ID: <span className="font-mono">{log.requestId}</span>
                  </>
                )}
              </p>

              {(log.beforeState != null || log.afterState != null) && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {log.beforeState != null && (
                    <pre className="overflow-x-auto rounded-lg bg-[#FAF9F6] p-2.5 font-mono text-xs text-[#5C626E]">
                      Before: {JSON.stringify(log.beforeState, null, 2)}
                    </pre>
                  )}
                  {log.afterState != null && (
                    <pre className="overflow-x-auto rounded-lg bg-[#FAF9F6] p-2.5 font-mono text-xs text-[#111318]">
                      After: {JSON.stringify(log.afterState, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </article>
          ))}

          <PaginationControls
            page={auditQuery.data.meta.page}
            totalPages={auditQuery.data.meta.totalPages}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
