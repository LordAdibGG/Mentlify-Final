<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VerificationSubmission extends Model
{
    protected $fillable = [
        'mentor_id',
        'document_type',
        'document_path',
        'cv_path',
        'transcript_path',
        'nomor_induk',
        'jurusan',
        'detail_akademik',
        'ipk',
        'organisasi',
        'keahlian',
        'motivasi',
    ];

    protected function casts(): array
    {
        return [
            'reviewed_at' => 'datetime',
            'ipk' => 'float',
            'organisasi' => 'array',
            'keahlian' => 'array',
        ];
    }
}
