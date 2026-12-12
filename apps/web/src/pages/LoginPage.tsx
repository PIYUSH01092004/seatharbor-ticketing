import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@seatharbor/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { useToast } from '../components/ui/Toast';
import { ApiClientError, apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { AuthResponse } from '../lib/types';

export function LoginPage() {
  const { loginWithResponse } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { pushToast } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const fromPath = (location.state as { from?: string } | null)?.from ?? '/events';

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const mutation = useMutation({
    mutationFn: (payload: LoginInput) =>
      apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: payload }),
    onSuccess: (res) => {
      loginWithResponse(res);
      pushToast(`Welcome back, ${res.user.name}.`, 'success');
      navigate(res.user.role === 'ADMIN' && fromPath === '/events' ? '/admin' : fromPath, {
        replace: true,
      });
    },
    onError: (err) => {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to sign in right now.');
    },
  });

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-3xl border border-[#E5E4DF] bg-white p-8 shadow-xs">
        <h1 className="font-serif text-3xl font-normal text-[#111318]">Sign in</h1>
        <p className="mt-1.5 text-sm text-[#5C626E]">
          Access your tickets, saved events, and bookings.
        </p>

        <form
          onSubmit={handleSubmit((data) => {
            setServerError(null);
            mutation.mutate(data);
          })}
          noValidate
          className="mt-6 space-y-4"
        >
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-[#111318]">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              {...register('email')}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E4DF] px-3.5 text-sm"
            />
            {errors.email && (
              <p id="login-email-error" role="alert" className="mt-1 text-xs text-[#B91C1C]">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-[#111318]">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
              {...register('password')}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E4DF] px-3.5 text-sm"
            />
            {errors.password && (
              <p id="login-password-error" role="alert" className="mt-1 text-xs text-[#B91C1C]">
                {errors.password.message}
              </p>
            )}
          </div>

          {serverError && (
            <p
              role="alert"
              className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
            >
              {serverError}
            </p>
          )}

          <Button type="submit" size="lg" className="w-full" isLoading={mutation.isPending}>
            Sign in
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-[#5C626E]">
          New to SeatHarbor?{' '}
          <Link
            to="/register"
            state={{ from: fromPath }}
            className="font-medium text-[#1D4ED8] hover:underline"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
