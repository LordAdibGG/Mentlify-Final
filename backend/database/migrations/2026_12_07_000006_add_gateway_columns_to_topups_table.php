<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('topups', function (Blueprint $table) {
            $table->string('payment_provider', 32)->nullable()->after('gateway_ref');
            $table->string('snap_token', 255)->nullable()->after('payment_provider');
            $table->string('payment_url', 512)->nullable()->after('snap_token');
        });
    }

    public function down(): void
    {
        Schema::table('topups', function (Blueprint $table) {
            $table->dropColumn(['payment_provider', 'snap_token', 'payment_url']);
        });
    }
};
