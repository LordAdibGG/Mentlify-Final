<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('platform_settings')) {
            Schema::create('platform_settings', function (Blueprint $table) {
                $table->string('key', 80)->primary();
                $table->text('value');
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('topup_packages')) {
            Schema::create('topup_packages', function (Blueprint $table) {
                $table->string('code', 20)->primary();
                $table->unsignedInteger('harga');
                $table->unsignedInteger('utama');
                $table->unsignedInteger('bonus')->default(0);
                $table->string('label', 40)->nullable();
                $table->boolean('active')->default(true);
                $table->unsignedSmallInteger('sort_order')->default(0);
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('topup_packages');
        Schema::dropIfExists('platform_settings');
    }
};
