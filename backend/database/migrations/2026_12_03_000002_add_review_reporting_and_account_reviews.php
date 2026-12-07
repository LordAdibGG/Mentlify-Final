<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reviews', function (Blueprint $table) {
            $table->unsignedBigInteger('reported_by')->nullable()->after('moderation_note');
            $table->timestamp('reported_at')->nullable()->after('reported_by');
            $table->string('report_reason', 300)->nullable()->after('reported_at');
        });

        Schema::create('account_reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('trigger_type');
            $table->string('status')->default('terbuka');
            $table->text('summary')->nullable();
            $table->string('decision')->nullable();
            $table->text('decision_note')->nullable();
            $table->unsignedBigInteger('reviewed_by')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'status']);
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_reviews');

        Schema::table('reviews', function (Blueprint $table) {
            $table->dropColumn(['reported_by', 'reported_at', 'report_reason']);
        });
    }
};
