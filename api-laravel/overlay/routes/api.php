<?php

use App\Http\Controllers\Admin;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\CertificateController;
use App\Http\Controllers\CourseController;
use App\Http\Controllers\LearningController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PasswordResetController;
use App\Http\Controllers\PaymentWebhookController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\PromoController;
use App\Http\Controllers\TryoutController;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:10,1');
    Route::post('verify-otp', [AuthController::class, 'verifyOtp'])->middleware('throttle:10,1');
    Route::post('resend-otp', [AuthController::class, 'resendOtp'])->middleware('throttle:3,1');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('forgot-password', [PasswordResetController::class, 'forgot'])->middleware('throttle:5,1,forgot-password');
    Route::post('reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:10,1,reset-password');

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
        Route::put('me', [ProfileController::class, 'update'])->middleware('throttle:20,1,profile');
        Route::put('password', [ProfileController::class, 'password'])->middleware('throttle:10,1,change-password');
    });
});

Route::get('courses', [CourseController::class, 'index']);
Route::get('courses/{course}', [CourseController::class, 'show']);

// Called by Midtrans, so it cannot use token auth; it is protected by the payload signature instead.
Route::get('certificates/{code}', [CertificateController::class, 'show'])->middleware('throttle:30,1,verify-certificate');

Route::post('payments/midtrans/notification', [PaymentWebhookController::class, 'handle']);

Route::middleware('auth:sanctum')->group(function () {
    Route::get('courses/{course}/materials', [CourseController::class, 'materials']);
    Route::get('courses/{course}/tryouts', [CourseController::class, 'tryouts']);

    // A prefix gives each group its own counter (without one, all throttles of a user share one).
    Route::middleware('throttle:120,1,learning')->group(function () {
        Route::get('me/courses', [LearningController::class, 'dashboard']);
        Route::get('courses/{course}/progress', [LearningController::class, 'progress']);
        Route::post('courses/{course}/materials/{material}/complete', [LearningController::class, 'complete'])->whereNumber('material');
        Route::delete('courses/{course}/materials/{material}/complete', [LearningController::class, 'uncomplete'])->whereNumber('material');
        Route::get('certificates', [CertificateController::class, 'index']);
        Route::post('courses/{course}/certificate', [CertificateController::class, 'claim']);
    });

    // Taking a tryout (only for students who paid for the tryout's course).
    Route::middleware('throttle:120,1')->group(function () {
        Route::post('tryouts/{tryout}/start', [TryoutController::class, 'start'])->whereNumber('tryout');
        Route::get('tryouts/{tryout}/leaderboard', [TryoutController::class, 'leaderboard'])->whereNumber('tryout');
        Route::get('attempts/{attempt}', [TryoutController::class, 'show'])->whereNumber('attempt');
        Route::put('attempts/{attempt}/answers', [TryoutController::class, 'answer'])->whereNumber('attempt');
        Route::post('attempts/{attempt}/submit', [TryoutController::class, 'submit'])->whereNumber('attempt');
    });

    Route::post('promos/validate', [PromoController::class, 'validateCode']);

    Route::get('orders', [OrderController::class, 'index']);
    Route::post('orders', [OrderController::class, 'store']);
    Route::get('orders/{order:order_code}', [OrderController::class, 'show']);
    Route::post('orders/{order:order_code}/cancel', [OrderController::class, 'cancel'])->middleware('throttle:20,1');

    // Admin and instructor panel. Instructors only reach their own courses (CoursePolicy).
    Route::prefix('admin')->middleware(['role:admin,instructor', 'throttle:120,1'])->group(function () {
        Route::get('courses', [Admin\CourseController::class, 'index']);
        Route::post('courses', [Admin\CourseController::class, 'store']);
        Route::get('courses/{course}', [Admin\CourseController::class, 'show']);
        Route::put('courses/{course}', [Admin\CourseController::class, 'update']);
        Route::delete('courses/{course}', [Admin\CourseController::class, 'destroy']);

        Route::controller(Admin\ContentController::class)->prefix('courses/{course}')->group(function () {
            Route::get('materials', 'materials');
            Route::post('materials', 'storeMaterial');
            Route::put('materials/{material}', 'updateMaterial')->whereNumber('material');
            Route::delete('materials/{material}', 'destroyMaterial')->whereNumber('material');

            Route::get('tryouts', 'tryouts');
            Route::post('tryouts', 'storeTryout');
            Route::put('tryouts/{tryout}', 'updateTryout')->whereNumber('tryout');
            Route::delete('tryouts/{tryout}', 'destroyTryout')->whereNumber('tryout');

            Route::get('tryouts/{tryout}/questions', 'questions')->whereNumber('tryout');
            Route::post('tryouts/{tryout}/questions', 'storeQuestion')->whereNumber('tryout');
            Route::put('tryouts/{tryout}/questions/{question}', 'updateQuestion')->whereNumber(['tryout', 'question']);
            Route::delete('tryouts/{tryout}/questions/{question}', 'destroyQuestion')->whereNumber(['tryout', 'question']);
        });

        Route::middleware('role:admin')->group(function () {
            Route::get('promos', [Admin\PromoController::class, 'index']);
            Route::post('promos', [Admin\PromoController::class, 'store']);
            Route::put('promos/{promo}', [Admin\PromoController::class, 'update']);
            Route::delete('promos/{promo}', [Admin\PromoController::class, 'destroy']);

            Route::get('reports/sales', [Admin\ReportController::class, 'sales']);

            Route::get('refund-cases', [Admin\RefundCaseController::class, 'index']);
            Route::get('refund-cases/count', [Admin\RefundCaseController::class, 'count']);
            Route::post('refund-cases/{refundCase}/resolve', [Admin\RefundCaseController::class, 'resolve'])->whereNumber('refundCase');

            Route::get('users', [Admin\UserController::class, 'index']);
            Route::put('users/{user}/role', [Admin\UserController::class, 'updateRole']);
        });
    });

    if (app()->environment('local')) {
        Route::post('dev/orders/{order:order_code}/simulate-paid', [OrderController::class, 'simulatePaid']);
    }
});
