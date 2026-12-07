import SuperAdminConsole from '../components/page10-SuperAdmin/SuperAdminConsole.jsx';

export default function SuperAdminPage({ initialTab = 'audit' }) {
  return <SuperAdminConsole initialTab={initialTab} />;
}
