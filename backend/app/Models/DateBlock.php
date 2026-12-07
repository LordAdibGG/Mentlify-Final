<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DateBlock extends Model
{
    protected $fillable = ['mentor_id', 'date', 'start_time', 'end_time', 'reason'];
}
