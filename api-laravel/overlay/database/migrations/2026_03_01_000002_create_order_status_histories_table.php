<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Every status change of an order, and every payment notification Midtrans sent for it. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_status_histories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->string('from_status', 20)->nullable(); // null for the first entry
            $table->string('to_status', 20);
            $table->string('source', 20); // checkout | midtrans | student | system | simulator
            $table->string('transaction_status', 30)->nullable(); // as reported by Midtrans
            $table->string('fraud_status', 30)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['order_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_status_histories');
    }
};
