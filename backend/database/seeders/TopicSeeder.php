<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class TopicSeeder extends Seeder
{
    public function run(): void
    {
        $now = now();

        $topicsByMajor = [
            'Teknik Informatika' => ['Backend', 'Frontend', 'Basis Data', 'Algoritma', 'UI/UX', 'Internet of Things', 'Kecerdasan Buatan'],
            'Teknik Elektro' => ['Rangkaian Listrik', 'Sistem Kendali', 'Elektronika Daya', 'Mikrokontroler & IoT', 'Telekomunikasi', 'Sistem Tenaga Listrik'],
            'Teknik Perkapalan' => ['Hidrodinamika Kapal', 'Konstruksi Kapal', 'Sistem Perpipaan Kapal', 'Desain Lambung', 'Permesinan Kapal', 'Stabilitas Kapal'],
            'Kimia' => ['Kimia Organik', 'Kimia Anorganik', 'Kimia Fisika', 'Kimia Analitik', 'Biokimia', 'Spektroskopi'],
            'Teknik Industri' => ['Riset Operasi', 'Sistem Manufaktur', 'Ergonomi Industri', 'Manajemen Rantai Pasok', 'Pengendalian Kualitas', 'Perencanaan Tata Letak'],
            'Teknik Sipil' => ['Mekanika Bahan', 'Analisis Struktur', 'Hidrologi Terapan', 'Geoteknik', 'Manajemen Konstruksi', 'Rekayasa Jalan'],
            'Perencanaan Wilayah dan Kota' => ['Tata Ruang Wilayah', 'Sistem Informasi Geografis', 'Perencanaan Kota', 'Transportasi Wilayah', 'Pengembangan Kawasan', 'Analisis Demografi'],
            'Arsitektur' => ['Perancangan Arsitektur', 'Struktur Bangunan', 'Arsitektur Tropis', 'Visualisasi 3D & CAD', 'Estetika Ruang', 'Arsitektur Lanskap'],

            'Akuntansi' => ['Akuntansi Keuangan', 'Akuntansi Biaya', 'Audit & Asurans', 'Perpajakan', 'Sistem Informasi Akuntansi', 'Analisis Laporan Keuangan'],
            'Manajemen' => ['Manajemen Pemasaran', 'Manajemen Keuangan', 'Manajemen SDM', 'Manajemen Strategis', 'Manajemen Operasional', 'Perilaku Organisasi'],
            'Bisnis Digital' => ['Analisis Data', 'E-Commerce', 'Pemasaran Digital', 'Analitik Bisnis', 'Model Bisnis Digital', 'Transformasi Digital'],
            'Kewirausahaan' => ['Perencanaan Bisnis', 'Validasi Ide & MVP', 'Model Bisnis Kanvas', 'Strategi Pendanaan', 'Inovasi Produk', 'Skalabilitas Usaha'],
            'Perdagangan Internasional' => ['Ekspor Impor', 'Kepabeanan & Cukai', 'Logistik Maritim', 'Keuangan Internasional', 'Negosiasi Bisnis Global', 'Perdagangan Lintas Negara'],

            'Ilmu Kelautan' => ['Oseanografi Fisika', 'Ekologi Terumbu Karang', 'Biologi Laut', 'Konservasi Laut', 'Penginderaan Jauh Laut', 'Akustik Kelautan'],
            'Manajemen Sumberdaya Perairan' => ['Limnologi', 'Dinamika Populasi Ikan', 'Pengelolaan Pesisir', 'Kualitas Air Perairan', 'Ekologi Perairan', 'Konservasi Sumberdaya Ikan'],
            'Budidaya Perairan' => ['Nutrisi & Pakan Ikan', 'Kesehatan & Penyakit Ikan', 'Genetika Akuakultur', 'Teknik Pembenihan', 'Sistem Bioflok', 'Manajemen Kualitas Air'],
            'Teknologi Hasil Perikanan' => ['Mikrobiologi Pangan Laut', 'Pengolahan Hasil Laut', 'Bioteknologi Perikanan', 'Keamanan Pangan Laut', 'Pengendalian Mutu Hasil', 'Diversifikasi Produk Ikan'],
            'Sosial Ekonomi Perikanan' => ['Pemasaran Hasil Perikanan', 'Ekonomi Kelautan', 'Koperasi & Usaha Nelayan', 'Penyuluhan Perikanan', 'Kebijakan Perikanan', 'Valuasi Ekonomi Pesisir'],

            'Pendidikan Bahasa dan Sastra Indonesia' => ['Penulisan Akademik', 'Linguistik Indonesia', 'Sastra Indonesia', 'Menulis Ilmiah', 'Retorika & Wicara', 'Pembelajaran Bahasa Indonesia'],
            'Pendidikan Bahasa Inggris' => ['Academic Writing', 'English Grammar', 'Speaking & Pronunciation', 'TESOL Methodology', 'Reading Comprehension', 'TOEFL / IELTS Preparation'],
            'Pendidikan Matematika' => ['Statistik', 'Kalkulus', 'Aljabar Linear', 'Geometri', 'Matematika Diskrit', 'Pembelajaran Matematika'],
            'Pendidikan Biologi' => ['Biologi Sel & Molekuler', 'Genetika', 'Anatomi & Fisiologi', 'Ekologi Umum', 'Mikrobiologi Dasar', 'Botani & Zoologi'],
            'Pendidikan Kimia' => ['Stoikiometri', 'Kesetimbangan Kimia', 'Termokimia', 'Larutan & pH', 'Reaksi Redoks & Elektrokimia', 'Praktikum Kimia Sekolah'],
            'Pendidikan Fisika' => ['Mekanika Klasik', 'Termodinamika', 'Listrik & Magnet', 'Gelombang & Optik', 'Fisika Modern', 'Eksperimen Fisika'],
            'Sejarah' => ['Historiografi', 'Sejarah Maritim', 'Sejarah Indonesia', 'Sejarah Dunia', 'Metodologi Sejarah', 'Kearsipan & Sumber Primer'],
            'Pendidikan Profesi Guru (Profesi)' => ['Perancangan Modul Ajar', 'Asesmen Pembelajaran', 'Kurikulum Merdeka', 'Manajemen Kelas', 'Penelitian Tindakan Kelas'],

            'Ilmu Pemerintahan' => ['Tata Kelola Pemerintahan', 'Otonomi Daerah', 'Sistem Politik Indonesia', 'Kebijakan Pemerintahan', 'Kepemimpinan Publik', 'Demokrasi & Pemilu'],
            'Administrasi Publik' => ['Kebijakan Publik', 'Pelayanan Publik', 'Manajemen Sektor Publik', 'Reformasi Birokrasi', 'Keuangan Negara', 'Evaluasi Program Publik'],
            'Sosiologi' => ['Metodologi Penelitian', 'Teori Sosiologi', 'Sosiologi Maritim', 'Riset Kualitatif', 'Perubahan Sosial', 'Sosiologi Perkotaan'],
            'Ilmu Hukum' => ['Hukum Perdata', 'Hukum Pidana', 'Hukum Tata Negara', 'Hukum Maritim', 'Hukum Bisnis', 'Legal Drafting'],
            'Hubungan Internasional' => ['Diplomasi & Negosiasi', 'Politik Luar Negeri', 'Ekonomi Politik Global', 'Organisasi Internasional', 'Keamanan Maritim Regional', 'Hukum Internasional'],
            'Kajian Film, Televisi, dan Media' => ['Produksi Film', 'Penulisan Skenario', 'Sinematografi', 'Penyuntingan Video', 'Kajian Media Digital', 'Jurnalistik Televisi'],

            'Kedokteran' => ['Anatomi Manusia', 'Fisiologi Kedokteran', 'Patologi Klinik', 'Farmakologi Dasar', 'Biokimia Medis', 'Mikrobiologi Kedokteran'],
            'Pendidikan Profesi Kedokteran' => ['Anamnesis & Pemeriksaan Fisik', 'Penalaran Klinis', 'Kegawatdaruratan Medis', 'Farmakoterapi Klinis', 'Ilmu Kesehatan Masyarakat', 'Etika Profesi Dokter'],
        ];

        foreach ($topicsByMajor as $major => $names) {
            foreach ($names as $name) {
                DB::table('topics')->updateOrInsert(
                    ['name' => $name],
                    ['category' => $major, 'updated_at' => $now, 'created_at' => $now]
                );
            }
        }
    }
}
