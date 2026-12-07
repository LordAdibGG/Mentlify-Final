<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedTinyInteger('avatar_id')->nullable()->after('campus');
            $table->string('prodi', 120)->nullable()->after('avatar_id');
        });

        Schema::table('mentee_profiles', function (Blueprint $table) {
            $table->text('bio')->nullable()->after('last_active_on');
        });
    }

    public function down(): void
    {
        Schema::table('mentee_profiles', function (Blueprint $table) {
            $table->dropColumn('bio');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['avatar_id', 'prodi']);
        });
    }
};
