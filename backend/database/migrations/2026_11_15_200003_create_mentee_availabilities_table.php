<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mentee_availabilities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mentee_id')->constrained('mentee_profiles', 'user_id')->cascadeOnDelete();
            $table->unsignedTinyInteger('day_of_week');
            $table->time('start_time');
            $table->time('end_time');
            $table->string('timezone', 4)->default('WIB');
            $table->timestamps();
            $table->index(['mentee_id', 'day_of_week']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mentee_availabilities');
    }
};
