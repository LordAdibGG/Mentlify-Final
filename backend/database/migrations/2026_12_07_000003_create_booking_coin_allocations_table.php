<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('booking_coin_allocations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('booking_id')->constrained('bookings')->cascadeOnDelete();
            $table->foreignId('promo_lot_id')->nullable()->constrained('promo_lots')->nullOnDelete();
            $table->string('coin_type', 16);
            $table->unsignedInteger('allocated_amount');
            $table->unsignedInteger('refunded_amount')->default(0);
            $table->timestamps();

            $table->index(['booking_id', 'coin_type']);
            $table->index('promo_lot_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('booking_coin_allocations');
    }
};
