import { Shield, Ticket, User as UserIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../components/ui/Badge';
import { useAuth } from '../lib/auth';

export function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-serif text-3xl font-normal text-[#111318]">Account Profile</h1>
      <p className="mt-1.5 text-sm text-[#5C626E]">
        Verified identity and permissions assigned by the backend JWT authority.
      </p>

      <div className="mt-8 rounded-3xl border border-[#E5E4DF] bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F0EFEA] pb-6">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111318] text-white">
              <UserIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-[#111318]">{user.name}</h2>
              <p className="text-sm text-[#5C626E]">{user.email}</p>
            </div>
          </div>
          <Badge tone={user.role === 'ADMIN' ? 'accent' : 'neutral'}>
            {user.role === 'ADMIN' ? 'Administrator' : 'Customer'}
          </Badge>
        </div>

        <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[#5C626E]">Account ID</dt>
            <dd className="mt-1 font-mono text-xs text-[#111318]">{user.id}</dd>
          </div>
          {user.createdAt && (
            <div>
              <dt className="text-xs text-[#5C626E]">Member Since</dt>
              <dd className="mt-1 text-[#111318]">
                {new Date(user.createdAt).toLocaleDateString('en-US', {
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-8 flex flex-wrap gap-3 border-t border-[#F0EFEA] pt-6">
          <Link
            to="/bookings"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5E4DF] px-4 text-sm font-medium text-[#111318] hover:bg-[#F3F2EE]"
          >
            <Ticket className="h-4 w-4" aria-hidden="true" />
            View My Bookings
          </Link>
          {user.role === 'ADMIN' && (
            <Link
              to="/admin"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#111318] px-4 text-sm font-medium text-white hover:bg-[#272B33]"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              Open Admin Console
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
