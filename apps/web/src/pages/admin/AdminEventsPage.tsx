import { zodResolver } from '@hookform/resolvers/zod';
import {
  addSeatsSchema,
  CATEGORY_LABELS,
  createEventSchema,
  EVENT_CATEGORIES,
  formatCurrencyCents,
  updateEventSchema,
  type AddSeatsInput,
  type CreateEventInput,
  type UpdateEventInput,
} from '@seatharbor/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Plus, PlusCircle, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { formatEventDate } from '../../components/events/EventCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { EmptyState, ErrorState, PaginationControls } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { ApiClientError, apiRequest } from '../../lib/api';
import type { EventItem, PaginatedResponse } from '../../lib/types';

function toLocalDatetimeInputValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs text-[#B91C1C]">
      {message}
    </p>
  );
}

export function AdminEventsPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EventItem | null>(null);
  const [addSeatsTarget, setAddSeatsTarget] = useState<EventItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const eventsQuery = useQuery({
    queryKey: ['admin', 'events', page],
    queryFn: () => apiRequest<PaginatedResponse<EventItem>>(`/admin/events?page=${page}&limit=15`),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin'] });
    void queryClient.invalidateQueries({ queryKey: ['events'] });
  };

  const createForm = useForm({
    resolver: zodResolver(createEventSchema),
    defaultValues: {
      eventCode: '',
      name: '',
      description: '',
      venue: '',
      organizer: 'SeatHarbor Live',
      category: 'CONCERT',
      startsAt: toLocalDatetimeInputValue(),
      ticketPrice: 49,
      availableSeats: 100,
      imageUrl: '',
    },
  });

  const editForm = useForm({
    resolver: zodResolver(updateEventSchema),
    defaultValues: {
      eventCode: '',
      name: '',
      description: '',
      venue: '',
      organizer: 'SeatHarbor Live',
      category: 'CONCERT',
      startsAt: '',
      ticketPrice: 0,
      status: 'PUBLISHED' as 'PUBLISHED' | 'CANCELLED',
      imageUrl: '',
    },
  });

  const seatsForm = useForm({
    resolver: zodResolver(addSeatsSchema),
    defaultValues: { seats: 25 },
  });

  const openCreateModal = () => {
    setModalError(null);
    createForm.reset({
      eventCode: '',
      name: '',
      description: '',
      venue: '',
      organizer: 'SeatHarbor Live',
      category: 'CONCERT',
      startsAt: toLocalDatetimeInputValue(),
      ticketPrice: 49,
      availableSeats: 100,
      imageUrl: '',
    });
    setCreateOpen(true);
  };

  const openEditModal = (evt: EventItem) => {
    setModalError(null);
    editForm.reset({
      eventCode: evt.eventCode,
      name: evt.name,
      description: evt.description,
      venue: evt.venue,
      organizer: evt.organizer,
      category: evt.category,
      startsAt: toLocalDatetimeInputValue(evt.startsAt),
      ticketPrice: evt.ticketPrice,
      status: evt.status,
      imageUrl: evt.imageUrl,
    });
    setEditTarget(evt);
  };

  const openAddSeatsModal = (evt: EventItem) => {
    setModalError(null);
    seatsForm.reset({ seats: 25 });
    setAddSeatsTarget(evt);
  };

  const createMutation = useMutation({
    mutationFn: (data: CreateEventInput) =>
      apiRequest<EventItem>('/events', {
        method: 'POST',
        body: {
          ...data,
          startsAt: new Date(data.startsAt).toISOString(),
          organizer: data.organizer || undefined,
          imageUrl: data.imageUrl || undefined,
        },
      }),
    onSuccess: (created) => {
      setCreateOpen(false);
      createForm.reset();
      invalidateAll();
      pushToast(`Created event ${created.eventCode}.`, 'success');
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Failed to create event.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: UpdateEventInput) => {
      if (!editTarget) throw new Error('No event');
      return apiRequest<EventItem>(`/events/${editTarget.id}`, {
        method: 'PUT',
        body: {
          eventCode: data.eventCode,
          name: data.name,
          description: data.description ?? '',
          venue: data.venue,
          organizer: data.organizer ?? '',
          category: data.category,
          startsAt: new Date(data.startsAt).toISOString(),
          ticketPrice: data.ticketPrice,
          status: data.status,
          imageUrl: data.imageUrl ?? '',
        },
      });
    },
    onSuccess: (updated) => {
      setEditTarget(null);
      invalidateAll();
      pushToast(`Updated ${updated.eventCode}.`, 'success');
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Failed to update event.');
    },
  });

  const addSeatsMutation = useMutation({
    mutationFn: (data: AddSeatsInput) => {
      if (!addSeatsTarget) throw new Error('No target');
      return apiRequest<EventItem>(`/events/${addSeatsTarget.id}/add-seats`, {
        method: 'POST',
        body: { seats: data.seats },
      });
    },
    onSuccess: (updated) => {
      setAddSeatsTarget(null);
      seatsForm.reset({ seats: 25 });
      invalidateAll();
      pushToast(
        `Added seats to ${updated.eventCode}. Now ${updated.availableSeats} available.`,
        'success',
      );
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Failed to add seats.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ deleted: true; id: string }>(`/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null);
      if (eventsQuery.data?.items.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
      invalidateAll();
      pushToast('Event deleted.', 'success');
    },
    onError: (err) => {
      setModalError(err instanceof ApiClientError ? err.message : 'Failed to delete event.');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#111318]">Events & Inventory</h2>
          <p className="text-sm text-[#5C626E]">
            Create events, update pricing without rewriting past bookings, and release additional
            seats atomically.
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Event
        </Button>
      </div>

      {eventsQuery.isLoading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-[#E5E4DF] bg-white" />
      ) : eventsQuery.isError ? (
        <ErrorState
          message="Could not load admin event inventory."
          onRetry={() => void eventsQuery.refetch()}
        />
      ) : !eventsQuery.data?.items.length ? (
        <EmptyState
          title="No events yet"
          description="Create your first concert, conference, sports fixture, or theatre event."
          action={<Button onClick={openCreateModal}>Create First Event</Button>}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-xs uppercase tracking-wider text-[#5C626E]">
                <tr>
                  <th className="px-4 py-3 font-medium">Event</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Schedule</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  <th className="px-4 py-3 font-medium">Seats</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA]">
                {eventsQuery.data.items.map((evt) => {
                  const hasBookings = (evt.bookingCount ?? 0) > 0;
                  return (
                    <tr key={evt.id} className="hover:bg-[#FAF9F6]/60">
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-[#111318]">{evt.name}</p>
                        <p className="font-mono text-xs text-[#5C626E]">
                          {evt.eventCode} · {evt.venue}
                          {hasBookings ? ` · ${evt.bookingCount} booking(s)` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone="neutral">{CATEGORY_LABELS[evt.category]}</Badge>
                      </td>
                      <td className="px-4 py-3.5 text-[#5C626E]">
                        {formatEventDate(evt.startsAt)}
                      </td>
                      <td className="px-4 py-3.5 font-medium tabular-nums">
                        {formatCurrencyCents(evt.ticketPriceCents, evt.currency)}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">
                        <span className="font-medium text-[#111318]">{evt.availableSeats}</span>{' '}
                        <span className="text-[#5C626E]">/ {evt.totalSeats}</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          tone={
                            evt.status === 'CANCELLED' || evt.isSoldOut
                              ? 'danger'
                              : evt.lifecycleState === 'UPCOMING'
                                ? 'success'
                                : 'warning'
                          }
                        >
                          {evt.status === 'CANCELLED'
                            ? 'CANCELLED'
                            : evt.isSoldOut && evt.lifecycleState === 'UPCOMING'
                              ? 'SOLD OUT'
                              : evt.lifecycleState}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={
                              evt.status === 'CANCELLED' || evt.lifecycleState !== 'UPCOMING'
                            }
                            title={
                              evt.status === 'CANCELLED'
                                ? 'Cancelled events cannot receive additional seats'
                                : evt.lifecycleState !== 'UPCOMING'
                                  ? 'Only upcoming events can receive additional seats'
                                  : undefined
                            }
                            onClick={() => openAddSeatsModal(evt)}
                            aria-label={`Add seats to ${evt.name}`}
                          >
                            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Seats
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(evt)}
                            aria-label={`Edit ${evt.name}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={hasBookings}
                            title={
                              hasBookings
                                ? 'Protected: events with booking records cannot be deleted (cancel status instead)'
                                : undefined
                            }
                            className="border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:border-[#E5E4DF] disabled:text-[#5C626E]"
                            onClick={() => {
                              setModalError(null);
                              setDeleteTarget(evt);
                            }}
                            aria-label={`Delete ${evt.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <PaginationControls
              page={eventsQuery.data.meta.page}
              totalPages={eventsQuery.data.meta.totalPages}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}

      {/* Create Event Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Event"
        description="Publish a new event with unique event code and initial seat capacity."
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={createForm.handleSubmit((values) => {
            setModalError(null);
            createMutation.mutate(values);
          })}
          noValidate
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="create-code" className="block text-xs font-medium text-[#111318]">
              Event Code
            </label>
            <input
              id="create-code"
              aria-invalid={Boolean(createForm.formState.errors.eventCode)}
              aria-describedby={
                createForm.formState.errors.eventCode ? 'create-code-err' : undefined
              }
              {...createForm.register('eventCode')}
              placeholder="SH-CONF-2026-99"
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError
              id="create-code-err"
              message={createForm.formState.errors.eventCode?.message}
            />
          </div>

          <div>
            <label htmlFor="create-category" className="block text-xs font-medium text-[#111318]">
              Category
            </label>
            <select
              id="create-category"
              aria-invalid={Boolean(createForm.formState.errors.category)}
              aria-describedby={createForm.formState.errors.category ? 'create-cat-err' : undefined}
              {...createForm.register('category')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
            >
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <FieldError
              id="create-cat-err"
              message={createForm.formState.errors.category?.message}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="create-name" className="block text-xs font-medium text-[#111318]">
              Event Name
            </label>
            <input
              id="create-name"
              aria-invalid={Boolean(createForm.formState.errors.name)}
              aria-describedby={createForm.formState.errors.name ? 'create-name-err' : undefined}
              {...createForm.register('name')}
              placeholder="Distributed Systems Workshop"
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError id="create-name-err" message={createForm.formState.errors.name?.message} />
          </div>

          <div>
            <label htmlFor="create-venue" className="block text-xs font-medium text-[#111318]">
              Venue
            </label>
            <input
              id="create-venue"
              aria-invalid={Boolean(createForm.formState.errors.venue)}
              aria-describedby={createForm.formState.errors.venue ? 'create-venue-err' : undefined}
              {...createForm.register('venue')}
              placeholder="Harbor Auditorium"
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError
              id="create-venue-err"
              message={createForm.formState.errors.venue?.message}
            />
          </div>

          <div>
            <label htmlFor="create-starts" className="block text-xs font-medium text-[#111318]">
              Date & Time
            </label>
            <input
              id="create-starts"
              type="datetime-local"
              aria-invalid={Boolean(createForm.formState.errors.startsAt)}
              aria-describedby={
                createForm.formState.errors.startsAt ? 'create-starts-err' : undefined
              }
              {...createForm.register('startsAt')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError
              id="create-starts-err"
              message={createForm.formState.errors.startsAt?.message}
            />
          </div>

          <div>
            <label htmlFor="create-price" className="block text-xs font-medium text-[#111318]">
              Ticket Price (USD)
            </label>
            <input
              id="create-price"
              type="number"
              step="0.01"
              min="0"
              aria-invalid={Boolean(createForm.formState.errors.ticketPrice)}
              aria-describedby={
                createForm.formState.errors.ticketPrice ? 'create-price-err' : undefined
              }
              {...createForm.register('ticketPrice', { valueAsNumber: true })}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm tabular-nums"
            />
            <FieldError
              id="create-price-err"
              message={createForm.formState.errors.ticketPrice?.message}
            />
          </div>

          <div>
            <label htmlFor="create-seats" className="block text-xs font-medium text-[#111318]">
              Initial Seats
            </label>
            <input
              id="create-seats"
              type="number"
              min="1"
              step="1"
              aria-invalid={Boolean(createForm.formState.errors.availableSeats)}
              aria-describedby={
                createForm.formState.errors.availableSeats ? 'create-seats-err' : undefined
              }
              {...createForm.register('availableSeats', { valueAsNumber: true })}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm tabular-nums"
            />
            <FieldError
              id="create-seats-err"
              message={createForm.formState.errors.availableSeats?.message}
            />
          </div>

          <div>
            <label htmlFor="create-organizer" className="block text-xs font-medium text-[#111318]">
              Organizer
            </label>
            <input
              id="create-organizer"
              aria-invalid={Boolean(createForm.formState.errors.organizer)}
              aria-describedby={
                createForm.formState.errors.organizer ? 'create-org-err' : undefined
              }
              {...createForm.register('organizer')}
              placeholder="SeatHarbor Live"
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError
              id="create-org-err"
              message={createForm.formState.errors.organizer?.message}
            />
          </div>

          <div>
            <label htmlFor="create-image" className="block text-xs font-medium text-[#111318]">
              Image URL (optional)
            </label>
            <input
              id="create-image"
              aria-invalid={Boolean(createForm.formState.errors.imageUrl)}
              aria-describedby={createForm.formState.errors.imageUrl ? 'create-img-err' : undefined}
              {...createForm.register('imageUrl')}
              placeholder="/images/events/conference.svg"
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError
              id="create-img-err"
              message={createForm.formState.errors.imageUrl?.message}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="create-desc" className="block text-xs font-medium text-[#111318]">
              Description
            </label>
            <textarea
              id="create-desc"
              rows={3}
              aria-invalid={Boolean(createForm.formState.errors.description)}
              aria-describedby={
                createForm.formState.errors.description ? 'create-desc-err' : undefined
              }
              {...createForm.register('description')}
              className="mt-1 w-full rounded-lg border border-[#E5E4DF] p-3 text-sm"
            />
            <FieldError
              id="create-desc-err"
              message={createForm.formState.errors.description?.message}
            />
          </div>

          {modalError && (
            <p
              role="alert"
              className="sm:col-span-2 rounded-lg bg-[#FEF2F2] p-2.5 text-sm text-[#B91C1C]"
            >
              {modalError}
            </p>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Publish Event
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Event Modal */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Event — ${editTarget?.eventCode ?? ''}`}
        description="Ticket price updates apply to future bookings without altering historical bookings."
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={editForm.handleSubmit((values) => {
            setModalError(null);
            updateMutation.mutate(values);
          })}
          noValidate
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label htmlFor="edit-code" className="block text-xs font-medium text-[#111318]">
              Event Code
            </label>
            <input
              id="edit-code"
              aria-invalid={Boolean(editForm.formState.errors.eventCode)}
              aria-describedby={editForm.formState.errors.eventCode ? 'edit-code-err' : undefined}
              {...editForm.register('eventCode')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError id="edit-code-err" message={editForm.formState.errors.eventCode?.message} />
          </div>

          <div>
            <label htmlFor="edit-status" className="block text-xs font-medium text-[#111318]">
              Lifecycle Status
            </label>
            <select
              id="edit-status"
              aria-invalid={Boolean(editForm.formState.errors.status)}
              aria-describedby={editForm.formState.errors.status ? 'edit-status-err' : undefined}
              {...editForm.register('status')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
            >
              <option value="PUBLISHED">Published</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <FieldError id="edit-status-err" message={editForm.formState.errors.status?.message} />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="edit-name" className="block text-xs font-medium text-[#111318]">
              Event Name
            </label>
            <input
              id="edit-name"
              aria-invalid={Boolean(editForm.formState.errors.name)}
              aria-describedby={editForm.formState.errors.name ? 'edit-name-err' : undefined}
              {...editForm.register('name')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError id="edit-name-err" message={editForm.formState.errors.name?.message} />
          </div>

          <div>
            <label htmlFor="edit-venue" className="block text-xs font-medium text-[#111318]">
              Venue
            </label>
            <input
              id="edit-venue"
              aria-invalid={Boolean(editForm.formState.errors.venue)}
              aria-describedby={editForm.formState.errors.venue ? 'edit-venue-err' : undefined}
              {...editForm.register('venue')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError id="edit-venue-err" message={editForm.formState.errors.venue?.message} />
          </div>

          <div>
            <label htmlFor="edit-category" className="block text-xs font-medium text-[#111318]">
              Category
            </label>
            <select
              id="edit-category"
              aria-invalid={Boolean(editForm.formState.errors.category)}
              aria-describedby={editForm.formState.errors.category ? 'edit-cat-err' : undefined}
              {...editForm.register('category')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
            >
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <FieldError id="edit-cat-err" message={editForm.formState.errors.category?.message} />
          </div>

          <div>
            <label htmlFor="edit-starts" className="block text-xs font-medium text-[#111318]">
              Date & Time
            </label>
            <input
              id="edit-starts"
              type="datetime-local"
              aria-invalid={Boolean(editForm.formState.errors.startsAt)}
              aria-describedby={editForm.formState.errors.startsAt ? 'edit-starts-err' : undefined}
              {...editForm.register('startsAt')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError
              id="edit-starts-err"
              message={editForm.formState.errors.startsAt?.message}
            />
          </div>

          <div>
            <label htmlFor="edit-price" className="block text-xs font-medium text-[#111318]">
              Ticket Price (USD)
            </label>
            <input
              id="edit-price"
              type="number"
              step="0.01"
              min="0"
              aria-invalid={Boolean(editForm.formState.errors.ticketPrice)}
              aria-describedby={
                editForm.formState.errors.ticketPrice ? 'edit-price-err' : undefined
              }
              {...editForm.register('ticketPrice', { valueAsNumber: true })}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm tabular-nums"
            />
            <FieldError
              id="edit-price-err"
              message={editForm.formState.errors.ticketPrice?.message}
            />
          </div>

          <div>
            <label htmlFor="edit-organizer" className="block text-xs font-medium text-[#111318]">
              Organizer
            </label>
            <input
              id="edit-organizer"
              aria-invalid={Boolean(editForm.formState.errors.organizer)}
              aria-describedby={editForm.formState.errors.organizer ? 'edit-org-err' : undefined}
              {...editForm.register('organizer')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError id="edit-org-err" message={editForm.formState.errors.organizer?.message} />
          </div>

          <div>
            <label htmlFor="edit-image" className="block text-xs font-medium text-[#111318]">
              Image URL (leave empty to use category illustration)
            </label>
            <input
              id="edit-image"
              aria-invalid={Boolean(editForm.formState.errors.imageUrl)}
              aria-describedby={editForm.formState.errors.imageUrl ? 'edit-img-err' : undefined}
              {...editForm.register('imageUrl')}
              className="mt-1 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
            <FieldError id="edit-img-err" message={editForm.formState.errors.imageUrl?.message} />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="edit-desc" className="block text-xs font-medium text-[#111318]">
              Description
            </label>
            <textarea
              id="edit-desc"
              rows={3}
              aria-invalid={Boolean(editForm.formState.errors.description)}
              aria-describedby={editForm.formState.errors.description ? 'edit-desc-err' : undefined}
              {...editForm.register('description')}
              className="mt-1 w-full rounded-lg border border-[#E5E4DF] p-3 text-sm"
            />
            <FieldError
              id="edit-desc-err"
              message={editForm.formState.errors.description?.message}
            />
          </div>

          {modalError && (
            <p
              role="alert"
              className="sm:col-span-2 rounded-lg bg-[#FEF2F2] p-2.5 text-sm text-[#B91C1C]"
            >
              {modalError}
            </p>
          )}

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={updateMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Seats Modal */}
      <Dialog
        open={Boolean(addSeatsTarget)}
        onClose={() => setAddSeatsTarget(null)}
        title={`Add Seats — ${addSeatsTarget?.eventCode ?? ''}`}
        description={`Current inventory: ${addSeatsTarget?.availableSeats ?? 0} available / ${addSeatsTarget?.totalSeats ?? 0} total`}
      >
        <form
          onSubmit={seatsForm.handleSubmit((data) => {
            setModalError(null);
            addSeatsMutation.mutate(data);
          })}
          noValidate
          className="space-y-4"
        >
          <div>
            <label htmlFor="add-seats-input" className="block text-sm font-medium text-[#111318]">
              Additional seats to release
            </label>
            <input
              id="add-seats-input"
              type="number"
              min="1"
              step="1"
              aria-invalid={Boolean(seatsForm.formState.errors.seats)}
              aria-describedby={seatsForm.formState.errors.seats ? 'add-seats-err' : undefined}
              {...seatsForm.register('seats', { valueAsNumber: true })}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E4DF] px-3.5 text-base tabular-nums"
            />
            <FieldError id="add-seats-err" message={seatsForm.formState.errors.seats?.message} />
          </div>

          {modalError && (
            <p role="alert" className="rounded-lg bg-[#FEF2F2] p-2.5 text-sm text-[#B91C1C]">
              {modalError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddSeatsTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={addSeatsMutation.isPending}>
              Add Seats
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Event"
        description={deleteTarget?.name}
      >
        <p className="text-sm text-[#5C626E]">
          Permanently delete <strong className="text-[#111318]">{deleteTarget?.eventCode}</strong>?
          Events with existing booking records are protected from deletion to preserve financial
          history.
        </p>

        {modalError && (
          <p role="alert" className="mt-3 rounded-lg bg-[#FEF2F2] p-2.5 text-sm text-[#B91C1C]">
            {modalError}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            isLoading={deleteMutation.isPending}
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
          >
            Confirm Delete
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
