<?php

return [
    // Internal microservice (Go) that stores course materials and tryouts.
    'content_service' => [
        'url' => env('CONTENT_SERVICE_URL', 'http://content-service:8080'),
        'key' => env('CONTENT_SERVICE_KEY'),
        'timeout' => (int) env('CONTENT_SERVICE_TIMEOUT', 3),
    ],

    // Midtrans payment gateway. Sandbox by default: no real money is ever moved.
    'midtrans' => [
        'server_key' => env('MIDTRANS_SERVER_KEY'),
        'snap_url' => env('MIDTRANS_SNAP_URL', 'https://app.sandbox.midtrans.com/snap/v1/transactions'),
        // Core API, used to cancel a transaction when the student cancels the order.
        'api_url' => env('MIDTRANS_API_URL', 'https://api.sandbox.midtrans.com'),
    ],

    // Where the web app lives; links in emails (password reset) point here.
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:8000/app/index.html'),

    'otp' => [
        'ttl_minutes' => 10,
        'max_attempts' => 5,
    ],
];
