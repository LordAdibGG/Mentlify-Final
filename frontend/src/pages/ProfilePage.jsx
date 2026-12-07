import React, { useState } from 'react';
import ProfilData from '../components/page06-profil/ProfilData.jsx';
import PengaturanPage from '../components/page06-profil/PengaturanPage.jsx';

export default function ProfilePage({ userRole = 'mentee', setUserRole, onKeluar }) {
    const [halamanAktif, setHalamanAktif] = useState('profil');

    return (
        <div className="min-h-screen bg-lightBg">
            {halamanAktif === 'profil' ? (
                <ProfilData
                    userRole={userRole}
                    onGantiRole={setUserRole}
                    onBukaPengaturan={() => setHalamanAktif('pengaturan')}
                />
            ) : (
                <PengaturanPage
                    onKembali={() => setHalamanAktif('profil')}
                    onKeluar={onKeluar}
                />
            )}
        </div>
    );
}