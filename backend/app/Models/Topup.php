<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Topup extends Model
{

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'paid_at' => 'datetime',
        ];
    }
}
