<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payouts', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('mentor_id')->index();
            $table->unsignedInteger('coins');
            $table->unsignedInteger('amount_idr');
            $table->unsignedInteger('fee_idr');
            $table->unsignedInteger('net_idr');
            $table->string('bank_name');
            $table->string('account_name');
            $table->string('account_number');
            $table->string('status')->default('menunggu');
            $table->string('transfer_ref')->nullable();
            $table->text('review_note')->nullable();
            $table->unsignedBigInteger('reviewed_by')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payouts');
    }
};
