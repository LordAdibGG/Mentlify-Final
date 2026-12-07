import React from 'react';
import { useNavigate } from 'react-router-dom';
import AdminFinancePage from '../components/page09-ADMfin/AdminFinancePage.jsx';
import { logout as apiLogout } from '../api/session.js';

export default function AdminFinance() {
    const navigate = useNavigate();

    return (
        <AdminFinancePage
            onLogout={async () => {
                await apiLogout();
                navigate('/login');
            }}
        />
    );
}
