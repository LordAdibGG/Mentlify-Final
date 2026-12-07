<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bookings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mentee_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('mentor_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('topic_id')->nullable()->constrained('topics')->nullOnDelete();
            $table->string('note', 500)->nullable();

$table->dateTime('start_at');
$table->dateTime('end_at');

            $table->string('status')->default('menunggu');

            $table->unsignedTinyInteger('active_slot')->nullable()->default(1);
            $table->unique(['mentor_id', 'start_at', 'active_slot'], 'bookings_slot_lock');

            $table->unsignedSmallInteger('price');
            $table->unsignedSmallInteger('escrow_main')->default(0);
            $table->unsignedSmallInteger('escrow_promo')->default(0);
            $table->json('promo_allocations')->nullable();

            $table->unsignedSmallInteger('commission_main')->default(0);
            $table->unsignedSmallInteger('commission_promo')->default(0);
            $table->unsignedSmallInteger('earned_redeemable')->default(0);
            $table->unsignedSmallInteger('earned_non_redeemable')->default(0);
            $table->unsignedSmallInteger('refunded_main')->default(0);
            $table->unsignedSmallInteger('refunded_promo')->default(0);

            $table->string('meeting_url', 300)->nullable();
            $table->text('otp_encrypted')->nullable();
            $table->unsignedTinyInteger('otp_attempts')->default(0);
            $table->timestamp('otp_locked_at')->nullable();

            $table->timestamp('confirmed_at')->nullable();
            $table->timestamp('checkin_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->string('status_note', 500)->nullable();

            $table->timestamps();
            $table->index(['mentee_id', 'status']);
            $table->index(['mentor_id', 'start_at']);
            $table->index(['status', 'start_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bookings');
    }
};
