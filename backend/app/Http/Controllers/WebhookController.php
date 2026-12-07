<?php

namespace App\Http\Controllers;

use App\Models\Topup;
use App\Services\AuditLogger;
use App\Services\MidtransService;
use App\Services\NotificationService;
use App\Services\WalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class WebhookController extends Controller
{

    public function topup(Request $request, WalletService $wallet, AuditLogger $audit): JsonResponse
    {
        $secret = config('mentlify.webhook_secret') ?: (app()->runningUnitTests() ? 'dev-webhook-secret' : null);

        if (! $secret) {
            return response()->json(['message' => 'Webhook belum dikonfigurasi.'], 503);
        }

        $expected = hash_hmac('sha256', $request->getContent(), $secret);

        if (! hash_equals($expected, (string) $request->header('X-Signature', ''))) {
            return response()->json(['message' => 'Tanda tangan tidak valid.'], 401);
        }

        $v = Validator::make($request->json()->all(), [
            'event_id' => ['required', 'string', 'max:100'],
            'order_no' => ['required', 'string', 'max:100'],
            'status' => ['required', 'in:paid,failed,expired'],
            'amount' => ['required', 'integer', 'min:1'],
        ]);

        if ($v->fails()) {
            return response()->json(['message' => 'Isi webhook tidak valid.', 'errors' => $v->errors()], 422);
        }

        $d = $v->validated();
        $topup = Topup::where('order_no', $d['order_no'])->first();

        if (! $topup) {
            return response()->json(['message' => 'Invoice tidak ditemukan.'], 404);
        }

        if (Topup::where('gateway_ref', $d['event_id'])->exists() || $topup->status === 'success') {
            return response()->json(['message' => 'Sudah diproses.', 'status' => 'already_processed']);
        }

        if ($d['status'] !== 'paid') {
            if ($topup->status === 'pending') {
                $topup->status = 'expired';
                $topup->save();
            }

            return response()->json(['message' => 'Status diterima.', 'status' => 'ignored']);
        }

        if ((int) $d['amount'] !== (int) $topup->amount_idr) {
            return response()->json(['message' => 'Nominal tidak sesuai dengan invoice.'], 422);
        }

        $result = $wallet->settleTopup($topup->id, null, true, $d['event_id']);

        if ($result === 'success') {
            $audit->record(null, 'topup.dibayar', 'topup', $topup->id, [
                'order_no' => $topup->order_no,
                'amount_idr' => $topup->amount_idr,
                'event_id' => $d['event_id'],
            ]);
        }

        return response()->json([
            'message' => $result === 'success' ? 'Pembayaran diproses.' : 'Sudah diproses.',
            'status' => $result === 'success' ? 'processed' : 'already_processed',
        ]);
    }

    public function midtrans(
        Request $request,
        WalletService $wallet,
        AuditLogger $audit,
        MidtransService $midtrans,
        NotificationService $notify
    ): JsonResponse {
        if (! $midtrans->isEnabled()) {
            return response()->json(['message' => 'Webhook Midtrans belum dikonfigurasi.'], 503);
        }

        $v = Validator::make($request->json()->all(), [
            'order_id' => ['required', 'string', 'max:100'],
            'status_code' => ['required', 'string', 'max:10'],
            'gross_amount' => ['required', 'string', 'max:32'],
            'signature_key' => ['required', 'string', 'max:256'],
            'transaction_status' => ['required', 'string', 'max:40'],
            'transaction_id' => ['nullable', 'string', 'max:100'],
            'fraud_status' => ['nullable', 'string', 'max:40'],
        ]);

        if ($v->fails()) {
            return response()->json(['message' => 'Isi webhook Midtrans tidak valid.', 'errors' => $v->errors()], 422);
        }

        $d = $v->validated();

        if (! $midtrans->verifyWebhookSignature($d['order_id'], $d['status_code'], $d['gross_amount'], $d['signature_key'])) {
            return response()->json(['message' => 'Tanda tangan Midtrans tidak valid.'], 401);
        }

        $topup = Topup::where('order_no', $d['order_id'])->first();
        if (! $topup) {
            return response()->json(['message' => 'Invoice tidak ditemukan.'], 404);
        }

        $eventRef = ! empty($d['transaction_id']) ? (string) $d['transaction_id'] : 'midtrans:'.$d['order_id'];
        if (Topup::where('gateway_ref', $eventRef)->exists() || $topup->status === 'success') {
            return response()->json(['message' => 'Sudah diproses.', 'status' => 'already_processed']);
        }

        $txStatus = strtolower($d['transaction_status']);
        $fraudStatus = strtolower((string) ($d['fraud_status'] ?? 'accept'));

        if ($txStatus === 'pending') {
            return response()->json(['message' => 'Menunggu pembayaran.', 'status' => 'pending']);
        }

        if (in_array($txStatus, ['expire', 'cancel', 'deny'], true) || ($txStatus === 'capture' && $fraudStatus === 'deny')) {
            if ($topup->status === 'pending') {
                $topup->status = 'expired';
                $topup->save();
            }

            return response()->json(['message' => 'Invoice kedaluwarsa/dibatalkan.', 'status' => 'expired']);
        }

        $isPaid = $txStatus === 'settlement' || ($txStatus === 'capture' && $fraudStatus === 'accept');
        if (! $isPaid) {
            return response()->json(['message' => 'Status diterima.', 'status' => 'ignored']);
        }

        $expectedGross = number_format((int) $topup->amount_idr, 2, '.', '');
        $incomingGross = is_numeric($d['gross_amount']) ? number_format((float) $d['gross_amount'], 2, '.', '') : '';
        if ($incomingGross !== $expectedGross) {
            return response()->json(['message' => 'Nominal tidak sesuai dengan invoice.'], 422);
        }

        $result = $wallet->settleTopup($topup->id, null, true, $eventRef);

        if ($result === 'success') {
            $audit->record(null, 'topup.dibayar', 'topup', $topup->id, [
                'order_no' => $topup->order_no,
                'amount_idr' => $topup->amount_idr,
                'provider' => 'midtrans',
                'transaction_id' => $eventRef,
            ]);

            $notify->send(
                (int) $topup->user_id,
                'topup_berhasil',
                'Top-up koin berhasil',
                'Pembayaran paket '.$topup->package_id.' via Midtrans berhasil. Koin telah masuk ke dompetmu.',
                ['topup_id' => (int) $topup->id]
            );
        }

        return response()->json([
            'message' => $result === 'success' ? 'Pembayaran Midtrans diproses.' : 'Sudah diproses.',
            'status' => $result === 'success' ? 'processed' : 'already_processed',
        ]);
    }
}
