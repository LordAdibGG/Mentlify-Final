<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('users', 'notification_preferences')) {
            Schema::table('users', function (Blueprint $table) {
                $table->json('notification_preferences')->nullable()->after('avatar_id');
            });
        }

        if (! Schema::hasColumn('availabilities', 'is_active')) {
            Schema::table('availabilities', function (Blueprint $table) {
                $table->boolean('is_active')->default(true)->after('is_recurring');
            });
        }

        if (! Schema::hasTable('saved_mentors')) {
            Schema::create('saved_mentors', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->foreignId('mentor_id')->constrained('users')->cascadeOnDelete();
                $table->timestamp('created_at')->useCurrent();

                $table->unique(['user_id', 'mentor_id']);
                $table->index('user_id');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('saved_mentors');

        if (Schema::hasColumn('availabilities', 'is_active')) {
            Schema::table('availabilities', function (Blueprint $table) {
                $table->dropColumn('is_active');
            });
        }

        if (Schema::hasColumn('users', 'notification_preferences')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('notification_preferences');
            });
        }
    }
};
