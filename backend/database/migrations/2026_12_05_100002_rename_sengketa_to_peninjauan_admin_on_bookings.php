<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->allowStatusValue('peninjauan_admin');

        // SRS 5.5: satu status 'peninjauan_admin' menggantikan 'sengketa'.
        DB::table('bookings')
            ->where('status', 'sengketa')
            ->update(['status' => 'peninjauan_admin']);
    }

    public function down(): void
    {
        DB::table('bookings')
            ->where('status', 'peninjauan_admin')
            ->update(['status' => 'sengketa']);
    }

    /**
     * Jika bookings.status berupa ENUM MySQL/MariaDB, tambahkan nilai baru.
     * Jika berupa string (varchar), tidak ada yang perlu diubah.
     */
    private function allowStatusValue(string $value): void
    {
        if (! in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            return;
        }

        $column = collect(Schema::getColumns('bookings'))->firstWhere('name', 'status');

        if (! $column || ($column['type_name'] ?? null) !== 'enum') {
            return;
        }

        preg_match_all("/'((?:[^']|'')*)'/", (string) $column['type'], $matches);
        $values = array_map(fn ($v) => str_replace("''", "'", $v), $matches[1]);

        if (in_array($value, $values, true)) {
            return;
        }

        $values[] = $value;
        $list = implode(',', array_map(fn ($v) => "'".str_replace("'", "''", $v)."'", $values));

        $sql = "ALTER TABLE `bookings` MODIFY `status` ENUM({$list})";
        $sql .= ($column['nullable'] ?? false) ? ' NULL' : ' NOT NULL';

        if (($column['default'] ?? null) !== null) {
            $default = trim((string) $column['default'], "'");
            $sql .= " DEFAULT '".str_replace("'", "''", $default)."'";
        }

        DB::statement($sql);
    }
};
