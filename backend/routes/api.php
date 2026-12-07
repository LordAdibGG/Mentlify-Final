<?php

use App\Http\Controllers\AdminAccountReviewController;
use App\Http\Controllers\AdminDisputeController;
use App\Http\Controllers\AdminVerificationController;
use App\Http\Controllers\AuditLogController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BookingController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\DateBlockController;
use App\Http\Controllers\DisputeController;
use App\Http\Controllers\HolidayController;
use App\Http\Controllers\MentorViolationController;
use App\Http\Controllers\MenteeAvailabilityController;
use App\Http\Controllers\WebhookController;
use App\Http\Controllers\AccountController;
use App\Http\Controllers\AdminPayoutController;
use App\Http\Controllers\AdminReviewController;
use App\Http\Controllers\AdminUserController;
use App\Http\Controllers\GamificationController;
use App\Http\Controllers\MenteeProfileController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\PasswordController;
use App\Http\Controllers\PayoutController;
use App\Http\Controllers\PrivateFileController;
use App\Http\Controllers\QuestionBankController;
use App\Http\Controllers\ReviewController;
use App\Http\Controllers\SuperAdminSettingsController;
use App\Http\Controllers\SupportChatbotController;
use App\Http\Controllers\AvailabilityController;
use App\Http\Controllers\EmailVerificationController;
use App\Http\Controllers\MentorProfileController;
use App\Http\Controllers\MentorSearchController;
use App\Http\Controllers\MentorVerificationController;
use App\Http\Controllers\TopicController;
use App\Http\Controllers\WalletController;
use App\Http\Middleware\EnsureActiveAccount;
use App\Http\Middleware\EnsureRole;
use Illuminate\Support\Facades\Route;

Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:20,1');
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:20,1');
Route::post('/refresh', [AuthController::class, 'refresh'])->middleware('throttle:30,1');

Route::get('/email/verify/{token}', [EmailVerificationController::class, 'verify'])->middleware('throttle:20,1');
Route::post('/email/resend', [EmailVerificationController::class, 'resend'])->middleware('throttle:5,1');

Route::get('/topics', [TopicController::class, 'index'])->middleware('throttle:60,1');

Route::post('/password/forgot', [PasswordController::class, 'forgot'])->middleware('throttle:5,1');
Route::post('/password/reset', [PasswordController::class, 'reset'])->middleware('throttle:10,1');

Route::post('/webhooks/topup', [WebhookController::class, 'topup'])->middleware('throttle:120,1');
Route::post('/webhooks/midtrans', [WebhookController::class, 'midtrans'])->middleware('throttle:120,1');

