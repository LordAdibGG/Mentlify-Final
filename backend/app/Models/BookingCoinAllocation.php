<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BookingCoinAllocation extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'allocated_amount' => 'integer',
            'refunded_amount' => 'integer',
        ];
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    public function promoLot(): BelongsTo
    {
        return $this->belongsTo(PromoLot::class);
    }
}
