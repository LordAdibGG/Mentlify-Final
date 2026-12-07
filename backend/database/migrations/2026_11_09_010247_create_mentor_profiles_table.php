<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mentor_profiles', function (Blueprint $table) {
            $table->foreignId('user_id')->primary()->constrained()->cascadeOnDelete();
            $table->string('mentor_type')->default('mahasiswa');
            $table->string('verification_status')->default('menunggu');
            $table->unsignedTinyInteger('submission_count')->default(0);
            $table->unsignedSmallInteger('rate_per_session')->default(5);
            $table->unsignedInteger('redeemable_balance')->default(0);
            $table->unsignedInteger('non_redeemable_balance')->default(0);
            $table->unsignedInteger('held_payout_balance')->default(0);
            $table->decimal('rating_avg', 3, 2)->default(0);
            $table->unsignedInteger('rating_count')->default(0);
            $table->unsignedInteger('completed_sessions')->default(0);
            $table->unsignedSmallInteger('cancellations_30d')->default(0);
            $table->text('bio')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mentor_profiles');
    }
};
