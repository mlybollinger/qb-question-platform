import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createUser, loginUser } from '../lib/api';
import { setToken } from '../lib/auth';

const inputClass =
  'border border-stroke-light rounded-md px-3 py-2 text-sm bg-canvas focus:outline-none focus:border-stroke';

function Field({ id, label, ...props }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-mono text-ink-subtle" htmlFor={id}>
        {label}
      </label>
      <input id={id} className={inputClass} {...props} />
    </div>
  );
}

export default function Signup() {
  const [form, setForm] = useState({ firstName: '', lastName: '', username: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError("The passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      const { confirm, ...data } = form;
      await createUser(data);
      const { token } = await loginUser(form.username.trim(), form.password);
      setToken(token);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center w-full h-full bg-canvas">
      <div className="flex flex-col gap-6 bg-white border border-stroke-light rounded-xl shadow-sm p-10 w-full max-w-sm">
        <div className="font-heading font-normal text-3xl text-left" style={{ fontVariationSettings: "'SHRP' 50" }}>
          <span style={{ color: 'var(--primary-color)' }}>Quote</span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex gap-3">
            <Field id="firstName" label="First name" autoComplete="given-name" value={form.firstName} onChange={set('firstName')} required />
            <Field id="lastName" label="Last name" autoComplete="family-name" value={form.lastName} onChange={set('lastName')} required />
          </div>
          <Field id="username" label="Username" autoComplete="username" value={form.username} onChange={set('username')} required minLength={3} />
          <Field id="email" label="Email (optional)" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
          <Field id="password" label="Password (8+ characters)" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} required minLength={8} />
          <Field id="confirm" label="Confirm password" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} required />

          {error && (
            <p className="text-sm text-danger bg-danger-bg border border-danger-border rounded-md px-3 py-2">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 px-4 py-2 rounded-md text-white text-sm font-medium justify-center"
            style={{ backgroundColor: 'var(--primary-color)', border: 'none', opacity: loading ? 0.7 : 1 }}
          >
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="m-0 text-sm text-ink-subtle-dark">
          Already have an account? <Link to="/login" className="text-primary">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
