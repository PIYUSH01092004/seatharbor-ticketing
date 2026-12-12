import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterInput } from '@seatharbor/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { useToast } from '../components/ui/Toast';
import { ApiClientError, apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { AuthResponse } from '../lib/types';

export function RegisterPage() {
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
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
  });

  const mutation = useMutation({
    mutationFn: (payload: RegisterInput) =>
      apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: payload }),
    onSuccess: (res) => {
      loginWithResponse(res);
      pushToast('Account created successfully.', 'success');
      navigate(fromPath, { replace: true });
    },
    onError: (err) => {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to register account.');
    },
  });

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-3xl border border-[#E5E4DF] bg-white p-8 shadow-xs">
        <h1 className="font-serif text-3xl font-normal text-[#111318]">Create account</h1>
        <p className="mt-1.5 text-sm text-[#5C626E]">
          Book tickets, manage passes, and save upcoming events.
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
            <label htmlFor="reg-name" className="block text-sm font-medium text-[#111318]">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'reg-name-error' : undefined}
              {...register('name')}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E4DF] px-3.5 text-sm"
            />
            {errors.name && (
              <p id="reg-name-error" role="alert" className="mt-1 text-xs text-[#B91C1C]">
                {errors.name.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-medium text-[#111318]">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'reg-email-error' : undefined}
              {...register('email')}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E4DF] px-3.5 text-sm"
            />
            {errors.email && (
              <p id="reg-email-error" role="alert" className="mt-1 text-xs text-[#B91C1C]">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-[#111318]">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={
                errors.password ? 'reg-password-hint reg-password-error' : 'reg-password-hint'
              }
              {...register('password')}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E5E4DF] px-3.5 text-sm"
            />
            <p id="reg-password-hint" className="mt-1 text-xs text-[#5C626E]">
              Minimum 8 characters.
            </p>
            {errors.password && (
              <p id="reg-password-error" role="alert" className="mt-1 text-xs text-[#B91C1C]">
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
            Create account
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-[#5C626E]">
          Already registered?{' '}
          <Link
            to="/login"
            state={{ from: fromPath }}
            className="font-medium text-[#1D4ED8] hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
