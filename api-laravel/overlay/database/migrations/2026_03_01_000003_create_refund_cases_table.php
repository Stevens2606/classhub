<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A student paid twice for the same course (a late payment for an order that had ended, after
 * buying the course again). Someone has to refund one payment by hand; this tracks that work.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refund_cases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->unique()->constrained(); // the payment to refund
            $table->foreignId('duplicate_of_order_id')->nullable()->constrained('orders'); // the order that stays
            $table->foreignId('user_id')->constrained();
            $table->foreignId('course_id')->constrained();
            $table->unsignedInteger('amount');
            $table->string('status', 20)->default('open'); // open | resolved
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->string('note', 500)->nullable();
            $table->timestamps();

            $table->index(['status', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refund_cases');
    }
};
