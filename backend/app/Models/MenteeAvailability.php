<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MenteeAvailability extends Model
{
    protected $fillable = ['mentee_id', 'day_of_week', 'start_time', 'end_time', 'timezone'];

    protected function casts(): array
    {
        return ['day_of_week' => 'integer'];
    }
}
