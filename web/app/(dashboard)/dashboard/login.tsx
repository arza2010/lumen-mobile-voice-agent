'use client';

import { useActionState } from 'react';
import { type LoginState, login } from './actions';

export function Login() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <main className="dash-login">
      <form action={action} className="dash-login-card">
        <h1 className="dash-h1">Lumen Mobile support desk</h1>
        <p className="dash-sub">Managers only. Enter the dashboard password.</p>
        <label htmlFor="password" className="dash-label">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          className="dash-input"
          aria-describedby={state.error ? 'login-error' : undefined}
        />
        {state.error ? (
          <p id="login-error" role="alert" className="dash-error">
            {state.error}
          </p>
        ) : null}
        <button type="submit" className="dash-btn dash-btn-yes" disabled={pending}>
          {pending ? 'Checking' : 'Open the dashboard'}
        </button>
      </form>
    </main>
  );
}
