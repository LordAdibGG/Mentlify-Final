<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->timestamp('checkin_mentor_at')->nullable()->after('checkin_at');
            $table->timestamp('checkin_mentee_at')->nullable()->after('checkin_mentor_at');

            // Job batas OTP memindai status + end_at; dipanggil tiap menit dan tiap GET booking.
            $table->index(['status', 'end_at'], 'bookings_status_end_at_idx');
        });

        // Check-in lama dilakukan oleh Mentor (dengan OTP), jadi checkin_at lama = check-in Mentor.
        DB::table('bookings')
            ->whereNotNull('checkin_at')
            ->update(['checkin_mentor_at' => DB::raw('checkin_at')]);
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropIndex('bookings_status_end_at_idx');
            $table->dropColumn(['checkin_mentor_at', 'checkin_mentee_at']);
        });
    }
};
