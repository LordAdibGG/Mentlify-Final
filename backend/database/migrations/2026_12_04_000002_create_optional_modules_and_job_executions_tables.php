<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('job_executions')) {
            Schema::create('job_executions', function (Blueprint $table) {
                $table->id();
                $table->string('command', 80);
                $table->string('status', 20)->default('ok');
                $table->unsignedInteger('processed')->default(0);
                $table->string('note', 255)->nullable();
                $table->timestamp('executed_at');
                $table->index(['command', 'executed_at']);
            });
        }

        if (! Schema::hasTable('chat_messages')) {
            Schema::create('chat_messages', function (Blueprint $table) {
                $table->id();
                $table->foreignId('booking_id')->constrained('bookings')->cascadeOnDelete();
                $table->foreignId('sender_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('sender_role', 20);
                $table->text('body')->nullable();
                $table->string('attachment_path', 255)->nullable();
                $table->string('attachment_name', 180)->nullable();
                $table->string('attachment_mime', 120)->nullable();
                $table->unsignedInteger('attachment_size')->nullable();
                $table->timestamp('read_at')->nullable();
                $table->timestamps();
                $table->index(['booking_id', 'id']);
            });
        }

        if (! Schema::hasTable('badge_definitions')) {
            Schema::create('badge_definitions', function (Blueprint $table) {
                $table->string('code', 40)->primary();
                $table->string('name', 80);
                $table->string('description', 255);
                $table->string('icon', 30)->default('award');
                $table->unsignedSmallInteger('min_sessions')->default(0);
                $table->decimal('min_rating', 3, 2)->default(0);
                $table->unsignedSmallInteger('min_rating_count')->default(0);
                $table->boolean('active')->default(true);
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('mentor_badges')) {
            Schema::create('mentor_badges', function (Blueprint $table) {
                $table->id();
                $table->foreignId('mentor_id')->constrained('users')->cascadeOnDelete();
                $table->string('badge_code', 40);
                $table->timestamp('awarded_at');
                $table->unique(['mentor_id', 'badge_code']);
                $table->index('badge_code');
            });
        }

        if (! Schema::hasTable('support_tickets')) {
            Schema::create('support_tickets', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->string('subject', 160);
                $table->text('transcript');
                $table->string('status', 20)->default('terbuka');
                $table->text('admin_reply')->nullable();
                $table->foreignId('handled_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('handled_at')->nullable();
                $table->timestamps();
                $table->index(['status', 'id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('support_tickets');
        Schema::dropIfExists('mentor_badges');
        Schema::dropIfExists('badge_definitions');
        Schema::dropIfExists('chat_messages');
        Schema::dropIfExists('job_executions');
    }
};
