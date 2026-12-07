<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {

            $table->string('role')->default('mentee')->after('password');
            $table->string('campus')->nullable()->after('role');

            $table->string('account_status')->default('pending')->after('campus');
            $table->unsignedTinyInteger('failed_login_count')->default(0)->after('account_status');
            $table->timestamp('locked_until')->nullable()->after('failed_login_count');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['role', 'campus', 'account_status', 'failed_login_count', 'locked_until']);
        });
    }
};
