'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '@/hooks/use-auth';
const loginSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
const registerSchema = loginSchema
  .extend({
    name: z.string().min(2, 'Name must be at least 2 characters'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });
export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register';
  const router = useRouter();
  const { login, register } = useAuth();
  const [invite, setInvite] = useState('');
  const [passwordChanged, setPasswordChanged] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    if (next && /^\/invite\/[a-zA-Z0-9-]+$/.test(next)) setInvite(next);
    setPasswordChanged(params.get('passwordChanged') === '1');
  }, []);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const schema = isRegister ? registerSchema : loginSchema;
  const {
    register: field,
    handleSubmit,
    formState: { errors, isSubmitting },
    watch,
  } = useForm<any>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });
  const password = watch('password', '');
  const submit = async (values: any) => {
    setError('');
    try {
      if (isRegister)
        await register({
          name: values.name,
          email: values.email,
          password: values.password,
        });
      else await login(values);
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(
        next && /^\/invite\/[a-zA-Z0-9-]+$/.test(next) ? next : '/dashboard',
      );
    } catch (e: any) {
      const message = e?.response?.data?.message;
      setError(
        Array.isArray(message)
          ? message.join(' ')
          : (message ?? 'Something went wrong. Please try again.'),
      );
    }
  };
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4">
      {passwordChanged && (
        <p role="status" className="text-sm text-muted-foreground">
          Password changed. Sign in with your new password.
        </p>
      )}
      {isRegister && (
        <Field label="Full name" error={errors.name?.message}>
          <input
            {...field('name')}
            className="input"
            placeholder="Alex Morgan"
          />
        </Field>
      )}
      <Field label="Email" error={errors.email?.message}>
        <input
          {...field('email')}
          className="input"
          type="email"
          placeholder="you@company.com"
        />
      </Field>
      <Field label="Password" error={errors.password?.message}>
        <div className="relative">
          <input
            {...field('password')}
            className="input pr-10"
            type={show ? 'text' : 'password'}
            placeholder="••••••••"
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            className="absolute right-3 top-3 text-muted-foreground"
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {isRegister && (
          <div className="mt-2 flex gap-1">
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={`h-1 flex-1 rounded ${password.length >= n * 3 ? 'bg-primary' : 'bg-muted'}`}
              />
            ))}
          </div>
        )}
      </Field>
      {isRegister && (
        <Field label="Confirm password" error={errors.confirmPassword?.message}>
          <input
            {...field('confirmPassword')}
            className="input"
            type="password"
            placeholder="••••••••"
          />
        </Field>
      )}
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      <button
        disabled={isSubmitting}
        className="btn-primary w-full justify-center"
      >
        {isSubmitting && <Loader2 size={16} className="animate-spin" />}
        {isRegister ? 'Create account' : 'Sign in'}
      </button>
      <p className="text-center text-sm text-muted-foreground">
        {isRegister ? 'Already have an account?' : 'New to Kollab?'}{' '}
        <Link
          className="font-medium text-primary hover:underline"
          href={
            (isRegister ? '/login' : '/register') +
            (invite ? '?next=' + encodeURIComponent(invite) : '')
          }
        >
          {isRegister ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </form>
  );
}
function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: any;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      {label}
      {children}
      {error && (
        <span className="block text-xs font-normal text-destructive">
          {String(error)}
        </span>
      )}
    </label>
  );
}
