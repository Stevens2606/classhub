<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** A pending order must be paid before expires_at (24 hours after it was placed). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->timestamp('expires_at')->nullable()->after('paid_at');
            $table->index(['status', 'expires_at']); // the expiry job looks for pending orders past their time
        });

        // Existing orders get the same 24 hour window, counted from when they were placed.
        // One set-based update, so no row is skipped however many orders there are.
        $placedPlus24h = DB::getDriverName() === 'sqlite'
            ? "datetime(COALESCE(created_at, CURRENT_TIMESTAMP), '+24 hours')"
            : "COALESCE(created_at, CURRENT_TIMESTAMP) + INTERVAL '24 hours'";
        DB::table('orders')->whereNull('expires_at')->update(['expires_at' => DB::raw($placedPlus24h)]);
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropIndex(['status', 'expires_at']);
            $table->dropColumn('expires_at');
        });
    }
};
