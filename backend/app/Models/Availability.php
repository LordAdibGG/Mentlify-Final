<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Availability extends Model
{
    protected $fillable = [
        'mentor_id',
        'day_of_week',
        'start_time',
        'end_time',
        'is_recurring',
        'is_active',
        'timezone',
    ];

    protected function casts(): array
    {
        return [
            'day_of_week' => 'integer',
            'is_recurring' => 'boolean',
            'is_active' => 'boolean',
        ];
    }
}
