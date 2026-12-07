import React from 'react';
import { useNavigate } from 'react-router-dom';
import AdminDisputePanel from '../components/page08-ADMver/AdminDisputePanel.jsx';
import { logout as apiLogout } from '../api/session.js';

export default function AdminDisputePage({ initialTab = 'sengketa' }) {
  const navigate = useNavigate();

  return (
    <AdminDisputePanel
      initialTab={initialTab}
      onLogout={async () => {
        await apiLogout();
        navigate('/login');
      }}
    />
  );
}
