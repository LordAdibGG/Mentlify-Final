<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use LogicException;

class AuditLog extends Model
{
    const UPDATED_AT = null;

    protected $guarded = [];

    protected static function booted(): void
    {
        static::updating(fn () => throw new LogicException('AuditLog bersifat append-only.'));
        static::deleting(fn () => throw new LogicException('AuditLog bersifat append-only.'));
    }

    protected function casts(): array
    {
        return [
            'meta' => 'array',
        ];
    }
}
