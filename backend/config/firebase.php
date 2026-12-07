<?php

return [
    'enabled' => filter_var(env('FIREBASE_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
    'project_id' => trim((string) env('FIREBASE_PROJECT_ID', '')),
    'credentials' => trim((string) env('FIREBASE_CREDENTIALS', 'storage/app/firebase-service-account.json')),
    'fcm_enabled' => filter_var(env('FIREBASE_FCM_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
    'firestore_enabled' => filter_var(env('FIREBASE_FIRESTORE_ENABLED', true), FILTER_VALIDATE_BOOLEAN),
    'storage_enabled' => filter_var(env('FIREBASE_STORAGE_ENABLED', false), FILTER_VALIDATE_BOOLEAN),
    'storage_bucket' => trim((string) env('FIREBASE_STORAGE_BUCKET', '')),
];
