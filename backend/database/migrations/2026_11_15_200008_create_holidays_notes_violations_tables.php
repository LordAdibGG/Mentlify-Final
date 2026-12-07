<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {

        Schema::create('holidays', function (Blueprint $table) {
            $table->id();
            $table->date('date')->unique();
            $table->string('name', 120);
            $table->timestamps();
        });

        Schema::create('dispute_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('dispute_id')->constrained('disputes')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_role');
            $table->string('kind')->default('klarifikasi');
            $table->text('body');
            $table->timestamps();
            $table->index('dispute_id');
        });

        Schema::create('mentor_violations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mentor_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('booking_id')->nullable()->constrained('bookings')->nullOnDelete();
            $table->string('type');
            $table->string('note', 300)->nullable();
            $table->timestamps();
            $table->unique(['booking_id', 'type']);
            $table->index('mentor_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mentor_violations');
        Schema::dropIfExists('dispute_notes');
        Schema::dropIfExists('holidays');
    }
};
