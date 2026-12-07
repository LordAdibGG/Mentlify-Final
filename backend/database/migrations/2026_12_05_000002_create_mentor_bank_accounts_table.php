<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mentor_bank_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mentor_id')->unique()->constrained('mentor_profiles', 'user_id')->cascadeOnDelete();
            $table->string('account_type', 20)->default('bank');
            $table->string('bank_name', 60);
            $table->string('account_name', 100);
            $table->text('account_number');
            $table->char('account_number_last4', 4);
            $table->boolean('is_verified')->default(false);
            $table->timestamp('verified_at')->nullable();
            $table->unsignedBigInteger('verified_by')->nullable();
            $table->timestamps();
        });

        Schema::table('payouts', function (Blueprint $table) {
            $table->unsignedBigInteger('bank_account_id')->nullable()->after('mentor_id');
            $table->index('bank_account_id');
        });
    }

    public function down(): void
    {
        Schema::table('payouts', function (Blueprint $table) {
            $table->dropIndex(['bank_account_id']);
            $table->dropColumn('bank_account_id');
        });
        Schema::dropIfExists('mentor_bank_accounts');
    }
};
