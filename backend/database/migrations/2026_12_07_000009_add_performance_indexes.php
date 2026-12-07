<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->index(['role', 'account_status'], 'users_role_status_idx');
        });

        Schema::table('mentor_profiles', function (Blueprint $table) {
            $table->index('verification_status', 'mentor_profiles_verif_status_idx');
        });

        Schema::table('topups', function (Blueprint $table) {
            $table->index(['status', 'expires_at'], 'topups_status_expires_idx');
        });

        Schema::table('promo_lots', function (Blueprint $table) {
            $table->index(['expires_at', 'remaining'], 'promo_lots_expires_remaining_idx');
        });

        Schema::table('bookings', function (Blueprint $table) {
            $table->index(['mentor_id', 'status'], 'bookings_mentor_status_idx');
        });

        Schema::table('disputes', function (Blueprint $table) {
            $table->index(['status', 'sla_due_at'], 'disputes_status_sla_idx');
        });

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->index('created_at', 'audit_logs_created_at_idx');
            $table->index(['actor_role', 'created_at'], 'audit_logs_role_created_idx');
        });

        Schema::table('reviews', function (Blueprint $table) {
            $table->index(['mentee_id', 'status'], 'reviews_mentee_status_idx');
        });

        Schema::table('chat_messages', function (Blueprint $table) {
            $table->index(['booking_id', 'sender_id', 'read_at'], 'chat_messages_unread_idx');
        });

        Schema::table('verification_submissions', function (Blueprint $table) {
            $table->index(['mentor_id', 'status'], 'verif_sub_mentor_status_idx');
        });

        Schema::table('date_blocks', function (Blueprint $table) {
            $table->index(['mentor_id', 'date'], 'date_blocks_mentor_date_idx');
        });

        Schema::table('app_notifications', function (Blueprint $table) {
            $table->index(['user_id', 'type'], 'app_notifications_user_type_idx');
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropIndex('users_role_status_idx'));
        Schema::table('mentor_profiles', fn (Blueprint $t) => $t->dropIndex('mentor_profiles_verif_status_idx'));
        Schema::table('topups', fn (Blueprint $t) => $t->dropIndex('topups_status_expires_idx'));
        Schema::table('promo_lots', fn (Blueprint $t) => $t->dropIndex('promo_lots_expires_remaining_idx'));
        Schema::table('bookings', fn (Blueprint $t) => $t->dropIndex('bookings_mentor_status_idx'));
        Schema::table('disputes', fn (Blueprint $t) => $t->dropIndex('disputes_status_sla_idx'));
        Schema::table('audit_logs', function (Blueprint $t) {
            $t->dropIndex('audit_logs_created_at_idx');
            $t->dropIndex('audit_logs_role_created_idx');
        });
        Schema::table('reviews', fn (Blueprint $t) => $t->dropIndex('reviews_mentee_status_idx'));
        Schema::table('chat_messages', fn (Blueprint $t) => $t->dropIndex('chat_messages_unread_idx'));
        Schema::table('verification_submissions', fn (Blueprint $t) => $t->dropIndex('verif_sub_mentor_status_idx'));
        Schema::table('date_blocks', fn (Blueprint $t) => $t->dropIndex('date_blocks_mentor_date_idx'));
        Schema::table('app_notifications', fn (Blueprint $t) => $t->dropIndex('app_notifications_user_type_idx'));
    }
};
