<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::statement('ALTER TABLE promo_lots MODIFY expires_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP');
        }

        Schema::table('payouts', function (Blueprint $table) {
            $table->text('account_number')->change();
        });

        Schema::table('date_blocks', function (Blueprint $table) {
            $table->time('start_time')->nullable()->after('date');
            $table->time('end_time')->nullable()->after('start_time');
            $table->index('mentor_id', 'date_blocks_mentor_id_idx');
            $table->dropUnique(['mentor_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::table('date_blocks', function (Blueprint $table) {
            $table->unique(['mentor_id', 'date']);
            $table->dropIndex('date_blocks_mentor_id_idx');
            $table->dropColumn(['start_time', 'end_time']);
        });
    }
};
