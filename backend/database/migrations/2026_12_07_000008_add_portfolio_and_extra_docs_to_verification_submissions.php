<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('verification_submissions', function (Blueprint $table) {
            if (! Schema::hasColumn('verification_submissions', 'cv_path')) {
                $table->string('cv_path')->nullable()->after('document_path');
            }
            if (! Schema::hasColumn('verification_submissions', 'transcript_path')) {
                $table->string('transcript_path')->nullable()->after('cv_path');
            }
            if (! Schema::hasColumn('verification_submissions', 'nomor_induk')) {
                $table->string('nomor_induk', 60)->nullable()->after('transcript_path');
            }
            if (! Schema::hasColumn('verification_submissions', 'jurusan')) {
                $table->string('jurusan', 120)->nullable()->after('nomor_induk');
            }
            if (! Schema::hasColumn('verification_submissions', 'detail_akademik')) {
                $table->string('detail_akademik', 80)->nullable()->after('jurusan');
            }
            if (! Schema::hasColumn('verification_submissions', 'ipk')) {
                $table->decimal('ipk', 3, 2)->nullable()->after('detail_akademik');
            }
            if (! Schema::hasColumn('verification_submissions', 'organisasi')) {
                $table->json('organisasi')->nullable()->after('ipk');
            }
            if (! Schema::hasColumn('verification_submissions', 'keahlian')) {
                $table->json('keahlian')->nullable()->after('organisasi');
            }
            if (! Schema::hasColumn('verification_submissions', 'motivasi')) {
                $table->text('motivasi')->nullable()->after('keahlian');
            }
        });
    }

    public function down(): void
    {
        Schema::table('verification_submissions', function (Blueprint $table) {
            $cols = [
                'cv_path',
                'transcript_path',
                'nomor_induk',
                'jurusan',
                'detail_akademik',
                'ipk',
                'organisasi',
                'keahlian',
                'motivasi',
            ];
            $existing = array_values(array_filter($cols, fn ($c) => Schema::hasColumn('verification_submissions', $c)));
            if ($existing !== []) {
                $table->dropColumn($existing);
            }
        });
    }
};