Route::middleware(['auth:sanctum', EnsureActiveAccount::class])->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/files/signed-url', [PrivateFileController::class, 'issueSignedUrl'])->middleware('throttle:60,1');
    Route::get('/files/download', [PrivateFileController::class, 'download'])->name('files.download')->middleware('throttle:60,1');

    Route::get('/me/topics', [TopicController::class, 'mine']);
    Route::put('/me/topics', [TopicController::class, 'syncMine']);

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('mentor')->group(function () {
        Route::get('/verification', [MentorVerificationController::class, 'show']);
        Route::post('/verification', [MentorVerificationController::class, 'store'])->middleware('throttle:5,1');
    });

    Route::middleware(EnsureRole::class.':mentor')->prefix('mentor')->group(function () {
        Route::get('/profile', [MentorProfileController::class, 'show']);
        Route::put('/profile', [MentorProfileController::class, 'update']);

        Route::get('/availabilities', [AvailabilityController::class, 'index']);
        Route::post('/availabilities', [AvailabilityController::class, 'store']);
        Route::patch('/availabilities/{id}', [AvailabilityController::class, 'toggle'])->whereNumber('id');
        Route::delete('/availabilities/{id}', [AvailabilityController::class, 'destroy'])->whereNumber('id');

        Route::get('/date-blocks', [DateBlockController::class, 'index']);
        Route::post('/date-blocks', [DateBlockController::class, 'store']);
        Route::delete('/date-blocks/{id}', [DateBlockController::class, 'destroy'])->whereNumber('id');
        Route::get('/violations', [MentorViolationController::class, 'index']);
    });

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('mentee')->group(function () {
        Route::get('/profile', [MenteeProfileController::class, 'show']);
        Route::put('/profile', [MenteeProfileController::class, 'update']);
        Route::get('/reviews', [ReviewController::class, 'mineMentee']);
    });

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('me/availabilities')->group(function () {
        Route::get('/', [MenteeAvailabilityController::class, 'index']);
        Route::post('/', [MenteeAvailabilityController::class, 'store']);
        Route::delete('/{id}', [MenteeAvailabilityController::class, 'destroy'])->whereNumber('id');
    });

    Route::middleware(EnsureRole::class.':admin_verifikator,super_admin')->prefix('admin')->group(function () {
        Route::get('/verifications', [AdminVerificationController::class, 'index']);
        Route::get('/verifications/{id}/document', [AdminVerificationController::class, 'document'])->whereNumber('id');
        Route::post('/verifications/{id}/approve', [AdminVerificationController::class, 'approve'])->whereNumber('id');
        Route::post('/verifications/{id}/reject', [AdminVerificationController::class, 'reject'])->whereNumber('id');
    });

    Route::middleware(EnsureRole::class.':super_admin')->prefix('admin')->group(function () {
        Route::get('/audit-logs', [AuditLogController::class, 'index']);
        Route::get('/audit-logs/verify', [AuditLogController::class, 'verify'])->middleware('throttle:15,1');
        Route::get('/mentors/locked-verifications', [AdminVerificationController::class, 'lockedMentors']);
        Route::post('/mentors/{mentorId}/reopen-verification', [AdminVerificationController::class, 'reopen'])->whereNumber('mentorId');

        Route::get('/holidays', [HolidayController::class, 'index']);
        Route::post('/holidays', [HolidayController::class, 'store']);
        Route::delete('/holidays/{id}', [HolidayController::class, 'destroy'])->whereNumber('id');

        Route::get('/config', [SuperAdminSettingsController::class, 'getConfig']);
        Route::put('/config', [SuperAdminSettingsController::class, 'updateConfig']);

        Route::get('/packages', [SuperAdminSettingsController::class, 'listPackages']);
        Route::post('/packages', [SuperAdminSettingsController::class, 'storePackage']);
        Route::put('/packages/{code}', [SuperAdminSettingsController::class, 'updatePackage']);
        Route::post('/packages/{code}/toggle', [SuperAdminSettingsController::class, 'togglePackage']);
        Route::delete('/packages/{code}', [SuperAdminSettingsController::class, 'destroyPackage']);

        Route::get('/admins', [SuperAdminSettingsController::class, 'listAdmins']);
        Route::post('/admins', [SuperAdminSettingsController::class, 'storeAdmin']);
        Route::post('/admins/{id}/toggle', [SuperAdminSettingsController::class, 'toggleAdmin'])->whereNumber('id');

        Route::get('/users', [AdminUserController::class, 'index']);
        Route::get('/users/{id}', [AdminUserController::class, 'show'])->whereNumber('id');
        Route::post('/users/{id}/status', [AdminUserController::class, 'status'])->whereNumber('id');

        Route::get('/wallet-corrections', [SuperAdminSettingsController::class, 'listCorrections']);
        Route::post('/wallet-corrections', [SuperAdminSettingsController::class, 'storeCorrection']);
    });

    Route::get('/mentors', [MentorSearchController::class, 'index']);
    Route::get('/mentors/{id}', [MentorSearchController::class, 'show'])->whereNumber('id');
    Route::get('/me/saved-mentors', [MentorSearchController::class, 'savedMentors']);
    Route::post('/mentors/{id}/bookmark', [MentorSearchController::class, 'toggleSavedMentor'])->whereNumber('id');

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('wallet')->group(function () {
        Route::get('/', [WalletController::class, 'show']);
        Route::get('/transactions', [WalletController::class, 'transactions']);
        Route::get('/packages', [WalletController::class, 'packages']);
        Route::get('/topups', [WalletController::class, 'topups']);
        Route::post('/topups', [WalletController::class, 'createTopup'])->middleware('throttle:10,1');
        Route::get('/topups/{id}', [WalletController::class, 'showTopup'])->whereNumber('id')->middleware('throttle:30,1');
        Route::post('/topups/{id}/simulate-pay', [WalletController::class, 'simulatePay'])->whereNumber('id')->middleware('throttle:10,1');
    });

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('bookings')->group(function () {
        Route::get('/', [BookingController::class, 'index']);
        Route::post('/', [BookingController::class, 'store'])->middleware('throttle:20,1');
        Route::get('/{id}', [BookingController::class, 'show'])->whereNumber('id');
        Route::post('/{id}/confirm', [BookingController::class, 'confirm'])->whereNumber('id');
        Route::patch('/{id}/meeting-url', [BookingController::class, 'updateMeetingUrl'])->whereNumber('id');
        Route::post('/{id}/reject', [BookingController::class, 'reject'])->whereNumber('id');
        Route::post('/{id}/checkin', [BookingController::class, 'checkin'])->whereNumber('id')->middleware('throttle:30,1');
        Route::post('/{id}/verify-otp', [BookingController::class, 'verifyOtp'])->whereNumber('id')->middleware('throttle:10,1');
        Route::get('/{id}/otp', [BookingController::class, 'otp'])->whereNumber('id')->middleware('throttle:30,1');

        Route::post('/{id}/cancel', [BookingController::class, 'cancel'])->whereNumber('id');
        Route::post('/{id}/report-no-show', [BookingController::class, 'reportNoShow'])->whereNumber('id')->middleware('throttle:10,1');

        Route::post('/{id}/review', [ReviewController::class, 'store'])->whereNumber('id')->middleware('throttle:20,1');

        Route::get('/{id}/messages', [ChatController::class, 'messages'])->whereNumber('id');
        Route::post('/{id}/messages', [ChatController::class, 'send'])->whereNumber('id')->middleware('throttle:60,1');
        Route::get('/{id}/messages/{msgId}/attachment', [ChatController::class, 'attachment'])->whereNumber(['id', 'msgId']);
    });

    Route::middleware(EnsureRole::class.':mentee,mentor')->group(function () {
        Route::get('/chat/conversations', [ChatController::class, 'conversations']);
        Route::get('/assistant/history', [SupportChatbotController::class, 'history']);
        Route::post('/assistant/ask', [SupportChatbotController::class, 'ask'])->middleware('throttle:30,1');
        Route::get('/support-tickets', [SupportChatbotController::class, 'myTickets']);
        Route::post('/support-tickets', [SupportChatbotController::class, 'storeTicket'])->middleware('throttle:10,1');
    });

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('disputes')->group(function () {
        Route::get('/', [DisputeController::class, 'index']);
        Route::get('/{id}', [DisputeController::class, 'show'])->whereNumber('id');
        Route::post('/{id}/notes', [DisputeController::class, 'note'])->whereNumber('id')->middleware('throttle:20,1');
        Route::get('/{id}/notes/{noteId}/attachment', [DisputeController::class, 'attachment'])->whereNumber(['id', 'noteId']);
    });

    Route::middleware(EnsureRole::class.':admin_sengketa,super_admin')->prefix('admin/disputes')->group(function () {
        Route::get('/', [AdminDisputeController::class, 'index']);
        Route::get('/{id}', [AdminDisputeController::class, 'show'])->whereNumber('id');
        Route::get('/{id}/notes/{noteId}/attachment', [AdminDisputeController::class, 'attachment'])->whereNumber(['id', 'noteId']);
    });

    Route::middleware(EnsureRole::class.':admin_sengketa')->prefix('admin/disputes')->group(function () {
        Route::post('/{id}/review', [AdminDisputeController::class, 'review'])->whereNumber('id');
        Route::post('/{id}/notes', [AdminDisputeController::class, 'note'])->whereNumber('id');
        Route::post('/{id}/decision', [AdminDisputeController::class, 'decide'])->whereNumber('id');
    });

    Route::put('/me/password', [PasswordController::class, 'update'])->middleware('throttle:10,1');
    Route::get('/me/notification-preferences', [NotificationController::class, 'preferences']);
    Route::put('/me/notification-preferences', [NotificationController::class, 'updatePreferences']);
    Route::delete('/me', [AccountController::class, 'destroy'])->middleware('throttle:5,1');

    Route::prefix('notifications')->group(function () {
        Route::get('/', [NotificationController::class, 'index']);
        Route::post('/read-all', [NotificationController::class, 'readAll']);
        Route::post('/{id}/read', [NotificationController::class, 'read'])->whereNumber('id');
        Route::post('/fcm-token', [NotificationController::class, 'registerFcmToken'])->middleware('throttle:30,1');
        Route::delete('/fcm-token', [NotificationController::class, 'unregisterFcmToken']);
    });

    Route::get('/mentors/{id}/reviews', [ReviewController::class, 'forMentor'])->whereNumber('id');

    Route::middleware(EnsureRole::class.':mentor')->prefix('mentor')->group(function () {
        Route::get('/reviews', [ReviewController::class, 'mine']);
        Route::post('/reviews/{id}/report', [ReviewController::class, 'report'])->whereNumber('id');

        Route::get('/payouts', [PayoutController::class, 'index']);
        Route::post('/payouts', [PayoutController::class, 'store'])->middleware('throttle:10,1');
        Route::get('/payouts/{id}', [PayoutController::class, 'show'])->whereNumber('id');
        Route::get('/bank-accounts', [PayoutController::class, 'bankAccount']);
        Route::put('/bank-accounts', [PayoutController::class, 'saveBankAccount']);

        Route::get('/question-bank', [QuestionBankController::class, 'index']);
        Route::post('/question-bank', [QuestionBankController::class, 'store']);
        Route::put('/question-bank/{id}', [QuestionBankController::class, 'update'])->whereNumber('id');
        Route::delete('/question-bank/{id}', [QuestionBankController::class, 'destroy'])->whereNumber('id');
    });

    Route::middleware(EnsureRole::class.':admin_sengketa,super_admin')->prefix('admin')->group(function () {
        Route::get('/reviews', [AdminReviewController::class, 'index']);
        Route::get('/account-reviews', [AdminAccountReviewController::class, 'index']);
        Route::get('/account-reviews/{id}/verification-document', [AdminAccountReviewController::class, 'document'])->whereNumber('id');
        Route::get('/support-tickets', [SupportChatbotController::class, 'adminTickets']);
        Route::get('/bookings/{id}/messages', [ChatController::class, 'messages'])->whereNumber('id');
        Route::get('/bookings/{id}/messages/{msgId}/attachment', [ChatController::class, 'attachment'])->whereNumber(['id', 'msgId']);
    });

    Route::middleware(EnsureRole::class.':admin_sengketa')->prefix('admin')->group(function () {
        Route::post('/reviews/{id}/hide', [AdminReviewController::class, 'hide'])->whereNumber('id');
        Route::post('/reviews/{id}/restore', [AdminReviewController::class, 'restore'])->whereNumber('id');
        Route::post('/account-reviews/{id}/decide', [AdminAccountReviewController::class, 'decide'])->whereNumber('id');
        Route::post('/support-tickets/{id}/reply', [SupportChatbotController::class, 'replyTicket'])->whereNumber('id');
    });

    Route::middleware(EnsureRole::class.':admin_keuangan,super_admin')->prefix('admin/payouts')->group(function () {
        Route::get('/', [AdminPayoutController::class, 'index']);
        Route::get('/summary', [AdminPayoutController::class, 'summary']);
        Route::get('/{id}', [AdminPayoutController::class, 'show'])->whereNumber('id');
    });

    Route::middleware(EnsureRole::class.':admin_keuangan')->prefix('admin/payouts')->group(function () {
        Route::post('/{id}/pay', [AdminPayoutController::class, 'pay'])->whereNumber('id');
        Route::post('/{id}/reject', [AdminPayoutController::class, 'reject'])->whereNumber('id');
    });

    Route::middleware(EnsureRole::class.':mentee,mentor')->prefix('gamification')->group(function () {
        Route::get('/', [GamificationController::class, 'stats']);
        Route::get('/missions', [GamificationController::class, 'missions']);
    });

    Route::middleware(EnsureRole::class.':mentee')->prefix('gamification')->group(function () {
        Route::get('/quiz/daily', [GamificationController::class, 'daily']);
        Route::post('/quiz/answer', [GamificationController::class, 'answer'])->middleware('throttle:60,1');
        Route::post('/missions/chest', [GamificationController::class, 'chest']);
        Route::post('/missions/{code}/claim', [GamificationController::class, 'claim'])->where('code', '[a-z_]+');
    });
});
