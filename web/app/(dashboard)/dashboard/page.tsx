import { isLoggedIn } from '@/lib/auth';
import { getDashboardData } from '@/lib/dashboard-data';
import { Dashboard } from './dashboard';
import { Login } from './login';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ samples?: string }>;
}) {
  if (!(await isLoggedIn())) return <Login />;

  const { samples } = await searchParams;
  try {
    const data = await getDashboardData(samples === 'hide');
    return <Dashboard data={data} />;
  } catch (err) {
    // Say what is wrong without printing secrets.
    const message = err instanceof Error ? err.message : 'Unknown error';
    return (
      <main className="dash-wrap">
        <h1 className="dash-h1">The dashboard could not load its data.</h1>
        <p className="dash-sub">
          {message.includes('DATABASE_URL')
            ? 'DATABASE_URL is not set on the server. Add it to web/.env.local, or to the Vercel project settings.'
            : 'The database did not answer. Check that the Neon project is running, then reload.'}
        </p>
      </main>
    );
  }
}
