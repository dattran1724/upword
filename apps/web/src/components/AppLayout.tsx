import { Sidebar } from './Sidebar';
import { Outlet } from 'react-router-dom';

export function AppLayout() {
  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="flex-1 min-h-screen overflow-auto pb-16 md:ml-56 md:pb-0">
        <Outlet />
      </main>
    </div>
  );
}
