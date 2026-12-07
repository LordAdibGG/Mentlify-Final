<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mentor_topic', function (Blueprint $table) {
            $table->foreignId('mentor_id')->constrained('mentor_profiles', 'user_id')->cascadeOnDelete();
            $table->foreignId('topic_id')->constrained('topics')->cascadeOnDelete();
            $table->primary(['mentor_id', 'topic_id']);
        });

        Schema::create('mentee_topic', function (Blueprint $table) {
            $table->foreignId('mentee_id')->constrained('mentee_profiles', 'user_id')->cascadeOnDelete();
            $table->foreignId('topic_id')->constrained('topics')->cascadeOnDelete();
            $table->primary(['mentee_id', 'topic_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mentee_topic');
        Schema::dropIfExists('mentor_topic');
    }
};
