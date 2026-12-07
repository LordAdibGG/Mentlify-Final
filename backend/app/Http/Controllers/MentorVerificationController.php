<?php

namespace App\Http\Controllers;

use App\Models\MentorProfile;
use App\Models\VerificationSubmission;
use App\Support\EncryptedDocument;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class MentorVerificationController extends Controller
{
    private const MAX_SUBMISSIONS = 3;

    public function show(Request $request): JsonResponse
    {
        $profile = $request->user()->mentorProfile;

        if (! $profile) {
            return response()->json([
                'verification_status' => 'belum',
                'submission_count' => 0,
                'remaining_submissions' => self::MAX_SUBMISSIONS,
                'latest_submission' => null,
            ]);
        }

        $latest = VerificationSubmission::where('mentor_id', $profile->user_id)
            ->latest('id')
            ->first();

        $status = ($latest === null && (int) $profile->submission_count === 0 && $profile->verification_status === 'menunggu')
            ? 'belum'
            : $profile->verification_status;

        return response()->json([
            'verification_status' => $status,
            'submission_count' => $profile->submission_count,
            'remaining_submissions' => max(0, self::MAX_SUBMISSIONS - $profile->submission_count),
            'latest_submission' => $latest ? [
                'id' => $latest->id,
                'mentor_type' => $profile->mentor_type,
                'document_type' => $latest->document_type,
                'has_cv' => ! empty($latest->cv_path),
                'has_transcript' => ! empty($latest->transcript_path),
                'nomor_induk' => $latest->nomor_induk,
                'jurusan' => $latest->jurusan,
                'detail_akademik' => $latest->detail_akademik,
                'ipk' => $latest->ipk !== null ? (float) $latest->ipk : null,
                'organisasi' => is_array($latest->organisasi) ? $latest->organisasi : [],
                'keahlian' => is_array($latest->keahlian) ? $latest->keahlian : [],
                'motivasi' => $latest->motivasi,
                'status' => $latest->status,
                'review_note' => $latest->review_note,
                'submitted_at' => $latest->created_at,
                'reviewed_at' => $latest->reviewed_at,
            ] : null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mentor_type' => ['required', 'in:mahasiswa,alumni'],
            'document_type' => ['required', 'in:ktm,ijazah'],
            'document' => ['required', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
            'cv' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
            'transcript' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:5120'],
            'nomor_induk' => ['nullable', 'string', 'max:60'],
            'jurusan' => ['nullable', 'string', 'max:120'],
            'detail_akademik' => ['nullable', 'string', 'max:80'],
            'ipk' => ['nullable', 'numeric', 'between:0,4'],
            'organisasi' => ['nullable', 'array', 'max:15'],
            'organisasi.*' => ['string', 'max:160'],
            'keahlian' => ['nullable', 'array', 'max:15'],
            'keahlian.*' => ['string', 'max:80'],
            'motivasi' => ['nullable', 'string', 'max:2000'],
        ], [
            'document.mimes' => 'Berkas harus berformat PDF, JPG, atau PNG.',
            'document.max' => 'Ukuran berkas maksimal 5 MB.',
            'cv.mimes' => 'Berkas CV harus berformat PDF, JPG, atau PNG.',
            'cv.max' => 'Ukuran berkas CV maksimal 5 MB.',
            'transcript.mimes' => 'Berkas transkrip harus berformat PDF, JPG, atau PNG.',
            'transcript.max' => 'Ukuran berkas transkrip maksimal 5 MB.',
            'ipk.between' => 'IPK harus berada di antara 0,00 hingga 4,00.',
        ]);

        $request->user()->mentorProfile()->firstOrCreate([]);
        $uid = (int) $request->user()->id;

        $organisasi = isset($data['organisasi'])
            ? array_values(array_filter(array_map(fn ($x) => trim((string) $x), $data['organisasi']), fn ($x) => $x !== ''))
            : [];
        $keahlian = isset($data['keahlian'])
            ? array_values(array_filter(array_map(fn ($x) => trim((string) $x), $data['keahlian']), fn ($x) => $x !== ''))
            : [];
        $jurusan = isset($data['jurusan']) && trim((string) $data['jurusan']) !== '' ? trim((string) $data['jurusan']) : null;

        $storedPaths = [];
        try {
            $result = DB::transaction(function () use ($request, $uid, $data, $organisasi, $keahlian, $jurusan, &$storedPaths) {
                $profile = MentorProfile::lockForUpdate()->findOrFail($uid);

                if ($profile->verification_status === 'disetujui') {
                    return ['error' => response()->json(['message' => 'Akun mentor kamu sudah terverifikasi.'], 409)];
                }

                $hasPending = VerificationSubmission::where('mentor_id', $profile->user_id)
                    ->where('status', 'menunggu')
                    ->exists();

                if ($hasPending) {
                    return ['error' => response()->json(['message' => 'Pengajuan kamu masih menunggu tinjauan admin.'], 409)];
                }

                if ($profile->submission_count >= self::MAX_SUBMISSIONS) {
                    return ['error' => response()->json([
                        'message' => 'Batas pengajuan habis. Hanya System Administrator yang dapat membukanya kembali.',
                    ], 403)];
                }

                $dir = 'verification/'.$profile->user_id;
                $path = EncryptedDocument::storeUploaded($request->file('document'), $dir);
                $storedPaths[] = $path;
                $cvPath = $request->hasFile('cv')
                    ? EncryptedDocument::storeUploaded($request->file('cv'), $dir)
                    : null;
                if ($cvPath) {
                    $storedPaths[] = $cvPath;
                }
                $transcriptPath = $request->hasFile('transcript')
                    ? EncryptedDocument::storeUploaded($request->file('transcript'), $dir)
                    : null;
                if ($transcriptPath) {
                    $storedPaths[] = $transcriptPath;
                }

                $submission = VerificationSubmission::create([
                    'mentor_id' => $profile->user_id,
                    'document_type' => $data['document_type'],
                    'document_path' => $path,
                    'cv_path' => $cvPath,
                    'transcript_path' => $transcriptPath,
                    'nomor_induk' => isset($data['nomor_induk']) && trim((string) $data['nomor_induk']) !== '' ? trim((string) $data['nomor_induk']) : null,
                    'jurusan' => $jurusan,
                    'detail_akademik' => isset($data['detail_akademik']) && trim((string) $data['detail_akademik']) !== '' ? trim((string) $data['detail_akademik']) : null,
                    'ipk' => array_key_exists('ipk', $data) && $data['ipk'] !== null && $data['ipk'] !== '' ? round((float) $data['ipk'], 2) : null,
                    'organisasi' => $organisasi !== [] ? $organisasi : null,
                    'keahlian' => $keahlian !== [] ? $keahlian : null,
                    'motivasi' => isset($data['motivasi']) && trim((string) $data['motivasi']) !== '' ? trim((string) $data['motivasi']) : null,
                ]);

                $profile->mentor_type = $data['mentor_type'];
                $profile->verification_status = 'menunggu';
                $profile->submission_count = $profile->submission_count + 1;
                $profile->save();

                if ($jurusan && blank($request->user()->prodi)) {
                    $request->user()->update(['prodi' => $jurusan]);
                }

                return ['submission' => $submission, 'remaining' => max(0, self::MAX_SUBMISSIONS - $profile->submission_count)];
            });
        } catch (\Throwable $e) {
            foreach ($storedPaths as $p) {
                Storage::delete($p);
            }
            throw $e;
        }

        if (isset($result['error'])) {
            return $result['error'];
        }

        $fresh = $result['submission']->fresh();

        return response()->json([
            'message' => 'Berkas terkirim. Menunggu tinjauan admin.',
            'submission' => [
                'id' => $fresh->id,
                'document_type' => $fresh->document_type,
                'has_cv' => ! empty($fresh->cv_path),
                'has_transcript' => ! empty($fresh->transcript_path),
                'nomor_induk' => $fresh->nomor_induk,
                'jurusan' => $fresh->jurusan,
                'detail_akademik' => $fresh->detail_akademik,
                'ipk' => $fresh->ipk !== null ? (float) $fresh->ipk : null,
                'organisasi' => is_array($fresh->organisasi) ? $fresh->organisasi : [],
                'keahlian' => is_array($fresh->keahlian) ? $fresh->keahlian : [],
                'motivasi' => $fresh->motivasi,
                'status' => $fresh->status,
            ],
            'remaining_submissions' => $result['remaining'],
        ], 201);
    }
}
