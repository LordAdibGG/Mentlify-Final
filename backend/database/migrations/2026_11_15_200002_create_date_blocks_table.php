<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('date_blocks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mentor_id')->constrained('mentor_profiles', 'user_id')->cascadeOnDelete();
            $table->date('date');
            $table->string('reason', 200)->nullable();
            $table->timestamps();
            $table->unique(['mentor_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('date_blocks');
    }
};
