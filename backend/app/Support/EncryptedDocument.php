<?php

namespace App\Support;

use App\Services\FirebaseService;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class EncryptedDocument
{
    public static function storeUploaded(UploadedFile $file, string $directory): string
    {
        $bytes = file_get_contents($file->getRealPath());
        $ext = strtolower($file->getClientOriginalExtension() ?: 'bin');
        $path = trim($directory, '/').'/'.Str::uuid().'.'.$ext.'.enc';
        $encrypted = Crypt::encrypt($bytes);

        Storage::put($path, $encrypted);

        try {
            $firebase = app(FirebaseService::class);
            if ($firebase->isStorageEnabled()) {
                $firebase->uploadStorageObject($path, $encrypted, 'application/octet-stream');
            }
        } catch (\Throwable $e) {
            report($e);
        }

        return $path;
    }

    public static function exists(string $path): bool
    {
        if (Storage::exists($path)) {
            return true;
        }

        $firebase = app(FirebaseService::class);

        return $firebase->isStorageEnabled() && $firebase->downloadStorageObject($path) !== null;
    }

    public static function decryptResponse(string $path): Response
    {
        $raw = Storage::exists($path) ? Storage::get($path) : null;
        if ($raw === null) {
            $firebase = app(FirebaseService::class);
            if ($firebase->isStorageEnabled()) {
                $raw = $firebase->downloadStorageObject($path);
            }
        }

        abort_if($raw === null, 404, 'Berkas tidak ditemukan.');

        $plain = $raw;

        try {
            $plain = Crypt::decrypt($raw);
        } catch (\Throwable) {
            $plain = $raw;
        }

        return response($plain, 200, [
            'Content-Type' => self::detectMime($plain, $path),
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private static function detectMime(string $bytes, string $path): string
    {
        if (str_starts_with($bytes, '%PDF')) {
            return 'application/pdf';
        }
        if (str_starts_with($bytes, "\x89PNG\r\n\x1A\n")) {
            return 'image/png';
        }
        if (str_starts_with($bytes, "\xFF\xD8\xFF")) {
            return 'image/jpeg';
        }

        $lower = strtolower($path);
        if (str_contains($lower, '.pdf')) {
            return 'application/pdf';
        }
        if (str_contains($lower, '.png')) {
            return 'image/png';
        }
        if (str_contains($lower, '.jpg') || str_contains($lower, '.jpeg')) {
            return 'image/jpeg';
        }

        return 'application/octet-stream';
    }
}
